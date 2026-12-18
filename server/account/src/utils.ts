//
// Copyright © 2024 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
//
// See the License for the specific language governing permissions and
// limitations under the License.
//
import {
  AccountRole,
  type AccountUuid,
  aiBotAccountEmail,
  type Branding,
  concatLink,
  generateId,
  hashWorkspace,
  isActiveMode,
  isArchivingMode,
  type MeasureContext,
  type Person,
  type PersonId,
  type PersonUuid,
  readOnlyGuestAccountUuid,
  roleOrder,
  SocialIdType,
  type SocialKey,
  systemAccountUuid,
  type WorkspaceDataId,
  type WorkspaceInfoWithStatus as WorkspaceInfoWithStatusCore,
  type WorkspaceMemberInfo,
  type WorkspaceMode,
  type WorkspaceUuid
} from '@hcengineering/core'
import platform, {
  getMetadata,
  PlatformError,
  Severity,
  Status,
  translate,
  unknownError
} from '@hcengineering/platform'
import {
  LimitCategory,
  LimitStatus,
  QueueTopic,
  workspaceEvents,
  type QueueWorkspaceLimitsMessage
} from '@hcengineering/server-core'
import { getDBClient, getDBFlavor, setDBExtraOptions } from '@hcengineering/postgres'
import { createHash, pbkdf2Sync, randomBytes } from 'crypto'
import otpGenerator from 'otp-generator'
import validateEmail from 'validator/lib/isEmail'

import { Analytics } from '@hcengineering/analytics'
import { type OnboardingState, type PasswordAgingStatus } from '@hcengineering/account-client'
import {
  decodeAdminToken,
  decodeTokenVerbose,
  generateToken,
  isHumanAdmin,
  isLicenseExpired,
  type PermissionsGrant,
  type Token,
  TokenError
} from '@hcengineering/server-token'
import { PostgresAccountDB } from './collections/postgres/postgres'
import { accountPlugin } from './plugin'
import { isPaymentDisabled } from './freeLimits'
import {
  getRegionsFromConfig,
  loadRegionConfig,
  type RegionConfig,
  resolveEndpoints,
  resolveUrl,
  toEndpointInfo
} from './region-config'
import {
  type Account,
  type AccountDB,
  type AccountEvent,
  AccountEventType,
  type AccountMethodHandler,
  type DBFlavor,
  type Integration,
  type LoginInfo,
  type LoginInfoRequestData,
  type Meta,
  type Operations,
  type OTP,
  OTP_MAX_ATTEMPTS,
  OTP_MISS_WAIT_MS,
  type OtpInfo,
  type OtpPurpose,
  type RegionInfo,
  type SocialId,
  type Subscription,
  SubscriptionStatus,
  SubscriptionType,
  type Workspace,
  type WorkspaceInfoWithStatus,
  type WorkspaceInvite,
  type WorkspaceJoinInfo,
  type WorkspaceLoginInfo,
  type WorkspaceStatus
} from './types'
import { getBillingAdminEmails, isAdminEmail, isBillingAdminEmail } from './admin'

export const GUEST_ACCOUNT = 'b6996120-416f-49cd-841e-e4a5d2e49c9b' as PersonUuid

export async function getAccountDB (
  uri: string,
  dbNs?: string,
  appName: string = 'account'
): Promise<[AccountDB, () => void]> {
  const isMongo = uri.startsWith('mongodb://')

  if (isMongo) {
    throw new Error('MongoDB is not supported as account database anymore')
  } else {
    setDBExtraOptions({
      connection: {
        application_name: appName
      }
    })
    const client = getDBClient(uri)
    const pgClient = await client.getClient()

    let flavor: DBFlavor = 'unknown'

    let error = false

    do {
      try {
        flavor = await getDBFlavor(pgClient, uri)
        error = false
      } catch (err: any) {
        error = true
        console.error('Error while initializing postgres account db1:', err.message)
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    } while (error)
    error = false

    const pgAccount = new PostgresAccountDB(pgClient, dbNs ?? 'global_account', flavor)

    do {
      try {
        await pgAccount.init()
        error = false
      } catch (e: any) {
        console.error('Error while initializing postgres account db2:', e.message)
        if (!pgAccount.isRetryableError(e)) {
          client.close()
          throw e
        }
        error = true
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    } while (error)

    return [
      pgAccount,
      () => {
        client.close()
      }
    ]
  }
}

export const assignableRoles = [AccountRole.Guest, AccountRole.User, AccountRole.Maintainer, AccountRole.Owner]

export function getRolePower (role: AccountRole): number {
  return roleOrder[role]
}

export function isReadOnlyOrGuest (account: AccountUuid, extra: Record<string, any> | undefined): boolean {
  return isGuest(account, extra) || extra?.readonly === 'true'
}

export function isGuest (account: AccountUuid, extra: Record<string, any> | undefined): boolean {
  return account === GUEST_ACCOUNT && extra?.guest === 'true'
}

export function wrap (
  accountMethod: (ctx: MeasureContext, db: AccountDB, branding: Branding | null, ...args: any[]) => Promise<any>,
  allowAdminSession = false
): AccountMethodHandler {
  return async function (
    ctx: MeasureContext,
    db: AccountDB,
    branding: Branding | null,
    request: any,
    token?: string,
    meta?: Meta
  ): Promise<any> {
    return await Promise.resolve()
      .then(async () => {
        let decoded: Token | undefined
        if (token !== undefined) {
          try {
            decoded = decodeAdminToken(token)
          } catch {}
        }
        if (decoded?.extra?.adminOnly === 'true') {
          throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        }
        if (decoded?.extra?.adminSession === 'true' && !allowAdminSession) {
          throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        }
        if (
          decoded != null &&
          decoded.extra?.adminSession !== 'true' &&
          !isServiceToken(decoded.extra, decoded.account) &&
          decoded.account !== systemAccountUuid &&
          decoded.account !== GUEST_ACCOUNT
        ) {
          ensureNotBlocked(await db.account.findOne({ uuid: decoded.account }))
        }
        if (decoded != null && decoded.extra?.adminSession !== 'true' && isHumanAdmin(decoded)) {
          const emails = await db.socialId.find({
            personUuid: decoded.account,
            type: SocialIdType.EMAIL,
            verifiedOn: { $gt: 0 }
          })
          if (!emails.some((email) => isAdminEmail(email.value))) {
            throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
          }
        }
        return await accountMethod(ctx, db, branding, token, { ...request.params }, meta)
      })
      .then((result) => ({ id: request.id, result }))
      .catch((err: Error) => {
        const status =
          err instanceof PlatformError
            ? err.status
            : new Status(Severity.ERROR, platform.status.InternalServerError, {})

        if (err instanceof TokenError) {
          // send un authorized
          return {
            error: new Status(Severity.ERROR, platform.status.Unauthorized, {})
          }
        }

        if (status.code === platform.status.InternalServerError) {
          Analytics.handleError(err)
          ctx.error('Error while processing account method', {
            method: accountMethod.name,
            status,
            origErr: err
          })
        } else {
          ctx.error('Error while processing account method', { method: accountMethod.name, status })
        }

        return {
          error: status
        }
      })
  }
}

export enum EndpointKind {
  Internal,
  External
}

/**
 * Internal. Exported for testing only.
 * @returns list of endpoints
 */
export const getEndpoints = (): string[] => {
  const transactorsUrl = getMetadata(accountPlugin.metadata.Transactors)
  if (transactorsUrl === undefined) {
    throw new Error('Please provide transactor endpoint url')
  }
  const endpoints = transactorsUrl
    .split(',')
    .map((it) => it.trim())
    .filter((it) => it.length > 0)

  if (endpoints.length === 0) {
    throw new Error('Please provide transactor endpoint url')
  }
  return endpoints
}

// Region config singleton
let _regionConfig: RegionConfig | undefined

export function initRegionConfig (): void {
  _regionConfig = loadRegionConfig()
}

export function resetRegionConfig (): void {
  _regionConfig = undefined
}

export function getRegionConfig (): RegionConfig {
  _regionConfig ??= loadRegionConfig()
  return _regionConfig
}

// Info is static, so no need to calculate it every time.
let regionInfo: RegionInfo[] = []

export const getRegions = (): RegionInfo[] => {
  if (regionInfo.length === 0) {
    regionInfo = _getRegions()
  }
  return regionInfo
}

/**
 * Internal. Exported for tests only.
 * @returns list of endpoints
 */
export const _getRegions = (): RegionInfo[] => {
  let _regionInfo: RegionInfo[] = []

  // Try to derive from region config first
  const config = getRegionConfig()
  const configRegions = getRegionsFromConfig(config)

  if (process.env.REGION_INFO !== undefined) {
    _regionInfo = process.env.REGION_INFO.split(';')
      .map((it) => it.split('|'))
      .map((it) => ({ region: it[0].trim(), name: it[1].trim() }))
    // We need to add all regions from config if they are not in info.
    for (const configRegion of configRegions) {
      if (_regionInfo.find((it) => it.region === configRegion.region) === undefined) {
        _regionInfo.push(configRegion)
      }
    }
  } else {
    _regionInfo = configRegions
  }

  return _regionInfo
}

export interface EndpointInfo {
  internalUrl: string
  externalUrl: string
  region: string
}

export function getEndpointInfo (): Map<string, EndpointInfo[]> {
  const config = getRegionConfig()
  const result = new Map<string, EndpointInfo[]>()
  for (const [region, endpoints] of Object.entries(config.regions)) {
    result.set(
      region,
      endpoints.transactors.map((t) => toEndpointInfo(t, region))
    )
  }
  return result
}

export const selectKind = (kind: EndpointKind, it: EndpointInfo): string => {
  return kind === EndpointKind.Internal ? it.internalUrl : it.externalUrl
}

export const getEndpoint = (workspace: WorkspaceUuid, region: string | undefined, kind: EndpointKind): string => {
  const config = getRegionConfig()
  const resolved = resolveEndpoints(config, workspace, region)
  return resolveUrl(resolved.transactor, kind)
}

export const getWorkspaceEndpoint = (
  info: Map<string, EndpointInfo[]>,
  workspace: WorkspaceUuid,
  region: string | undefined
): EndpointInfo => {
  const hash = hashWorkspace(workspace)
  const byRegion = info.get(region ?? '') ?? []
  return byRegion[Math.abs(hash % byRegion.length)]
}

export const getCollaboratorEndpoint = (
  workspace: WorkspaceUuid,
  region: string | undefined,
  kind: EndpointKind
): string => {
  const config = getRegionConfig()
  const resolved = resolveEndpoints(config, workspace, region)
  return resolveUrl(resolved.collaborator, kind)
}

export const getWorkspaceCollaboratorEndpoint = (
  workspace: WorkspaceUuid,
  region: string | undefined
): EndpointInfo => {
  const config = getRegionConfig()
  const resolved = resolveEndpoints(config, workspace, region)
  return toEndpointInfo(resolved.collaborator, resolved.effectiveRegion)
}

export function getAllTransactors (kind: EndpointKind): string[] {
  const config = getRegionConfig()
  const result: string[] = []
  for (const endpoints of Object.values(config.regions)) {
    for (const t of endpoints.transactors) {
      result.push(resolveUrl(t, kind))
    }
  }
  if (result.length === 0) {
    throw new Error('Please provide transactor endpoint url')
  }
  return result
}

export function hashWithSalt (password: string, salt: Buffer): Buffer {
  // remove "as any" when types in node will be fixed
  return pbkdf2Sync(password, salt, 1000, 32, 'sha256')
}

export function verifyPassword (password: string, hash?: Buffer | null, salt?: Buffer | null): boolean {
  if (hash == null || salt == null) {
    return false
  }

  // remove "as any" when types in node will be fixed
  return Buffer.compare(hash, hashWithSalt(password, salt)) === 0
}

// 0 or negative value means no limit
const maxFailedLoginAttempts =
  process.env.MAX_FAILED_LOGIN_ATTEMPTS != null ? parseInt(process.env.MAX_FAILED_LOGIN_ATTEMPTS) : 5

/**
 * Check if an account is locked due to too many failed login attempts.
 * An account is locked if failedLoginAttempts >= maxFailedLoginAttempts.
 * @param account The account to check
 * @returns true if account is locked, false otherwise
 */
/** Env-configured integer. A blank or non-numeric value falls back rather than yielding NaN, which
 * would silently disable whatever limit it feeds. */
export function parseEnvInt (value: string | undefined, defaultVal: number): number {
  const parsed = value !== undefined ? parseInt(value.trim(), 10) : NaN
  return Number.isFinite(parsed) ? parsed : defaultVal
}

export function isAccountPasswordLocked (account: Account): boolean {
  if (maxFailedLoginAttempts <= 0) {
    return false
  }

  const failedAttempts = account.failedLoginAttempts ?? 0

  return failedAttempts >= maxFailedLoginAttempts
}

/** Scheduled for deletion or archived: the data can still be taken out, but not changed. */
export function isReadOnlyWorkspace (status: { mode: WorkspaceMode, deleteOn?: number }): boolean {
  return (status.deleteOn != null && isActiveMode(status.mode)) || isArchivingMode(status.mode)
}

/** Blocked by an admin: every path that hands out a token must refuse. */
export function ensureNotBlocked (account: Pick<Account, 'blockedOn'> | null): void {
  if (account?.blockedOn != null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.AccountBlocked, {}))
  }
}

