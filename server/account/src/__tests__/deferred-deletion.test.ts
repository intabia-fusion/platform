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
  AccountRole,
  readOnlyGuestAccountUuid,
  systemAccountUuid,
  type AccountUuid,
  type Branding,
  type BrandingMap,
  type MeasureContext,
  type WorkspaceMode,
  type WorkspaceUuid
} from '@hcengineering/core'
import platform, { PlatformError } from '@hcengineering/platform'
import { decodeTokenVerbose, isLicenseExpired } from '@hcengineering/server-token'

import {
  deletionDeadline,
  findOrphanedWorkspaces,
  getDeletionGraceMs,
  getDeletionReadonlyDays,
  getDeletionReadonlyMs,
  purgeAccount,
  sweepScheduledDeletions
} from '../deletion'
import { isHumanAdminLogin, requireAdminOp, requireAdminSession } from '../adminOp'
import * as adminLogin from '../adminLogin'
import { cancelAccountDeletion, deleteAccount, deleteWorkspace, getMethods } from '../operations'
import { performWorkspaceOperation } from '../serviceOperations'
import * as serviceOperations from '../serviceOperations'
import * as utils from '../utils'
import { isReadOnlyWorkspace } from '../utils'
import type { AccountDB, WorkspaceStatus } from '../types'

const noBrandings: BrandingMap = {}

jest.mock('@hcengineering/server-token', () => ({
  isLicenseExpired: jest.fn(() => false),
  isHumanAdmin: jest.requireActual('@hcengineering/server-token').isHumanAdmin,
  decodeTokenVerbose: jest.fn(),
  decodeAdminToken: jest.fn((token) => (decodeTokenVerbose as jest.Mock)(undefined, token)),
  TokenError: jest.requireActual('@hcengineering/server-token').TokenError,
  generateToken: jest.fn()
}))

jest.mock('../adminOp', () => ({
  requireAdminOp: jest.fn(),
  requireAdminSession: jest.fn(),
  checkAdminIdentity: jest.fn(),
  isHumanAdminLogin: jest.fn(),
  verifyAdminOtpLimited: jest.fn()
}))

const DAY = 24 * 60 * 60 * 1000

const ctx = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
} as unknown as MeasureContext

/** Matches the subset of query operators the deletion sweep uses. */
function matches (row: any, query: Record<string, any>): boolean {
  return Object.entries(query).every(([key, cond]) => {
    const value = row[key]
    if (cond !== null && typeof cond === 'object') {
      if (cond.$lte !== undefined) return value != null && value <= cond.$lte
      return false
    }
    return value === cond
  })
}

interface Fake {
  db: AccountDB
  statuses: Array<Partial<WorkspaceStatus>>
  accounts: Array<{ uuid: AccountUuid, deleteOn?: number }>
  deleted: AccountUuid[]
  events: any[]
}

function fakeDb (
  statuses: Array<Partial<WorkspaceStatus>> = [],
  accounts: Array<{ uuid: AccountUuid, deleteOn?: number }> = [],
  workspacesOfAccount: any[] = [],
  members: Record<string, Array<{ person: AccountUuid, role: AccountRole }>> = {}
): Fake {
  const deleted: AccountUuid[] = []
  const events: any[] = []
  const db = {
    workspaceStatus: {
      find: async (query: any) => statuses.filter((s) => matches(s, query)),
      findOne: async (query: any) => statuses.find((s) => matches(s, query)) ?? null,
      update: async (query: any, ops: any) => {
        for (const s of statuses.filter((s) => matches(s, query))) {
          Object.assign(s, ops)
        }
      }
    },
    // The sweep reads the workspace back to write to its owners.
    workspace: {
      findOne: async (query: any) =>
        workspacesOfAccount.find((w) => matches(w, query)) ??
        (statuses.some((s) => s.workspaceUuid === query.uuid)
          ? { uuid: query.uuid, name: String(query.uuid), url: String(query.uuid) }
          : null)
    },
    socialId: { find: async () => [] },
    account: {
      find: async (query: any) => accounts.filter((a) => matches(a, query)),
      findOne: async (query: any) => accounts.find((a) => matches(a, query)) ?? null,
      update: async (query: any, ops: any) => {
        for (const a of accounts.filter((a) => matches(a, query))) {
          Object.assign(a, ops)
        }
      }
    },
    accountEvent: { insertOne: async (e: any) => events.push(e) },
    subscription: { find: async () => [] },
    deleteAccount: async (uuid: AccountUuid) => deleted.push(uuid),
    getAccountWorkspaces: async () => workspacesOfAccount,
    getWorkspaceMembers: async (uuid: WorkspaceUuid) => members[uuid] ?? []
  } as unknown as AccountDB

  return { db, statuses, accounts, deleted, events }
}

