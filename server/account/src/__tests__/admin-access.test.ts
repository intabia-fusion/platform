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

import {
  type MeasureContext,
  type WorkspaceUuid,
  readOnlyGuestAccountUuid,
  SocialIdType,
  systemAccountUuid
} from '@hcengineering/core'
import platform, { PlatformError, Status, Severity } from '@hcengineering/platform'
import { decodeTokenVerbose } from '@hcengineering/server-token'

import { type AccountDB } from '../types'
import * as utils from '../utils'
import { getLicenseInfo } from '../operations'
import {
  listWorkspaces,
  listWorkspacesPaged,
  getWorkspacesSummary,
  listAccounts,
  getPaymentOperations,
  getPaymentMonthlyStats,
  performWorkspaceOperation,
  listAdminActions,
  adminReleaseSocialId,
  adminDeletePerson,
  getAccountAccessHistory,
  getServiceMethods
} from '../serviceOperations'

jest.mock('@hcengineering/platform', () => {
  const actual = jest.requireActual('@hcengineering/platform')
  return {
    ...actual,
    ...actual.default,
    getMetadata: jest.fn(),
    translate: jest.fn((id, params) => `${id} << ${JSON.stringify(params)}`)
  }
})

jest.mock('@hcengineering/server-token', () => ({
  TokenError: jest.requireActual('@hcengineering/server-token').TokenError,
  isHumanAdmin: jest.requireActual('@hcengineering/server-token').isHumanAdmin,
  hasAdminSession: jest.requireActual('@hcengineering/server-token').hasAdminSession,
  ADMIN_SESSION_TTL_SEC: jest.requireActual('@hcengineering/server-token').ADMIN_SESSION_TTL_SEC,
  decodeTokenVerbose: jest.fn(),
  decodeAdminToken: jest.fn((token) => (decodeTokenVerbose as jest.Mock)(undefined, token)),
  generateToken: jest.fn()
}))

const forbidden = new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))

const mockCtx = { error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as MeasureContext
const mockBranding = null
const mockToken = 'test-token'

/** Admin entry points demand a second factor stamped within ADMIN_SESSION_TTL_SEC. */
const freshMfa = (): string => String(Math.floor(Date.now() / 1000))
const ADMIN = { account: 'admin-acc', extra: { admin: 'true', mfaAt: freshMfa() } }
const BILLING = { account: 'billing-acc', extra: { billingAdmin: 'true', mfaAt: freshMfa() } }
const NO_SESSION = { account: 'admin-acc', extra: { admin: 'true' } }
const STALE_SESSION = {
  account: 'admin-acc',
  extra: { admin: 'true', mfaAt: String(Math.floor(Date.now() / 1000) - 43200 - 60) }
}
const REGULAR = { account: 'acc', workspace: 'ws', extra: {} }

/** Minimal db for the OTP rate limiter inside requireAdminOp. */
function limiterDb (rest: object = {}): AccountDB {
  return {
    adminAction: { find: jest.fn().mockResolvedValue([]) },
    account: { findOne: jest.fn().mockResolvedValue({ uuid: 'admin-acc' }) },
    socialId: { find: jest.fn().mockResolvedValue([{ value: 'admin@example.com' }]) },
    ...rest
  } as unknown as AccountDB
}

function setToken (payload: object): void {
  ;(decodeTokenVerbose as jest.Mock).mockReturnValue(payload)
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.ADMIN_EMAILS = 'admin@example.com'
})

