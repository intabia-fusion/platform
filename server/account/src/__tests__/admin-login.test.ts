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

import { setMetadata } from '@hcengineering/platform'
import { decodeAdminToken, decodeToken } from '@hcengineering/server-token'
import { consumeAdminOtp, sendAdminOtp } from '../adminLogin'
import { checkAdminIdentity, requireAdminSession } from '../adminOp'
import { accountPlugin } from '../plugin'
import { sendOtpEmail } from '../utils'
import { confirmEmailOtp, getMethods, requestEmailOtp, validateOtp } from '../operations'
import { getAdminLoginInfo } from '../serviceOperations'

jest.mock('../utils', () => ({ ...jest.requireActual('../utils'), sendOtpEmail: jest.fn() }))

const ctx: any = { warn: jest.fn(), info: jest.fn(), error: jest.fn() }
const states = new Map<string, any>()
const db: any = {
  socialId: { findOne: jest.fn(async () => null) },
  account: { findOne: jest.fn(async () => null) },
  person: { findOne: jest.fn(async () => ({ uuid: 'existing' })) },
  withEmailOtp: async (key: string, fn: any) => {
    const state = states.get(key) ?? { code: null, createdOn: 0, expiresOn: 0, attempts: 0, misses: 0, missedOn: 0 }
    states.set(key, state)
    return await fn(state)
  }
}

async function adminLogin (email: string, password: string): Promise<{ account: any, token: string }> {
  const method = getMethods(false, false).login
  if (method === undefined) throw new Error('Missing login')
  const response = await method(ctx, db, null, { id: 1, params: { email, password } }, 'stale-token')
  if (response.error !== undefined) throw new Error(response.error.code)
  return response.result
}

beforeEach(() => {
  states.clear()
  jest.clearAllMocks()
  process.env.ADMIN_EMAILS = 'admin@example.com'
  process.env.BILLING_EMAILS = 'billing@example.com'
  process.env.ADMIN_PASSWORD = 'admin-secret'
  process.env.BILLING_PASSWORD = 'billing-secret'
})

afterAll(() => {
  delete process.env.ADMIN_EMAILS
  delete process.env.BILLING_EMAILS
  delete process.env.ADMIN_PASSWORD
  delete process.env.BILLING_PASSWORD
})

test('configured local admin can log in with a password', async () => {
  process.env.ADMIN_EMAILS = 'admin@selfhost'
  process.env.ADMIN_PASSWORD = '1234'
  const { token } = await adminLogin('admin@selfhost', '1234')
  expect(decodeAdminToken(token).extra?.adminEmail).toBe('admin@selfhost')
})

test('configured local admin can log in with an emailed OTP', async () => {
  process.env.ADMIN_EMAILS = 'admin@selfhost'
  const methods = getMethods(false, false)
  const request = await methods.requestEmailOtp?.(
    ctx,
    db,
    null,
    { id: 1, params: { email: 'admin@selfhost' } },
    undefined
  )
  expect(request.error).toBeUndefined()
  const code = states.get('admin-login:admin@selfhost').code
  expect(sendOtpEmail).toHaveBeenCalledWith(ctx, null, code, 'admin@selfhost', 'admin')
  const confirmation = await methods.confirmEmailOtp?.(
    ctx,
    db,
    null,
    { id: 2, params: { email: 'admin@selfhost', code } },
    undefined
  )
  expect(confirmation.error).toBeUndefined()
  expect(decodeAdminToken(confirmation.result.token).extra?.adminEmail).toBe('admin@selfhost')
})

test('fixed dev code stands in for the admin code when nothing is mailed', async () => {
  setMetadata(accountPlugin.metadata.AdminOtpDevCode, '000000')
  try {
    await expect(sendAdminOtp(ctx, db, null, 'admin@selfhost', 'operation')).resolves.toMatchObject({ sent: true })
    expect(sendOtpEmail).not.toHaveBeenCalled()
    await expect(consumeAdminOtp(db, 'admin@selfhost', 'operation', '123456')).rejects.toThrow()
    await expect(consumeAdminOtp(db, 'admin@selfhost', 'operation', '000000')).resolves.toBeUndefined()
  } finally {
    setMetadata(accountPlugin.metadata.AdminOtpDevCode, undefined)
  }
})

test('local email remains invalid for ordinary signup and unconfigured admin login', async () => {
  await expect(requestEmailOtp(ctx, db, null, '', { email: 'admin@selfhost' })).rejects.toThrow()
  await expect(adminLogin('admin@selfhost', '1234')).rejects.toThrow()
})