describe('deletion schedule', () => {
  const envGrace = process.env.DELETION_GRACE_DAYS
  const envReadonly = process.env.DELETION_READONLY_DAYS

  afterEach(() => {
    // Assigning undefined would store the string "undefined" and poison every later parseInt.
    if (envGrace === undefined) delete process.env.DELETION_GRACE_DAYS
    else process.env.DELETION_GRACE_DAYS = envGrace
    if (envReadonly === undefined) delete process.env.DELETION_READONLY_DAYS
    else process.env.DELETION_READONLY_DAYS = envReadonly
  })

  test('defaults to three weeks with the first week read-only', () => {
    delete process.env.DELETION_GRACE_DAYS
    delete process.env.DELETION_READONLY_DAYS

    expect(getDeletionGraceMs()).toBe(21 * DAY)
    expect(getDeletionReadonlyMs()).toBe(7 * DAY)
    expect(deletionDeadline()).toBeGreaterThan(Date.now() + 20 * DAY)
  })

  test('env overrides the deferral', () => {
    process.env.DELETION_GRACE_DAYS = '2'
    expect(getDeletionGraceMs()).toBe(2 * DAY)
  })

  test('read-only for a scheduled workspace and for every archive', () => {
    expect(isReadOnlyWorkspace({ mode: 'active', deleteOn: Date.now() })).toBe(true)
    expect(isReadOnlyWorkspace({ mode: 'active' })).toBe(false)

    // An archive is restored through the platform, never edited in place - and the flag is what
    // stops datalake from taking writes for it.
    expect(isReadOnlyWorkspace({ mode: 'archived' })).toBe(true)
    expect(isReadOnlyWorkspace({ mode: 'archiving-backup' })).toBe(true)
    expect(isReadOnlyWorkspace({ mode: 'archived', deleteOn: Date.now() })).toBe(true)
  })
})

describe('findOrphanedWorkspaces', () => {
  const person = 'p1' as AccountUuid

  test('a workspace with a single owner blocks the account purge', async () => {
    const ws = { uuid: 'w1' as WorkspaceUuid, url: 'w1', status: { mode: 'active' } }
    const { db } = fakeDb([], [], [ws], { w1: [{ person, role: AccountRole.Owner }] })

    expect(await findOrphanedWorkspaces(db, person)).toHaveLength(1)
  })

  test('a workspace already scheduled for deletion does not block', async () => {
    const ws = { uuid: 'w1' as WorkspaceUuid, url: 'w1', status: { mode: 'active', deleteOn: Date.now() } }
    const { db } = fakeDb([], [], [ws], { w1: [{ person, role: AccountRole.Owner }] })

    expect(await findOrphanedWorkspaces(db, person)).toHaveLength(0)
  })

  test('a second owner does not block', async () => {
    const ws = { uuid: 'w1' as WorkspaceUuid, url: 'w1', status: { mode: 'active' } }
    const { db } = fakeDb([], [], [ws], {
      w1: [
        { person, role: AccountRole.Owner },
        { person: 'p2' as AccountUuid, role: AccountRole.Owner }
      ]
    })

    expect(await findOrphanedWorkspaces(db, person)).toHaveLength(0)
  })
})