/**
 * Record a failed login attempt for an account.
 * Increments the failed attempts counter.
 * @param db Database instance
 * @param accountUuid Account UUID
 */
export async function recordFailedLoginAttempt (db: AccountDB, accountUuid: AccountUuid): Promise<void> {
  const account = await db.account.findOne({ uuid: accountUuid })
  if (account == null) {
    return
  }

  const currentAttempts = account.failedLoginAttempts ?? 0
  const newAttempts = currentAttempts + 1

  await db.account.update(
    { uuid: accountUuid },
    {
      failedLoginAttempts: newAttempts
    }
  )
}

/**
 * Reset failed login attempts for an account.
 * Called when:
 * - User successfully logs in with password
 * - User successfully authenticates via OTP or other alternative method
 * @param db Database instance
 * @param accountUuid Account UUID
 */
export async function resetFailedLoginAttempts (db: AccountDB, accountUuid: AccountUuid): Promise<void> {
  await db.account.update(
    { uuid: accountUuid },
    {
      failedLoginAttempts: 0
    }
  )
}

/** A confirmed sign in ends the streak of wrong code guesses on every email of the account. */
export async function resetLoginOtpMisses (db: AccountDB, personUuid: PersonUuid): Promise<void> {
  await db.resetEmailOtpMisses(personUuid)
  const emails = await db.socialId.find({ personUuid, type: SocialIdType.EMAIL })
  await db.socialId.update({ personUuid, loginOtpMisses: { $gt: 0 } }, { loginOtpMisses: 0, loginOtpMissedOn: 0 })
  // Any sign in ends the lock: the link mailed about it must not outlive it.
  if (emails.length > 0) {
    await db.otp.deleteMany({ socialId: { $in: emails.map((email) => email._id) }, purpose: 'login-link' })
  }
}

export function cleanEmail (email: string): string {
  return email.toLowerCase().trim()
}

export function normalizeValue (value: string): string {
  return value.toLowerCase().trim()
}

// "+7-913-787-80-00" and "+79137878000" must not be two different phones in CRM and 54-FZ receipts.
export function normalizePhone (phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits === '' ? '' : `+${digits}`
}

/**
 * Refuses a value longer than the limit the login form accepts, so an API caller cannot store what
 * the UI could never send. `BadRequest` and not silence: cutting a name on the server would save a
 * different value than the one the caller sees in its own response.
 */
export function checkFieldLength (ctx: MeasureContext, field: string, value: string, max: number): void {
  if (value.length > max) {
    ctx.warn('Field is too long', { field, max, length: value.length })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, { field, max }))
  }
}

export function isEmail (email: string): boolean {
  return (
    !email.startsWith('"') &&
    validateEmail(email, { allow_utf8_local_part: false, allow_ip_domain: email.endsWith(']') })
  )
}

export function checkEmailFormat (email: string): void {
  if (!isEmail(email)) {
    throw new PlatformError(
      new Status(Severity.ERROR, platform.status.BadRequest, { field: 'email', reason: 'format' })
    )
  }
}

export function isShallowEqual (obj1: Record<string, any>, obj2: Record<string, any>): boolean {
  const keys1 = Object.keys(obj1)
  const keys2 = Object.keys(obj2)

  return keys1.length === keys2.length && keys1.every((k) => obj1[k] === obj2[k])
}

export async function setPassword (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  accountUuid: AccountUuid,
  password: string
): Promise<void> {
  if (password == null || password === '') {
    return
  }

  const salt = randomBytes(32)
  await db.setPassword(accountUuid, hashWithSalt(password, salt), salt)

  // Record password change event
  try {
    await db.accountEvent.insertOne({
      accountUuid,
      eventType: AccountEventType.PASSWORD_CHANGED,
      time: Date.now()
    })
  } catch (err) {
    ctx.warn('Failed to record password change event', { accountUuid, err })
  }
}

export async function getLastPasswordChangeEvent (
  db: AccountDB,
  accountUuid: AccountUuid
): Promise<AccountEvent | null> {
  const result = await db.accountEvent.find(
    { accountUuid, eventType: AccountEventType.PASSWORD_CHANGED },
    { time: 'descending' },
    1
  )
  return result[0] ?? null
}

export async function getAccountCreatedEvent (db: AccountDB, accountUuid: AccountUuid): Promise<AccountEvent | null> {
  const result = await db.accountEvent.find(
    { accountUuid, eventType: AccountEventType.ACCOUNT_CREATED },
    { time: 'descending' },
    1
  )
  return result[0] ?? null
}

export async function isPasswordChangedSince (db: AccountDB, accountUuid: AccountUuid, since: number): Promise<boolean> {
  const lastEvent =
    (await getLastPasswordChangeEvent(db, accountUuid)) ?? (await getAccountCreatedEvent(db, accountUuid))
  return lastEvent != null && lastEvent.time >= since
}

export async function generateUniqueOtp (db: AccountDB): Promise<string> {
  let exists = true
  let code = ''

  do {
    code = otpGenerator.generate(6, {
      upperCaseAlphabets: false,
      lowerCaseAlphabets: false,
      specialChars: false
    })

    exists = (await db.otp.findOne({ code })) != null
  } while (exists)

  return code
}

export function getOtpRetryDelayMs (): number {
  return (getMetadata(accountPlugin.metadata.OtpRetryDelaySec) ?? 60) * 1000
}

export function getSignUpLinkTtlMs (): number {
  return (getMetadata(accountPlugin.metadata.SignUpLinkTimeToLiveSec) ?? 7 * 24 * 60 * 60) * 1000
}

/** Which letter carries the code: sign-in, password reset, admin action, or account and workspace operations. */
export type OtpKind = 'login' | 'admin' | 'operation' | 'password'

export { OTP_MAX_ATTEMPTS, OTP_MISS_WAIT_MS, OTP_MISS_DECAY_MS } from './types'

type Issued = { info: OtpInfo } | { ts: number }

// The wait before the next code, or undefined when one may be issued. Throws while wrong guesses hold the wait.
function getOtpWait (
  purpose: OtpPurpose,
  socialId: Pick<SocialId, 'loginOtpMisses' | 'loginOtpMissedOn' | 'passwordOtpMisses' | 'passwordOtpMissedOn'>,
  otpData: Pick<OTP, 'createdOn' | 'expiresOn' | 'attempts'> | undefined,
  ts: number,
  retryDelayMs: number
): OtpInfo | undefined {
  // Wrong guesses at login codes are counted on the social id: the code row expires and is replaced
  // long before the wait is over. Every miss past the cap starts the wait anew.
  const missRetry =
    purpose === 'login' && (socialId.loginOtpMisses ?? 0) >= OTP_MAX_ATTEMPTS
      ? (socialId.loginOtpMissedOn ?? 0) + OTP_MISS_WAIT_MS
      : 0
  const rowRetryOn = otpData !== undefined && otpData.expiresOn > ts ? otpData.createdOn + retryDelayMs : 0
  const passwordRetry =
    purpose === 'password' && (socialId.passwordOtpMisses ?? 0) >= OTP_MAX_ATTEMPTS
      ? (socialId.passwordOtpMissedOn ?? 0) + OTP_MISS_WAIT_MS
      : 0
  const retryOn = Math.max(rowRetryOn, missRetry, passwordRetry)
  if (retryOn <= ts) {
    return undefined
  }
  // With wrong guesses holding the wait and no code left to type, "sent" leads the form nowhere.
  const typeable = otpData !== undefined && otpData.expiresOn > ts && otpData.attempts < OTP_MAX_ATTEMPTS
  if (passwordRetry > ts || (missRetry > ts && !typeable)) {
    const minutes = Math.ceil((retryOn - ts) / 60000)
    throw new PlatformError(new Status(Severity.ERROR, platform.status.TooManyOtpAttempts, { retryOn, minutes }))
  }
  return { sent: true, retryOn }
}

// Rate-limit recovery letters for an address without an account.
// Kept in this pod only: a restart, another replica or eviction forgets them.
interface NoAccountState {
  otp?: Pick<OTP, 'createdOn' | 'expiresOn' | 'attempts'>
}
const NO_ACCOUNT_MAX_ENTRIES = 10000
const noAccounts = new Map<string, NoAccountState>()

// The state of the key, moved to the end of the eviction order.
function touchNoAccount (key: string): NoAccountState {
  const state = noAccounts.get(key) ?? {}
  noAccounts.delete(key)
  if (noAccounts.size >= NO_ACCOUNT_MAX_ENTRIES) {
    noAccounts.delete(noAccounts.keys().next().value as string)
  }
  noAccounts.set(key, state)
  return state
}

/**
 * Answers for an address without an account with a rate-limited sign-up email.
 */
export async function sendNoAccountEmail (
  ctx: MeasureContext,
  branding: Branding | null,
  email: string
): Promise<OtpInfo> {
  // The address goes to the mail "to": a list of addresses would mail every one of them.
  checkEmailFormat(email)

  const ts = Date.now()
  const retryDelayMs = getOtpRetryDelayMs()
  const state = touchNoAccount(email)
  const waiting = getOtpWait('login', {}, state.otp, ts, retryDelayMs)
  if (waiting !== undefined) {
    return waiting
  }

  const previous = state.otp
  const ttlMs = (getMetadata(accountPlugin.metadata.OtpTimeToLiveSec) ?? 60) * 1000
  state.otp = { createdOn: ts, expiresOn: ts + ttlMs, attempts: 0 }

  const lang = branding?.defaultLanguage
  const app = branding?.title ?? getMetadata(accountPlugin.metadata.ProductName)
  const params = { app, link: concatLink(getFrontUrl(branding), '/login/signup') }
  const text = await translate(accountPlugin.string.NoAccountText, params, lang)
  const html = await translate(accountPlugin.string.NoAccountHTML, params, lang)
  const subject = await translate(accountPlugin.string.NoAccountSubject, params, lang)

  try {
    await getMetadata(accountPlugin.metadata.MailQueue)?.send(
      ctx,
      '' as WorkspaceUuid,
      [{ type: 'email', data: { text, html, subject, to: email } }],
      email
    )
  } catch (err) {
    // Nothing was mailed: let the next request try again.
    state.otp = previous
    throw err
  }
  return { sent: true, retryOn: ts + retryDelayMs }
}

const hashLinkToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/**
 * When the wrong guess just made started a lock of the code sign in, mails the owner a one-time
 * link that signs in without a code. `before` is the social id as it was before the guess.
 * Never throws: the guess is answered the same whether the letter went out.
 */
export async function notifyLoginLock (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  before: SocialId
): Promise<void> {
  try {
    const after = await db.socialId.findOne({ _id: before._id })
    if (after?.type !== SocialIdType.EMAIL) return
    const countedMiss =
      (after.loginOtpMisses ?? 0) !== (before.loginOtpMisses ?? 0) ||
      (after.loginOtpMissedOn ?? 0) !== (before.loginOtpMissedOn ?? 0)
    const wasLocked =
      (before.loginOtpMisses ?? 0) >= OTP_MAX_ATTEMPTS &&
      (before.loginOtpMissedOn ?? 0) + OTP_MISS_WAIT_MS > (after.loginOtpMissedOn ?? 0)
    if (!countedMiss || wasLocked || (after.loginOtpMisses ?? 0) < OTP_MAX_ATTEMPTS) return
    if ((await db.account.findOne({ uuid: after.personUuid as AccountUuid })) == null) return

    const ts = Date.now()
    const token = randomBytes(32).toString('hex')
    // A live link means this lock was already mailed (parallel guesses start it together).
    const issued = await db.withOtpIssue<boolean>(after._id, 'login-link', async (issue) => {
      if (issue.newest !== undefined && issue.newest.expiresOn > ts) return false
      await issue.replace({
        socialId: after._id,
        purpose: 'login-link',
        code: hashLinkToken(token),
        expiresOn: ts + OTP_MISS_WAIT_MS,
        createdOn: ts
      })
      return true
    })
    if (!issued) return

    const lang = branding?.defaultLanguage
    const app = branding?.title ?? getMetadata(accountPlugin.metadata.ProductName)
    const params = { app, link: concatLink(getFrontUrl(branding), `/login/loginLink#token=${token}`) }
    const text = await translate(accountPlugin.string.LoginLockText, params, lang)
    const html = await translate(accountPlugin.string.LoginLockHTML, params, lang)
    const subject = await translate(accountPlugin.string.LoginLockSubject, params, lang)
    try {
      await getMetadata(accountPlugin.metadata.MailQueue)?.send(
        ctx,
        '' as WorkspaceUuid,
        [{ type: 'email', data: { text, html, subject, to: after.value } }],
        after.value
      )
    } catch (err) {
      // Nothing was mailed: drop the link so that the next lock can try again.
      await db.otp.deleteMany({ socialId: after._id, purpose: 'login-link' })
      throw err
    }
  } catch (err: any) {
    ctx.error('Failed to send the login lock letter', { err })
  }
}