test.each([
  ['admin@example.com', undefined, false, true],
  ['billing@example.com', undefined, false, true],
  ['user@example.com', undefined, false, false],
  ['admin@example.com', { consent: { personalData: true, rules: true } }, false, false],
  ['admin@example.com', { intent: { kind: 'workspace' } }, false, false],
  ['admin@example.com', undefined, true, false]
])('existing %s OTP session respects login scope', async (email, details, legacy, hasSession) => {
  const account = { uuid: 'f9f56f99-94af-4536-8c4e-acbc10e3926d' }
  const socialId = { _id: 'social-id', personUuid: account.uuid, value: email, type: 'email' }
  const state = { code: '123456', expiresOn: Date.now() + 60000, attempts: 0, misses: 0, missedOn: 0 }
  const accountDb: any = {
    account: { findOne: jest.fn(async () => account), update: jest.fn() },
    person: { findOne: jest.fn(async () => ({ uuid: account.uuid, firstName: 'Test', lastName: 'User' })) },
    socialId: { findOne: jest.fn(async () => socialId), find: jest.fn(async () => []), update: jest.fn() },
    adminAction: { insertOne: jest.fn() },
    resetEmailOtpMisses: jest.fn(),
    withEmailOtp: async (_email: string, fn: any) =>
      await fn(state, async () => ({ account, socialId, created: false }))
  }
  const params = { email, code: '123456', ...details }
  const result = legacy
    ? await validateOtp(ctx, accountDb, null, '', params)
    : await confirmEmailOtp(ctx, accountDb, null, '', params as any)
  expect(decodeToken(result.token as string).account).toBe(account.uuid)
  if (hasSession) {
    expect(requireAdminSession(ctx, result.token as string).account).toBe(account.uuid)
    expect(accountDb.adminAction.insertOne).toHaveBeenCalledWith(expect.objectContaining({ action: 'admin_session' }))
  } else {
    expect(() => requireAdminSession(ctx, result.token as string)).toThrow()
    expect(accountDb.adminAction.insertOne).not.toHaveBeenCalled()
  }
})

test.each([
  [' Admin@Example.com ', 'admin-secret', 'admin'],
  [' BILLING@example.com ', 'billing-secret', 'billingAdmin']
])('password login grants scoped %s session', async (email, password, role) => {
  const { token } = await adminLogin(email, password)
  const decoded = decodeAdminToken(token)
  expect(decoded.extra).toMatchObject({ adminSession: 'true', [role]: 'true', adminEmail: email.trim().toLowerCase() })
  expect(() => decodeToken(token)).toThrow()
  await expect(checkAdminIdentity(db, decoded)).resolves.toBeUndefined()
  process.env[role === 'admin' ? 'ADMIN_EMAILS' : 'BILLING_EMAILS'] = ''
  await expect(checkAdminIdentity(db, decoded)).rejects.toThrow()
})

test('password rejects unconfigured, wrong and unknown credentials without creating accounts', async () => {
  delete process.env.ADMIN_PASSWORD
  await expect(adminLogin('admin@example.com', '')).rejects.toThrow()
  await expect(adminLogin('billing@example.com', 'bad')).rejects.toThrow()
  await expect(adminLogin('other@example.com', 'x')).rejects.toThrow()
  expect(states.has('admin-password:other@example.com')).toBe(false)
})

test('existing blocked account does not fall back to the admin password', async () => {
  db.socialId.findOne.mockResolvedValueOnce({ personUuid: 'existing' })
  db.account.findOne.mockResolvedValueOnce({ uuid: 'existing', blockedOn: Date.now() })
  await expect(adminLogin('admin@example.com', 'admin-secret')).rejects.toThrow()
  expect(states.has('admin-password:admin@example.com')).toBe(false)
})

test('existing account rejects the admin role password when its own password differs', async () => {
  db.socialId.findOne.mockResolvedValueOnce({ personUuid: 'existing' })
  db.account.findOne.mockResolvedValueOnce({ uuid: 'existing' })
  await expect(adminLogin('admin@example.com', 'admin-secret')).rejects.toThrow()
  expect(states.has('admin-password:admin@example.com')).toBe(false)
})

test('admin OTP routing preserves signup and existing accounts', async () => {
  const methods = getMethods(true, true)
  const signup = await methods.requestEmailOtp?.(
    ctx,
    db,
    null,
    {
      id: 1,
      params: { email: 'admin@example.com', consent: { personalData: true, rules: true } }
    },
    undefined
  )
  expect(signup.error).toBeUndefined()
  expect(states.has('admin@example.com')).toBe(true)
  expect(states.has('admin-login:admin@example.com')).toBe(false)
  states.clear()
  db.socialId.findOne.mockResolvedValueOnce({ personUuid: 'existing' })
  db.account.findOne.mockResolvedValueOnce({ uuid: 'existing' })
  const login = await methods.requestEmailOtp?.(
    ctx,
    db,
    null,
    {
      id: 2,
      params: { email: 'admin@example.com' }
    },
    undefined
  )
  expect(login.error).toBeUndefined()
  expect(states.has('admin@example.com')).toBe(true)
  expect(states.has('admin-login:admin@example.com')).toBe(false)
})