describe('sweepScheduledDeletions', () => {
  const now = Date.now()

  test('expired license pauses account purge but keeps workspace deletion', async () => {
    const workspace: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w1' as WorkspaceUuid,
      mode: 'archived',
      deleteOn: now - 1
    }
    const { db, deleted } = fakeDb([workspace], [{ uuid: 'a1' as AccountUuid, deleteOn: now - 1 }])
    ;(isLicenseExpired as jest.Mock).mockReturnValueOnce(true)

    await sweepScheduledDeletions(ctx, db, noBrandings)

    expect(workspace.mode).toBe('pending-deletion')
    expect(deleted).toEqual([])
  })

  test('an active workspace goes to archiving once the read-only week is over', async () => {
    const due: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w1' as WorkspaceUuid,
      mode: 'active',
      deleteOn: now + 13 * DAY // 21 - 13 = 8 days elapsed, past the 7 read-only ones
    }
    const fresh: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w2' as WorkspaceUuid,
      mode: 'active',
      deleteOn: now + 20 * DAY
    }
    const { db } = fakeDb([due, fresh])

    await sweepScheduledDeletions(ctx, db, noBrandings)

    expect(due.mode).toBe('archiving-pending-backup')
    expect(fresh.mode).toBe('active')
  })

  test('an archived workspace is purged once the deadline passes', async () => {
    const due: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w1' as WorkspaceUuid,
      mode: 'archived',
      deleteOn: now - 1000
    }
    const waiting: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w2' as WorkspaceUuid,
      mode: 'archived',
      deleteOn: now + 5 * DAY
    }
    const { db } = fakeDb([due, waiting])

    await sweepScheduledDeletions(ctx, db, noBrandings)

    expect(due.mode).toBe('pending-deletion')
    expect(due.isDisabled).toBe(true)
    expect(waiting.mode).toBe('archived')
  })

  test('an archived workspace without a deadline is left alone', async () => {
    const archived: Partial<WorkspaceStatus> = { workspaceUuid: 'w1' as WorkspaceUuid, mode: 'archived' }
    const { db } = fakeDb([archived])

    await sweepScheduledDeletions(ctx, db, noBrandings)

    expect(archived.mode).toBe('archived')
  })

  test('an account past its deadline is purged, one still waiting is not', async () => {
    const { db, deleted, events } = fakeDb(
      [],
      [
        { uuid: 'a1' as AccountUuid, deleteOn: now - 1 },
        { uuid: 'a2' as AccountUuid, deleteOn: now + DAY },
        { uuid: 'a3' as AccountUuid }
      ]
    )

    await sweepScheduledDeletions(ctx, db, noBrandings)

    expect(deleted).toEqual(['a1'])
    expect(events).toHaveLength(1)
  })

  test('a workspace with a branding gets that branding passed to the notify function', async () => {
    const expired: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w1' as WorkspaceUuid,
      mode: 'archived',
      deleteOn: now - 1000
    }
    const ws = { uuid: 'w1' as WorkspaceUuid, name: 'W1', url: 'w1', branding: 'acme' }
    const { db } = fakeDb([expired], [], [ws])
    const acmeBranding: Branding = { key: 'acme', defaultLanguage: 'ru' }
    const brandings: BrandingMap = { 'acme.example.com': acmeBranding }
    const notify = jest.spyOn(utils, 'notifyWorkspaceDeletionScheduled').mockResolvedValue(undefined)

    await sweepScheduledDeletions(ctx, db, brandings)

    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify.mock.calls[0][2]).toBe(acmeBranding)
  })
})

describe('sweepScheduledDeletions resilience', () => {
  test('a failed notice does not cost the remaining rows their sweep', async () => {
    const expired: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w1' as WorkspaceUuid,
      mode: 'archived',
      deleteOn: Date.now() - 1000
    }
    const { db, accounts, deleted } = fakeDb([expired], [{ uuid: 'a1' as AccountUuid, deleteOn: Date.now() - 1000 }])
    jest.spyOn(utils, 'getWorkspaceInfoWithStatusById').mockRejectedValue(new Error('mail is down'))
    jest.spyOn(utils, 'notifyAccountDeletion').mockResolvedValue(undefined)

    await sweepScheduledDeletions(ctx, db, noBrandings)

    expect(expired.mode).toBe('pending-deletion')
    expect(accounts).toHaveLength(1)
    expect(deleted).toEqual(['a1'])
  })
})

