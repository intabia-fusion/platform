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

import { type AccountUuid, type MeasureContext } from '@hcengineering/core'
import platform, { PlatformError, Severity, Status } from '@hcengineering/platform'

import { ensureNotBlocked, logAdminAction, verifyPassword } from '../utils'
import { adminCreateAccount, adminSetAccountBlocked } from '../serviceOperations'
import { confirm } from '../operations'
import { requireAdminOp } from '../adminOp'
import { decodeTokenVerbose } from '@hcengineering/server-token'
import type { AccountDB } from '../types'

jest.mock('@hcengineering/server-token', () => ({
  ...jest.requireActual('@hcengineering/server-token'),
  decodeTokenVerbose: jest.fn(),
  generateToken: jest.fn(() => 'new-token')
}))

jest.mock('../adminOp', () => ({
  requireAdminOp: jest.fn(),
  requireAdminSession: jest.fn(),
  isHumanAdminLogin: jest.fn(),
  verifyAdminOtpLimited: jest.fn()
}))

jest.mock('../utils', () => ({
  ...jest.requireActual('../utils'),
  logAdminAction: jest.fn(),
  confirmEmail: jest.fn(async () => ({ _id: 'sid' })),
  confirmHulyIds: jest.fn()
}))

const ctx = { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as unknown as MeasureContext
const admin = 'admin-1' as AccountUuid
const target = 'user-1' as AccountUuid

function fakeDb (account: { uuid: AccountUuid, blockedOn?: number } | null): { db: AccountDB, row: any } {
  const row: any = account
  const db = {
    account: {
      findOne: async () => row,
      update: async (_query: any, ops: any) => {
        Object.assign(row, ops)
      }
    },
    person: { findOne: async () => ({ uuid: target, firstName: 'A', lastName: 'B' }) },
    setLicensedAccountBlocked: async (_uuid: AccountUuid, blocked: boolean) => {
      row.blockedOn = blocked ? Date.now() : undefined
    }
  } as unknown as AccountDB

  return { db, row }
}

describe('ensureNotBlocked', () => {
  it('lets a normal account through', () => {
    expect(() => {
      ensureNotBlocked({ blockedOn: undefined })
    }).not.toThrow()
    expect(() => {
      ensureNotBlocked(null)
    }).not.toThrow()
  })

  it('refuses a blocked one', () => {
    try {
      ensureNotBlocked({ blockedOn: Date.now() })
      fail('should have thrown')
    } catch (err: any) {
      expect(err).toBeInstanceOf(PlatformError)
      expect(err.status.code).toBe(platform.status.AccountBlocked)
    }
  })
})

describe('adminSetAccountBlocked', () => {
  beforeEach(() => {
    ;(requireAdminOp as jest.Mock).mockReset()
    ;(requireAdminOp as jest.Mock).mockResolvedValue({ account: admin, extra: { admin: 'true' } })
  })

  it('stamps and clears blockedOn', async () => {
    const { db, row } = fakeDb({ uuid: target })

    await adminSetAccountBlocked(ctx, db, null, 'token', { accountUuid: target, blocked: true, otpCode: '1' })
    expect(row.blockedOn).toBeGreaterThan(0)

    await adminSetAccountBlocked(ctx, db, null, 'token', { accountUuid: target, blocked: false, otpCode: '1' })
    expect(row.blockedOn).toBeUndefined()
  })

  it('refuses to block the admin who asks', async () => {
    const { db } = fakeDb({ uuid: admin })

    await expect(
      adminSetAccountBlocked(ctx, db, null, 'token', { accountUuid: admin, blocked: true, otpCode: '1' })
    ).rejects.toBeInstanceOf(PlatformError)
  })

  it.each([undefined, '', { $ne: 'x' }])('refuses accountUuid %p', async (accountUuid) => {
    const { db, row } = fakeDb({ uuid: target })

    await expect(
      adminSetAccountBlocked(ctx, db, null, 'token', {
        accountUuid: accountUuid as unknown as AccountUuid,
        blocked: true,
        otpCode: '1'
      })
    ).rejects.toBeInstanceOf(PlatformError)
    expect(row.blockedOn).toBeUndefined()
  })

  it('refuses an unknown account', async () => {
    const { db } = fakeDb(null)

    await expect(
      adminSetAccountBlocked(ctx, db, null, 'token', { accountUuid: target, blocked: true, otpCode: '1' })
    ).rejects.toBeInstanceOf(PlatformError)
  })
})

describe('a blocked account gets no token', () => {
  beforeEach(() => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: target, extra: { confirmEmail: 'a@b.c' } })
  })

  // The confirmation link outlives the block, so `confirm` must not hand out a fresh token.
  it('refuses an old confirmation link', async () => {
    const db = {
      account: { findOne: async () => ({ uuid: target, blockedOn: Date.now() }) },
      person: { findOne: async () => ({ uuid: target, firstName: 'A', lastName: 'B' }) },
      shortLink: { deleteMany: async () => {} }
    } as unknown as AccountDB
    await expect(confirm(ctx, db, null, 'token')).rejects.toBeInstanceOf(PlatformError)
  })
})