test.each(['requestEmailOtp', 'confirmEmailOtp'] as const)('%s refuses public OTP when disabled', async (method) => {
  const request = { id: 8, method, params: { email: 'user@example.com' } }
  const response = await getMethods(false, false)[method]?.(ctx, db, null, request, undefined)
  expect(response.error.code).toBe('platform:status:UnknownMethod')
  expect(response.error.params).toEqual({ method })
  expect(response.id).toBe(8)
})

test('password and OTP guesses remain limited across repeated attempts', async () => {
  for (let i = 0; i < 5; i++) {
    await expect(adminLogin('admin@example.com', 'bad')).rejects.toThrow()
  }
  await expect(adminLogin('admin@example.com', 'admin-secret')).rejects.toThrow()
  const methods = getMethods(false, false)
  await methods.requestEmailOtp?.(ctx, db, null, { id: 1, params: { email: 'admin@example.com' } }, undefined)
  const code = states.get('admin-login:admin@example.com').code
  for (let i = 0; i < 5; i++) {
    const result = await methods.confirmEmailOtp?.(
      ctx,
      db,
      null,
      {
        id: 1,
        params: { email: 'admin@example.com', code: 'wrong' }
      },
      undefined
    )
    expect(result.error).toBeDefined()
  }
  const result = await methods.confirmEmailOtp?.(
    ctx,
    db,
    null,
    {
      id: 1,
      params: { email: 'admin@example.com', code }
    },
    undefined
  )
  expect(result.error).toBeDefined()
})

test('public OTP cannot consume reserved admin keys and admin OTP stays enabled without public OTP', async () => {
  const email = 'admin-login:admin@example.com'
  await expect(confirmEmailOtp(ctx, db, null, '', { email, code: '123456' })).rejects.toThrow()
  await expect(validateOtp(ctx, db, null, '', { email, code: '123456', action: 'verify' })).rejects.toThrow()
  expect(states.has(email)).toBe(false)
  expect(getMethods(false, false).requestEmailOtp).toBeDefined()
  expect(getMethods(false, false).confirmEmailOtp).toBeDefined()
})

test('scoped billing session cannot access normal RPC or mutate admin data', async () => {
  const { token } = await adminLogin('billing@example.com', 'billing-secret')
  const methods = getMethods(false, false)
  const request = { id: 1, params: {} }
  const normal = await methods.getUserWorkspaces?.(ctx, db, null, request, token)
  const mutation = await methods.adminCreateAccount?.(
    ctx,
    db,
    null,
    {
      id: 2,
      params: {
        accounts: [{ email: 'new@example.com', password: 'password', firstName: 'New', lastName: 'User' }],
        otpCode: '123456'
      }
    },
    token
  )
  expect(normal.error.code).toBe('platform:status:Forbidden')
  expect(mutation.error.code).toBe('platform:status:Forbidden')
  await expect(getAdminLoginInfo(ctx, db, null, token)).resolves.toMatchObject({ token })
  process.env.BILLING_EMAILS = ''
  await expect(getAdminLoginInfo(ctx, db, null, token)).rejects.toThrow()
})

test.each(['admin@example.com', 'billing@example.com'])(
  'login and operation codes are independent and single-use for %s',
  async (email) => {
    delete process.env.ADMIN_PASSWORD
    delete process.env.BILLING_PASSWORD
    const methods = getMethods(false, false)
    const request = await methods.requestEmailOtp?.(ctx, db, null, { id: 1, params: { email } }, 'stale-token')
    expect(request.error).toBeUndefined()
    const loginCode = states.get(`admin-login:${email}`).code
    await sendAdminOtp(ctx, db, null, email, 'operation')
    const operationCode = states.get(`admin-operation:${email}`).code
    expect(sendOtpEmail).toHaveBeenCalledTimes(2)
    const confirmation = await methods.confirmEmailOtp?.(
      ctx,
      db,
      null,
      { id: 2, params: { email, code: loginCode } },
      'stale-token'
    )
    expect(confirmation.error).toBeUndefined()
    const { token } = confirmation.result
    expect(decodeAdminToken(token).extra?.adminEmail).toBe(email)
    const repeated = await methods.confirmEmailOtp?.(
      ctx,
      db,
      null,
      { id: 3, params: { email, code: loginCode } },
      undefined
    )
    expect(repeated.error).toBeDefined()
    await expect(consumeAdminOtp(db, email, 'operation', operationCode)).resolves.toBeUndefined()
    await expect(consumeAdminOtp(db, email, 'operation', operationCode)).rejects.toThrow()
  }
)