describe('billing read-only admin - read access', () => {
  test('license account count requires an admin session and explicit request', async () => {
    const db = limiterDb({ countLicensedAccounts: jest.fn().mockResolvedValue(7) })
    setToken(REGULAR)
    expect(await getLicenseInfo(mockCtx, db, null, mockToken)).not.toHaveProperty('activeUsers')
    expect(await getLicenseInfo(mockCtx, db, null, mockToken, null)).not.toHaveProperty('activeUsers')
    await expect(getLicenseInfo(mockCtx, db, null, mockToken, { includeActiveUsers: true })).rejects.toThrow(forbidden)
    setToken(NO_SESSION)
    await expect(getLicenseInfo(mockCtx, db, null, mockToken, { includeActiveUsers: true })).rejects.toThrow(forbidden)
    setToken(ADMIN)
    expect(await getLicenseInfo(mockCtx, db, null, mockToken)).toEqual({
      edition: 'dev',
      canRunPayment: false,
      maxUsers: 0
    })
    expect(await getLicenseInfo(mockCtx, db, null, mockToken, { includeActiveUsers: true })).toEqual({
      maxUsers: 0,
      activeUsers: 7
    })
    expect(db.countLicensedAccounts).toHaveBeenCalledTimes(1)
  })

  const getWorkspacesSpy = jest.spyOn(utils, 'getWorkspaces')

  afterAll(() => {
    getWorkspacesSpy.mockRestore()
  })

  test('listWorkspaces: billing allowed, regular forbidden', async () => {
    getWorkspacesSpy.mockResolvedValue([])
    const db = {} as unknown as AccountDB

    setToken(BILLING)
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual([])

    setToken(ADMIN)
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual([])

    setToken(REGULAR)
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)
  })

  test('getAccountAccessHistory: admin session only, logs the PII read', async () => {
    const account = '38b2375a-d255-46f7-95b3-d561f51664bf'
    const rows = [{ accountUuid: account, ip: '203.0.113.7', userAgent: 'ua', operation: 'login', createdOn: 42 }]
    const db = limiterDb({
      accountAccess: { find: jest.fn().mockResolvedValue(rows) },
      adminAction: { find: jest.fn().mockResolvedValue([]), insertOne: jest.fn() }
    })

    setToken(NO_SESSION)
    await expect(
      getAccountAccessHistory(mockCtx, db, mockBranding, mockToken, { account: account as any })
    ).rejects.toThrow(forbidden)

    setToken(ADMIN)
    await expect(
      getAccountAccessHistory(mockCtx, db, mockBranding, mockToken, { account: account as any })
    ).resolves.toEqual(rows)
    expect(db.accountAccess.find).toHaveBeenCalledWith({ accountUuid: account }, { createdOn: 'descending' }, 10)
    expect(db.adminAction.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'read_account_access', target: account })
    )
  })

  test('listWorkspaces: the github pod passes, a GitHub image guest token with its name does not', async () => {
    getWorkspacesSpy.mockResolvedValue([])
    const db = {} as unknown as AccountDB

    setToken({ account: systemAccountUuid, extra: { service: 'github' } })
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual([])

    setToken({
      account: 'guest-acc',
      workspace: 'ws',
      extra: { service: 'github', linkId: 'guest-acc', guest: 'true' }
    })
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)
  })

  test('listWorkspaces: the love pod passes, an old love guest link does not', async () => {
    getWorkspacesSpy.mockResolvedValue([])
    const db = {} as unknown as AccountDB

    setToken({ account: systemAccountUuid, extra: { service: 'love' } })
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual([])

    setToken({
      account: readOnlyGuestAccountUuid,
      workspace: 'ws',
      extra: { service: 'love', meetingId: 'meeting-1', workspaceUrl: 'ws-url' }
    })
    await expect(listWorkspaces(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)
  })

  test('listWorkspacesPaged: billing allowed, regular forbidden', async () => {
    const db = limiterDb({
      listWorkspacesPaged: jest.fn().mockResolvedValue({ workspaces: [], total: 0 })
    })

    setToken(BILLING)
    await expect(listWorkspacesPaged(mockCtx, db, mockBranding, mockToken, {} as any)).resolves.toEqual({
      workspaces: [],
      total: 0
    })
    expect(db.listWorkspacesPaged).toHaveBeenCalled()

    setToken(REGULAR)
    await expect(listWorkspacesPaged(mockCtx, db, mockBranding, mockToken, {} as any)).rejects.toThrow(forbidden)
  })

  test('getWorkspacesSummary: billing allowed, regular forbidden', async () => {
    const db = limiterDb({ getWorkspacesSummary: jest.fn().mockResolvedValue({}) })

    setToken(BILLING)
    await expect(getWorkspacesSummary(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual({})

    setToken(REGULAR)
    await expect(getWorkspacesSummary(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)
  })

  test('listAccounts: billing allowed, regular forbidden', async () => {
    const db = limiterDb({ listAccounts: jest.fn().mockResolvedValue([]) })

    setToken(BILLING)
    await expect(listAccounts(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual([])

    setToken(REGULAR)
    await expect(listAccounts(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)
  })

  test('listAccounts: filter is passed through to db', async () => {
    const listFn = jest.fn().mockResolvedValue([])
    const db = limiterDb({ listAccounts: listFn })

    setToken(BILLING)
    const filter = { noWorkspaces: true, inactiveDays: 7 }
    await listAccounts(mockCtx, db, mockBranding, mockToken, { search: 'a@b.c', limit: 10, filter })

    expect(listFn).toHaveBeenCalledWith('a@b.c', undefined, 10, undefined, filter, undefined)
  })

  test('getPaymentOperations: billing allowed, regular forbidden', async () => {
    const db = limiterDb({ getPaymentOperations: jest.fn().mockResolvedValue([]) })

    setToken(BILLING)
    await expect(getPaymentOperations(mockCtx, db, mockBranding, mockToken, {} as any)).resolves.toEqual([])

    setToken(REGULAR)
    await expect(getPaymentOperations(mockCtx, db, mockBranding, mockToken, {} as any)).rejects.toThrow(forbidden)
  })

  test('getPaymentMonthlyStats: billing allowed, regular forbidden', async () => {
    const db = limiterDb({ getPaymentMonthlyStats: jest.fn().mockResolvedValue([]) })

    setToken(BILLING)
    await expect(getPaymentMonthlyStats(mockCtx, db, mockBranding, mockToken, { from: 0, to: 1 })).resolves.toEqual([])

    setToken(REGULAR)
    await expect(getPaymentMonthlyStats(mockCtx, db, mockBranding, mockToken, { from: 0, to: 1 })).rejects.toThrow(
      forbidden
    )
  })
})

describe('admin account actions', () => {
  const verifyOtpSpy = jest.spyOn(utils, 'verifyOperationOtp')
  const logSpy = jest.spyOn(utils, 'logAdminAction')
  const releaseSpy = jest.spyOn(utils, 'doReleaseSocialId')

  beforeEach(() => {
    verifyOtpSpy.mockResolvedValue(undefined)
    logSpy.mockResolvedValue(undefined)
    releaseSpy.mockResolvedValue({} as any)
  })

  afterAll(() => {
    verifyOtpSpy.mockRestore()
    logSpy.mockRestore()
    releaseSpy.mockRestore()
  })

  test('listAdminActions: billing allowed, regular forbidden', async () => {
    const db = limiterDb({ listAdminActions: jest.fn().mockResolvedValue({ actions: [], total: 0 }) })

    setToken(BILLING)
    await expect(listAdminActions(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual({
      actions: [],
      total: 0
    })

    setToken(REGULAR)
    await expect(listAdminActions(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)
  })

  test('adminReleaseSocialId: admin cannot cut their own login, others are logged', async () => {
    const db = limiterDb()
    const params = { personUuid: 'admin-acc' as any, type: SocialIdType.EMAIL, value: 'a@b.c', otpCode: '1' }

    setToken(ADMIN)
    await expect(adminReleaseSocialId(mockCtx, db, mockBranding, mockToken, params)).rejects.toThrow(forbidden)

    await adminReleaseSocialId(mockCtx, db, mockBranding, mockToken, { ...params, personUuid: 'other' as any })
    expect(releaseSpy).toHaveBeenCalledWith(db, 'other', SocialIdType.EMAIL, 'a@b.c', 'admin-acc', true)
    expect(logSpy).toHaveBeenCalledWith(
      mockCtx,
      db,
      mockToken,
      'release_social_id',
      'other',
      `${SocialIdType.EMAIL}:a@b.c`
    )
  })

  test('adminDeletePerson: refuses a person that already has an account', async () => {
    const deletePerson = jest.fn()
    const db = limiterDb({
      person: { findOne: jest.fn().mockResolvedValue({ uuid: 'p1', firstName: 'A', lastName: 'B' }) },
      account: { findOne: jest.fn().mockResolvedValue({ uuid: 'p1' }) },
      socialId: {
        find: jest
          .fn()
          .mockImplementation(async ({ personUuid }) =>
            personUuid === 'admin-acc' ? [{ value: 'admin@example.com' }] : []
          )
      },
      deletePerson
    })

    setToken(ADMIN)
    await expect(
      adminDeletePerson(mockCtx, db, mockBranding, mockToken, { personUuid: 'p1' as any, otpCode: '1' })
    ).rejects.toThrow(PlatformError)
    expect(deletePerson).not.toHaveBeenCalled()

    // Unfinished signup: no account row -> purged and audited
    ;(db.account.findOne as jest.Mock).mockImplementation(async ({ uuid }) => (uuid === 'admin-acc' ? { uuid } : null))
    await adminDeletePerson(mockCtx, db, mockBranding, mockToken, { personUuid: 'p1' as any, otpCode: '1' })
    expect(deletePerson).toHaveBeenCalledWith('p1')
    expect(logSpy).toHaveBeenCalledWith(mockCtx, db, mockToken, 'delete_person', 'p1', 'A B', { socialIds: [] })
  })
})

describe('admin session freshness', () => {
  test('admin-only token cannot reach workspace, payment, audit or account creation methods', async () => {
    const methods = getServiceMethods()
    setToken({ account: 'admin-acc', extra: { adminOnly: 'true', mfaAt: freshMfa() } })
    for (const name of [
      'listWorkspacesPaged',
      'getRegistrationStats',
      'getPaymentOperations',
      'listAdminActions',
      'adminCreateAccount',
      'performWorkspaceOperation'
    ] as const) {
      const method = methods[name]
      if (method === undefined) throw new Error(`Missing ${name}`)
      const result = await method(mockCtx, limiterDb(), null, { id: 'req', params: {} }, mockToken)
      expect(result.error.code).toBe(platform.status.Forbidden)
    }
  })

  test('reads require a stamped, unexpired second factor', async () => {
    const db = limiterDb({ listAdminActions: jest.fn().mockResolvedValue({ actions: [], total: 0 }) })

    setToken(NO_SESSION)
    await expect(listAdminActions(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)

    setToken(STALE_SESSION)
    await expect(listAdminActions(mockCtx, db, mockBranding, mockToken, {})).rejects.toThrow(forbidden)

    setToken(ADMIN)
    await expect(listAdminActions(mockCtx, db, mockBranding, mockToken, {})).resolves.toEqual({
      actions: [],
      total: 0
    })
  })

  test('mutations refuse a system or service token even with admin:true', async () => {
    const logSpy = jest.spyOn(utils, 'logAdminAction').mockResolvedValue(undefined)
    const db = limiterDb()
    const params = { personUuid: 'other' as any, type: SocialIdType.EMAIL, value: 'a@b.c', otpCode: '1' }

    setToken({ account: systemAccountUuid, extra: { admin: 'true', mfaAt: freshMfa() } })
    await expect(adminReleaseSocialId(mockCtx, db, mockBranding, mockToken, params)).rejects.toThrow(forbidden)

    setToken({ account: 'svc', extra: { admin: 'true', service: 'tool', mfaAt: freshMfa() } })
    await expect(adminReleaseSocialId(mockCtx, db, mockBranding, mockToken, params)).rejects.toThrow(forbidden)

    expect(logSpy).toHaveBeenCalledWith(mockCtx, db, mockToken, 'forbidden', undefined, undefined, {
      attempted: 'release_social_id'
    })
    logSpy.mockRestore()
  })

  test('a burst of wrong codes is refused and the outstanding OTP stays', async () => {
    const failures = Array.from({ length: 5 }, () => ({
      actor: 'admin-acc',
      action: 'otp_failed',
      createdOn: Date.now()
    }))
    const deleteMany = jest.fn()
    const db = limiterDb({
      adminAction: { find: jest.fn().mockResolvedValue(failures) },
      otp: { deleteMany }
    })
    // The caller's email resolves, so the row could be deleted if the gate tried.
    const sidSpy = jest.spyOn(utils, 'getCallerEmailSocialId').mockResolvedValue({ _id: 'sid' } as any)
    const verifySpy = jest.spyOn(utils, 'verifyOperationOtp').mockResolvedValue(undefined)

    setToken(ADMIN)
    await expect(
      adminReleaseSocialId(mockCtx, db, mockBranding, mockToken, {
        personUuid: 'other' as any,
        type: SocialIdType.EMAIL,
        value: 'a@b.c',
        otpCode: '1'
      })
    ).rejects.toThrow(forbidden)

    // Deleting the row would let the next request issue a new code at once and reset the failure budget.
    expect(deleteMany).not.toHaveBeenCalled()
    expect(verifySpy).not.toHaveBeenCalled()
    sidSpy.mockRestore()
    verifySpy.mockRestore()
  })
})

describe('billing read-only admin - write denied', () => {
  const params = {
    workspaceId: 'ws-1' as WorkspaceUuid,
    event: 'archive' as const,
    params: [] as any[]
  }

  test('performWorkspaceOperation: billing cannot mutate', async () => {
    const db = {} as unknown as AccountDB

    setToken(BILLING)
    await expect(performWorkspaceOperation(mockCtx, db, mockBranding, mockToken, params)).rejects.toThrow(forbidden)

    setToken(REGULAR)
    await expect(performWorkspaceOperation(mockCtx, db, mockBranding, mockToken, params)).rejects.toThrow(forbidden)
  })
})