describe('purgeAccount', () => {
  test('refuses to purge the sole owner of a live workspace', async () => {
    const person = 'p1' as AccountUuid
    const ws = { uuid: 'w1' as WorkspaceUuid, url: 'w1', status: { mode: 'active' } }
    const { db, deleted } = fakeDb([], [], [ws], { w1: [{ person, role: AccountRole.Owner }] })

    await purgeAccount(ctx, db, person)

    expect(deleted).toHaveLength(0)
  })
})

describe('performWorkspaceOperation deletion events', () => {
  let statusById: Record<string, Partial<WorkspaceStatus>>
  let cancelled: jest.SpyInstance

  const setup = (mode: WorkspaceMode, deleteOn?: number): AccountDB => {
    const status: Partial<WorkspaceStatus> = { workspaceUuid: 'w1' as WorkspaceUuid, mode, deleteOn }
    statusById = { w1: status }
    const { db } = fakeDb([status])
    jest
      .spyOn(utils, 'getWorkspacesInfoWithStatusByIds')
      .mockResolvedValue([{ uuid: 'w1' as WorkspaceUuid, name: 'W1', url: 'w1', status }] as any)
    jest.spyOn(utils, 'logAdminAction').mockResolvedValue(undefined)
    jest.spyOn(utils, 'notifyWorkspaceDeleted').mockResolvedValue(undefined)
    jest.spyOn(utils, 'notifyWorkspaceDeletionScheduled').mockResolvedValue(undefined)
    cancelled = jest.spyOn(utils, 'notifyWorkspaceDeletionCancelled').mockResolvedValue(undefined)
    return db
  }

  beforeEach(() => {
    jest.restoreAllMocks()
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: 'p1' as AccountUuid,
      workspace: 'w1' as WorkspaceUuid,
      extra: { admin: 'true' }
    })
  })

  test('delete only stamps the deadline, the workspace keeps running', async () => {
    const db = setup('active')

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'delete',
      params: []
    })

    expect(statusById.w1.mode).toBe('active')
    expect(statusById.w1.deleteOn).toBeGreaterThan(Date.now())
  })

  test('delete-now skips the deferral and hands the workspace to the purge pipeline', async () => {
    const db = setup('active', Date.now() + DAY)

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'delete-now',
      params: []
    })

    expect(statusById.w1.mode).toBe('pending-deletion')
    expect(statusById.w1.isDisabled).toBe(true)
    expect(statusById.w1.deleteOn).toBeUndefined()
    expect(statusById.w1.processingAttempts).toBe(0)
  })

  test('the owners are told once: a repeat delete only moves the deadline', async () => {
    const db = setup('active')
    const notify = jest.spyOn(utils, 'notifyWorkspaceDeletionScheduled')

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'delete',
      params: []
    })
    expect(notify).toHaveBeenCalledTimes(1)
    // The email quotes the deadline that was written, not one computed a moment later.
    expect(notify.mock.calls[0][4]).toEqual({
      deleteOn: statusById.w1.deleteOn,
      readonlyDays: getDeletionReadonlyDays()
    })

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'delete',
      params: []
    })
    expect(notify).toHaveBeenCalledTimes(1)
  })

  test('delete-now writes without a deadline: nothing left to call off', async () => {
    const db = setup('active', Date.now() + DAY)
    const notify = jest.spyOn(utils, 'notifyWorkspaceDeletionScheduled')

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'delete-now',
      params: []
    })

    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify.mock.calls[0][4]).toBeUndefined()
  })

  test('delete-now is refused for a workspace already on its way out', async () => {
    const db = setup('pending-deletion')

    await expect(
      performWorkspaceOperation(ctx, db, null, 'token', {
        workspaceId: 'w1' as WorkspaceUuid,
        event: 'delete-now',
        params: []
      })
    ).rejects.toThrow(PlatformError)
  })

  test('delete-now is admin-only', async () => {
    const db = setup('active')
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: 'p1' as AccountUuid,
      workspace: 'w1' as WorkspaceUuid,
      extra: {}
    })

    await expect(
      performWorkspaceOperation(ctx, db, null, 'token', {
        workspaceId: 'w1' as WorkspaceUuid,
        event: 'delete-now',
        params: []
      })
    ).rejects.toThrow(PlatformError)
    expect(statusById.w1.mode).toBe('active')
  })

  test('cancel-delete on a read-only workspace just drops the deadline', async () => {
    const db = setup('active', Date.now() + DAY)

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'cancel-delete',
      params: []
    })

    expect(statusById.w1.deleteOn).toBeUndefined()
    expect(statusById.w1.mode).toBe('active')
    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(cancelled.mock.calls[0][4]).toBe('active')
  })

  test('cancel-delete on an archived workspace leaves it archived', async () => {
    const db = setup('archived', Date.now() + DAY)

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'cancel-delete',
      params: []
    })

    expect(statusById.w1.deleteOn).toBeUndefined()
    expect(statusById.w1.mode).toBe('archived')
    expect(cancelled).toHaveBeenCalledTimes(1)
    expect(cancelled.mock.calls[0][4]).toBe('archived')
  })

  test('delete schedules an archived workspace as well', async () => {
    const db = setup('archived')
    const notify = jest.spyOn(utils, 'notifyWorkspaceDeletionScheduled')

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'delete',
      params: []
    })

    expect(statusById.w1.deleteOn).toBeGreaterThan(Date.now())
    expect(statusById.w1.mode).toBe('archived')
    // Already archived: no read-only window applies, unlike scheduling an active workspace.
    expect(notify.mock.calls[0][4]).toEqual({ deleteOn: statusById.w1.deleteOn, readonlyDays: 0 })
  })

  test('an owner on their own workspace does not go through the admin OTP', async () => {
    const db = setup('active', Date.now() + DAY)
    ;(requireAdminOp as jest.Mock).mockClear()

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'cancel-delete',
      params: []
    })

    // The admin panel always sends a code; without one this is the person's own workspace.
    expect(requireAdminOp).not.toHaveBeenCalled()
    expect(statusById.w1.deleteOn).toBeUndefined()
  })

  test('cancel-delete is refused when nothing is scheduled', async () => {
    const db = setup('active')

    await expect(
      performWorkspaceOperation(ctx, db, null, 'token', {
        workspaceId: 'w1' as WorkspaceUuid,
        event: 'cancel-delete',
        params: []
      })
    ).rejects.toThrow(PlatformError)
  })

  test('unarchive clears the deadline together with the archive', async () => {
    const db = setup('archived', Date.now() + DAY)

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'unarchive',
      params: []
    })

    expect(statusById.w1.deleteOn).toBeUndefined()
    expect(statusById.w1.mode).toBe('pending-restore')
    expect(cancelled.mock.calls[0][4]).toBe('restoring')
  })

  test('unarchive of a workspace that was never scheduled sends no cancellation letter', async () => {
    const db = setup('archived')

    await performWorkspaceOperation(ctx, db, null, 'token', {
      workspaceId: 'w1' as WorkspaceUuid,
      event: 'unarchive',
      params: []
    })

    expect(cancelled).not.toHaveBeenCalled()
  })
})

