//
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

import { type MeasureContext, SocialIdType, systemAccountUuid } from '@hcengineering/core'
import platform, { PlatformError, Severity, Status } from '@hcengineering/platform'
import {
  ADMIN_SESSION_TTL_SEC,
  decodeAdminToken,
  hasAdminSession,
  isHumanAdmin,
  type Token
} from '@hcengineering/server-token'

import { type AccountDB } from './types'
import { isAdminEmail, isBillingAdminEmail } from './admin'
import { consumeAdminOtp } from './adminLogin'
import { ensureNotBlocked, logAdminAction, verifyOperationOtp } from './utils'

const OTP_FAIL_WINDOW_SEC = 300
const OTP_FAIL_LIMIT = 5

function forbidden (): PlatformError {
  return new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
}

/**
 * An admin (or read-only billing admin) signed in as a person. Machine tokens are excluded even when
 * they carry `admin: 'true'`, the same rule `isHumanAdmin` applies to mutations.
 */
export function isHumanAdminLogin ({ account, extra }: Token): boolean {
  const isAdmin = extra?.admin === 'true' || extra?.billingAdmin === 'true'
  return isAdmin && extra?.adminOnly !== 'true' && account !== systemAccountUuid && extra?.service === undefined
}

export async function checkAdminIdentity (db: AccountDB, decoded: Token): Promise<void> {
  if (decoded.extra?.adminSession === 'true') {
    const email = decoded.extra.adminEmail
    if (
      typeof email !== 'string' ||
      (decoded.extra.admin === 'true'
        ? !isAdminEmail(email)
        : decoded.extra.billingAdmin !== 'true' || !isBillingAdminEmail(email))
    ) {
      throw forbidden()
    }
    return
  }
  const account = await db.account.findOne({ uuid: decoded.account })
  if (account == null) throw forbidden()
  ensureNotBlocked(account)
  if (decoded.extra?.admin === 'true') {
    const emails = await db.socialId.find({
      personUuid: decoded.account,
      type: SocialIdType.EMAIL,
      verifiedOn: { $gt: 0 }
    })
    if (!emails.some((email) => isAdminEmail(email.value))) throw forbidden()
  }
}

/**
 * Every `/admin` entry point, read or write. Requires an admin (or read-only billing admin) token
 * whose second factor is still fresh: `verifyAdminSession` stamps `extra.mfaAt`, and a plain login
 * token - or one older than ADMIN_SESSION_TTL_SEC - is refused.
 */
export function requireAdminSession (ctx: MeasureContext, token: string): Token {
  const decoded = decodeAdminToken(token)
  if (!isHumanAdminLogin(decoded)) {
    throw forbidden()
  }
  if (!hasAdminSession(decoded, ADMIN_SESSION_TTL_SEC)) {
    throw forbidden()
  }
  return decoded
}

/**
 * Consumes an admin OTP with a per-code attempt limit. Hitting the limit refuses every further
 * guess and keeps the code until it expires, so issuing a new one stays throttled by
 * OTP_RETRY_DELAY and a burst of guesses cannot be resumed.
 */
export async function verifyAdminOtpLimited (
  ctx: MeasureContext,
  db: AccountDB,
  token: string,
  otpCode: string
): Promise<void> {
  const { account, extra } = decodeAdminToken(token)
  if (extra?.adminSession === 'true') {
    await consumeAdminOtp(db, extra.adminEmail, 'operation', otpCode)
    return
  }
  const since = Date.now() - OTP_FAIL_WINDOW_SEC * 1000
  const recent = await db.adminAction.find({ actor: account, createdOn: { $gt: since } })
  // A freshly issued code starts its own budget: guesses against the previous one do not carry over.
  const issuedOn = recent.reduce((ts, a) => (a.action === 'otp_issued' ? Math.max(ts, a.createdOn) : ts), 0)
  const failures = recent.filter((a) => a.action === 'otp_failed' && a.createdOn > issuedOn)

  if (failures.length >= OTP_FAIL_LIMIT) {
    throw forbidden()
  }

  try {
    await verifyOperationOtp(ctx, db, token, otpCode, true)
  } catch (err: any) {
    await logAdminAction(ctx, db, token, 'otp_failed', undefined, undefined, {
      attempts: failures.length + 1
    })
    throw err
  }
}

/**
 * The single gate in front of every admin mutation: human admin, fresh session, rate-limited OTP.
 * Callers keep their own `logAdminAction` success entry - this only records refusals.
 */
export async function requireAdminOp (
  ctx: MeasureContext,
  db: AccountDB,
  token: string,
  action: string,
  otpCode: string,
  target?: string
): Promise<Token> {
  const decoded = decodeAdminToken(token)
  if (!isHumanAdmin(decoded) || decoded.extra?.adminOnly === 'true') {
    await logAdminAction(ctx, db, token, 'forbidden', target, undefined, { attempted: action })
    throw forbidden()
  }
  requireAdminSession(ctx, token)
  await checkAdminIdentity(db, decoded)
  await verifyAdminOtpLimited(ctx, db, token, otpCode)
  return decoded
}