/** Consumes a link token; undefined when it is unknown, used, expired or replaced. */
export async function consumeLoginLink (db: AccountDB, token: string): Promise<SocialId | undefined> {
  const code = hashLinkToken(token)
  const row = await db.otp.findOne({ purpose: 'login-link', code })
  if (row == null || row.expiresOn <= Date.now()) return undefined
  if (!(await db.consumeOtp(row.socialId, 'login-link', code))) return undefined
  return (await db.socialId.findOne({ _id: row.socialId })) ?? undefined
}

export async function sendOtp (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  socialId: SocialId,
  ttlSec?: number,
  kind: Exclude<OtpKind, 'login'> = 'operation'
): Promise<OtpInfo> {
  const purpose = kind === 'password' ? 'password' : 'operation'
  const retryDelayMs = getOtpRetryDelayMs()
  const ttlMs = (ttlSec ?? getMetadata(accountPlugin.metadata.OtpTimeToLiveSec) ?? 60) * 1000

  // A request inside the wait must not pay for the code lookup and the lock; the check under the lock stays.
  const [newest] = await db.otp.find({ socialId: socialId._id, purpose }, { createdOn: 'descending' }, 1)
  const waiting = getOtpWait(purpose, socialId, newest, Date.now(), retryDelayMs)
  if (waiting !== undefined) {
    return waiting
  }

  // Before the lock: it queries through the pool, whose connections the waiting transactions hold.
  const code = await generateUniqueOtp(db)

  // The wait is checked and the code written under the lock of the social id: requests passing the
  // check together would each write a fresh code with its own attempts.
  const issued = await db.withOtpIssue<Issued>(socialId._id, purpose, async (issue) => {
    const ts = Date.now()
    const inLock = getOtpWait(purpose, issue.socialId, issue.newest, ts, retryDelayMs)
    if (inLock !== undefined) {
      return { info: inLock }
    }

    if (socialId.type !== SocialIdType.EMAIL) {
      throw new Error('Unsupported OTP social id type')
    }

    // isOtpValid checks only the newest code, in case several rows exist.
    await issue.replace({ socialId: socialId._id, purpose, code, expiresOn: ts + ttlMs, createdOn: ts })

    return { ts }
  })
  if ('info' in issued) {
    return issued.info
  }

  try {
    await sendOtpEmail(ctx, branding, code, socialId.value, kind)
  } catch (err) {
    // Nothing was mailed: take the code back so that the user can ask again now, not after the delay.
    await db.otp.deleteMany({ socialId: socialId._id, purpose, code })
    throw err
  }

  return { sent: true, retryOn: issued.ts + retryDelayMs }
}

export async function sendOtpEmail (
  ctx: MeasureContext,
  branding: Branding | null,
  otp: string,
  email: string,
  kind: OtpKind = 'login'
): Promise<void> {
  const notificationProducer = getMetadata(accountPlugin.metadata.MailQueue)

  const lang = branding?.defaultLanguage

  const app = branding?.title ?? getMetadata(accountPlugin.metadata.ProductName)

  // Admin and self-service codes name what is being confirmed; the admin one points at the admin panel.
  let textKey = accountPlugin.string.OtpText
  let htmlKey = accountPlugin.string.OtpHTML
  let subjectKey = accountPlugin.string.OtpSubject
  if (kind === 'admin') {
    textKey = accountPlugin.string.AdminOtpText
    htmlKey = accountPlugin.string.AdminOtpHTML
    subjectKey = accountPlugin.string.AdminOtpSubject
  } else if (kind === 'password') {
    textKey = accountPlugin.string.PasswordOtpText
    htmlKey = accountPlugin.string.PasswordOtpHTML
    subjectKey = accountPlugin.string.PasswordOtpSubject
  } else if (kind === 'operation') {
    textKey = accountPlugin.string.OperationOtpText
    htmlKey = accountPlugin.string.OperationOtpHTML
    subjectKey = accountPlugin.string.OperationOtpSubject
  }

  const params = { code: otp, app }
  const text = await translate(textKey, params, lang)
  const html = await translate(htmlKey, params, lang)
  const subject = await translate(subjectKey, params, lang)

  const to = email

  if (notificationProducer == null) {
    // Nothing will be delivered, and the "queued" line below would claim otherwise.
    ctx.warn('No mail queue configured, the OTP email is not sent', { to })
    return
  }

  ctx.info('Sending OTP email to mail queue', { to })
  await notificationProducer.send(
    ctx,
    '' as WorkspaceUuid,
    [
      {
        type: 'email',
        data: {
          text,
          html,
          subject,
          to
        }
      }
    ],
    to
  )
  ctx.info('OTP email queued to mail service', { to })
}

/**
 * Counts one guess against the newest live code of the social id and purpose (equal createdOn:
 * the greater code), so a guess has one code to hit. A code that has used up its attempts
 * refuses everything but stays until it expires, so the retry delay of sendOtp keeps
 * applying. A match is not consumed here: the caller deletes it.
 */
export async function isOtpValid (db: AccountDB, socialId: PersonId, code: string): Promise<boolean> {
  const live = await db.bumpOtpAttempts(socialId)
  const newest: OTP | undefined = live.sort((a, b) =>
    a.createdOn !== b.createdOn ? b.createdOn - a.createdOn : a.code < b.code ? 1 : -1
  )[0]

  return newest?.code === code && newest.attempts <= OTP_MAX_ATTEMPTS
}

// ===== Admin-operation OTP (destructive admin actions) =====

/**
 * Append an authentication or account security event with the caller address. Never throws: a failed
 * log must not roll back a sign in or an operation that already happened.
 */
export async function recordAccountAccess (
  ctx: MeasureContext,
  db: AccountDB,
  account: AccountUuid,
  meta?: Meta,
  operation?: string,
  createdOn?: number
): Promise<void> {
  if (meta?.clientIp === undefined || meta.clientIp === '') return
  try {
    await db.recordAccountAccess({
      accountUuid: account,
      ip: meta.clientIp,
      userAgent: meta.userAgent,
      operation: operation ?? meta.method ?? 'unknown',
      createdOn: createdOn ?? Date.now()
    })
  } catch (err) {
    ctx.warn('Failed to record account access', { account, err })
  }
}

// OTP for destructive admin ops is emailed to the admin; login TTL (60s) is too short, use 5 min.
/**
 * Append an entry to the admin audit trail. Never throws: a failed log must not roll back
 * an operation that already happened.
 */
export async function logAdminAction (
  ctx: MeasureContext,
  db: AccountDB,
  token: string,
  action: string,
  target?: string,
  targetLabel?: string,
  data?: Record<string, any>
): Promise<void> {
  try {
    const { account, extra } = decodeAdminToken(token)
    const emails =
      extra?.adminSession === 'true' ? [] : await db.socialId.find({ personUuid: account, type: SocialIdType.EMAIL })
    await db.adminAction.insertOne({
      actor: account,
      actorEmail:
        extra?.adminSession === 'true'
          ? extra.adminEmail
          : emails.sort((a, b) => (a.createdOn ?? 0) - (b.createdOn ?? 0))[0]?.value,
      action,
      target,
      targetLabel,
      data,
      createdOn: Date.now()
    })
  } catch (err) {
    ctx.warn('Failed to record admin action', { action, target, err })
  }
}

export const ADMIN_OTP_TTL_SEC = 300

// Dev/testing bypass: when ADMIN_OTP_DEV_CODE is set, admin OTP is not emailed and this
// fixed code is accepted. NEVER set in production.
export function getAdminOtpDevCode (): string | undefined {
  const code = getMetadata(accountPlugin.metadata.AdminOtpDevCode)
  return code != null && code !== '' ? code : undefined
}

export async function getCallerEmailSocialId (
  ctx: MeasureContext,
  db: AccountDB,
  token: string,
  admin = false
): Promise<SocialId> {
  const { account } = admin ? decodeAdminToken(token) : decodeTokenVerbose(ctx, token)
  // Deterministic: pick the earliest verified email so OTP always goes to a trusted address.
  const emails = (
    await db.socialId.find({ personUuid: account, type: SocialIdType.EMAIL, verifiedOn: { $gt: 0 } })
  ).sort((a, b) => (a.createdOn ?? 0) - (b.createdOn ?? 0))
  const sid = emails[0]
  if (sid == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
  }
  return sid
}

/**
 * Sends a code to the caller's own verified email. The admin panel and the self-service actions
 * (leave, delete) share it; only the admin ones belong in the audit trail.
 */
export async function sendOperationOtp (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string,
  kind: Exclude<OtpKind, 'login'> = 'operation'
): Promise<OtpInfo> {
  const decoded = kind === 'admin' ? decodeAdminToken(token) : decodeTokenVerbose(ctx, token)
  const audit = isHumanAdmin(decoded)
  if (getAdminOtpDevCode() !== undefined) {
    if (audit) {
      await logAdminAction(ctx, db, token, 'otp_issued')
    }
    return { sent: true, retryOn: Date.now() }
  }
  const sid = await getCallerEmailSocialId(ctx, db, token, kind === 'admin')
  const newestQuery = { socialId: sid._id, purpose: 'operation' as const }
  const before = (await db.otp.find(newestQuery, { createdOn: 'descending' }, 1))[0]?.createdOn
  const info = await sendOtp(ctx, db, branding, sid, ADMIN_OTP_TTL_SEC, kind)
  const after = (await db.otp.find(newestQuery, { createdOn: 'descending' }, 1))[0]?.createdOn
  // Only a really new code restarts the attempt budget; a throttled re-request returns the old one.
  if (audit && after !== before) {
    await logAdminAction(ctx, db, token, 'otp_issued')
  }
  return info
}

export async function verifyOperationOtp (
  ctx: MeasureContext,
  db: AccountDB,
  token: string,
  otpCode: string,
  admin = false
): Promise<void> {
  if (otpCode == null || otpCode === '') {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
  }
  const devCode = getAdminOtpDevCode()
  if (devCode !== undefined) {
    if (otpCode !== devCode) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
    }
    return
  }
  const sid = await getCallerEmailSocialId(ctx, db, token, admin)
  // Atomic consume: only the caller that deletes the row succeeds. Prevents one code
  // confirming two concurrent ops. Wrong guesses are counted and capped by isOtpValid.
  const ok = (await isOtpValid(db, sid._id, otpCode)) && (await db.consumeOtp(sid._id, 'operation', otpCode))
  if (!ok) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
  }
}

/**
 * Creates an account and a Huly social id for the specified person.
 * Returns the _id of the newly created Huly social id.
 */
export async function createAccount (
  db: AccountDB,
  personUuid: PersonUuid,
  confirmed = false,
  automatic = false,
  createdOn = Date.now(),
  consentAccepted = false,
  onboarding?: OnboardingState,
  technical = false
): Promise<PersonId> {
  // Create Huly social id and account
  const socialId = await db.socialId.insertOne({
    type: SocialIdType.HULY,
    value: personUuid,
    personUuid,
    ...(confirmed ? { verifiedOn: Date.now() } : {})
  })
  await db.insertLicensedAccount(
    {
      uuid: personUuid as AccountUuid,
      automatic,
      ...(consentAccepted ? { consentAcceptedOn: createdOn } : {}),
      ...(onboarding !== undefined ? { onboarding } : {})
    },
    technical || personUuid === readOnlyGuestAccountUuid
  )
  await db.accountEvent.insertOne({
    accountUuid: personUuid as AccountUuid,
    eventType: AccountEventType.ACCOUNT_CREATED,
    time: createdOn
  })

  // Create user profile with default values (private by default)
  await db.userProfile.insertOne({
    personUuid,
    isPublic: false
  })

  return socialId
}