describe('deleteWorkspace self-service guard', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: 'p1' as AccountUuid,
      workspace: 'w1' as WorkspaceUuid,
      extra: {}
    })
  })

  test('a repeat delete on an already scheduled workspace is a no-op, like the admin dedup', async () => {
    const status: Partial<WorkspaceStatus> = {
      workspaceUuid: 'w1' as WorkspaceUuid,
      mode: 'active',
      deleteOn: Date.now() + DAY
    }
    const { db } = fakeDb([status])
    ;(db as unknown as { getWorkspaceRole: () => Promise<AccountRole> }).getWorkspaceRole = async () =>
      AccountRole.Owner
    const cancelSubs = jest.spyOn(serviceOperations, 'cancelWorkspaceSubscriptions').mockResolvedValue(undefined)
    const notifyScheduled = jest.spyOn(utils, 'notifyWorkspaceDeletionScheduled').mockResolvedValue(undefined)
    const notifyDeleted = jest.spyOn(utils, 'notifyWorkspaceDeleted').mockResolvedValue(undefined)
    const before = status.deleteOn

    await deleteWorkspace(ctx, db, null, 'token', { otpCode: '' })

    expect(status.deleteOn).toBe(before)
    expect(cancelSubs).not.toHaveBeenCalled()
    expect(notifyScheduled).not.toHaveBeenCalled()
    expect(notifyDeleted).not.toHaveBeenCalled()
  })

  test('delete is refused for a workspace already on its way out, same as the admin delete guard', async () => {
    const status: Partial<WorkspaceStatus> = { workspaceUuid: 'w1' as WorkspaceUuid, mode: 'pending-deletion' }
    const { db } = fakeDb([status])
    ;(db as unknown as { getWorkspaceRole: () => Promise<AccountRole> }).getWorkspaceRole = async () =>
      AccountRole.Owner

    await expect(deleteWorkspace(ctx, db, null, 'token', { otpCode: '' })).rejects.toThrow(PlatformError)
  })
})

