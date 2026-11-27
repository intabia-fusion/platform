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

import { randomInt, randomUUID, createHash, timingSafeEqual } from 'crypto'
import { type AccountUuid, type Branding, type MeasureContext } from '@hcengineering/core'
import platform, { PlatformError, Severity, Status } from '@hcengineering/platform'
import { ADMIN_SESSION_TTL_SEC, generateToken } from '@hcengineering/server-token'
import validateEmail from 'validator/lib/isEmail'
import { isAdminEmail, isBillingAdminEmail } from './admin'
import { type AccountDB, type OtpInfo } from './types'
import {
  ADMIN_OTP_TTL_SEC,
  cleanEmail,
  getAdminOtpDevCode,
  getOtpRetryDelayMs,
  OTP_MAX_ATTEMPTS,
  OTP_MISS_WAIT_MS,
  sendOtpEmail
} from './utils'

function forbidden (): PlatformError {
  return new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
}

function roleFor (email: string): 'admin' | 'billingAdmin' | undefined {
  if (isAdminEmail(email)) return 'admin'
  if (isBillingAdminEmail(email)) return 'billingAdmin'
}

function normalizedEmail (email: string): string {
  if (typeof email !== 'string') throw forbidden()
  const result = cleanEmail(email)
  if (
    result.startsWith('"') ||
    !validateEmail(result, { allow_utf8_local_part: false, allow_ip_domain: result.endsWith(']'), require_tld: false })
  ) {
    throw forbidden()
  }
  return result
}

function session (email: string): { account: AccountUuid, token: string } {
  const role = roleFor(email)
  if (role === undefined) throw forbidden()
  const account = randomUUID() as AccountUuid
  const now = Math.floor(Date.now() / 1000)
  return {
    account,
    token: generateToken(
      account,
      undefined,
      { adminSession: 'true', adminEmail: email, [role]: 'true', mfaAt: String(now) },
      undefined,
      { exp: now + ADMIN_SESSION_TTL_SEC }
    )
  }
}

export async function loginAdminWithPassword (
  db: AccountDB,
  params: { email: string, password: string }
): Promise<{ account: AccountUuid, token: string }> {
  const email = normalizedEmail(params.email)
  const role = roleFor(email)
  if (role === undefined) throw forbidden()
  const expected =
    role === 'admin' ? process.env.ADMIN_PASSWORD : role === 'billingAdmin' ? process.env.BILLING_PASSWORD : undefined
  const hash = (value: string): Buffer => createHash('sha256').update(value).digest()
  const valid =
    expected != null &&
    expected !== '' &&
    typeof params.password === 'string' &&
    params.password !== '' &&
    timingSafeEqual(hash(expected), hash(params.password))
  const allowed = await db.withEmailOtp(`admin-password:${email}`, async (state) => {
    const now = Date.now()
    if (state.misses >= OTP_MAX_ATTEMPTS && state.missedOn + OTP_MISS_WAIT_MS > now) return false
    if (valid) {
      state.misses = 0
      state.missedOn = 0
      return true
    }
    if (state.missedOn + OTP_MISS_WAIT_MS <= now) state.misses = 0
    state.misses++
    state.missedOn = now
    return false
  })
  if (!allowed) throw forbidden()
  return session(email)
}

export async function sendAdminOtp (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  email: string,
  purpose: 'login' | 'operation'
): Promise<OtpInfo> {
  // No mail transport on a dev stand: the fixed code stands in for the mailed one.
  if (getAdminOtpDevCode() !== undefined) return { sent: true, retryOn: Date.now() }
  const key = `admin-${purpose}:${email}`
  const code = randomInt(0, 1000000).toString().padStart(6, '0')
  const now = Date.now()
  const delay = getOtpRetryDelayMs()
  const result = await db.withEmailOtp(key, async (state) => {
    const lockedUntil = state.misses >= OTP_MAX_ATTEMPTS ? state.missedOn + OTP_MISS_WAIT_MS : 0
    const retryOn = Math.max(lockedUntil, state.expiresOn > now ? state.createdOn + delay : 0)
    if (retryOn > now) return { issued: false, retryOn }
    state.code = code
    state.createdOn = now
    state.expiresOn = now + ADMIN_OTP_TTL_SEC * 1000
    state.attempts = 0
    return { issued: true, retryOn: now + delay }
  })
  if (result.issued) {
    try {
      await sendOtpEmail(ctx, branding, code, email, 'admin')
    } catch (error) {
      await db.withEmailOtp(key, async (state) => {
        if (state.code === code && state.createdOn === now) {
          state.code = null
          state.createdOn = 0
          state.expiresOn = 0
        }
      })
      throw error
    }
  }
  return { sent: true, retryOn: result.retryOn }
}

export async function consumeAdminOtp (
  db: AccountDB,
  email: string,
  purpose: 'login' | 'operation',
  code: string
): Promise<void> {
  if (typeof code !== 'string' || code === '') {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
  }
  const devCode = getAdminOtpDevCode()
  if (devCode !== undefined) {
    if (code !== devCode) throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
    return
  }
  const now = Date.now()
  const valid = await db.withEmailOtp(`admin-${purpose}:${email}`, async (state) => {
    if (
      state.code === null ||
      state.expiresOn <= now ||
      state.attempts >= OTP_MAX_ATTEMPTS ||
      (state.misses >= OTP_MAX_ATTEMPTS && state.missedOn + OTP_MISS_WAIT_MS > now)
    ) {
      return false
    }
    state.attempts++
    if (typeof code !== 'string' || state.code !== code) {
      if (state.missedOn + OTP_MISS_WAIT_MS <= now) state.misses = 0
      state.misses++
      state.missedOn = now
      return false
    }
    state.code = null
    state.misses = 0
    state.missedOn = 0
    return true
  })
  if (!valid) throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
}

export async function sendAdminLoginCode (
  ctx: MeasureContext,
  db: AccountDB,
  branding: Branding | null,
  address: string
): Promise<OtpInfo> {
  const email = normalizedEmail(address)
  if (roleFor(email) === undefined) throw forbidden()
  return await sendAdminOtp(ctx, db, branding, email, 'login')
}

export async function createAdminSessionWithCode (
  db: AccountDB,
  address: string,
  code: string
): Promise<{ account: AccountUuid, token: string }> {
  const email = normalizedEmail(address)
  if (roleFor(email) === undefined) throw forbidden()
  await consumeAdminOtp(db, email, 'login', code)
  return session(email)
}