export async function signUpByEmail (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  email: string,
  password: string | null,
  firstName: string,
  lastName: string,
  confirmed = false,
  automatic = false,
  consentAccepted = false,
  blocked = false
): Promise<{ account: AccountUuid, socialId: PersonId }> {
  const salt = password != null && password !== '' ? randomBytes(32) : undefined
  return await db.createEmailAccount({
    email: cleanEmail(email),
    firstName,
    lastName,
    confirmed,
    automatic,
    consentAccepted,
    blocked,
    ...(salt !== undefined && password !== null ? { password: { hash: hashWithSalt(password, salt), salt } } : {})
  })
}

export async function signUpByGrant (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  accountUuid: AccountUuid,
  grant: PermissionsGrant,
  info?: LoginInfoRequestData
): Promise<{ account: AccountUuid, socialId: PersonId }> {
  const firstName = grant.firstName ?? info?.firstName
  const lastName = grant.lastName ?? info?.lastName

  if (firstName == null || firstName === '') {
    ctx.error('First name is required for grant sign up', { grant, info })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
  }

  const existingAccount = await db.account.findOne({ uuid: accountUuid })

  if (existingAccount != null) {
    ctx.error('An account with the provided uuid already exists', { accountUuid })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.AccountAlreadyExists, {}))
  }

  if (isLicenseExpired()) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, { reason: 'license-expired' }))
  }

  const existingPerson = await db.person.findOne({ uuid: accountUuid })

  if (existingPerson == null) {
    await db.person.insertOne({ uuid: accountUuid, firstName, lastName: lastName ?? '' })
  }

  // If there's no account there should be no Huly social id for the person, so we can safely
  // proceed to account creation.

  const socialId = await createAccount(db, accountUuid, true, true)

  return { account: accountUuid, socialId }
}

export async function isLicenseReadonly (db: AccountDB, account: AccountUuid): Promise<boolean> {
  const maxUsers = getMetadata(accountPlugin.metadata.LicenseMaxUsers) ?? 0
  if (!isPaymentDisabled() || maxUsers <= 0) return false
  const access = await db.getLicenseAccess([account], maxUsers)
  return access.get(account) === 'readonly'
}

export async function selectWorkspace (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string | undefined,
  params: {
    workspaceUrl: string
    kind: 'external' | 'internal' | 'byregion'
    externalRegions?: string[]
  },
  meta?: Meta
): Promise<WorkspaceLoginInfo> {
  const { workspaceUrl, kind, externalRegions = [] } = params

  let workspace: Workspace | null = null
  if (workspaceUrl !== '') {
    workspace = await getWorkspaceByUrl(db, workspaceUrl)
  }

  let accountUuid: AccountUuid
  let extra: Record<string, any> | undefined
  let grant: PermissionsGrant | undefined
  let sub: AccountUuid | undefined
  let exp: number | undefined
  let nbf: number | undefined
  try {
    const decodedToken = decodeTokenVerbose(ctx, token ?? '')
    accountUuid = decodedToken.account
    workspace ??= await getWorkspaceById(db, decodedToken.workspace)
    extra = decodedToken.extra
    // The status-derived readonly is recomputed below; carried over, it outlives a cancelled deletion.
    if (extra?.workspaceReadonly === 'true') {
      extra = { ...extra }
      delete extra.readonly
      delete extra.workspaceReadonly
    }
    grant = decodedToken.grant
    sub = decodedToken.sub
    exp = decodedToken.exp
    nbf = decodedToken.nbf
  } catch (e) {
    if (workspace?.allowReadOnlyGuest === true) {
      accountUuid = readOnlyGuestAccountUuid
    } else {
      throw e
    }
  }

  if (workspace == null) {
    ctx.error('Workspace not found in selectWorkspace', { workspaceUrl, kind, accountUuid, extra })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUrl }))
  }

  const getKind = (region: string | undefined): EndpointKind => {
    switch (kind) {
      case 'external':
        return EndpointKind.External
      case 'internal':
        return EndpointKind.Internal
      case 'byregion':
        return externalRegions.includes(region ?? '') ? EndpointKind.External : EndpointKind.Internal
      default:
        return meta?.clientNetworkPosition === 'internal' ? EndpointKind.Internal : EndpointKind.External
    }
  }

  if (isGuest(accountUuid, extra)) {
    const workspace = await getWorkspaceByUrl(db, workspaceUrl)
    if (workspace == null) {
      ctx.error('Workspace not found in selectWorkspace', { workspaceUrl, kind, accountUuid, extra })
      throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUrl }))
    }

    // Guest mode select workspace
    return {
      account: accountUuid,
      endpoint: getEndpoint(workspace.uuid, workspace.region, getKind(workspace.region)),
      collaboratorEndpoint: getCollaboratorEndpoint(workspace.uuid, workspace.region, getKind(workspace.region)),
      token,
      workspace: workspace.uuid,
      workspaceUrl: workspace.url,
      workspaceDataId: workspace.dataId,
      role: AccountRole.DocGuest,
      disabledFeaturesOverride: workspace.disabledFeaturesOverride
    }
  }

  if (accountUuid === systemAccountUuid) {
    return {
      account: accountUuid,
      token: generateToken(accountUuid, workspace.uuid, extra, undefined, {
        grant,
        sub,
        exp,
        nbf
      }),
      endpoint: getEndpoint(workspace.uuid, workspace.region, getKind(workspace.region)),
      collaboratorEndpoint: getCollaboratorEndpoint(workspace.uuid, workspace.region, getKind(workspace.region)),
      workspace: workspace.uuid,
      workspaceUrl: workspace.url,
      role: AccountRole.Admin,
      disabledFeaturesOverride: workspace.disabledFeaturesOverride
    }
  }

  // No admin escalation here: a global admin who is not a member cannot open the workspace.
  // The audited path is adminImpersonate, which opens a read-only session as a real member.
  let role = await db.getWorkspaceRole(accountUuid, workspace.uuid)
  let account = await db.account.findOne({ uuid: accountUuid })

  if ((role == null || account == null) && workspace.allowReadOnlyGuest) {
    accountUuid = readOnlyGuestAccountUuid
    role = await db.getWorkspaceRole(accountUuid, workspace.uuid)
    account = await db.account.findOne({ uuid: accountUuid })
  }

  if (role == null) {
    ctx.error('Not a member of the workspace being selected', { workspaceUrl, accountUuid })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  if (accountUuid !== systemAccountUuid && account == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, {}))
  }

  if (accountUuid !== systemAccountUuid && meta !== undefined) {
    void setTimezone(ctx, db, accountUuid, account, meta)
  }

  if (role === AccountRole.ReadOnlyGuest) {
    extra ??= {}
    extra.readonly = 'true'
  }

  const wsStatus = await db.workspaceStatus.findOne({ workspaceUuid: workspace.uuid })

  if (wsStatus != null) {
    if (wsStatus.isDisabled && isActiveMode(wsStatus.mode)) {
      ctx.error('Selecting a disabled workspace', { workspaceUrl, accountUuid })

      throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUrl }))
    }

    // Scheduled for deletion or archived: open for taking the data out, closed for writing.
    if (isReadOnlyWorkspace(wsStatus) && extra?.readonly !== 'true') {
      extra = { ...extra, readonly: 'true', workspaceReadonly: 'true' }
    }
  }

  ensureNotBlocked(await db.account.findOne({ uuid: accountUuid }))

  const person = await db.person.findOne({ uuid: accountUuid })
  if (person == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InternalServerError, {}))
  }

  return {
    account: accountUuid,
    token: generateToken(accountUuid, workspace.uuid, extra, undefined, {
      grant,
      sub,
      exp,
      nbf
    }),
    endpoint: getEndpoint(workspace.uuid, workspace.region, getKind(workspace.region)),
    collaboratorEndpoint: getCollaboratorEndpoint(workspace.uuid, workspace.region, getKind(workspace.region)),
    workspace: workspace.uuid,
    workspaceUrl: workspace.url,
    workspaceDataId: workspace.dataId,
    allowGuestSignUp: workspace.allowReadOnlyGuest && workspace.allowGuestSignUp,
    role,
    disabledFeaturesOverride: workspace.disabledFeaturesOverride,
    passwordAging: await resolvePasswordAging(db, workspace, accountUuid, extra)
  }
}

export async function isAllowReadOnlyGuests (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string
): Promise<{ allowed: boolean }> {
  return { allowed: getMetadata(accountPlugin.metadata.AllowReadonlyGuests) ?? false }
}

export async function updateAllowReadOnlyGuests (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string,
  params: {
    readOnlyGuestsAllowed: boolean
  }
): Promise<{ guestPerson: Person, guestSocialIds: SocialId[] } | undefined> {
  if (getMetadata(accountPlugin.metadata.AllowReadonlyGuests) === false) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }
  const { readOnlyGuestsAllowed } = params
  const { account, workspace } = decodeTokenVerbose(ctx, token)

  if (workspace === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }

  const accRole = account === systemAccountUuid ? AccountRole.Owner : await db.getWorkspaceRole(account, workspace)
  if (accRole == null || getRolePower(accRole) < getRolePower(AccountRole.Owner)) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  await db.updateAllowReadOnlyGuests(workspace, readOnlyGuestsAllowed)
  if (!readOnlyGuestsAllowed) {
    await db.unassignWorkspace(readOnlyGuestAccountUuid, workspace)
    return undefined
  }

  let guestPerson = await db.person.findOne({ uuid: readOnlyGuestAccountUuid })
  if (guestPerson == null) {
    await db.person.insertOne({
      uuid: readOnlyGuestAccountUuid,
      firstName: 'Anonymous',
      lastName: 'Guest'
    })
    await createAccount(db, readOnlyGuestAccountUuid, true)
    guestPerson = await db.person.findOne({ uuid: readOnlyGuestAccountUuid })
  }
  const roleInWorkspace = await db.getWorkspaceRole(readOnlyGuestAccountUuid, workspace)
  if (roleInWorkspace == null) {
    await db.assignWorkspace(readOnlyGuestAccountUuid, workspace, AccountRole.ReadOnlyGuest)
  }

  const guestAccount = await db.account.findOne({ uuid: readOnlyGuestAccountUuid })
  if (guestPerson === null || guestAccount == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InternalServerError, {}))
  }
  const guestSocialIds = await db.socialId.find({
    personUuid: readOnlyGuestAccountUuid,
    verifiedOn: { $gt: 0 }
  })

  return { guestPerson, guestSocialIds: guestSocialIds.filter((si) => si.isDeleted !== true) }
}

export async function updatePasswordAgingRule (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string,
  params: {
    days?: number
  }
): Promise<void> {
  const { days } = params
  const { account, workspace } = decodeTokenVerbose(ctx, token)

  if (workspace === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }

  const accRole = account === systemAccountUuid ? AccountRole.Owner : await db.getWorkspaceRole(account, workspace)
  if (accRole == null || getRolePower(accRole) < getRolePower(AccountRole.Maintainer)) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }
  await db.updatePasswordAgingRule(workspace, days ?? null)
}

// Days past the workspace rule during which the user is still let in, with a reminder on the client.
const PASSWORD_AGING_GRACE_DAYS = 2

export async function resolvePasswordAging (
  db: AccountDB,
  workspace: Workspace,
  account: AccountUuid,
  extra: Record<string, any> | undefined
): Promise<PasswordAgingStatus> {
  if (extra?.authMethod !== 'password') {
    return 'ok'
  }
  // Postgres may return the INT8 rule as a string.
  const days = Number(workspace.passwordAgingRule ?? 0)
  if (!Number.isFinite(days) || days <= 0) {
    return 'ok'
  }

  const day = 24 * 60 * 60 * 1000
  const now = Date.now()
  if (await isPasswordChangedSince(db, account, now - days * day)) {
    return 'ok'
  }
  if (await isPasswordChangedSince(db, account, now - (days + PASSWORD_AGING_GRACE_DAYS) * day)) {
    return 'warn'
  }
  return 'expired'
}

export async function checkPasswordAging (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string
): Promise<PasswordAgingStatus> {
  const { account, workspace, extra } = decodeTokenVerbose(ctx, token)

  if (extra?.authMethod !== 'password') {
    return 'ok'
  }

  if (workspace === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }
  const ws = await getWorkspaceById(db, workspace)
  if (ws == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }

  return await resolvePasswordAging(db, ws, account, extra)
}

export async function updateAllowGuestSignUp (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string,
  params: {
    guestSignUpAllowed: boolean
  }
): Promise<void> {
  if (getMetadata(accountPlugin.metadata.AllowReadonlyGuests) === false) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  const { guestSignUpAllowed } = params
  const { account, workspace } = decodeTokenVerbose(ctx, token)

  if (workspace === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }

  const accRole = account === systemAccountUuid ? AccountRole.Owner : await db.getWorkspaceRole(account, workspace)
  if (accRole == null || getRolePower(accRole) < getRolePower(AccountRole.Owner)) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  await db.updateAllowGuestSignUp(workspace, guestSignUpAllowed)
}