describe('deleteAccount with an expired license', () => {
  test.each([undefined, 'p2'])('refuses account deletion for %s', async (uuid) => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'p1' as AccountUuid, extra: {} })
    ;(isLicenseExpired as jest.Mock).mockReturnValueOnce(true)

    await expect(deleteAccount(ctx, fake.db, null, 'token', { uuid: uuid as AccountUuid })).rejects.toMatchObject({
      status: { params: { reason: 'license-expired' } }
    })
    expect(fake.deleted).toEqual([])
    expect(fake.accounts[0].deleteOn).toBeUndefined()
  })
})

describe('cancelAccountDeletion', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'p1' as AccountUuid, extra: {} })
  })

  test('clears the mark and tells the person the account is active again', async () => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid, deleteOn: Date.now() + DAY }])
    const notify = jest.spyOn(utils, 'notifyAccountDeletionCancelled').mockResolvedValue(undefined)

    await cancelAccountDeletion(ctx, fake.db, null, 'token')

    expect(fake.accounts[0].deleteOn).toBeUndefined()
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify.mock.calls[0][3]).toBe('p1')
  })

  test('sends nothing when no deletion was scheduled', async () => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
    const notify = jest.spyOn(utils, 'notifyAccountDeletionCancelled').mockResolvedValue(undefined)

    await cancelAccountDeletion(ctx, fake.db, null, 'token')

    expect(notify).not.toHaveBeenCalled()
  })

  test('RPC records server metadata instead of caller parameters', async () => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid, deleteOn: Date.now() + DAY }])
    const record = jest.fn().mockResolvedValue(undefined)
    ;(fake.db as any).recordAccountAccess = record
    jest.spyOn(utils, 'notifyAccountDeletionCancelled').mockResolvedValue(undefined)

    const response = await getMethods(false, false).cancelAccountDeletion?.(
      ctx,
      fake.db,
      null,
      { id: 1, params: { clientIp: '192.0.2.1', method: 'forged' } },
      'token',
      { clientIp: '198.51.100.1', userAgent: 'test', method: 'cancelAccountDeletion' }
    )

    expect(response.error).toBeUndefined()
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        accountUuid: 'p1',
        ip: '198.51.100.1',
        userAgent: 'test',
        operation: 'cancelAccountDeletion'
      })
    )
  })
})