describe('adminCreateAccount', () => {
  const person = {
    email: 'person@example.com',
    password: 'Secret123!',
    firstName: 'First',
    lastName: 'Last'
  }
  const params = { accounts: [person], otpCode: '123456' }
  const createEmailAccount = jest.fn()
  const db = { createEmailAccount } as unknown as AccountDB

  beforeEach(() => {
    jest.clearAllMocks()
    ;(requireAdminOp as jest.Mock).mockResolvedValue({ account: admin, extra: { admin: 'true' } })
    createEmailAccount.mockResolvedValue({ account: target, socialId: 'sid' })
  })

  it('requires an admin operation and audits account creation without secrets', async () => {
    await adminCreateAccount(ctx, db, null, 'token', params)
    expect(requireAdminOp).toHaveBeenCalledWith(ctx, db, 'token', 'create_account', params.otpCode)
    const created = createEmailAccount.mock.calls[0][0]
    expect(created).toMatchObject({ email: person.email, firstName: person.firstName, blocked: false, confirmed: true })
    expect(verifyPassword(person.password, created.password.hash, created.password.salt)).toBe(true)
    expect(logAdminAction).toHaveBeenCalledWith(ctx, db, 'token', 'create_account', target, person.email)
  })

  it('does not create an account when authorization fails', async () => {
    ;(requireAdminOp as jest.Mock).mockRejectedValueOnce(new Error('forbidden'))
    await expect(adminCreateAccount(ctx, db, null, 'token', params)).rejects.toThrow('forbidden')
    expect(createEmailAccount).not.toHaveBeenCalled()
  })

  it('skips existing accounts and creates the remaining accounts', async () => {
    const createEmailAccount = jest
      .fn()
      .mockResolvedValueOnce({ account: target })
      .mockRejectedValueOnce(new PlatformError(new Status(Severity.ERROR, platform.status.AccountAlreadyExists, {})))
      .mockResolvedValueOnce({ account: 'user-3' })
    const batchDb = { createEmailAccount } as unknown as AccountDB
    const accounts = [person, { ...person, email: 'existing@example.com' }, { ...person, email: 'new@example.com' }]
    await adminCreateAccount(ctx, batchDb, null, 'token', { accounts, otpCode: '123456' })
    expect(createEmailAccount).toHaveBeenCalledTimes(3)
    expect(requireAdminOp).toHaveBeenCalledTimes(1)
    expect(logAdminAction).toHaveBeenCalledTimes(2)
  })

  it('propagates unexpected errors after auditing previously created accounts', async () => {
    createEmailAccount
      .mockResolvedValueOnce({ account: target })
      .mockRejectedValueOnce(new Error('database unavailable'))
    const accounts = [person, { ...person, email: 'other@example.com' }]
    await expect(adminCreateAccount(ctx, db, null, 'token', { accounts, otpCode: '123456' })).rejects.toThrow(
      'database unavailable'
    )
    expect(logAdminAction).toHaveBeenCalledTimes(1)
  })

  it('skips a concurrent duplicate only when the email has an account', async () => {
    createEmailAccount.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: '23505' }))
    const raceDb = {
      createEmailAccount,
      socialId: { findOne: jest.fn().mockResolvedValue({ personUuid: target }) },
      account: { findOne: jest.fn().mockResolvedValue({ uuid: target }) }
    } as unknown as AccountDB
    await expect(adminCreateAccount(ctx, raceDb, null, 'token', params)).resolves.toBeUndefined()
    expect(logAdminAction).not.toHaveBeenCalled()
  })

  it('propagates an unrelated unique constraint error', async () => {
    createEmailAccount.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: '23505' }))
    const raceDb = {
      createEmailAccount,
      socialId: { findOne: jest.fn().mockResolvedValue(null) }
    } as unknown as AccountDB
    await expect(adminCreateAccount(ctx, raceDb, null, 'token', params)).rejects.toThrow('duplicate')
  })

  it('consumes one operation OTP for a batch and hashes each password', async () => {
    const second = { ...person, email: ' SECOND@example.com ', password: 'OtherSecret123!', blocked: true }
    createEmailAccount.mockResolvedValueOnce({ account: target }).mockResolvedValueOnce({ account: 'user-2' })
    await adminCreateAccount(ctx, db, null, 'token', { accounts: [person, second], otpCode: '123456' })
    expect(requireAdminOp).toHaveBeenCalledTimes(1)
    const created = createEmailAccount.mock.calls[1][0]
    expect(created).toMatchObject({ email: 'second@example.com', blocked: true })
    expect(verifyPassword(second.password, created.password.hash, created.password.salt)).toBe(true)
    expect(verifyPassword(person.password, created.password.hash, created.password.salt)).toBe(false)
    expect(logAdminAction).toHaveBeenCalledTimes(2)
  })

  it.each([
    { accounts: [] },
    { accounts: Array.from({ length: 101 }, () => person) },
    { accounts: [person, { ...person, email: ' PERSON@example.com ' }] },
    { accounts: [{ ...person, email: 'not-an-email' }] }
  ])('rejects invalid batches before consuming OTP', async ({ accounts }) => {
    await expect(adminCreateAccount(ctx, db, null, 'token', { accounts, otpCode: '123456' })).rejects.toBeInstanceOf(
      PlatformError
    )
    expect(requireAdminOp).not.toHaveBeenCalled()
    expect(createEmailAccount).not.toHaveBeenCalled()
  })
})