export async function updateWorkspaceRole (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string,
  params: {
    targetAccount: AccountUuid
    targetRole: AccountRole
  }
): Promise<void> {
  const { targetAccount, targetRole } = params

  if (targetAccount === readOnlyGuestAccountUuid) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  const { account, workspace } = decodeTokenVerbose(ctx, token)

  if (workspace === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }

  const accRole = account === systemAccountUuid ? AccountRole.Owner : await db.getWorkspaceRole(account, workspace)

  if (
    accRole == null ||
    getRolePower(accRole) < getRolePower(AccountRole.Maintainer) ||
    getRolePower(accRole) < getRolePower(targetRole)
  ) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  const currentRole = await db.getWorkspaceRole(targetAccount, workspace)

  if (currentRole == null || getRolePower(accRole) < getRolePower(currentRole)) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  if (currentRole === targetRole) return

  if (currentRole === AccountRole.Owner) {
    // Check if there are other owners
    const owners = (await db.getWorkspaceMembers(workspace)).filter((m) => m.role === AccountRole.Owner)
    if (owners.length === 1) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    }
  }

  // Promoting a seatless member (e.g. Guest -> User) takes a seat, so it must respect the plan cap.
  if (SEATLESS_ROLES.includes(currentRole)) {
    await assertSeatAvailable(ctx, db, workspace, targetRole)
  }

  await db.updateWorkspaceRole(targetAccount, workspace, targetRole)
  // Guests are seatless, so a role change shifts the seat count - refresh the usage snapshot now.
  await publishMembersChanged(ctx, db, workspace)
}

/**
 * Convert a workspace name to a URL-friendly slug: lowercase, only [a-z0-9-],
 * no leading digit/hyphen, no trailing hyphen, other chars stripped.
 */
export function generateWorkspaceUrl (name: string): string {
  const lowercaseName = name.toLowerCase()
  let result = ''
  let isFirst = true

  for (const char of lowercaseName) {
    const isValidChar = /[a-z0-9-]/.test(char)
    const isNumber = /[0-9]/.test(char)
    const isHyphen = char === '-'

    if (isValidChar && (!isFirst || (!isNumber && !isHyphen))) {
      result += char
      isFirst = false
    }
  }

  // Trim hyphens from the end
  return result.replace(/-+$/, '')
}

// TODO: rework later to map exact codes for specific DBs
const DB_ERROR_CODES = {
  UNIQUE_VIOLATION: [
    '23505', // Postgres, CockroachDB
    11000 // Mongo
  ]
}

interface CreateWorkspaceRecordResult {
  workspaceUuid: WorkspaceUuid
  workspaceUrl: string
  region?: string
  created?: boolean
  onboardingCompleted?: boolean
}

export async function createWorkspaceRecord (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  workspaceName: string,
  account: PersonUuid,
  region: string = '',
  initMode: WorkspaceMode = 'pending-creation',
  dataId?: WorkspaceDataId,
  language?: string,
  onboarding = false
): Promise<CreateWorkspaceRecordResult> {
  const brandingKey = branding?.key ?? 'huly'
  const regionInfo = getRegions().find((it) => it.region === region)

  if (regionInfo === undefined) {
    ctx.error('Region not found', { region, regions: getRegions() })

    throw new PlatformError(
      new Status(Severity.ERROR, platform.status.InternalServerError, {
        region
      })
    )
  }

  // Workspace URL must be unique. Not concurrency-safe across multiple account services, but DB
  // rules reject duplicates so we retry on conflict.
  let iteration = 0
  let baseWorkspaceUrl = generateWorkspaceUrl(workspaceName)
  let workspaceUrl = baseWorkspaceUrl

  if (baseWorkspaceUrl === '') {
    baseWorkspaceUrl = 'ws'
    workspaceUrl = `ws-${generateId('-')}`
  }

  while (true) {
    try {
      const data = {
        name: workspaceName,
        url: workspaceUrl,
        dataId,
        branding: brandingKey,
        createdBy: account,
        billingAccount: account,
        allowReadOnlyGuest: false,
        allowGuestSignUp: false,
        region,
        language
      }
      const status = {
        mode: initMode,
        versionMajor: 0,
        versionMinor: 0,
        versionPatch: 0,
        isDisabled: true
      }
      const result = onboarding
        ? await db.createOnboardingWorkspace(account as AccountUuid, data, status)
        : {
            workspace: await db.createWorkspace(data, status),
            url: workspaceUrl,
            region,
            created: true,
            completed: false
          }
      if (result === null) {
        throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
      }
      if (result.created && initMode === 'pending-creation') {
        await publishWorkspaceWakeup(ctx, db, result.workspace, result.region)
      }

      return {
        workspaceUuid: result.workspace,
        workspaceUrl: result.url,
        region: result.region,
        created: result.created,
        onboardingCompleted: result.completed
      }
    } catch (err: any) {
      if (!DB_ERROR_CODES.UNIQUE_VIOLATION.includes(err.code)) {
        throw err
      }
    }

    workspaceUrl = `${baseWorkspaceUrl}-${generateId('-')}`
    iteration++
    // Safety check to prevent infinite loop. Should never happen if the code is alright.
    if (iteration > 1000) {
      ctx.error('Workspace record generation failed. Could not create a workspace record in 1000 attempts.', {
        workspaceName
      })
      throw new PlatformError(
        new Status(Severity.ERROR, platform.status.InternalServerError, { region, workspaceName, baseWorkspaceUrl })
      )
    }
  }
}

export async function checkInvite (ctx: MeasureContext, invite: WorkspaceInvite): Promise<WorkspaceUuid> {
  if (invite.remainingUses === 0) {
    ctx.warn('Invite limit exceeded', invite)
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  if (invite.expiresOn > 0 && invite.expiresOn < Date.now()) {
    ctx.warn('Invite link expired', invite)
    throw new PlatformError(new Status(Severity.ERROR, platform.status.ExpiredLink, {}))
  }

  return invite.workspaceUuid
}

export function generateShortId (length = 12): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = randomBytes(length)
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length]
  }
  return result
}

export async function sendEmailConfirmation (
  ctx: MeasureContext,
  branding: Branding | null,
  account: PersonUuid,
  email: string
): Promise<void> {
  const mailQueue = getMetadata(accountPlugin.metadata.MailQueue)

  const front = branding?.front ?? getMetadata(accountPlugin.metadata.FrontURL)
  if (front === undefined || front === '') {
    ctx.error('Please provide front url via branding configuration or FRONT_URL variable')
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InternalServerError, {}))
  }

  const token = generateToken(account, undefined, {
    confirmEmail: email
  })

  const link = concatLink(front, `/login/confirm?id=${token}`)

  const name = branding?.title ?? getMetadata(accountPlugin.metadata.ProductName)
  const lang = branding?.defaultLanguage
  const app = name
  const text = await translate(accountPlugin.string.ConfirmationText, { name, app, link }, lang)
  const html = await translate(accountPlugin.string.ConfirmationHTML, { name, app, link }, lang)
  const subject = await translate(accountPlugin.string.ConfirmationSubject, { name, app }, lang)

  await mailQueue?.send(
    ctx,
    '' as WorkspaceUuid,
    [
      {
        type: 'email',
        data: {
          text,
          html,
          subject,
          to: email
        }
      }
    ],
    email
  )
}

export async function confirmEmail (
  ctx: MeasureContext,
  db: AccountDB,
  account: string,
  email: string
): Promise<PersonId> {
  const normalizedEmail = cleanEmail(email)
  ctx.info('Confirming email', { account, email, normalizedEmail })

  const emailSocialId = await getEmailSocialId(db, normalizedEmail)

  if (emailSocialId == null) {
    ctx.error('Email social id not found', { account, normalizedEmail })
    throw new PlatformError(
      new Status(Severity.ERROR, platform.status.SocialIdNotFound, {
        value: normalizedEmail,
        type: SocialIdType.EMAIL
      })
    )
  }

  if (emailSocialId.verifiedOn != null) {
    throw new PlatformError(
      new Status(Severity.ERROR, platform.status.SocialIdAlreadyConfirmed, {
        socialId: normalizedEmail,
        type: SocialIdType.EMAIL
      })
    )
  }

  // The social id may have moved to another person since the link was issued.
  if (emailSocialId.personUuid !== account) {
    ctx.error('Email social id belongs to another person', { account, normalizedEmail })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  await db.socialId.update({ _id: emailSocialId._id }, { verifiedOn: Date.now() })
  return emailSocialId._id
}

export async function confirmHulyIds (ctx: MeasureContext, db: AccountDB, account: AccountUuid): Promise<void> {
  const hulySocialIds = await db.socialId.find({ personUuid: account, type: SocialIdType.HULY, verifiedOn: null })
  for (const hulySocialId of hulySocialIds) {
    await db.socialId.update({ _id: hulySocialId._id }, { verifiedOn: Date.now() })
  }
}

export async function getAccount (db: AccountDB, uuid: AccountUuid): Promise<Account | null> {
  return await db.account.findOne({ uuid })
}

export async function getWorkspaceById (db: AccountDB, uuid: WorkspaceUuid): Promise<Workspace | null> {
  return await db.workspace.findOne({ uuid })
}

export async function getWorkspaceInfoWithStatusById (
  db: AccountDB,
  uuid: WorkspaceUuid
): Promise<WorkspaceInfoWithStatus | null> {
  const ws = await db.workspace.findOne({ uuid })
  const status = await db.workspaceStatus.findOne({ workspaceUuid: uuid })

  if (ws == null || status == null) {
    return null
  }

  return {
    ...ws,
    status
  }
}

export async function getWorkspacesInfoWithStatusByIds (
  db: AccountDB,
  uuids: WorkspaceUuid[]
): Promise<WorkspaceInfoWithStatus[]> {
  if (!Array.isArray(uuids) || uuids.length === 0) return []
  const statuses = await db.workspaceStatus.find({ workspaceUuid: { $in: uuids } })
  const statusesMap = statuses.reduce<Record<string, WorkspaceStatus>>((sm, s) => {
    sm[s.workspaceUuid] = s
    return sm
  }, {})
  const workspaces = await db.workspace.find({ uuid: { $in: uuids } })

  return workspaces.map((it) => ({
    ...it,
    status: statusesMap[it.uuid]
  }))
}

export async function getWorkspaceByUrl (db: AccountDB, url: string): Promise<Workspace | null> {
  return await db.workspace.findOne({ url })
}

export async function getWorkspaceByDataId (
  db: AccountDB,
  dataId: string | null | undefined
): Promise<Workspace | null> {
  if (dataId == null || dataId === '') {
    return null
  }

  return await db.workspace.findOne({ dataId: dataId as WorkspaceDataId })
}

export async function getWorkspaceInvite (db: AccountDB, id: string): Promise<WorkspaceInvite | null> {
  const invite = await db.invite.findOne({ id })

  if (invite != null) {
    return invite
  }

  return await db.invite.findOne({ migratedFrom: id })
}

export async function getSocialIdByKey (db: AccountDB, socialKey: string): Promise<SocialId | null> {
  return await db.socialId.findOne({ key: socialKey })
}

export async function getEmailSocialId (db: AccountDB, email: string): Promise<SocialId | null> {
  return await db.socialId.findOne({ type: SocialIdType.EMAIL, value: email })
}

export async function hasVerifiedEmail (db: AccountDB, personUuid: PersonUuid, email: string): Promise<boolean> {
  return (
    (await db.socialId.findOne({ type: SocialIdType.EMAIL, personUuid, value: email, verifiedOn: { $gt: 0 } })) != null
  )
}

export function getFrontUrl (branding: Branding | null): string {
  const front = branding?.front ?? getMetadata(accountPlugin.metadata.FrontURL)

  if (front === undefined || front === '') {
    throw new Error('Please provide front url')
  }

  return front
}

export async function updateArchiveInfo (
  ctx: MeasureContext,
  db: AccountDB,
  workspace: WorkspaceUuid,
  value: boolean
): Promise<void> {
  const workspaceInfo = await getWorkspaceById(db, workspace)
  if (workspaceInfo === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: workspace }))
  }

  await db.workspaceStatus.update(
    { workspaceUuid: workspace },
    {
      mode: 'archived'
    }
  )
}

export async function getWorkspaceJoinInfo (
  ctx: MeasureContext,
  db: AccountDB,
  email: string,
  inviteId: string,
  workspaceUrl: string
): Promise<WorkspaceJoinInfo> {
  if (email === undefined || email === '' || email === null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
  }
  if (inviteId !== undefined && inviteId !== '' && inviteId !== null) {
    const invite = await getWorkspaceInvite(db, inviteId)
    if (invite == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    }
    const workspaceUuid = await checkInvite(ctx, invite)
    const workspace = await getWorkspaceById(db, workspaceUuid)
    if (workspace == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid }))
    }
    return {
      email,
      invite,
      workspace
    }
  }
  if (workspaceUrl !== undefined && workspaceUrl !== '' && workspaceUrl !== null) {
    const workspace = await getWorkspaceByUrl(db, workspaceUrl)
    if (workspace == null || !workspace.allowReadOnlyGuest || !workspace.allowGuestSignUp) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    }
    return {
      email,
      workspace
    }
  }
  throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
}