describe('access history RPC', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'p1' as AccountUuid, extra: {} })
  })

  test('RPC refuses personal API key access to account history', async () => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
    const find = jest.fn().mockResolvedValue([])
    ;(fake.db as any).accountAccess = { find }
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'p1', extra: { apikey: 'key' } })

    const response = await getMethods(false, false).getAccessHistory?.(
      ctx,
      fake.db,
      null,
      { id: 1, params: {} },
      'token'
    )

    expect(response.error.code).toBe(platform.status.Forbidden)
    expect(find).not.toHaveBeenCalled()
  })

  test.each([
    ['grant', { account: 'p1', extra: {}, grant: { workspace: 'ws' } }],
    ['system service', { account: systemAccountUuid, extra: { service: 'workspace' } }],
    ['read-only guest', { account: readOnlyGuestAccountUuid, extra: {} }],
    ['document guest', { account: utils.GUEST_ACCOUNT, extra: { guest: 'true' } }]
  ])('RPC refuses %s access to account history', async (_label, payload) => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
    const find = jest.fn().mockResolvedValue([])
    ;(fake.db as any).accountAccess = { find }
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue(payload)
    const response = await getMethods(false, false).getAccessHistory?.(
      ctx,
      fake.db,
      null,
      { id: 1, params: {} },
      'token'
    )
    expect(response.error?.code).toBe(platform.status.Forbidden)
    expect(find).not.toHaveBeenCalled()
  })

  test('RPC allows a user token carrying its issuing service', async () => {
    const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
    const find = jest.fn().mockResolvedValue([])
    ;(fake.db as any).accountAccess = { find }
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: 'p1',
      extra: { service: 'account', authMethod: 'otp' }
    })
    const response = await getMethods(false, false).getAccessHistory?.(
      ctx,
      fake.db,
      null,
      { id: 1, params: {} },
      'token'
    )
    expect(response.error).toBeUndefined()
    expect(find).toHaveBeenCalledWith({ accountUuid: 'p1' }, { createdOn: 'descending' }, 10)
  })

  test.each([undefined, null, '', [], ['p1', 'p2'], { $ne: null }, 'not-a-uuid'])(
    'RPC refuses invalid account %p before reading history',
    async (account) => {
      const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
      const find = jest.fn().mockResolvedValue([])
      ;(fake.db as any).accountAccess = { find }
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'p1', extra: {} })

      const response = await getMethods(false, false).getAccountAccessHistory?.(
        ctx,
        fake.db,
        null,
        { id: 1, params: { account } },
        'token'
      )

      expect(response.error.code).toBe(platform.status.BadRequest)
      expect(find).not.toHaveBeenCalled()
    }
  )
})

describe('OTP access history RPC', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'p1', extra: {} })
    ;(isHumanAdminLogin as jest.Mock).mockReturnValue(true)
    jest.spyOn(utils, 'sendOperationOtp').mockResolvedValue({ sent: true, retryOn: 1 })
    jest.spyOn(utils, 'logAdminAction').mockResolvedValue(undefined)
  })

  test.each(['requestOperationOtp', 'requestAdminOperationOtp', 'verifyAdminSession'] as const)(
    '%s records the existing account and server metadata',
    async (method) => {
      const fake = fakeDb([], [{ uuid: 'p1' as AccountUuid }])
      const record = jest.fn().mockResolvedValue(undefined)
      ;(fake.db as any).recordAccountAccess = record
      const response = await getMethods(false, false)[method]?.(
        ctx,
        fake.db,
        null,
        { id: 1, params: { otpCode: '123456' } },
        'token',
        { clientIp: '198.51.100.1', userAgent: 'test', method }
      )
      expect(response.error).toBeUndefined()
      expect(record).toHaveBeenCalledTimes(1)
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          accountUuid: 'p1',
          ip: '198.51.100.1',
          userAgent: 'test',
          operation: method
        })
      )
    }
  )

  test('admin-only session does not record access for a nonexistent account', async () => {
    const fake = fakeDb()
    const record = jest.fn().mockResolvedValue(undefined)
    ;(fake.db as any).recordAccountAccess = record
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: 'admin',
      extra: { adminSession: 'true', adminEmail: 'admin@example.com' }
    })
    const send = jest.spyOn(adminLogin, 'sendAdminOtp').mockResolvedValue({ sent: true, retryOn: 1 })
    const response = await getMethods(false, false).requestAdminOperationOtp?.(
      ctx,
      fake.db,
      null,
      { id: 1, params: { otpCode: '123456' } },
      'token',
      { clientIp: '198.51.100.1', method: 'requestAdminOperationOtp' }
    )
    expect(response.error).toBeUndefined()
    expect(requireAdminSession).toHaveBeenCalledWith(ctx, 'token')
    expect(send).toHaveBeenCalledWith(ctx, fake.db, null, 'admin@example.com', 'operation')
    expect(record).not.toHaveBeenCalled()
  })
})