// aiBot is a technical account (system modifiedBy) that lands in ws_members as role=User; it must not
// occupy a paid seat. Members that count toward a paid seat: ws_members minus the aiBot account.
export async function getSeatMembers (db: AccountDB, workspace: WorkspaceUuid): Promise<WorkspaceMemberInfo[]> {
  const members = await db.getWorkspaceMembers(workspace)
  const aiBot = (await getEmailSocialId(db, aiBotAccountEmail))?.personUuid
  return aiBot == null ? members : members.filter((m) => m.person !== aiBot)
}

// A session holding the ai-bot email passes the transactor identity check. Sign in, reset and
// registering this email are refused, except for the system token where the bot itself needs it.
export function ensureNotAiBot (email: string): void {
  if (cleanEmail(email) === aiBotAccountEmail) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }
}

// Tokens and API keys of the ai-bot account itself stay with the service.
export async function ensureNotAiBotAccount (db: AccountDB, account: AccountUuid): Promise<void> {
  const botEmail = await getEmailSocialId(db, aiBotAccountEmail)
  if (botEmail?.personUuid === account) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }
}

// Roles that never occupy a paid seat (guests are read-only). Admins are operators, also seatless.
const SEATLESS_ROLES: AccountRole[] = [
  AccountRole.Admin,
  AccountRole.Guest,
  AccountRole.DocGuest,
  AccountRole.ReadOnlyGuest
]

/**
 * Whether a subscription still grants its plan.
 */
function grantsPlan (sub: Pick<Subscription, 'status' | 'trialEnd'>): boolean {
  if (sub.status === SubscriptionStatus.Trialing) return sub.trialEnd != null && sub.trialEnd >= Date.now()
  return sub.status === SubscriptionStatus.Active
}

/**
 * Free seats left on the paid plan, or `undefined` when the plan is unlimited / free-fallback
 * (no cap at all). Counts ws_members only - pending invites are deliberately not reserved.
 */
export async function getSeatsAvailable (db: AccountDB, workspace: WorkspaceUuid): Promise<number | undefined> {
  if (isPaymentDisabled()) return undefined
  const tier = (await db.subscription.find({ workspaceUuid: workspace })).find(
    (s) => s.type === SubscriptionType.Tier && grantsPlan(s)
  )
  const usersLimit = tier?.limits?.usersLimit ?? 0
  if (usersLimit === 0) return undefined
  const members = await getSeatMembers(db, workspace)
  const seatsUsed = members.filter((m) => !SEATLESS_ROLES.includes(m.role)).length
  return Math.max(0, usersLimit - seatsUsed)
}

/**
 * Seat cap for a role about to occupy a seat.
 * The transactor SeatLimitsMiddleware read-only enforcement is the real backstop for over-limit members.
 */
export async function assertSeatAvailable (
  ctx: MeasureContext,
  db: AccountDB,
  workspace: WorkspaceUuid,
  role: AccountRole
): Promise<void> {
  if (SEATLESS_ROLES.includes(role)) return
  const seatsLeft = await getSeatsAvailable(db, workspace)
  if (seatsLeft === undefined || seatsLeft > 0) return

  ctx.info('seat limit reached', { workspace, role })
  throw new PlatformError(new Status(Severity.ERROR, platform.status.PlanLimitExceeded, {}))
}

// Lease time for a pending workspace operation taken by a workspace-service worker.
export const processingTimeoutMs = 30 * 1000

/** Send to a workspace-scoped regional topic, throwing on failure. Region is resolved from the
 * workspace record when not provided by the caller. */
export async function sendToWorkspaceRegion (
  ctx: MeasureContext,
  db: AccountDB,
  workspaceUuid: WorkspaceUuid,
  topic: QueueTopic,
  msgs: any[],
  region?: string | null
): Promise<void> {
  const queue = getMetadata(accountPlugin.metadata.RegionalQueue)
  if (queue === undefined) {
    throw new PlatformError(unknownError('Regional queue is not configured'))
  }
  const r = region ?? (await getWorkspaceById(db, workspaceUuid))?.region ?? ''
  await queue.getProducer(ctx, topic, r).send(ctx, workspaceUuid, msgs)
}

/** Fire-and-forget variant of sendToWorkspaceRegion. */
export async function publishToWorkspaceRegion (
  ctx: MeasureContext,
  db: AccountDB,
  workspaceUuid: WorkspaceUuid,
  topic: QueueTopic,
  msgs: any[],
  region?: string | null
): Promise<void> {
  if (getMetadata(accountPlugin.metadata.RegionalQueue) === undefined) {
    ctx.warn('RegionalQueue is not configured, event skipped', { workspaceUuid, topic })
    return
  }
  try {
    await sendToWorkspaceRegion(ctx, db, workspaceUuid, topic, msgs, region)
  } catch (err: any) {
    ctx.error('Failed to publish regional event', { workspaceUuid, topic, err })
  }
}

/** Fire-and-forget wakeup for workspace-service workers of the workspace's region. */
export async function publishWorkspaceWakeup (
  ctx: MeasureContext,
  db: AccountDB,
  workspaceUuid: WorkspaceUuid,
  region: string | null | undefined
): Promise<void> {
  let r: string
  try {
    r = region ?? (await getWorkspaceById(db, workspaceUuid))?.region ?? ''
  } catch (err: any) {
    ctx.error('Failed to resolve workspace region for wakeup', { workspaceUuid, err })
    return
  }
  void publishToWorkspaceRegion(ctx, db, workspaceUuid, QueueTopic.WorkspaceWakeup, [{ region: r }], r)
}

/** Signal that workspace membership changed so seat-count consumers (transactor/billing) refresh now. */
export async function publishMembersChanged (
  ctx: MeasureContext,
  db: AccountDB,
  workspaceUuid: WorkspaceUuid
): Promise<void> {
  const events: QueueWorkspaceLimitsMessage[] = [workspaceEvents.limitsChanged(LimitCategory.Members, LimitStatus.Ok)]
  await publishToWorkspaceRegion(ctx, db, workspaceUuid, QueueTopic.Workspace, events)
}

export async function doJoinByInvite (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  token: string,
  account: AccountUuid,
  workspace: Workspace,
  invite: WorkspaceInvite | null | undefined,
  name?: { firstName?: string, lastName?: string }
): Promise<WorkspaceLoginInfo> {
  if (account === readOnlyGuestAccountUuid) {
    // The shared anonymous account is used by every anonymous visitor: its role must stay ReadOnlyGuest
    ctx.warn('Join by invite with the anonymous account is not allowed', { workspace: workspace.uuid })
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }
  if (invite !== undefined && invite != null) {
    // TODO: should we re-join kicked users? How are they marked as inactive?
    const result = await db.completeOnboardingInvite(account, invite.id, workspace.uuid, name)
    if (result.result === 'expired') {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.ExpiredLink, {}))
    }
    if (result.result === 'seat-limit') {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.PlanLimitExceeded, {}))
    }
    if (result.result !== 'ok') throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    if (result.changed === true) await publishMembersChanged(ctx, db, workspace.uuid)
  } else if (workspace.allowReadOnlyGuest && workspace.allowGuestSignUp) {
    const role = await db.getWorkspaceRole(account, workspace.uuid)
    if (role == null) {
      await db.assignWorkspace(account, workspace.uuid, AccountRole.Guest)
    }
  } else {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  const result = await selectWorkspace(ctx, db, branding, token, { workspaceUrl: workspace.url, kind: 'external' })

  ctx.info('Successfully joined a workspace using invite', {
    account,
    workspaceUuid: workspace.uuid,
    workspaceUrl: workspace.url,
    workspaceName: workspace.name
  })

  return result
}

export async function loginOrSignUpWithProvider (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  email: string | undefined,
  first: string,
  last: string,
  socialId: SocialKey,
  signUpDisabled = false,
  consentAccepted = false,
  invite?: WorkspaceInvite
): Promise<LoginInfo | null> {
  try {
    const normalizedEmail = email != null ? cleanEmail(email) : ''
    ensureNotAiBot(normalizedEmail)
    const normalizedSocialId: SocialKey = {
      type: socialId.type,
      value: normalizeValue(socialId.value)
    }

    const directOAuth = socialId.type === SocialIdType.VK || socialId.type === SocialIdType.YANDEX
    // Find if any of the target/email social ids exist
    const targetSocialId = await db.socialId.findOne(normalizedSocialId)
    const emailSocialId =
      normalizedEmail !== ''
        ? await db.socialId.findOne({ type: SocialIdType.EMAIL, value: normalizedEmail })
        : undefined
    if (
      directOAuth &&
      targetSocialId != null &&
      emailSocialId != null &&
      targetSocialId.personUuid !== emailSocialId.personUuid
    ) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    }
    // A pending email on another account is only a claim until that account confirms it.
    const matchingEmail = directOAuth && (emailSocialId?.verifiedOn ?? 0) <= 0 ? undefined : emailSocialId
    let personUuid = targetSocialId?.personUuid ?? matchingEmail?.personUuid
    const account = personUuid == null ? null : await db.account.findOne({ uuid: personUuid as AccountUuid })

    if (account == null) {
      if (isLicenseExpired()) {
        throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, { reason: 'license-expired' }))
      }
      if (signUpDisabled || !consentAccepted) {
        return null
      }
      if (invite?.email != null && invite.email !== '') {
        const recipient = cleanEmail(invite.email)
        const matchesProvider =
          recipient === normalizedEmail && (matchingEmail == null || matchingEmail.personUuid === personUuid)
        if (!matchesProvider && (personUuid == null || !(await hasVerifiedEmail(db, personUuid, recipient)))) {
          throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        }
      }
      if (directOAuth) {
        const id = await db.createProviderAccount({
          socialId: normalizedSocialId,
          email: normalizedEmail,
          firstName: first,
          lastName: last,
          onboarding:
            invite === undefined ? undefined : { intent: { kind: 'invite', inviteId: invite.id }, stage: 'name' }
        })
        const result = await loginOrSignUpWithProvider(
          ctx,
          db,
          branding,
          normalizedEmail,
          first,
          last,
          normalizedSocialId,
          true,
          consentAccepted,
          invite
        )
        return result !== null && id !== undefined ? { ...result, socialId: id } : result
      }
    }

    personUuid ??= await db.person.insertOne({ firstName: first ?? '', lastName: last ?? '' })

    if (personUuid == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.InternalServerError, {}))
    }

    const person = await db.person.findOne({ uuid: personUuid })

    if (person == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.InternalServerError, {}))
    }

    if (account == null) {
      const onboarding: OnboardingState | undefined =
        invite === undefined ? undefined : { intent: { kind: 'invite', inviteId: invite.id }, stage: 'name' }
      await createAccount(db, personUuid, true, false, Date.now(), consentAccepted, onboarding)
      await db.person.update({ uuid: personUuid }, { firstName: first ?? '', lastName: last ?? '' })
    }

    // We should check and reset password if there's an account with password but no social ids have been
    // confirmed yet
    const confirmedSocialId = await db.socialId.findOne({ personUuid, verifiedOn: { $gt: 0 } })

    if (confirmedSocialId == null) {
      await db.resetPassword(personUuid as AccountUuid)
    }

    let socialIdId: PersonId | undefined
    // Create and/or confirm missing social ids
    if (targetSocialId == null) {
      socialIdId = await db.socialId.insertOne({ ...normalizedSocialId, personUuid, verifiedOn: Date.now() })
    } else if (targetSocialId.verifiedOn == null) {
      await db.socialId.update({ key: targetSocialId.key }, { verifiedOn: Date.now() })
      socialIdId = targetSocialId._id
    }

    if (emailSocialId == null) {
      if (normalizedEmail !== '') {
        await db.socialId.insertOne({
          type: SocialIdType.EMAIL,
          value: normalizedEmail,
          personUuid,
          verifiedOn: Date.now()
        })
      }
    } else if (emailSocialId.verifiedOn == null) {
      await db.socialId.update({ key: emailSocialId.key }, { verifiedOn: Date.now() })
    }

    const loginAccount = await db.account.findOne({ uuid: personUuid as AccountUuid })
    ensureNotBlocked(loginAccount)

    await confirmHulyIds(ctx, db, personUuid as AccountUuid)
    await resetLoginOtpMisses(db, personUuid)
    const extraToken: Record<string, string> = isAdminEmail(normalizedEmail)
      ? { admin: 'true' }
      : isBillingAdminEmail(normalizedEmail)
        ? { billingAdmin: 'true' }
        : {}
    ctx.info('Provider login succeeded', { email, normalizedEmail, emailSocialId, socialId, ...extraToken })

    return {
      account: personUuid as AccountUuid,
      socialId: socialIdId,
      name: getPersonName(person),
      onboarding: loginAccount?.onboarding,
      token: generateToken(personUuid, undefined, extraToken)
    }
  } catch (err: any) {
    Analytics.handleError(err)
    ctx.error('Provider login failed', { email, err })
    throw err
  }
}

export async function joinWithProvider (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  email: string | undefined,
  first: string,
  last: string,
  inviteId: string,
  socialId: SocialKey,
  signUpDisabled = false,
  consentAccepted = false
): Promise<((WorkspaceLoginInfo | LoginInfo) & { inviteId?: string }) | null> {
  const normalizedEmail = email != null ? cleanEmail(email) : ''
  const invite = await getWorkspaceInvite(db, inviteId)
  if (invite == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  const workspaceUuid = await checkInvite(ctx, invite)
  const workspace = await getWorkspaceById(db, workspaceUuid)

  if (workspace == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid }))
  }

  const loginInfo = await loginOrSignUpWithProvider(
    ctx,
    db,
    branding,
    normalizedEmail,
    first,
    last,
    socialId,
    signUpDisabled,
    consentAccepted,
    invite
  )

  if (loginInfo == null) {
    return null
  }

  if (loginInfo.onboarding != null && loginInfo.onboarding.stage !== 'complete') {
    return { ...loginInfo, inviteId: invite.id }
  }

  return await doJoinByInvite(
    ctx,
    db,
    branding,
    generateToken(loginInfo.account, workspaceUuid),
    loginInfo.account,
    workspace,
    invite
  )
}

export function flattenStatus (ws: WorkspaceInfoWithStatus): WorkspaceInfoWithStatusCore {
  if (ws === undefined) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, {}))
  }

  const status = ws.status
  const result: WorkspaceInfoWithStatusCore = {
    ...ws,
    ...status,
    createdOn: ws.createdOn as number,
    processingAttemps: status.processingAttempts ?? 0
  }
  delete (result as any).status

  return result
}

export async function cleanExpiredOtp (db: AccountDB): Promise<void> {
  await db.otp.deleteMany({ expiresOn: { $lte: Date.now() } })

  // Every OTP resend mints a new activation link, and only the one actually followed is dropped on
  // confirm. workspaceId '' marks a sign up link, so guest meeting links are left alone.
  await db.shortLink.deleteMany({ workspaceId: '', createdAt: { $lte: Date.now() - getSignUpLinkTtlMs() } })
}

export async function getWorkspaces (
  db: AccountDB,
  isDisabled?: boolean | null,
  region?: string | null,
  mode?: WorkspaceMode | null,
  visited?: number | null
): Promise<WorkspaceInfoWithStatus[]> {
  const statuses = await db.workspaceStatus.find({})
  const statusesMap = statuses.reduce<Record<string, WorkspaceStatus>>((sm, s) => {
    sm[s.workspaceUuid] = s
    return sm
  }, {})

  const nowD = Date.now() / (1000 * 60 * 60 * 24)
  const workspaces = (await db.workspace.find(region != null ? { region } : {})).filter((it) => {
    const status = statusesMap[it.uuid]
    if (isDisabled === true && !status.isDisabled) {
      return false
    }
    if (isDisabled === false && status.isDisabled) {
      return false
    }

    const lastVisitDays = (status.lastVisit ?? 0) / (1000 * 60 * 60 * 24)

    if (visited != null && visited >= 0) {
      if (status.lastVisit === undefined) {
        // Do not include workspaces with no visits
        return false
      }
      // If the last visit was more recent than 'visited' days ago, exclude it
      if (nowD - lastVisitDays > visited) {
        return false
      }
    }

    if (mode != null) {
      return status.mode === mode
    }

    return true
  })

  return workspaces.map((it) => ({
    ...it,
    status: statusesMap[it.uuid]
  }))
}

// Guest tokens minted by a pod used to carry its name, and those links never expire.
// Old love guest links have no guest flag, only the read-only guest account.
export function isServiceToken (extra: any, account?: AccountUuid): boolean {
  return extra?.service !== undefined && extra?.guest !== 'true' && account !== readOnlyGuestAccountUuid
}

export function verifyAllowedServices (
  services: string[],
  extra: any,
  shouldThrow = true,
  account?: AccountUuid
): boolean {
  const ok = isServiceToken(extra, account) && services.includes(extra?.service)

  if (!ok && shouldThrow) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  return ok
}

export function verifyAllowedRole (
  callerRole: AccountRole | null,
  minRole: AccountRole,
  extra: any,
  shouldThrow = true
): boolean {
  // Role is decided by workspace membership only. A global admin changes roles through the
  // audited, OTP-gated adminUpdateWorkspaceRole, never by carrying the admin flag into a workspace.
  const ok = callerRole != null && getRolePower(callerRole) >= getRolePower(minRole)

  if (!ok && shouldThrow) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
  }

  return ok
}

export function getPersonName (person: Person): string {
  // Should we control the order by config?
  return `${person.firstName} ${person.lastName}`
}

interface EmailInfo {
  text: string
  html: string
  subject: string
  to: string
}

export async function sendEmail (info: EmailInfo, ctx: MeasureContext): Promise<void> {
  const { text, html, subject, to } = info

  const mailQueue = getMetadata(accountPlugin.metadata.MailQueue)

  await mailQueue?.send(
    ctx,
    '' as WorkspaceUuid,
    [
      {
        type: 'email',
        data: {
          text,
          html,
          subject,
          to
        }
      }
    ],
    to
  )
}

function escapeHtml (value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Deleting a workspace is irreversible for everyone in it, and an owner can do it without an admin
 * ever being involved - so the people who watch the account get told out of band.
 */
export async function notifyWorkspaceDeleted (
  ctx: MeasureContext,
  db: AccountDB,
  token: string,
  workspace: { uuid: WorkspaceUuid, name: string, url: string }
): Promise<void> {
  const recipients = getBillingAdminEmails()
  if (recipients.length === 0) return

  try {
    const { account } = decodeTokenVerbose(ctx, token)
    const actor = (await getPersonEmail(db, account)) ?? account
    const subject = `Workspace deleted: ${workspace.name}`
    const text = `${actor} deleted workspace "${workspace.name}" (${workspace.url}, ${workspace.uuid}) at ${new Date().toISOString()}.`

    for (const to of recipients) {
      await sendEmail({ to, subject, text, html: `<p>${escapeHtml(text)}</p>` }, ctx)
    }
  } catch (err) {
    ctx.warn('Failed to notify billing admins about a workspace deletion', { workspace: workspace.uuid, err })
  }
}

/** Primary verified email of a person. A retired or unproven address is not one. */
export async function getPersonEmail (db: AccountDB, person: PersonUuid): Promise<string | undefined> {
  const emails = (await db.socialId.find({ personUuid: person, type: SocialIdType.EMAIL })).filter(
    (sid) => sid.isDeleted !== true && sid.verifiedOn != null
  )
  return emails.sort((a, b) => (a.createdOn ?? 0) - (b.createdOn ?? 0))[0]?.value
}

/** Where a person goes to see - and call off - a scheduled deletion. */
function getSelectWorkspaceLink (branding: Branding | null): string {
  return concatLink(getFrontUrl(branding), '/login/selectWorkspace')
}

/**
 * Tells the owners their workspace is on its way out. `schedule` undefined means it goes now,
 * with no deferral and nothing to call off. `readonlyDays` is 0 when the workspace was already
 * archived when scheduled - no read-only window applies to it.
 */
export async function notifyWorkspaceDeletionScheduled (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  workspace: { uuid: WorkspaceUuid, name: string, url: string },
  schedule: { deleteOn: number, readonlyDays: number } | undefined
): Promise<void> {
  try {
    const lang = branding?.defaultLanguage
    const owners = (await db.getWorkspaceMembers(workspace.uuid)).filter((m) => m.role === AccountRole.Owner)
    const params = {
      ws: workspace.name !== '' ? workspace.name : workspace.url,
      url: workspace.url,
      app: branding?.title ?? getMetadata(accountPlugin.metadata.ProductName),
      date: schedule != null ? new Date(schedule.deleteOn).toLocaleDateString(lang ?? 'en') : '',
      readonlyDays: schedule?.readonlyDays ?? 0,
      link: getSelectWorkspaceLink(branding)
    }
    const scheduled = schedule != null
    const info = {
      subject: await translate(
        scheduled
          ? accountPlugin.string.WorkspaceDeletionScheduledSubject
          : accountPlugin.string.WorkspaceDeletedSubject,
        params,
        lang
      ),
      text: await translate(
        scheduled ? accountPlugin.string.WorkspaceDeletionScheduledText : accountPlugin.string.WorkspaceDeletedText,
        params,
        lang
      ),
      html: await translate(
        scheduled ? accountPlugin.string.WorkspaceDeletionScheduledHTML : accountPlugin.string.WorkspaceDeletedHTML,
        params,
        lang
      )
    }

    for (const owner of owners) {
      const to = await getPersonEmail(db, owner.person)
      if (to === undefined) continue
      await sendEmail({ ...info, to }, ctx)
    }
  } catch (err) {
    ctx.warn('Failed to notify the owners about a workspace deletion', { workspace: workspace.uuid, err })
  }
}

/** Tells the owners the scheduled deletion was called off. `state` picks the sentence about what it is now. */
export async function notifyWorkspaceDeletionCancelled (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  workspace: { uuid: WorkspaceUuid, name: string, url: string },
  state: 'active' | 'archived' | 'restoring'
): Promise<void> {
  try {
    const lang = branding?.defaultLanguage
    const owners = (await db.getWorkspaceMembers(workspace.uuid)).filter((m) => m.role === AccountRole.Owner)
    const params = {
      ws: workspace.name !== '' ? workspace.name : workspace.url,
      url: workspace.url,
      app: branding?.title ?? getMetadata(accountPlugin.metadata.ProductName),
      state,
      link: getSelectWorkspaceLink(branding)
    }
    const info = {
      subject: await translate(accountPlugin.string.WorkspaceDeletionCancelledSubject, params, lang),
      text: await translate(accountPlugin.string.WorkspaceDeletionCancelledText, params, lang),
      html: await translate(accountPlugin.string.WorkspaceDeletionCancelledHTML, params, lang)
    }

    for (const owner of owners) {
      const to = await getPersonEmail(db, owner.person)
      if (to === undefined) continue
      await sendEmail({ ...info, to }, ctx)
    }
  } catch (err) {
    ctx.warn('Failed to notify the owners about a cancelled workspace deletion', { workspace: workspace.uuid, err })
  }
}

/** Tells the person their account is on its way out. `deleteOn` null means it is already gone. */
export async function notifyAccountDeletion (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  account: AccountUuid,
  deleteOn: number | undefined
): Promise<void> {
  try {
    const to = await getPersonEmail(db, account)
    if (to === undefined) return

    const lang = branding?.defaultLanguage
    const scheduled = deleteOn != null
    const params = {
      date: scheduled ? new Date(deleteOn).toLocaleDateString(lang ?? 'en') : '',
      app: branding?.title ?? getMetadata(accountPlugin.metadata.ProductName),
      link: getSelectWorkspaceLink(branding)
    }

    await sendEmail(
      {
        to,
        subject: await translate(
          scheduled ? accountPlugin.string.AccountDeletionScheduledSubject : accountPlugin.string.AccountDeletedSubject,
          params,
          lang
        ),
        text: await translate(
          scheduled ? accountPlugin.string.AccountDeletionScheduledText : accountPlugin.string.AccountDeletedText,
          params,
          lang
        ),
        html: await translate(
          scheduled ? accountPlugin.string.AccountDeletionScheduledHTML : accountPlugin.string.AccountDeletedHTML,
          params,
          lang
        )
      },
      ctx
    )
  } catch (err) {
    ctx.warn('Failed to notify about an account deletion', { account, err })
  }
}

/** Tells the person the scheduled deletion of their account was called off. */
export async function notifyAccountDeletionCancelled (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  account: AccountUuid
): Promise<void> {
  try {
    const to = await getPersonEmail(db, account)
    if (to === undefined) return

    const lang = branding?.defaultLanguage
    const params = {
      app: branding?.title ?? getMetadata(accountPlugin.metadata.ProductName),
      link: getSelectWorkspaceLink(branding)
    }

    await sendEmail(
      {
        to,
        subject: await translate(accountPlugin.string.AccountDeletionCancelledSubject, params, lang),
        text: await translate(accountPlugin.string.AccountDeletionCancelledText, params, lang),
        html: await translate(accountPlugin.string.AccountDeletionCancelledHTML, params, lang)
      },
      ctx
    )
  } catch (err) {
    ctx.warn('Failed to notify about a cancelled account deletion', { account, err })
  }
}

export function sanitizeEmail (email: string): string {
  if (email == null || typeof email !== 'string') return ''
  const sanitizedEmail = email
    .trim()
    .replace(/[<>/\\@{}()[\]'"`]/g, '') // Remove special chars and quotes
    .replace(/^(http|ssh|ftp|https|mailto|javascript|data|file):?\/?\/?\s*/i, '') // Remove potentially dangerous protocols
    .slice(0, 40)
  return sanitizedEmail
}

export interface InviteSender {
  name: string
  email?: string
  role: AccountRole | null
}

// Cc/Cf - control and invisible format characters (bidi, zero-width), Zl/Zp - line separators.
function normalizeSenderName (name: string): string {
  return name
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

export async function getInviteSender (
  db: AccountDB,
  account: AccountUuid,
  role: AccountRole | null,
  lastNameFirst = false
): Promise<InviteSender | undefined> {
  const email = await getPersonEmail(db, account)
  const person = await db.person.findOne({ uuid: account })
  const first = person != null ? person.firstName : ''
  const last = person != null ? person.lastName : ''
  const own = lastNameFirst ? [last, first] : [first, last]
  const personName = normalizeSenderName(own.join(' '))
  const name = personName !== '' ? personName : email
  if (name === undefined || name === '') return undefined
  return { name, email, role }
}

function isInviteSenderAdmin (role: AccountRole | null): boolean {
  return role === AccountRole.Owner || role === AccountRole.Maintainer
}

export async function getInviteEmail (
  branding: Branding | null,
  email: string,
  link: string,
  workspace: Workspace,
  expHours: number,
  resend = false,
  sender?: InviteSender
): Promise<EmailInfo> {
  const ws = sanitizeEmail(workspace.name !== '' ? workspace.name : workspace.url)
  const lang = branding?.defaultLanguage
  const app = branding?.title ?? getMetadata(accountPlugin.metadata.ProductName)

  const senderLabel = await translate(accountPlugin.string.InviteSenderLabel, {}, lang)
  const senderRole = await translate(
    isInviteSenderAdmin(sender?.role ?? null)
      ? accountPlugin.string.InviteSenderRoleAdmin
      : accountPlugin.string.InviteSenderRoleMember,
    {},
    lang
  )
  const senderName = sender !== undefined && sender.name !== '' ? sender.name : ws
  const details = (separator: string): string =>
    [sender?.email ?? '', senderRole].filter((it) => it !== '').join(separator)

  const params = { link, ws, expHours, app }
  const textParams = { ...params, senderLabel, senderName, senderDetails: details(', ') }
  const htmlParams = {
    ...params,
    senderLabel: escapeHtml(senderLabel),
    senderName: escapeHtml(senderName),
    senderDetails: escapeHtml(details(' · '))
  }

  return {
    text: await translate(
      resend ? accountPlugin.string.ResendInviteText : accountPlugin.string.InviteText,
      textParams,
      lang
    ),
    html: await translate(
      resend ? accountPlugin.string.ResendInviteHTML : accountPlugin.string.InviteHTML,
      htmlParams,
      lang
    ),
    subject: await translate(
      resend ? accountPlugin.string.ResendInviteSubject : accountPlugin.string.InviteSubject,
      { ws, app, senderName },
      lang
    ),
    to: email
  }
}

export async function addSocialIdBase (
  db: AccountDB,
  personUuid: PersonUuid,
  type: SocialIdType,
  value: string,
  confirmed: boolean,
  displayValue?: string
): Promise<PersonId> {
  const normalizedValue = normalizeValue(value ?? '')

  if (!Object.values(SocialIdType).includes(type) || normalizedValue.length === 0) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
  }

  const person = await db.person.findOne({ uuid: personUuid })
  if (person == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.PersonNotFound, { person: personUuid }))
  }

  const socialId = await db.socialId.findOne({ type, value: normalizedValue })
  if (socialId != null) {
    const update: Operations<SocialId> = {}
    let needUpdate = false

    if (socialId.personUuid !== personUuid) {
      if (socialId.verifiedOn != null) {
        throw new PlatformError(new Status(Severity.ERROR, platform.status.SocialIdAlreadyExists, {}))
      } else {
        // Was not verified.
        const accountFromSocialId = await db.account.findOne({ uuid: socialId.personUuid as AccountUuid })

        if (accountFromSocialId == null && confirmed) {
          // If attached to a person w/o account and adding verifiedOn - merge this person into the current account.
          await doMergePersons(db, personUuid, socialId.personUuid)
        } else {
          // Re-wire this social id into the current account
          update.personUuid = personUuid
          needUpdate = true
        }
      }
    }

    if (confirmed && socialId.verifiedOn == null) {
      update.verifiedOn = Date.now()
      needUpdate = true
    }

    if (displayValue !== socialId.displayValue) {
      update.displayValue = displayValue
      needUpdate = true
    }

    if (needUpdate) {
      await db.socialId.update({ _id: socialId._id }, update)
    }

    return socialId._id
  }

  const newSocialId: Omit<SocialId, '_id' | 'key'> = {
    type,
    value: normalizedValue,
    personUuid,
    displayValue
  }

  if (confirmed) {
    newSocialId.verifiedOn = Date.now()
  }

  return await db.socialId.insertOne(newSocialId)
}

export async function doReleaseSocialId (
  db: AccountDB,
  personUuid: PersonUuid,
  type: SocialIdType,
  value: string,
  releasedBy: string,
  deleteIntegrations = false
): Promise<SocialId> {
  const socialId = await db.socialId.findOne({ personUuid, type, value, isDeleted: { $ne: true } })

  if (socialId == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.SocialIdNotFound, {}))
  }

  const account = await db.account.findOne({ uuid: personUuid as AccountUuid })

  const integrations = await db.integration.find({ socialId: socialId._id })
  if (!deleteIntegrations && integrations.length > 0) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.IntegrationExists, {}))
  }

  // Delete all integrations for this socialId
  // TODO: Send to pipe? to notify integration services somehow so they can clean up if needed
  await db.integrationSecret.deleteMany({ socialId: socialId._id })
  await db.integration.deleteMany({ socialId: socialId._id })

  // Release socialId
  await db.socialId.update({ _id: socialId._id }, { value: `${socialId.value}#${socialId._id}`, isDeleted: true })
  if (account != null) {
    await db.accountEvent.insertOne({
      accountUuid: account.uuid,
      eventType: AccountEventType.SOCIAL_ID_RELEASED,
      time: Date.now(),
      data: {
        socialId: socialId._id,
        releasedBy: releasedBy ?? ''
      }
    })
  }

  // read updated id (to avoid generating updated key manually)
  const deletedSocialId = await db.socialId.findOne({ _id: socialId._id })

  if (deletedSocialId == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InternalServerError, {}))
  }

  return deletedSocialId
}

export async function getWorkspaceRole (
  db: AccountDB,
  account: AccountUuid,
  workspace: WorkspaceUuid
): Promise<AccountRole | null> {
  if (account === systemAccountUuid) {
    return AccountRole.Owner
  }

  return await db.getWorkspaceRole(account, workspace)
}

export async function getWorkspaceRoles (
  db: AccountDB,
  account: AccountUuid
): Promise<Map<WorkspaceUuid, AccountRole | null>> {
  return await db.getWorkspaceRoles(account)
}

export function generatePassword (len: number = 24): string {
  return randomBytes(len).toString('base64').slice(0, len)
}

export async function setTimezone (
  ctx: MeasureContext,
  db: AccountDB,
  accountId: AccountUuid,
  account: Account | null | undefined,
  meta?: Meta
): Promise<void> {
  try {
    if (meta?.timezone === undefined) return
    const existingAccount = account ?? (await db.account.findOne({ uuid: accountId }))
    if (existingAccount === undefined || existingAccount === null) {
      ctx.warn('Failed to find account')
      return
    }
    if (existingAccount.timezone === meta?.timezone) return
    await db.account.update({ uuid: accountId }, { timezone: meta.timezone })
  } catch (err: any) {
    ctx.error('Failed to set account timezone', err)
  }
}

// Move to config?
export const integrationServices = [
  'github',
  'telegram-bot',
  'hulygram',
  'mailbox',
  'caldav',
  'gmail',
  'google-calendar',
  'huly-mail',
  'mail-service',
  'ai-assistant',
  'tool'
]

export async function findExistingIntegration (
  account: AccountUuid,
  db: AccountDB,
  params: Integration,
  extra: any
): Promise<Integration | null> {
  const { socialId, kind, workspaceUuid } = params
  // Note: workspaceUuid === null is a decent use case for account-wise integration not related to a particular workspace
  if (kind == null || kind === '' || socialId == null || socialId === '' || workspaceUuid === undefined) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
  }

  if (verifyAllowedServices(integrationServices, extra, false)) {
    const existingSocialId = await db.socialId.findOne({ _id: socialId, verifiedOn: { $gt: 0 } })
    if (existingSocialId == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.SocialIdNotFound, { _id: socialId }))
    }
  } else {
    if (account == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    }
    // Allow accounts to operate on their own integrations
    const existingSocialId = await db.socialId.findOne({ _id: socialId, personUuid: account, verifiedOn: { $gt: 0 } })
    if (existingSocialId == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
    }
  }

  if (workspaceUuid != null) {
    const workspace = await getWorkspaceById(db, workspaceUuid)
    if (workspace == null) {
      throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid }))
    }
  }

  return await db.integration.findOne({ socialId, kind, workspaceUuid })
}

export async function doMergePersons (
  db: AccountDB,
  primaryPerson: PersonUuid,
  secondaryPerson: PersonUuid,
  mergeVerified = false
): Promise<void> {
  if (primaryPerson === secondaryPerson) {
    // Nothing to do
    return
  }

  const primaryPersonObj = await db.person.findOne({ uuid: primaryPerson })
  if (primaryPersonObj == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.PersonNotFound, { person: primaryPerson }))
  }

  const secondaryPersonObj = await db.person.findOne({ uuid: secondaryPerson })
  if (secondaryPersonObj == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.PersonNotFound, { person: secondaryPerson }))
  }

  // Merge social ids. Re-wire the secondary person social ids to the primary person.
  // Keep their ids. This way all PersonIds inside the workspaces will remain the same.
  const secondarySocialIds = await db.socialId.find({ personUuid: secondaryPerson })

  if (!mergeVerified && secondarySocialIds.some((si) => si.verifiedOn != null)) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.Conflict, {}))
  }

  for (const secondarySocialId of secondarySocialIds) {
    await db.socialId.update({ _id: secondarySocialId._id, personUuid: secondaryPerson }, { personUuid: primaryPerson })
  }

  await db.person.update({ uuid: secondaryPerson }, { migratedTo: primaryPerson })
}

export async function doMergeAccounts (
  db: AccountDB,
  primaryAccount: AccountUuid,
  secondaryAccount: AccountUuid
): Promise<void> {
  if (primaryAccount === secondaryAccount) {
    // Nothing to do
    return
  }

  const primaryAccountObj = await db.account.findOne({ uuid: primaryAccount })
  if (primaryAccountObj == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, { account: primaryAccount }))
  }

  const secondaryAccountObj = await db.account.findOne({ uuid: secondaryAccount })
  if (secondaryAccountObj == null) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, { account: secondaryAccount }))
  }

  await doMergePersons(db, primaryAccount, secondaryAccount, true)

  // Workspace assignments. Assign primary account to all workspaces of the secondary account.
  const secondaryWorkspacesRoles = await db.getWorkspaceRoles(secondaryAccount)
  for (const [workspaceUuid, role] of secondaryWorkspacesRoles) {
    await db.unassignWorkspace(secondaryAccount, workspaceUuid)

    const primaryRole = await db.getWorkspaceRole(primaryAccount, workspaceUuid)
    if (primaryRole != null) {
      if (getRolePower(primaryRole) < getRolePower(role)) {
        await db.updateWorkspaceRole(primaryAccount, workspaceUuid, role)
      }
    } else {
      await db.assignWorkspace(primaryAccount, workspaceUuid, role)
    }
  }

  // Merge passwords. Keep the primary account password if exists, otherwise take the secondary account password.
  if (primaryAccountObj.hash == null && secondaryAccountObj.hash != null && secondaryAccountObj.salt != null) {
    await db.setPassword(primaryAccount, secondaryAccountObj.hash, secondaryAccountObj.salt)
  }
}
