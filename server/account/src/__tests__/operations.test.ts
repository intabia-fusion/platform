//
// Copyright © 2025 Hardcore Engineering Inc.
// Copyright © 2026 TraceX SAS.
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
  readOnlyGuestAccountUuid,
  AccountRole,
  type PersonId,
  SocialIdType,
  type MeasureContext,
  type PersonUuid,
  type WorkspaceUuid,
  type AccountUuid,
  systemAccountUuid
} from '@hcengineering/core'
import platform, { PlatformError, Status, Severity, getMetadata, translate } from '@hcengineering/platform'
import { MAX_EMAIL_LENGTH, MAX_PERSON_NAME_LENGTH } from '@hcengineering/account-client'
import { decodeToken, decodeTokenVerbose, generateToken, isLicenseExpired } from '@hcengineering/server-token'

import * as utils from '../utils'
import * as admin from '../admin'
import { type AccountDB, type SocialId } from '../types'
import {
  createInvite,
  createInviteLink,
  getInviteInfo,
  createWorkspace,
  sendInvite,
  getLoginInfoByToken,
  getLoginWithWorkspaceInfo,
  releaseSocialId,
  loginAsGuest,
  loginOtp,
  login,
  confirm,
  signUp,
  signUpJoin,
  confirmEmailOtp,
  validateOtp,
  requestEmailOtp,
  restorePassword,
  requestPasswordReset,
  changePassword,
  changeUsername,
  getPerson,
  getSocialIds,
  getAccountInfo,
  getAccessHistory,
  createAccessLink,
  getSubscriptions,
  getLicenseInfo,
  getSubscriptionById,
  leaveWorkspace,
  getWorkspaceMembers,
  getWorkspaceMemberDetails,
  checkJoin,
  joinByInvite,
  completeOnboardingInvite,
  findPersonBySocialId,
  findSocialIdBySocialKey,
  hasWorkspacePermission,
  mergeSpecifiedPersons,
  canMergeSpecifiedPersons,
  getPasswordPolicy,
  getMethods
} from '../operations'
import { accountPlugin } from '../plugin'
import { assertPasswordPolicy, passwordRequirements } from '../password'
import { isPaymentDisabled } from '../freeLimits'

describe('getLicenseInfo expiry', () => {
  afterEach(() => {
    jest.useRealTimers()
    ;(getMetadata as jest.Mock).mockReset()
  })

  it('keeps payment available over time', async () => {
    jest.useFakeTimers().setSystemTime(1000)
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: 'user', extra: {} })
    ;(getMetadata as jest.Mock).mockImplementation((key) => {
      if (key === accountPlugin.metadata.LicenseEdition) return 'licensed'
      if (key === accountPlugin.metadata.LicenseCanRunPayment) return true
      if (key === accountPlugin.metadata.LicenseMaxUsers) return 3
    })
    const db = Object.create(null) as AccountDB
    const ctx = Object.create(null) as MeasureContext
    const read = async (): Promise<boolean> => {
      const info = await getLicenseInfo(ctx, db, null, 'token')
      return 'canRunPayment' in info && info.canRunPayment
    }
    expect(await read()).toBe(true)
    jest.setSystemTime(2000)
    expect(await read()).toBe(true)
    jest.setSystemTime(2001)
    expect(await read()).toBe(true)
    expect(isPaymentDisabled()).toBe(false)
  })
})

// Mock platform
jest.mock('@hcengineering/platform', () => {
  const actual = jest.requireActual('@hcengineering/platform')
  return {
    ...actual,
    ...actual.default,
    getMetadata: jest.fn(),
    translate: jest.fn((id, params) => `${id} << ${JSON.stringify(params)}`)
  }
})

// Mock server-token
jest.mock('@hcengineering/server-token', () => ({
  isLicenseExpired: jest.fn(() => false),
  TokenError: jest.requireActual('@hcengineering/server-token').TokenError,
  isHumanAdmin: jest.requireActual('@hcengineering/server-token').isHumanAdmin,
  hasAdminSession: jest.requireActual('@hcengineering/server-token').hasAdminSession,
  ADMIN_SESSION_TTL_SEC: jest.requireActual('@hcengineering/server-token').ADMIN_SESSION_TTL_SEC,
  decodeTokenVerbose: jest.fn(),
  decodeAdminToken: jest.fn((token) => (decodeTokenVerbose as jest.Mock)(undefined, token)),
  decodeToken: jest.fn(),
  generateToken: jest.fn().mockImplementation((account, workspace, extra, _, options) => {
    let token = `mocked-token-${account}`
    if (workspace != null) {
      token += `-${workspace}`
    }
    if (options != null) {
      token += `-${JSON.stringify(options)}`
    }
    if (extra != null) {
      token += `-${JSON.stringify(extra)}`
    }
    return token
  })
}))

describe('account operations', () => {
  const mockCtx = {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  } as unknown as MeasureContext

  const mockBranding = null

  const mockDb = {
    account: {
      findOne: jest.fn()
    },
    workspace: {
      findOne: jest.fn()
    },
    invite: {
      insertOne: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn()
    },
    getWorkspaceRole: jest.fn(),
    completeOnboardingInvite: jest.fn(),
    getWorkspaceMembers: jest.fn(),
    getWorkspaceMemberDetails: jest.fn(),
    unassignWorkspace: jest.fn(),
    updateWorkspaceRole: jest.fn(),
    subscription: {
      find: jest.fn().mockResolvedValue([])
    },
    person: {
      findOne: jest.fn()
    },
    accountAccess: {
      find: jest.fn()
    },
    socialId: {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([])
    },
    generatePersonUuid: jest.fn().mockResolvedValue('generated-person-uuid')
  } as unknown as AccountDB

  const mockToken = 'test-token'
  const mockAccount = { uuid: 'account-uuid' as PersonUuid }
  const mockWorkspace = {
    uuid: 'workspace-uuid' as WorkspaceUuid,
    name: 'Test Workspace',
    url: 'test-workspace',
    region: 'us'
  }

  beforeEach(() => {
    jest.clearAllMocks()
    ;(mockDb.subscription.find as jest.Mock).mockResolvedValue([])
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: mockAccount.uuid,
      workspace: mockWorkspace.uuid,
      extra: {}
    })
  })

  test('getAccessHistory returns the caller rows without internal fields', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: mockAccount.uuid, extra: {} })
    ;(mockDb.accountAccess.find as jest.Mock).mockResolvedValue([
      {
        id: '7',
        accountUuid: mockAccount.uuid,
        ip: '203.0.113.9',
        userAgent: 'test-agent',
        operation: 'login',
        createdOn: 42
      }
    ])

    await expect(getAccessHistory(mockCtx, mockDb, mockBranding, mockToken)).resolves.toEqual([
      {
        accountUuid: mockAccount.uuid,
        ip: '203.0.113.9',
        userAgent: 'test-agent',
        operation: 'login',
        createdOn: 42
      }
    ])
    expect(mockDb.accountAccess.find).toHaveBeenCalledWith(
      { accountUuid: mockAccount.uuid },
      { createdOn: 'descending' },
      10
    )
  })

  test.each([
    ['requestEmailOtp', requestEmailOtp],
    ['requestPasswordReset', requestPasswordReset]
  ] as const)('%s identifies a doubled email as an address format error', async (_name, request) => {
    ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue(null)
    await expect(
      request(mockCtx, mockDb, mockBranding, mockToken, { email: 'ada@example.comada@example.com' })
    ).rejects.toMatchObject({
      status: { code: platform.status.BadRequest, params: { field: 'email', reason: 'format' } }
    })
  })

  describe('getWorkspaceMemberDetails', () => {
    test('limits personal details to workspace maintainers and owners', async () => {
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)
      await expect(getWorkspaceMemberDetails(mockCtx, mockDb, null, mockToken)).rejects.toThrow()
      expect(mockDb.getWorkspaceMemberDetails).not.toHaveBeenCalled()
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.getWorkspaceMemberDetails as jest.Mock).mockResolvedValue([])
      await expect(getWorkspaceMemberDetails(mockCtx, mockDb, null, mockToken)).resolves.toEqual([])
    })
  })

  test.each(['invite-id', 'legacy-id'])('retrying completed invitation %s does not use it again', async (inviteId) => {
    ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({
      ...mockAccount,
      onboarding: {
        intent: { kind: 'invite', inviteId: 'invite-id' },
        stage: 'complete',
        workspace: mockWorkspace.uuid
      }
    })
    ;(mockDb.invite.findOne as jest.Mock).mockImplementation(async (query) =>
      query.id === 'legacy-id' ? null : { id: 'invite-id', remainingUses: 0 }
    )
    ;(mockDb.completeOnboardingInvite as jest.Mock).mockResolvedValue({
      result: 'ok',
      workspace: mockWorkspace.uuid,
      changed: false
    })
    ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
    const select = jest.spyOn(utils, 'selectWorkspace').mockResolvedValue({ workspace: mockWorkspace.uuid } as any)
    try {
      await expect(joinByInvite(mockCtx, mockDb, null, mockToken, { inviteId })).resolves.toMatchObject({
        workspace: mockWorkspace.uuid
      })
      expect(mockDb.completeOnboardingInvite).toHaveBeenCalledWith(
        mockAccount.uuid,
        undefined,
        undefined,
        undefined,
        'invite-id'
      )
      expect(mockDb.invite.update).not.toHaveBeenCalled()
    } finally {
      select.mockRestore()
      ;(mockDb.invite.findOne as jest.Mock).mockReset()
    }
  })

  test.each([
    { firstName: '' },
    { lastName: '  ' },
    { firstName: 5 },
    { lastName: 'x'.repeat(MAX_PERSON_NAME_LENGTH + 1) }
  ])('rejects invalid names before joining: %p', async (name) => {
    await expect(
      joinByInvite(mockCtx, mockDb, null, mockToken, { inviteId: 'invite-id', name } as any)
    ).rejects.toMatchObject({
      status: { code: platform.status.BadRequest }
    })
    await expect(completeOnboardingInvite(mockCtx, mockDb, null, mockToken, { name } as any)).rejects.toMatchObject({
      status: { code: platform.status.BadRequest }
    })
    expect(mockDb.completeOnboardingInvite).not.toHaveBeenCalled()
  })

  test('passes missing names to the idempotent onboarding completion', async () => {
    ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
    ;(mockDb.completeOnboardingInvite as jest.Mock).mockResolvedValue({
      result: 'ok',
      workspace: mockWorkspace.uuid,
      changed: false
    })
    ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
    const select = jest.spyOn(utils, 'selectWorkspace').mockResolvedValue({ workspace: mockWorkspace.uuid } as any)
    const name = { firstName: 'First', lastName: 'Last' }
    try {
      await completeOnboardingInvite(mockCtx, mockDb, null, mockToken, { name, inviteId: 'invite-id' })
      expect(mockDb.completeOnboardingInvite).toHaveBeenCalledWith(
        mockAccount.uuid,
        undefined,
        undefined,
        name,
        'invite-id'
      )
    } finally {
      select.mockRestore()
    }
  })

  describe('createInvite', () => {
    test('rejects an invitation when the workspace has no free seats', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
        { person: mockAccount.uuid, role: AccountRole.Owner }
      ])
      ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue(null)
      ;(mockDb.subscription.find as jest.Mock).mockResolvedValue([
        {
          type: 'tier',
          status: 'active',
          limits: { usersLimit: 1 }
        }
      ])
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue('invite-id')

      await expect(
        createInvite(mockCtx, mockDb, mockBranding, mockToken, {
          exp: 60000,
          limit: 1,
          role: AccountRole.User
        })
      ).rejects.toMatchObject({ status: { code: platform.status.PlanLimitExceeded } })
    })

    test('should create invite for authorized maintainer', async () => {
      const inviteId = 'new-invite-id'
      const beforeTest = Date.now()
      const expectedExpiration = 24 * 60 * 60 * 1000 // 24 hours in milliseconds

      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)

      const result = await createInvite(mockCtx, mockDb, mockBranding, mockToken, {
        exp: expectedExpiration,
        email: 'test@example.com',
        limit: 1,
        role: AccountRole.User
      })

      const afterTest = Date.now()
      expect(result).toBe(inviteId)

      expect(mockDb.invite.insertOne).toHaveBeenCalledWith({
        workspaceUuid: mockWorkspace.uuid,
        inviterUuid: mockAccount.uuid,
        expiresOn: expect.any(Number),
        email: 'test@example.com',
        remainingUses: 1,
        role: AccountRole.User,
        autoJoin: undefined
      })

      // Get the actual expiresOn value from the call
      const actualCall = (mockDb.invite.insertOne as jest.Mock).mock.calls[0][0]
      expect(actualCall.expiresOn).toBeGreaterThanOrEqual(beforeTest + expectedExpiration)
      expect(actualCall.expiresOn).toBeLessThanOrEqual(afterTest + expectedExpiration)
    })

    test('should throw error if caller role is insufficient', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)

      await expect(
        createInvite(mockCtx, mockDb, mockBranding, mockToken, {
          exp: 24 * 60 * 60 * 1000,
          email: 'test@example.com',
          limit: 1,
          role: AccountRole.Owner
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
    })
  })

  describe('getInviteInfo', () => {
    test('returns the workspace for an older invite with no stored creator', async () => {
      ;(mockDb.invite.findOne as jest.Mock).mockResolvedValue({
        id: 'invite-id',
        workspaceUuid: mockWorkspace.uuid,
        expiresOn: Date.now() + 60000,
        remainingUses: 1,
        role: AccountRole.User
      })
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      await expect(getInviteInfo(mockCtx, mockDb, null, '', { inviteId: 'invite-id' })).resolves.toEqual({
        workspace: mockWorkspace.uuid,
        name: mockWorkspace.name
      })
      expect(mockDb.person.findOne).not.toHaveBeenCalled()
    })

    test('returns the stored name of the creator without exposing their email', async () => {
      ;(mockDb.invite.findOne as jest.Mock).mockResolvedValue({
        id: 'invite-id',
        workspaceUuid: mockWorkspace.uuid,
        inviterUuid: mockAccount.uuid,
        expiresOn: Date.now() + 60000,
        remainingUses: 1,
        role: AccountRole.User
      })
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({ firstName: 'Anna', lastName: 'Smith' })
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([])
      await expect(getInviteInfo(mockCtx, mockDb, null, '', { inviteId: 'invite-id' })).resolves.toEqual({
        workspace: mockWorkspace.uuid,
        name: mockWorkspace.name,
        inviterName: 'Anna Smith'
      })
    })

    test('does not expose an email when the creator has no name', async () => {
      ;(mockDb.invite.findOne as jest.Mock).mockResolvedValue({
        id: 'invite-id',
        workspaceUuid: mockWorkspace.uuid,
        inviterUuid: mockAccount.uuid,
        expiresOn: Date.now() + 60000,
        remainingUses: 1,
        role: AccountRole.User
      })
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(null)
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([
        { type: SocialIdType.EMAIL, value: 'private@example.com', verifiedOn: 1 }
      ])
      await expect(getInviteInfo(mockCtx, mockDb, null, '', { inviteId: 'invite-id' })).resolves.toEqual({
        workspace: mockWorkspace.uuid,
        name: mockWorkspace.name
      })
    })
  })

  describe('createInviteLink', () => {
    const frontUrl = 'https://app.example.com'

    beforeEach(() => {
      ;(getMetadata as jest.Mock).mockImplementation((key) => {
        if (key === accountPlugin.metadata.FrontURL) return frontUrl
        return undefined
      })
    })

    test('should create basic invite link', async () => {
      const inviteId = 'new-invite-id'
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)

      const result = await createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
        email: 'test@example.com',
        role: AccountRole.User
      })

      expect(result).toBe(`${frontUrl}/login/join?inviteId=${inviteId}`)
    })

    test('should create link with auto-join parameters', async () => {
      const inviteId = 'new-invite-id'
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockAccount.uuid,
        workspace: mockWorkspace.uuid,
        extra: { service: 'schedule' }
      })

      const result = await createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
        email: 'test@example.com',
        role: AccountRole.User,
        autoJoin: true,
        firstName: 'John',
        lastName: 'Doe'
      })

      expect(result).toBe(`${frontUrl}/login/join?inviteId=${inviteId}&autoJoin&firstName=John&lastName=Doe`)
    })

    test('should create link with redirect parameter', async () => {
      const inviteId = 'new-invite-id'
      const navigateUrl = '/workspace/calendar'
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)

      const result = await createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
        email: 'test@example.com',
        role: AccountRole.User,
        navigateUrl
      })

      expect(result).toBe(`${frontUrl}/login/join?inviteId=${inviteId}&navigateUrl=${encodeURIComponent(navigateUrl)}`)
    })

    test('should create link with all parameters', async () => {
      const inviteId = 'new-invite-id'
      const navigateUrl = '/workspace/settings?tab=members'
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockAccount.uuid,
        workspace: mockWorkspace.uuid,
        extra: { service: 'schedule' }
      })

      const result = await createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
        email: 'test@example.com',
        role: AccountRole.User,
        autoJoin: true,
        firstName: 'John',
        lastName: 'Doe',
        navigateUrl
      })

      expect(result).toBe(
        `${frontUrl}/login/join?inviteId=${inviteId}&autoJoin&firstName=John&lastName=Doe&navigateUrl=${encodeURIComponent(navigateUrl)}`
      )
    })

    // Negative scenarios
    test('should throw error for auto-join without firstName', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockAccount.uuid,
        workspace: mockWorkspace.uuid,
        extra: { service: 'schedule' }
      })

      await expect(
        createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
          email: 'test@example.com',
          role: AccountRole.User,
          autoJoin: true
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))
    })

    test('should throw error for auto-join without schedule service', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockAccount.uuid,
        workspace: mockWorkspace.uuid,
        extra: { service: 'other' }
      })

      await expect(
        createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
          email: 'test@example.com',
          role: AccountRole.User,
          autoJoin: true,
          firstName: 'John'
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
    })

    test('should throw error for insufficient role', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Guest)

      await expect(
        createInviteLink(mockCtx, mockDb, mockBranding, mockToken, {
          email: 'test@example.com',
          role: AccountRole.User
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
    })
  })

  describe('sendInvite', () => {
    const mockEmail = 'test@example.com'

    beforeEach(() => {
      global.fetch = jest.fn().mockResolvedValue({ ok: true })
      ;(getMetadata as jest.Mock).mockImplementation((key) => {
        switch (key) {
          case accountPlugin.metadata.FrontURL:
            return 'https://app.example.com'
          default:
            return undefined
        }
      })
    })

    test('should send invite email with correct parameters', async () => {
      const inviteId = 'new-invite-id'
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)

      await sendInvite(mockCtx, mockDb, mockBranding, mockToken, {
        email: mockEmail,
        role: AccountRole.User,
        expHours: 48
      })
      // Verify invite was created with correct parameters
      expect(mockDb.invite.insertOne).toHaveBeenCalledWith(
        expect.objectContaining({
          email: mockEmail,
          remainingUses: 1,
          role: AccountRole.User,
          expiresOn: expect.any(Number)
        })
      )
    })

    test('should tell the recipient who invited them', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue('new-invite-id')
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({ firstName: 'Ivan', lastName: 'Petrov' })
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([
        { type: SocialIdType.EMAIL, value: 'ivan@example.com', verifiedOn: Date.now() }
      ])

      await sendInvite(mockCtx, mockDb, mockBranding, mockToken, {
        email: mockEmail,
        role: AccountRole.User
      })

      expect(translate).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          senderName: 'Ivan Petrov',
          senderDetails: expect.stringContaining('ivan@example.com')
        }),
        undefined
      )
    })

    test('should throw error if caller has insufficient role', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Guest)

      await expect(
        sendInvite(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          role: AccountRole.User
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

      expect(global.fetch).not.toHaveBeenCalled()
    })

    test('should throw error if workspace not found', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(null)

      await expect(
        sendInvite(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          role: AccountRole.User
        })
      ).rejects.toThrow(
        new PlatformError(
          new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: mockWorkspace.uuid })
        )
      )

      expect(global.fetch).not.toHaveBeenCalled()
    })

    test('should throw error if account not found', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

      await expect(
        sendInvite(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          role: AccountRole.User
        })
      ).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, { account: mockAccount.uuid }))
      )

      expect(global.fetch).not.toHaveBeenCalled()
    })

    test('should use custom expiration hours', async () => {
      const inviteId = 'new-invite-id'
      const customExpHours = 72
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)
      ;(mockDb.invite.insertOne as jest.Mock).mockResolvedValue(inviteId)

      const beforeTest = Date.now()
      await sendInvite(mockCtx, mockDb, mockBranding, mockToken, {
        email: mockEmail,
        role: AccountRole.User,
        expHours: customExpHours
      })
      const afterTest = Date.now()

      const actualCall = (mockDb.invite.insertOne as jest.Mock).mock.calls[0][0]
      const expectedExpiration = customExpHours * 60 * 60 * 1000

      // Check if expiration time is within the expected range
      const minExpected = beforeTest + expectedExpiration
      const maxExpected = afterTest + expectedExpiration

      expect(actualCall.expiresOn).toBeGreaterThanOrEqual(minExpected - 1) // Allow 1ms tolerance
      expect(actualCall.expiresOn).toBeLessThanOrEqual(maxExpected)
    })
  })

  describe('getLoginInfoByToken', () => {
    const mockCtx = {
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn()
    } as unknown as MeasureContext

    const mockBranding = null
    const mockToken = 'test-token'
    const mockPersonId = 'test-person-id'

    const mockDb = {
      insertLicensedAccount: jest.fn(),
      account: {
        findOne: jest.fn(),
        insertOne: jest.fn()
      },
      accountEvent: {
        insertOne: jest.fn()
      },
      workspace: {
        findOne: jest.fn()
      },
      person: {
        findOne: jest.fn()
      },
      socialId: {
        findOne: jest.fn(),
        find: jest.fn().mockResolvedValue([]),
        insertOne: jest.fn(),
        update: jest.fn()
      },
      userProfile: {
        insertOne: jest.fn()
      },
      subscription: {
        find: jest.fn()
      },
      getWorkspaceRole: jest.fn(),
      getWorkspaceMembers: jest.fn(),
      assignWorkspace: jest.fn(),
      updateWorkspaceRole: jest.fn(),
      generatePersonUuid: jest.fn()
    } as unknown as AccountDB

    const originalEnv = process.env

    beforeEach(() => {
      jest.clearAllMocks()
      ;(mockDb.subscription.find as jest.Mock).mockResolvedValue([])
      ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([])
      utils.resetRegionConfig()
      process.env = { ...originalEnv }
      // Mock the metadata for endpoints
      ;(getMetadata as jest.Mock).mockImplementation((key) => {
        if (key === accountPlugin.metadata.Transactors) {
          return 'ws://external:3000;ws://external:3000;eu,ws://internal:3000;ws://internal:3000;us'
        }
        return undefined
      })
      // Set up REGION_CONFIG_JSON for region config
      process.env.REGION_CONFIG_JSON = JSON.stringify({
        regions: {
          eu: {
            transactors: [{ external: 'ws://external:3000', internal: 'ws://external:3000' }],
            collaborators: [{ external: 'ws://external:3000', internal: 'ws://external:3000' }]
          },
          us: {
            transactors: [{ external: 'ws://internal:3000', internal: 'ws://internal:3000' }],
            collaborators: [{ external: 'ws://internal:3000', internal: 'ws://internal:3000' }]
          }
        }
      })
    })

    afterAll(() => {
      process.env = originalEnv
    })

    describe('endpoint selection', () => {
      const mockWorkspaceEu = {
        uuid: 'workspace-uuid' as WorkspaceUuid,
        name: 'Test Workspace',
        url: 'test-workspace',
        region: 'eu'
      }

      const mockPerson = {
        uuid: mockPersonId as PersonUuid,
        firstName: 'John',
        lastName: 'Doe'
      }

      beforeEach(() => {
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)
        ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([{ _id: 'social-id-1' }])
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockPersonId,
          workspace: mockWorkspaceEu.uuid,
          extra: {}
        })
      })

      test('should return login info with external endpoint when clientNetworkPosition is external', async () => {
        ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspaceEu)

        const result = await getLoginInfoByToken(
          mockCtx,
          mockDb,
          mockBranding,
          mockToken,
          {},
          {
            clientNetworkPosition: 'external'
          }
        )

        expect(result).toEqual({
          account: mockPersonId,
          name: 'John Doe',
          socialId: 'social-id-1',
          token: 'mocked-token-test-person-id-workspace-uuid-{}-{}',
          workspace: mockWorkspaceEu.uuid,
          workspaceDataId: undefined,
          workspaceUrl: 'test-workspace',
          endpoint: 'ws://external:3000',
          collaboratorEndpoint: 'ws://external:3000',
          role: AccountRole.User
        })
      })

      test('should return login info with internal endpoint when clientNetworkPosition is internal', async () => {
        const mockWorkspaceUs = {
          ...mockWorkspaceEu,
          region: 'us'
        }
        ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspaceUs)

        const result = await getLoginInfoByToken(
          mockCtx,
          mockDb,
          mockBranding,
          mockToken,
          {},
          {
            clientNetworkPosition: 'internal'
          }
        )

        expect(result).toEqual({
          account: mockPersonId,
          name: 'John Doe',
          socialId: 'social-id-1',
          token: 'mocked-token-test-person-id-workspace-uuid-{}-{}',
          workspace: mockWorkspaceUs.uuid,
          workspaceDataId: undefined,
          workspaceUrl: 'test-workspace',
          endpoint: 'ws://internal:3000',
          collaboratorEndpoint: 'ws://internal:3000',
          role: AccountRole.User
        })
      })

      test('should default to external endpoint when clientNetworkPosition is not provided', async () => {
        ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspaceEu)

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken, {})

        expect(result).toEqual({
          account: mockPersonId,
          name: 'John Doe',
          socialId: 'social-id-1',
          token: 'mocked-token-test-person-id-workspace-uuid-{}-{}',
          workspace: mockWorkspaceEu.uuid,
          workspaceDataId: undefined,
          workspaceUrl: 'test-workspace',
          endpoint: 'ws://external:3000',
          collaboratorEndpoint: 'ws://external:3000',
          role: AccountRole.User
        })
      })
    })

    test('should return login info without workspace when no workspace in token', async () => {
      const mockPerson = {
        uuid: mockPersonId as PersonUuid,
        firstName: 'John',
        lastName: 'Doe'
      }

      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockPersonId,
        workspace: undefined,
        extra: {}
      })
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([{ _id: 'social-id-1' }])

      const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken, {})

      expect(result).toEqual({
        account: mockPersonId,
        name: 'John Doe',
        socialId: 'social-id-1',
        token: 'mocked-token-test-person-id-{}-{}'
      })
    })

    test('should throw error when workspace not found', async () => {
      const mockWorkspace = {
        uuid: 'workspace-uuid' as WorkspaceUuid
      }

      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockPersonId,
        workspace: mockWorkspace.uuid,
        extra: {}
      })
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(null)
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
        uuid: mockPersonId,
        firstName: 'John',
        lastName: 'Doe'
      })
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([{ _id: 'social-id-1' }])

      await expect(getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken, {})).rejects.toThrow(
        new PlatformError(
          new Status(Severity.ERROR, platform.status.WorkspaceNotFound, { workspaceUuid: mockWorkspace.uuid })
        )
      )
    })

    test('should use sub claim as account when provided', async () => {
      const subAccount = 'sub-account-uuid' as AccountUuid
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockAccount.uuid,
        workspace: mockWorkspace.uuid,
        extra: {},
        sub: subAccount
      })
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
        uuid: subAccount,
        firstName: 'Sub',
        lastName: 'User'
      })
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([{ _id: 'social-id-1' }])
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)

      const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

      expect(result).toEqual({
        account: subAccount, // Should use sub instead of account
        name: 'Sub User',
        socialId: 'social-id-1',
        token: expect.stringContaining(`"sub":"${subAccount}"`),
        workspace: mockWorkspace.uuid,
        workspaceDataId: undefined,
        workspaceUrl: mockWorkspace.url,
        endpoint: expect.any(String),
        collaboratorEndpoint: expect.any(String),
        role: AccountRole.User
      })
    })

    describe('with grants', () => {
      const grantWorkspace = {
        uuid: 'grant-workspace-uuid' as WorkspaceUuid,
        name: 'Grant Workspace',
        url: 'grant-workspace-url',
        region: 'us'
      }

      const grantRole = AccountRole.User
      const grantAccount = 'grant-account' as AccountUuid
      const grantFirstName = 'Grant'
      const grantLastName = 'User'
      const mockTokenObj = {
        account: grantAccount,
        workspace: undefined,
        extra: {},
        grant: {
          workspace: grantWorkspace.uuid,
          role: grantRole,
          firstName: grantFirstName,
          lastName: grantLastName
        }
      }

      beforeEach(() => {
        jest.clearAllMocks()
        ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(grantWorkspace)
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue(mockTokenObj)
      })

      test('should create automatic account when grant for new account', async () => {
        // Mock account doesn't exist yet
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: grantAccount,
          firstName: grantFirstName,
          lastName: grantLastName
        })

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

        expect(mockDb.assignWorkspace).toHaveBeenCalledWith(grantAccount, grantWorkspace.uuid, grantRole)
        expect(result).toEqual({
          account: grantAccount,
          name: `${grantFirstName} ${grantLastName}`,
          token: expect.stringContaining(grantAccount),
          workspace: grantWorkspace.uuid,
          workspaceDataId: undefined,
          workspaceUrl: grantWorkspace.url,
          endpoint: expect.any(String),
          collaboratorEndpoint: expect.any(String),
          socialId: 'social-id-1',
          role: grantRole
        })
      })

      test('should request firstName/lastName if not provided for new account', async () => {
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(null)
        delete (mockTokenObj.grant as any).firstName

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

        expect(result).toEqual({
          request: true,
          lastName: grantLastName
        })
      })

      test('should use existing automatic account with grant', async () => {
        const existingAutomaticAccount = {
          uuid: grantAccount,
          automatic: true
        }
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(existingAutomaticAccount)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: grantAccount,
          firstName: grantFirstName,
          lastName: grantLastName
        })
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Guest)

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

        expect(mockDb.updateWorkspaceRole).toHaveBeenCalledWith(grantAccount, grantWorkspace.uuid, grantRole)
        expect(result).toEqual({
          account: grantAccount,
          name: `${grantFirstName} ${grantLastName}`,
          token: expect.stringContaining(grantAccount),
          socialId: 'social-id-1',
          workspace: grantWorkspace.uuid,
          workspaceDataId: undefined,
          workspaceUrl: grantWorkspace.url,
          endpoint: expect.any(String),
          collaboratorEndpoint: expect.any(String),
          role: AccountRole.Guest
        })
      })

      test('should return null for grant with existing non-automatic account', async () => {
        const existingAccount = {
          uuid: grantAccount,
          automatic: false
        }
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(existingAccount)

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

        expect(result).toBeNull()
        expect(mockDb.assignWorkspace).not.toHaveBeenCalled()
      })

      test('should generate UUID and use as sub when grant present without sub', async () => {
        const generatedUuid = 'generated-uuid' as AccountUuid
        const grant = {
          workspace: mockWorkspace.uuid,
          role: AccountRole.User,
          firstName: 'John',
          lastName: 'Doe'
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: utils.GUEST_ACCOUNT,
          extra: {},
          grant
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
        ;(mockDb.generatePersonUuid as jest.Mock).mockResolvedValue(generatedUuid)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: generatedUuid,
          firstName: 'John',
          lastName: 'Doe'
        })
        ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

        expect(mockDb.generatePersonUuid).toHaveBeenCalled()
        expect(result).toEqual({
          account: generatedUuid,
          name: 'John Doe',
          socialId: 'social-id-1',
          token: expect.stringContaining(`"sub":"${generatedUuid}"`),
          workspace: mockWorkspace.uuid,
          workspaceDataId: undefined,
          workspaceUrl: mockWorkspace.url,
          endpoint: expect.any(String),
          collaboratorEndpoint: expect.any(String),
          role: AccountRole.User
        })
      })

      test('should use existing sub', async () => {
        const existingUuid = 'existing-uuid' as AccountUuid
        const grant = {
          workspace: mockWorkspace.uuid,
          role: AccountRole.User,
          firstName: 'John',
          lastName: 'Doe'
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: utils.GUEST_ACCOUNT,
          extra: {},
          grant,
          sub: existingUuid
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: existingUuid,
          firstName: 'John',
          lastName: 'Doe'
        })
        ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)

        const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

        expect(mockDb.generatePersonUuid).not.toHaveBeenCalled()
        expect(result).toEqual({
          account: existingUuid,
          name: 'John Doe',
          socialId: 'social-id-1',
          token: expect.stringContaining(`"sub":"${existingUuid}"`),
          workspace: mockWorkspace.uuid,
          workspaceDataId: undefined,
          workspaceUrl: mockWorkspace.url,
          endpoint: expect.any(String),
          collaboratorEndpoint: expect.any(String),
          role: AccountRole.User
        })
      })

      test('should throw error for grant with system account', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: utils.GUEST_ACCOUNT,
          extra: {},
          grant: { workspace: grantWorkspace.uuid, role: grantRole },
          sub: systemAccountUuid
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

        await expect(getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        )
      })

      test('should throw error for grant with admin account', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: grantAccount,
          extra: { admin: 'true' },
          grant: { workspace: grantWorkspace.uuid, role: grantRole }
        })

        await expect(getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        )
      })

      test('should throw error for grant in workspace-specific token', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: grantAccount,
          workspace: 'some-workspace-uuid',
          grant: { workspace: grantWorkspace.uuid, role: grantRole }
        })

        await expect(getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        )
      })
    })

    test('should handle token with nbf and exp claims', async () => {
      const notBefore = Math.floor(Date.now() / 1000) - 3600 // 1 hour ago
      const expiration = Math.floor(Date.now() / 1000) + 3600 // 1 hour from now

      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: mockAccount.uuid,
        workspace: mockWorkspace.uuid,
        extra: {},
        nbf: notBefore,
        exp: expiration
      })
      ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
        uuid: mockAccount.uuid,
        firstName: 'John',
        lastName: 'Doe'
      })
      ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([{ _id: 'social-id-1' }])
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)

      const result = await getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)

      expect(result).toEqual({
        account: mockAccount.uuid,
        name: 'John Doe',
        socialId: 'social-id-1',
        token: expect.stringContaining(`"nbf":${notBefore},"exp":${expiration}`),
        workspace: mockWorkspace.uuid,
        workspaceDataId: undefined,
        workspaceUrl: mockWorkspace.url,
        endpoint: expect.any(String),
        collaboratorEndpoint: expect.any(String),
        role: AccountRole.User
      })
    })

    test('should throw error when token is not yet active', async () => {
      const futureTime = Math.floor(Date.now() / 1000) + 3600 // 1 hour in the future

      ;(decodeToken as jest.Mock).mockReturnValue({ nbf: futureTime })
      ;(decodeTokenVerbose as jest.Mock).mockImplementation(() => {
        throw new Error('Token not yet active')
      })

      await expect(getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.TokenNotActive, { notBefore: futureTime }))
      )
    })

    test('should throw error when token has expired', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockImplementation(() => {
        throw new Error('Token expired')
      })

      await expect(getLoginInfoByToken(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.TokenExpired, {}))
      )
    })
  })

  describe('getLoginWithWorkspaceInfo', () => {
    const mockCtx = {
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn()
    } as unknown as MeasureContext

    const mockAccountId = 'account-uuid'
    const mockDb = {
      socialId: {
        find: jest.fn().mockResolvedValue([{ _id: 'social-id-1' }])
      },
      person: {
        findOne: jest.fn().mockResolvedValue({ uuid: mockAccountId, firstName: 'John', lastName: 'Doe' })
      },
      workspaceStatus: {
        update: jest.fn()
      },
      getAccountWorkspaces: jest.fn().mockResolvedValue([]),
      getWorkspaceRoles: jest.fn().mockResolvedValue(new Map()),
      getLicenseAccess: jest.fn()
    } as unknown as AccountDB

    afterEach(() => {
      ;(getMetadata as jest.Mock).mockReset()
    })

    test('returns readonly when the account is over the license limit', async () => {
      const endpointInfoSpy = jest.spyOn(utils, 'getEndpointInfo').mockReturnValue(new Map())
      try {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: mockAccountId, extra: {} })
        ;(getMetadata as jest.Mock).mockImplementation((key) => {
          if (key === accountPlugin.metadata.LicenseCanRunPayment) return false
          if (key === accountPlugin.metadata.LicenseMaxUsers) return 1
          return undefined
        })
        ;(mockDb.getLicenseAccess as jest.Mock).mockResolvedValue(new Map([[mockAccountId, 'readonly']]))

        const result = await getLoginWithWorkspaceInfo(mockCtx, mockDb, null, 'test-token')

        expect(result.readonly).toBe(true)
      } finally {
        endpointInfoSpy.mockRestore()
      }
    })

    test('does not mark a service token readonly', async () => {
      const endpointInfoSpy = jest.spyOn(utils, 'getEndpointInfo').mockReturnValue(new Map())
      try {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { service: 'transactor' }
        })
        ;(mockDb.getLicenseAccess as jest.Mock).mockClear()

        const result = await getLoginWithWorkspaceInfo(mockCtx, mockDb, null, 'test-token')

        expect(result.readonly).toBe(false)
        expect(mockDb.getLicenseAccess).not.toHaveBeenCalled()
      } finally {
        endpointInfoSpy.mockRestore()
      }
    })
  })

  describe('releaseSocialId', () => {
    const mockCtx = {
      error: jest.fn()
    } as unknown as MeasureContext

    const mockDb = {} as unknown as AccountDB
    const mockBranding = null
    const mockToken = 'test-token'

    const mockReleasedSocialId = {
      _id: 'released-id' as PersonId,
      type: SocialIdType.GITHUB,
      value: 'test-value#released-id',
      personUuid: 'test-person' as PersonUuid,
      isDeleted: true,
      key: 'github:test-value#released-id'
    }

    // Create spy on doReleaseSocialId
    const doReleaseSocialIdSpy = jest
      .spyOn(utils, 'doReleaseSocialId')
      .mockImplementation(async () => mockReleasedSocialId)

    beforeEach(() => {
      jest.clearAllMocks()
    })

    afterAll(() => {
      doReleaseSocialIdSpy.mockRestore()
    })

    test('should allow github service to release social id', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        extra: { service: 'github' }
      })

      const params = {
        personUuid: 'test-person' as PersonUuid,
        type: SocialIdType.GITHUB,
        value: 'test-value'
      }

      const result = await releaseSocialId(mockCtx, mockDb, mockBranding, mockToken, params)

      expect(doReleaseSocialIdSpy).toHaveBeenCalledWith(
        mockDb,
        params.personUuid,
        params.type,
        params.value,
        'github',
        undefined
      )
      expect(result).toBe(mockReleasedSocialId)
    })

    test('should throw error for unauthorized service', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        extra: { service: 'unauthorized' }
      })

      const params = {
        personUuid: 'test-person' as PersonUuid,
        type: SocialIdType.GITHUB,
        value: 'test-value'
      }

      await expect(releaseSocialId(mockCtx, mockDb, mockBranding, mockToken, params)).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
      )

      expect(doReleaseSocialIdSpy).not.toHaveBeenCalled()
    })

    test('should throw error for invalid parameters', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        extra: { service: 'github' }
      })

      const invalidParams = [
        { type: SocialIdType.GITHUB, value: 'test' }, // missing personUuid
        { personUuid: 'test' as PersonUuid, value: 'test' }, // missing type
        { personUuid: 'test' as PersonUuid, type: SocialIdType.GITHUB }, // missing value
        { personUuid: 'test' as PersonUuid, type: 'invalid' as SocialIdType, value: 'test' } // invalid type
      ]

      for (const params of invalidParams) {
        await expect(releaseSocialId(mockCtx, mockDb, mockBranding, mockToken, params as any)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
        )
      }

      expect(doReleaseSocialIdSpy).not.toHaveBeenCalled()
    })
  })

  describe('createAccessLink', () => {
    const frontUrl = 'https://app.example.com'

    beforeEach(() => {
      ;(getMetadata as jest.Mock).mockImplementation((key) => {
        if (key === accountPlugin.metadata.FrontURL) return frontUrl
        return undefined
      })
      // Reset the mock for each test
      ;(mockDb.generatePersonUuid as jest.Mock).mockResolvedValue('generated-person-uuid')
    })

    test('should create basic access link', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      const result = await createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
        role: AccountRole.User
      })

      expect(mockDb.generatePersonUuid).toHaveBeenCalled()
      expect(result).toBe(
        `${frontUrl}/login/auth?token=mocked-token-b6996120-416f-49cd-841e-e4a5d2e49c9b-${JSON.stringify({
          grant: {
            workspace: 'workspace-uuid',
            role: 'USER',
            grantedBy: 'account-uuid'
          },
          sub: 'generated-person-uuid'
        })}`
      )
    })

    test('should create link with person info', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      const result = await createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
        role: AccountRole.User,
        firstName: 'John',
        lastName: 'Doe'
      })

      expect(mockDb.generatePersonUuid).toHaveBeenCalled()
      expect(result).toBe(
        `${frontUrl}/login/auth?token=mocked-token-b6996120-416f-49cd-841e-e4a5d2e49c9b-${JSON.stringify({
          grant: {
            workspace: mockWorkspace.uuid,
            role: AccountRole.User,
            grantedBy: 'account-uuid',
            firstName: 'John',
            lastName: 'Doe'
          },
          sub: 'generated-person-uuid'
        })}`
      )
    })

    test('should create link with extra parameters', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      const extraParams = JSON.stringify({ param1: 'value1', param2: 'value2' })
      const result = await createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
        role: AccountRole.User,
        extra: extraParams
      })

      expect(mockDb.generatePersonUuid).toHaveBeenCalled()
      expect(result).toBe(
        `${frontUrl}/login/auth?token=mocked-token-b6996120-416f-49cd-841e-e4a5d2e49c9b-${JSON.stringify({
          grant: {
            workspace: mockWorkspace.uuid,
            role: AccountRole.User,
            grantedBy: 'account-uuid',
            extra: { param1: 'value1', param2: 'value2' }
          },
          sub: 'generated-person-uuid'
        })}`
      )
    })

    test('should create link with navigation URL', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      const navigateUrl = '/workspace/calendar'
      const result = await createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
        role: AccountRole.User,
        navigateUrl
      })

      expect(mockDb.generatePersonUuid).toHaveBeenCalled()
      expect(result).toBe(
        `${frontUrl}/login/auth?token=mocked-token-b6996120-416f-49cd-841e-e4a5d2e49c9b-${JSON.stringify({
          grant: {
            workspace: 'workspace-uuid',
            role: 'USER',
            grantedBy: 'account-uuid'
          },
          sub: 'generated-person-uuid'
        })}&navigateUrl=${encodeURIComponent(navigateUrl)}`
      )
    })

    test('should throw error for insufficient role', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Guest)

      await expect(
        createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
          role: AccountRole.User
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

      expect(mockDb.generatePersonUuid).not.toHaveBeenCalled()
    })

    test('should throw error for invalid extra parameter', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      await expect(
        createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
          role: AccountRole.User,
          extra: 'invalid-json'
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))

      expect(mockDb.generatePersonUuid).not.toHaveBeenCalled()
    })

    test('should create non-personalized access link without UUID with notBefore and expiration', async () => {
      const notBefore = 1703894400 // December 30, 2023 00:00:00 UTC in seconds
      const expiration = 1704067200 // January 1, 2024 00:00:00 UTC in seconds
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      const result = await createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
        role: AccountRole.User,
        personalized: false,
        notBefore,
        expiration
      })

      expect(result).toBe(
        `${frontUrl}/login/auth?token=mocked-token-b6996120-416f-49cd-841e-e4a5d2e49c9b-${JSON.stringify({
          grant: {
            workspace: mockWorkspace.uuid,
            role: AccountRole.User,
            grantedBy: 'account-uuid'
          },
          exp: expiration,
          nbf: notBefore
        })}`
      )
      expect(mockDb.generatePersonUuid).not.toHaveBeenCalled()
    })

    test('should throw error when notBefore is in milliseconds', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      await expect(
        createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
          role: AccountRole.User,
          notBefore: Date.now() // Milliseconds instead of seconds
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))

      expect(mockCtx.error).toHaveBeenCalledWith(
        'Not before appears to be in milliseconds instead of seconds',
        expect.any(Object)
      )
    })

    test('should throw error when expiration is in milliseconds', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      await expect(
        createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
          role: AccountRole.User,
          expiration: Date.now() // Milliseconds instead of seconds
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))

      expect(mockCtx.error).toHaveBeenCalledWith(
        'Expiration appears to be in milliseconds instead of seconds',
        expect.any(Object)
      )
    })

    test('should throw error when expiration is before notBefore', async () => {
      ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
      ;(mockDb.workspace.findOne as jest.Mock).mockResolvedValue(mockWorkspace)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      await expect(
        createAccessLink(mockCtx, mockDb, mockBranding, mockToken, {
          role: AccountRole.User,
          notBefore: 1000,
          expiration: 900
        })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))

      expect(mockCtx.error).toHaveBeenCalledWith('Expiration time must be after Not Before time', expect.any(Object))
    })
  })

  describe('authentication operations', () => {
    const mockCtx = {
      error: jest.fn(),
      info: jest.fn()
    } as unknown as MeasureContext

    const mockBranding = null
    const mockToken = 'test-token'

    const otpState = {
      code: null as string | null,
      createdOn: 0,
      expiresOn: 0,
      attempts: 0,
      misses: 0,
      missedOn: 0
    }
    const mockDb = {
      resetEmailOtpMisses: jest.fn(),
      withEmailOtp: async (_email: string, fn: any) => await fn(otpState),
      account: {
        findOne: jest.fn(),
        update: jest.fn()
      },
      person: {
        findOne: jest.fn()
      },
      socialId: {
        findOne: jest.fn(),
        find: jest.fn().mockResolvedValue([]),
        update: jest.fn()
      },
      otp: { deleteMany: jest.fn() },
      shortLink: {
        deleteMany: jest.fn()
      }
    } as unknown as AccountDB

    beforeEach(() => {
      jest.clearAllMocks()
      Object.assign(otpState, { code: null, createdOn: 0, expiresOn: 0, attempts: 0, misses: 0, missedOn: 0 })
      jest.spyOn(utils, 'sendOtpEmail').mockResolvedValue()
    })

    describe('login', () => {
      const mockEmail = 'test@example.com'
      const mockPassword = 'test-password'
      const mockAccountId = 'account-uuid' as AccountUuid
      const mockPersonId = 'person-uuid' as PersonUuid

      test('active billing administrator keeps read-only scope on admin login', async () => {
        const sid: SocialId = {
          _id: 'sid' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: 1
        }
        const billingSpy = jest.spyOn(admin, 'isBillingAdminEmail').mockReturnValue(true)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(sid)
        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId })
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({ firstName: 'Billing', lastName: '' })
        try {
          const result = await login(mockCtx, mockDb, null, mockToken, {
            email: mockEmail,
            password: mockPassword
          })
          expect(result.token).toContain('"billingAdmin":"true"')
          expect(result.token).not.toContain('adminOnly')
          ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId, blockedOn: 1 })
          await expect(
            login(mockCtx, mockDb, null, mockToken, { email: mockEmail, password: mockPassword })
          ).rejects.toThrow()
        } finally {
          billingSpy.mockRestore()
        }
      })

      test('should successfully login with correct credentials', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: Date.now()
        }
        const mockAccount = {
          uuid: mockAccountId,
          hash: 'hashed-password',
          salt: 'salt'
        }
        const mockPerson = {
          uuid: mockPersonId,
          firstName: 'John',
          lastName: 'Doe'
        }

        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(mockDb.socialId.find as jest.Mock).mockResolvedValueOnce([mockSocialId])

        const result = await login(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          password: mockPassword
        })

        expect(result).toEqual({
          account: mockAccountId,
          token: expect.any(String),
          name: 'John Doe',
          socialId: 'social-id'
        })
        // The miss counters of every email of the account are cleared.
        expect(mockDb.socialId.update).toHaveBeenCalledWith(
          { personUuid: mockAccountId, loginOtpMisses: { $gt: 0 } },
          { loginOtpMisses: 0, loginOtpMissedOn: 0 }
        )
        expect(mockDb.otp.deleteMany).toHaveBeenCalledWith({ socialId: { $in: ['social-id'] }, purpose: 'login-link' })
      })

      test('should not return token if no social ids are confirmed', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: undefined // Social ID not confirmed
        }
        const mockAccount = {
          uuid: mockAccountId,
          hash: 'hashed-password',
          salt: 'salt'
        }
        const mockPerson = {
          uuid: mockPersonId,
          firstName: 'John',
          lastName: 'Doe'
        }

        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)

        const result = await login(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          password: mockPassword
        })

        expect(result).toEqual({
          account: mockAccountId,
          token: undefined,
          name: 'John Doe',
          socialId: 'social-id'
        })
      })

      test('should fail login with incorrect password', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: Date.now()
        }
        const mockAccount = {
          uuid: mockAccountId,
          hash: 'hashed-password',
          salt: 'salt'
        }

        jest.spyOn(utils, 'verifyPassword').mockReturnValue(false)
        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)

        await expect(
          login(mockCtx, mockDb, mockBranding, mockToken, {
            email: mockEmail,
            password: mockPassword
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, {})))
        expect(mockDb.socialId.update).not.toHaveBeenCalled()
      })

      test('should fail login with non-existent email', async () => {
        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)

        await expect(
          login(mockCtx, mockDb, mockBranding, mockToken, {
            email: mockEmail,
            password: mockPassword
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, {})))
      })
    })

    describe('loginOtp', () => {
      const mockEmail = 'test@example.com'
      const mockAccountId = 'account-uuid' as AccountUuid

      test('should successfully initiate OTP login for existing account', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }
        const mockAccount = {
          uuid: mockAccountId
        }
        const mockOtpInfo = {
          email: mockEmail,
          sent: true,
          retryOn: Date.now()
        }

        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'sendOtp').mockResolvedValue(mockOtpInfo)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)

        const result = await loginOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail
        })

        expect(result).toEqual({ sent: true, retryOn: expect.any(Number) })
        expect(utils.sendOtpEmail).toHaveBeenCalledWith(mockCtx, mockBranding, expect.any(String), mockEmail)
      })

      test('should answer an unknown email like a known one and send the sign up letter', async () => {
        const info = { sent: true, retryOn: Date.now() + 60000 }
        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)
        jest.spyOn(utils, 'sendOtp')
        jest.spyOn(utils, 'sendNoAccountEmail').mockResolvedValue(info)

        const result = await loginOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })

        expect(result).toEqual({ sent: true, retryOn: expect.any(Number) })
        expect(utils.sendOtpEmail).toHaveBeenCalledWith(mockCtx, mockBranding, expect.any(String), mockEmail)
        expect(utils.sendOtp).not.toHaveBeenCalled()
      })

      test('should send otp for a person without an account (unfinished sign up)', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }
        const mockOtpInfo = { email: mockEmail, sent: true, retryOn: Date.now() }

        jest.spyOn(utils, 'cleanEmail').mockReturnValue(mockEmail)
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'sendOtp').mockResolvedValue(mockOtpInfo)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

        const result = await loginOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })

        expect(result).toEqual({ sent: true, retryOn: expect.any(Number) })
        expect(utils.sendOtpEmail).toHaveBeenCalledWith(mockCtx, mockBranding, expect.any(String), mockEmail)
      })
    })

    describe('loginAsGuest', () => {
      test('should successfully login as readonly guest', async () => {
        const mockGuestPerson = {
          uuid: readOnlyGuestAccountUuid
        }

        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockGuestPerson)

        const result = await loginAsGuest(mockCtx, mockDb, mockBranding, mockToken)

        expect(result).toEqual({
          account: readOnlyGuestAccountUuid,
          token: expect.any(String)
        })
      })

      test('should fail if guest account not found', async () => {
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(null)

        await expect(loginAsGuest(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, {}))
        )
      })
    })
  })

  describe('workspace membership operations', () => {
    const ownerAccount = 'owner-account-uuid' as AccountUuid
    const maintainerAccount = 'maintainer-account-uuid' as AccountUuid
    const otherOwnerAccount = 'other-owner-account-uuid' as AccountUuid

    beforeEach(() => {
      jest.clearAllMocks()
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: maintainerAccount,
        workspace: mockWorkspace.uuid,
        extra: {}
      })
    })

    describe('leaveWorkspace', () => {
      // Self-leave consumes a user OTP; the code path itself is covered in utils tests.
      let verifyOtpSpy: jest.SpyInstance
      beforeEach(() => {
        verifyOtpSpy = jest.spyOn(utils, 'verifyOperationOtp').mockImplementation(async (_c, _d, _t, code) => {
          if (code == null || code === '') {
            throw new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {}))
          }
        })
      })
      afterEach(() => {
        verifyOtpSpy.mockRestore()
      })

      test('should forbid maintainer from removing owner from workspace', async () => {
        ;(mockDb.getWorkspaceRole as jest.Mock).mockImplementation(async (accountId: AccountUuid) => {
          if (accountId === maintainerAccount) return AccountRole.Maintainer
          if (accountId === ownerAccount) return AccountRole.Owner
          return null
        })

        await expect(
          leaveWorkspace(mockCtx, mockDb, mockBranding, mockToken, { account: ownerAccount })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

        expect(mockDb.unassignWorkspace).not.toHaveBeenCalled()
      })

      test('should forbid last owner from leaving workspace', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: ownerAccount,
          workspace: mockWorkspace.uuid,
          extra: {}
        })
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Owner)
        ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
          { accountUuid: ownerAccount, role: AccountRole.Owner }
        ])

        await expect(
          leaveWorkspace(mockCtx, mockDb, mockBranding, mockToken, { account: ownerAccount, otpCode: '000000' })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

        expect(mockDb.unassignWorkspace).not.toHaveBeenCalled()
      })

      test('should refuse the last owner before asking for a code', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: ownerAccount,
          workspace: mockWorkspace.uuid,
          extra: {}
        })
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Owner)
        ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
          { accountUuid: ownerAccount, role: AccountRole.Owner }
        ])

        await expect(
          leaveWorkspace(mockCtx, mockDb, mockBranding, mockToken, { account: ownerAccount })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
      })

      test('should refuse a self-leave without a confirmation code', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: ownerAccount,
          workspace: mockWorkspace.uuid,
          extra: {}
        })
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Owner)
        // A second owner, so the code is what stands in the way and not the last-owner rule.
        ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
          { accountUuid: ownerAccount, role: AccountRole.Owner },
          { accountUuid: 'other-owner', role: AccountRole.Owner }
        ])

        await expect(
          leaveWorkspace(mockCtx, mockDb, mockBranding, mockToken, { account: ownerAccount })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {})))

        expect(mockDb.unassignWorkspace).not.toHaveBeenCalled()
      })

      test('should allow owner to leave when there are multiple owners', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: ownerAccount,
          workspace: mockWorkspace.uuid,
          extra: {}
        })
        ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Owner)
        ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
          { accountUuid: ownerAccount, role: AccountRole.Owner },
          { accountUuid: otherOwnerAccount, role: AccountRole.Owner }
        ])
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: ownerAccount,
          firstName: 'Owner',
          lastName: 'User'
        })

        const result = await leaveWorkspace(mockCtx, mockDb, mockBranding, mockToken, {
          account: ownerAccount,
          otpCode: '000000'
        })

        expect(mockDb.unassignWorkspace).toHaveBeenCalledWith(ownerAccount, mockWorkspace.uuid)
        expect(result).toEqual({
          account: ownerAccount,
          name: 'Owner User',
          token: expect.any(String)
        })
      })
    })
  })

  describe('getWorkspaceMembers (seat members)', () => {
    beforeEach(() => {
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Owner)
    })

    test('excludes the aiBot account from the returned members', async () => {
      const aiBotUuid = 'aibot-uuid' as PersonUuid
      // getSeatMembers resolves the aiBot uuid via getEmailSocialId -> db.socialId.findOne.
      ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue({ personUuid: aiBotUuid })
      ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
        { person: mockAccount.uuid, role: AccountRole.Owner },
        { person: aiBotUuid, role: AccountRole.User },
        { person: 'u1' as PersonUuid, role: AccountRole.User }
      ])

      const result = await getWorkspaceMembers(mockCtx, mockDb, mockBranding, mockToken)

      expect(result.map((m) => m.person)).toEqual([mockAccount.uuid, 'u1'])
    })

    test('returns all members when aiBot is not present in this instance', async () => {
      ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue(null)
      ;(mockDb.getWorkspaceMembers as jest.Mock).mockResolvedValue([
        { person: mockAccount.uuid, role: AccountRole.Owner },
        { person: 'u1' as PersonUuid, role: AccountRole.User }
      ])

      const result = await getWorkspaceMembers(mockCtx, mockDb, mockBranding, mockToken)

      expect(result).toHaveLength(2)
    })
  })

  describe('registration operations', () => {
    const mockCtx = {
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn()
    } as unknown as MeasureContext

    const mockBranding = null
    const mockToken = 'test-token'
    const mockEmail = 'test@example.com'
    const mockPassword = 'test-password'
    const mockFirstName = 'John'
    const mockLastName = 'Doe'
    const mockAccountId = 'account-uuid' as AccountUuid
    const mockPersonId = 'person-uuid' as PersonUuid

    const otpState = {
      code: null as string | null,
      createdOn: 0,
      expiresOn: 0,
      attempts: 0,
      misses: 0,
      missedOn: 0
    }
    const verifyIdentity = jest.fn(async (uuid: AccountUuid) => {
      const socialId = await utils.getEmailSocialId(mockDb as unknown as AccountDB, mockEmail)
      const account = await mockDb.account.findOne({ uuid })
      if (socialId === null || account === null || (socialId.verifiedOn != null && socialId.personUuid !== uuid)) {
        return null
      }
      return { socialId: { ...socialId, personUuid: uuid }, account }
    })
    const mockDb = {
      resetEmailOtpMisses: jest.fn(),
      recordAccountAccess: jest.fn(),
      withEmailOtp: async (_email: string, fn: any) =>
        await fn(
          otpState,
          async (allowSignUp: boolean) => {
            const socialId = await utils.getEmailSocialId(mockDb as unknown as AccountDB, mockEmail)
            if (socialId === null) return null
            const account = await mockDb.account.findOne({ uuid: socialId.personUuid as unknown as AccountUuid })
            if (account === null && !allowSignUp) return null
            return { socialId, account: account ?? { uuid: socialId.personUuid }, created: account === null }
          },
          verifyIdentity
        ),
      accountEvent: { insertOne: jest.fn() },
      account: {
        findOne: jest.fn(),
        update: jest.fn()
      },
      person: {
        findOne: jest.fn(),
        insertOne: jest.fn(),
        update: jest.fn()
      },
      socialId: {
        findOne: jest.fn(),
        find: jest.fn(),
        insertOne: jest.fn(),
        update: jest.fn()
      },
      otp: {
        deleteMany: jest.fn()
      },
      shortLink: {
        deleteMany: jest.fn()
      }
    } as unknown as AccountDB

    beforeEach(() => {
      jest.clearAllMocks()
      Object.assign(otpState, {
        code: null,
        createdOn: 0,
        expiresOn: 0,
        attempts: 0,
        misses: 0,
        missedOn: 0
      })
      jest.spyOn(utils, 'sendOtpEmail').mockResolvedValue()
    })

    describe('createWorkspace', () => {
      const forbidden = new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))

      test('should reject an API key token', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: mockAccountId, extra: { apikey: 'key-id' } })

        await expect(
          createWorkspace(mockCtx, mockDb, mockBranding, mockToken, { workspaceName: 'ws' })
        ).rejects.toThrow(forbidden)
        expect(mockDb.socialId.find).not.toHaveBeenCalled()
      })

      test('should reject the read-only guest account', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: readOnlyGuestAccountUuid })

        await expect(
          createWorkspace(mockCtx, mockDb, mockBranding, mockToken, { workspaceName: 'ws' })
        ).rejects.toThrow(forbidden)
        expect(mockDb.socialId.find).not.toHaveBeenCalled()
      })

      test('should reject an automatic account', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: mockAccountId })
        ;(mockDb.socialId.find as jest.Mock).mockResolvedValue([
          { _id: 'huly-id' as PersonId, type: SocialIdType.HULY, personUuid: mockAccountId, verifiedOn: Date.now() }
        ])
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId, firstName: mockFirstName })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId, automatic: true })

        await expect(
          createWorkspace(mockCtx, mockDb, mockBranding, mockToken, { workspaceName: 'ws' })
        ).rejects.toThrow(forbidden)
      })
    })

    describe('signUpJoin', () => {
      test('should reject without system token when password sign up is not allowed', async () => {
        jest.spyOn(utils, 'signUpByEmail')
        jest.spyOn(utils, 'getWorkspaceJoinInfo')
        ;(getMetadata as jest.Mock).mockReturnValue(undefined)
        ;(decodeToken as jest.Mock).mockReturnValue({ account: mockAccountId })

        await expect(
          signUpJoin(mockCtx, mockDb, mockBranding, mockToken, {
            email: mockEmail,
            password: mockPassword,
            first: mockFirstName,
            inviteId: 'invite-id',
            workspaceUrl: ''
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
        expect(utils.getWorkspaceJoinInfo).not.toHaveBeenCalled()
        expect(utils.signUpByEmail).not.toHaveBeenCalled()
      })

      test('should refuse a name or email longer than the limit', async () => {
        jest.spyOn(utils, 'cleanEmail').mockImplementation((value: string) => value.toLowerCase().trim())
        jest.spyOn(utils, 'getWorkspaceJoinInfo')
        jest.spyOn(utils, 'signUpByEmail')
        ;(getMetadata as jest.Mock).mockReturnValue(undefined)
        ;(decodeToken as jest.Mock).mockReturnValue({ account: mockAccountId })

        const tooLongName = 'a'.repeat(MAX_PERSON_NAME_LENGTH + 1)
        const joinParams = {
          email: mockEmail,
          password: mockPassword,
          first: mockFirstName,
          inviteId: 'invite-id',
          workspaceUrl: ''
        }

        for (const testCase of [
          { ...joinParams, first: tooLongName },
          { ...joinParams, last: tooLongName },
          { ...joinParams, email: `${'a'.repeat(MAX_EMAIL_LENGTH)}@mail.ru` }
        ]) {
          await expect(signUpJoin(mockCtx, mockDb, mockBranding, mockToken, testCase)).rejects.toMatchObject({
            status: { code: platform.status.BadRequest }
          })
        }

        expect(utils.getWorkspaceJoinInfo).not.toHaveBeenCalled()
        expect(utils.signUpByEmail).not.toHaveBeenCalled()
      })
    })

    describe('signUp', () => {
      const signUpParams = {
        email: mockEmail,
        password: mockPassword,
        firstName: mockFirstName,
        lastName: mockLastName
      }

      const mockSignUpDeps = (allowPasswordSignUp: boolean | undefined): void => {
        jest
          .spyOn(utils, 'signUpByEmail')
          .mockResolvedValue({ account: mockAccountId, socialId: 'social-id' as PersonId })
        jest.spyOn(utils, 'confirmEmail').mockResolvedValue('social-id' as PersonId)
        jest.spyOn(utils, 'confirmHulyIds').mockResolvedValue()
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({ uuid: mockPersonId, firstName: mockFirstName })
        ;(getMetadata as jest.Mock).mockImplementation((key) =>
          key === accountPlugin.metadata.AllowSkipOtpPasswordSignUp ? allowPasswordSignUp : undefined
        )
      }

      test('should reject without system token when password sign up is not allowed', async () => {
        mockSignUpDeps(undefined)
        ;(decodeToken as jest.Mock).mockReturnValue({ account: mockAccountId, extra: { service: 'github' } })

        await expect(signUp(mockCtx, mockDb, mockBranding, mockToken, signUpParams)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        )
        expect(utils.signUpByEmail).not.toHaveBeenCalled()
      })

      test('should reject an invalid token when password sign up is not allowed', async () => {
        mockSignUpDeps(false)
        ;(decodeToken as jest.Mock).mockImplementation(() => {
          throw new Error('invalid token')
        })

        await expect(signUp(mockCtx, mockDb, mockBranding, '', signUpParams)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        )
        expect(utils.signUpByEmail).not.toHaveBeenCalled()
      })

      test('should allow system token when password sign up is not allowed', async () => {
        mockSignUpDeps(undefined)
        ;(decodeToken as jest.Mock).mockReturnValue({ account: systemAccountUuid, extra: { service: 'aibot' } })

        const result = await signUp(mockCtx, mockDb, mockBranding, mockToken, signUpParams)

        expect(result.account).toBe(mockAccountId)
        expect(utils.confirmEmail).toHaveBeenCalledWith(mockCtx, mockDb, mockAccountId, mockEmail)
      })

      test('should skip the password policy for a system token', async () => {
        mockSignUpDeps(undefined)
        const botPassword = '5f4dcc3b5aa765d61d8327deb882cf995f4dcc3b5aa765d61d8327deb882cf99'
        ;(getMetadata as jest.Mock).mockImplementation((key) =>
          key === accountPlugin.metadata.PasswordStrictness ? 'normal' : undefined
        )
        ;(decodeToken as jest.Mock).mockReturnValue({ account: systemAccountUuid, extra: { service: 'aibot' } })

        const result = await signUp(mockCtx, mockDb, mockBranding, mockToken, {
          ...signUpParams,
          password: botPassword
        })

        expect(result.account).toBe(mockAccountId)
        expect(utils.signUpByEmail).toHaveBeenCalled()
      })

      test('should apply the password policy to a user password', async () => {
        mockSignUpDeps(true)
        ;(getMetadata as jest.Mock).mockImplementation((key) =>
          key === accountPlugin.metadata.PasswordStrictness
            ? 'normal'
            : key === accountPlugin.metadata.AllowSkipOtpPasswordSignUp
              ? true
              : undefined
        )
        ;(decodeToken as jest.Mock).mockReturnValue({ account: mockAccountId })

        await expect(
          signUp(mockCtx, mockDb, mockBranding, mockToken, { ...signUpParams, password: '12345678' })
        ).rejects.toThrow(
          new PlatformError(
            new Status(Severity.ERROR, platform.status.PasswordPolicyViolation, {
              rule: 'MinSpecialChars',
              count: 1
            })
          )
        )
        expect(utils.signUpByEmail).not.toHaveBeenCalled()
      })

      test('should create account when password sign up is allowed', async () => {
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        const mockPerson = {
          uuid: mockPersonId,
          firstName: mockFirstName,
          lastName: mockLastName
        }

        jest.spyOn(utils, 'signUpByEmail').mockResolvedValue({
          account: mockAccountId,
          socialId: mockSocialId._id
        })
        jest.spyOn(utils, 'confirmEmail').mockResolvedValue(mockSocialId._id)
        jest.spyOn(utils, 'confirmHulyIds').mockResolvedValue()
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(getMetadata as jest.Mock).mockImplementation(
          (key) => key === accountPlugin.metadata.AllowSkipOtpPasswordSignUp
        )
        ;(decodeToken as jest.Mock).mockImplementation(() => {
          throw new Error('invalid token')
        })

        const result = await signUp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          password: mockPassword,
          firstName: mockFirstName,
          lastName: mockLastName,
          consent: { personalData: true, rules: true }
        })

        expect(result).toEqual({
          account: mockAccountId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String)
        })

        expect(utils.signUpByEmail).toHaveBeenCalledWith(
          mockCtx,
          mockDb,
          mockBranding,
          mockEmail,
          mockPassword,
          mockFirstName,
          mockLastName,
          false,
          false,
          true
        )
        expect(utils.confirmEmail).toHaveBeenCalledWith(mockCtx, mockDb, mockAccountId, mockEmail)
        expect(utils.confirmHulyIds).toHaveBeenCalledWith(mockCtx, mockDb, mockAccountId)
      })

      test('should fail with missing required fields', async () => {
        const testCases = [
          { email: '', password: mockPassword, firstName: mockFirstName },
          { email: mockEmail, password: '', firstName: mockFirstName },
          { email: mockEmail, password: mockPassword, firstName: '' }
        ]

        for (const testCase of testCases) {
          await expect(signUp(mockCtx, mockDb, mockBranding, mockToken, testCase as any)).rejects.toThrow(
            new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
          )
        }
      })

      test('should refuse a name or email longer than the limit', async () => {
        mockSignUpDeps(true)
        jest.spyOn(utils, 'cleanEmail').mockImplementation((value: string) => value.toLowerCase().trim())
        ;(decodeToken as jest.Mock).mockReturnValue({ account: mockAccountId })

        const tooLongName = 'a'.repeat(MAX_PERSON_NAME_LENGTH + 1)
        const testCases = [
          { ...signUpParams, firstName: tooLongName },
          { ...signUpParams, lastName: tooLongName },
          { ...signUpParams, email: `${'a'.repeat(MAX_EMAIL_LENGTH)}@mail.ru` }
        ]

        for (const testCase of testCases) {
          await expect(signUp(mockCtx, mockDb, mockBranding, mockToken, testCase as any)).rejects.toMatchObject({
            status: { code: platform.status.BadRequest }
          })
        }

        expect(utils.signUpByEmail).not.toHaveBeenCalled()
      })
    })

    describe('confirm', () => {
      test('should confirm email and return login info', async () => {
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        const mockPerson = {
          uuid: mockPersonId,
          firstName: mockFirstName,
          lastName: mockLastName
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { confirmEmail: mockEmail }
        })

        jest.spyOn(utils, 'confirmEmail').mockResolvedValue(mockSocialId._id)
        jest.spyOn(utils, 'confirmHulyIds').mockResolvedValue()
        jest.spyOn(utils, 'createAccount').mockResolvedValue(mockSocialId._id)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId })

        const result = await confirm(mockCtx, mockDb, mockBranding, mockToken)

        expect(result).toEqual({
          account: mockAccountId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String)
        })

        expect(utils.confirmEmail).toHaveBeenCalledWith(mockCtx, mockDb, mockAccountId, mockEmail)
        expect(utils.confirmHulyIds).toHaveBeenCalledWith(mockCtx, mockDb, mockAccountId)
        expect(utils.createAccount).not.toHaveBeenCalled()
      })

      test('should create the account when the activation link completes an unfinished sign up', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { confirmEmail: mockEmail }
        })

        jest.spyOn(utils, 'confirmEmail').mockResolvedValue('social-id' as PersonId)
        jest.spyOn(utils, 'confirmHulyIds').mockResolvedValue()
        jest.spyOn(utils, 'createAccount').mockResolvedValue('social-id' as PersonId)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: mockPersonId,
          firstName: mockFirstName,
          lastName: mockLastName
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

        await expect(confirm(mockCtx, mockDb, mockBranding, mockToken)).rejects.toMatchObject({
          status: { params: { consentRequired: true } }
        })
        expect(utils.confirmEmail).not.toHaveBeenCalled()
        expect(mockDb.shortLink.deleteMany).not.toHaveBeenCalled()
        const result = await confirm(mockCtx, mockDb, mockBranding, mockToken, {
          consent: { personalData: true, rules: true }
        })

        expect(utils.createAccount).toHaveBeenCalledWith(mockDb, mockAccountId, true, false, expect.any(Number), true)
        expect(result.token).toEqual(expect.any(String))
        // Dropped so a second visit reports "already registered" instead of retrying.
        expect(mockDb.shortLink.deleteMany).toHaveBeenCalledWith({ payload: mockToken })
      })

      test('should fail if confirmation email not in token', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: {} // No confirmEmail in extra
        })

        await expect(confirm(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
        )
      })

      test('should fail if person not found', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { confirmEmail: mockEmail }
        })

        jest.spyOn(utils, 'confirmEmail').mockResolvedValue('social-id' as PersonId)
        jest.spyOn(utils, 'confirmHulyIds').mockResolvedValue()
        jest.spyOn(utils, 'createAccount').mockResolvedValue('social-id' as PersonId)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(null)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId })

        await expect(confirm(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.PersonNotFound, { person: mockAccountId }))
        )
      })
    })

    describe('requestEmailOtp', () => {
      test.each(['requestEmailOtp', 'loginOtp'] as const)(
        'closed signup does not issue %s for an unknown or unfinished account',
        async (name) => {
          const method = getMethods(false)[name]
          if (method === undefined) throw new Error(`Missing ${name}`)
          for (const socialId of [null, { personUuid: mockPersonId }]) {
            jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(socialId as SocialId | null)
            ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
            const result = await method(
              mockCtx,
              mockDb,
              mockBranding,
              { id: 1, params: { email: mockEmail } },
              mockToken
            )
            expect(result.result).toEqual({ sent: true, retryOn: expect.any(Number) })
            expect(otpState.code).toBeNull()
            expect(utils.sendOtpEmail).not.toHaveBeenCalled()
          }
        }
      )

      test('expired license suppresses signup OTP but permits known accounts', async () => {
        ;(isLicenseExpired as jest.Mock).mockReturnValue(true)
        try {
          jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)
          await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })
          expect(otpState.code).toBeNull()
          expect(utils.sendOtpEmail).not.toHaveBeenCalled()

          const socialId: SocialId = {
            _id: 'id' as PersonId,
            personUuid: mockPersonId,
            type: SocialIdType.EMAIL,
            value: mockEmail,
            key: `email:${mockEmail}`
          }
          jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(socialId)
          ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockPersonId })
          await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })
          expect(otpState.code).not.toBeNull()
          expect(utils.sendOtpEmail).toHaveBeenCalled()
        } finally {
          ;(isLicenseExpired as jest.Mock).mockReturnValue(false)
        }
      })

      test('both OTP RPC names are available', () => {
        const methods = getMethods(false)
        expect(methods.loginOtp).toBeDefined()
        expect(methods.requestEmailOtp).toBeDefined()
      })

      test('records the request address only for an existing account', async () => {
        const socialId: SocialId = {
          _id: 'id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          verifiedOn: 1,
          key: `email:${mockEmail}`
        }
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(socialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockPersonId })

        await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail }, true, {
          clientIp: '203.0.113.7',
          method: 'loginOtp'
        })
        expect(mockDb.recordAccountAccess).toHaveBeenCalledWith({
          accountUuid: mockPersonId,
          ip: '203.0.113.7',
          userAgent: undefined,
          operation: 'loginOtp',
          createdOn: expect.any(Number)
        })
        ;(mockDb.recordAccountAccess as jest.Mock).mockClear()
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
        await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail }, true, {
          clientIp: '203.0.113.8',
          method: 'loginOtp'
        })
        expect(mockDb.recordAccountAccess).not.toHaveBeenCalled()
      })

      test('disables public OTP methods when configured', async () => {
        const methods = getMethods(false, false)
        expect(methods.requestEmailOtp).toBeDefined()
        expect(methods.loginOtp).toBeUndefined()
        expect(methods.confirmEmailOtp).toBeDefined()
        const validate = methods.validateOtp
        if (validate === undefined) throw new Error('Missing validateOtp')
        const result = await validate(
          mockCtx,
          mockDb,
          mockBranding,
          { id: 1, params: { email: mockEmail, code: '123456' } },
          mockToken
        )
        expect(result.error.code).toBe(platform.status.Forbidden)
      })

      test.each(['requestEmailOtp', 'loginOtp'] as const)(
        'closed signup permits %s for existing accounts',
        async (name) => {
          const socialId: SocialId = {
            _id: 'id' as PersonId,
            personUuid: mockPersonId,
            type: SocialIdType.EMAIL,
            value: mockEmail,
            key: `email:${mockEmail}`
          }
          jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(socialId)
          ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockPersonId })
          const method = getMethods(false)[name]
          if (method === undefined) throw new Error(`Missing ${name}`)
          const result = await method(mockCtx, mockDb, mockBranding, { id: 1, params: { email: mockEmail } }, mockToken)
          expect(result.result).toEqual({ sent: true, retryOn: expect.any(Number) })
          expect(otpState.code).not.toBeNull()
          expect(utils.sendOtpEmail).toHaveBeenCalled()
        }
      )

      test('rejects incomplete consent before issuing an OTP', async () => {
        for (const consent of [null, {}, { personalData: true }, { personalData: true, rules: false }]) {
          await expect(
            requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail, consent } as any)
          ).rejects.toMatchObject({ status: { code: platform.status.BadRequest } })
        }
        expect(otpState.code).toBeNull()
      })

      test('should initiate signup with OTP for new user', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        // No existing social id
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)
        jest.spyOn(utils, 'sendOtp').mockResolvedValue({ retryOn: Date.now() + 60000, sent: true })
        ;(mockDb.person.insertOne as jest.Mock).mockResolvedValue(mockPersonId)
        ;(mockDb.socialId.insertOne as jest.Mock).mockResolvedValue(mockSocialId._id)

        const result = await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          consent: { personalData: true, rules: true }
        })

        expect(result).toEqual({ retryOn: expect.any(Number), sent: true })
        expect(mockDb.person.insertOne).not.toHaveBeenCalled()
      })

      test('should initiate signup with OTP for existing unverified email', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        // Existing unverified social id
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'sendOtp').mockResolvedValue({ retryOn: Date.now() + 60000, sent: true })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

        const result = await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail
        })

        expect(result).toEqual({ retryOn: expect.any(Number), sent: true })
        expect(mockDb.person.update).not.toHaveBeenCalled()
      })

      test('should not reveal an existing account and must not touch its person', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'sendOtp').mockResolvedValue({ retryOn: Date.now() + 60000, sent: true })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockPersonId })

        const result = await requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail
        })

        expect(result).toEqual({ retryOn: expect.any(Number), sent: true })
        // Anyone knowing an email could otherwise rename its owner through the sign up form.
        expect(mockDb.person.update).not.toHaveBeenCalled()
        expect(mockDb.person.insertOne).not.toHaveBeenCalled()
      })

      test('should fail with missing required fields', async () => {
        const testCases = [{ email: '', firstName: mockFirstName }]

        for (const testCase of testCases) {
          await expect(requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, testCase as any)).rejects.toThrow(
            new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
          )
        }
      })

      test('should refuse an email longer than the limit', async () => {
        jest.spyOn(utils, 'cleanEmail').mockImplementation((value: string) => value.toLowerCase().trim())

        const testCases = [{ email: `${'a'.repeat(MAX_EMAIL_LENGTH)}@mail.ru` }]

        for (const testCase of testCases) {
          await expect(
            requestEmailOtp(mockCtx, mockDb, mockBranding, mockToken, testCase as any)
          ).rejects.toMatchObject({
            status: { code: platform.status.BadRequest }
          })
        }

        expect(mockDb.person.insertOne).not.toHaveBeenCalled()
      })
    })

    describe('changeUsername', () => {
      test('should refuse a name longer than the limit', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: mockAccountId })

        const tooLongName = 'a'.repeat(MAX_PERSON_NAME_LENGTH + 1)
        for (const params of [{ first: tooLongName }, { first: mockFirstName, last: tooLongName }]) {
          await expect(changeUsername(mockCtx, mockDb, mockBranding, mockToken, params)).rejects.toMatchObject({
            status: { code: platform.status.BadRequest }
          })
        }

        expect(mockDb.person.update).not.toHaveBeenCalled()
      })
    })

    describe('validateOtp', () => {
      beforeEach(() => {
        otpState.code = '123456'
        otpState.expiresOn = Date.now() + 60000
        jest.spyOn(utils, 'setPassword').mockResolvedValue()
      })

      test('should validate OTP and create account for signup', async () => {
        const personId = 'social-id' as PersonId
        const mockSocialId: SocialId = {
          _id: personId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(true)
        jest.spyOn(utils, 'createAccount').mockResolvedValue(personId)

        const mockPerson = {
          uuid: mockPersonId,
          firstName: mockFirstName,
          lastName: mockLastName
        }
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

        const result = await confirmEmailOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          code: '123456',
          consent: { personalData: true, rules: true }
        })

        expect(result).toEqual({
          account: mockPersonId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String),
          created: true
        })

        expect(otpState.code).toBeNull()
      })

      test('should validate OTP for login', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: Date.now()
        }

        const mockAccount = {
          uuid: mockPersonId
        }

        const mockPerson = {
          uuid: mockPersonId,
          firstName: mockFirstName,
          lastName: mockLastName
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(true)
        jest.spyOn(utils, 'confirmHulyIds').mockResolvedValue()
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)

        const result = await validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          code: '123456',
          password: 'legacy-password'
        })

        expect(result).toEqual({
          account: mockPersonId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String)
        })

        expect(otpState.code).toBeNull()
        expect(utils.setPassword).not.toHaveBeenCalled()
      })

      test('should validate OTP for unverified social id belonging to caller', async () => {
        const callerAccountId = 'caller-account' as AccountUuid
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: callerAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccountId
        })

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(true)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: callerAccountId })
        ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue(mockSocialId)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: mockPersonId,
          firstName: mockFirstName,
          lastName: mockLastName
        })

        const result = await validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          code: '123456',
          action: 'verify'
        })

        expect(result).toEqual({
          account: callerAccountId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String)
        })

        expect(verifyIdentity).toHaveBeenCalledWith(callerAccountId)
        expect(otpState.code).toBeNull()
        expect(utils.setPassword).not.toHaveBeenCalled()
      })

      test('should merge person to caller when verifying social id without account', async () => {
        const callerAccountId = 'caller-account' as AccountUuid
        const targetPersonId = 'target-person' as PersonUuid
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: targetPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccountId
        })

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(true)
        jest.spyOn(utils, 'doMergePersons').mockResolvedValue()
        ;(mockDb.account.findOne as jest.Mock).mockImplementation(async ({ uuid }) => {
          if (uuid === callerAccountId) {
            return { uuid: callerAccountId }
          }
          if (uuid === targetPersonId) {
            return null // The target person has no account
          }
          return null
        })
        ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue({ ...mockSocialId, personUuid: callerAccountId })
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: callerAccountId,
          firstName: mockFirstName,
          lastName: mockLastName
        })

        const result = await validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          code: '123456',
          action: 'verify'
        })

        expect(result).toEqual({
          account: callerAccountId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String)
        })

        expect(verifyIdentity).toHaveBeenCalledWith(callerAccountId)
        expect(otpState.code).toBeNull()
      })

      test('should move unverified social id to caller account', async () => {
        const callerAccountId = 'caller-account' as AccountUuid
        const targetAccountId = 'target-account' as AccountUuid
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: targetAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccountId
        })

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(true)
        ;(mockDb.account.findOne as jest.Mock).mockImplementation(async ({ uuid }) =>
          uuid === targetAccountId ? { uuid: targetAccountId } : { uuid: callerAccountId }
        )
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({
          uuid: callerAccountId,
          firstName: mockFirstName,
          lastName: mockLastName
        })

        const result = await validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
          email: mockEmail,
          code: '123456',
          action: 'verify'
        })

        expect(result).toEqual({
          account: callerAccountId,
          name: 'John Doe',
          socialId: mockSocialId._id,
          token: expect.any(String)
        })

        expect(verifyIdentity).toHaveBeenCalledWith(callerAccountId)
        expect(otpState.code).toBeNull()
      })

      test('should fail if OTP is invalid', async () => {
        otpState.code = '654321'
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(false)

        await expect(
          validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
            email: mockEmail,
            code: '123456'
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {})))
      })

      test('should answer an unknown email exactly like a wrong code', async () => {
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)

        await expect(
          validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
            email: mockEmail,
            code: '123456'
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {})))
      })

      test('should fail if verifying for existing verified social id', async () => {
        const mockSocialId: SocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockPersonId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: Date.now()
        }

        const callerAccountId = 'caller-account' as AccountUuid
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccountId
        })

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'isOtpValid').mockResolvedValue(true)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockPersonId })

        await expect(
          validateOtp(mockCtx, mockDb, mockBranding, mockToken, {
            email: mockEmail,
            code: '123456',
            action: 'verify'
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.InvalidOtp, {})))
      })
    })
  })

  describe('password operations', () => {
    const mockCtx = {
      error: jest.fn(),
      info: jest.fn()
    } as unknown as MeasureContext

    const mockBranding = null
    const mockToken = 'test-token'
    const mockAccountId = 'account-uuid' as AccountUuid
    const mockEmail = 'test@example.com'
    const mockOldPassword = 'old-password'
    const mockNewPassword = 'new-password'

    const mockDb = {
      resetEmailOtpMisses: jest.fn(),
      account: {
        findOne: jest.fn(),
        update: jest.fn()
      },
      person: {
        findOne: jest.fn()
      },
      socialId: {
        findOne: jest.fn(),
        find: jest.fn().mockResolvedValue([]),
        update: jest.fn()
      }
    } as unknown as AccountDB

    beforeEach(() => {
      jest.clearAllMocks()
      global.fetch = jest.fn().mockResolvedValue({ ok: true })
    })

    describe('changePassword', () => {
      test('should change password when old password is correct', async () => {
        const mockAccount = {
          uuid: mockAccountId,
          hash: 'old-hash',
          salt: 'old-salt'
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        jest.spyOn(utils, 'setPassword').mockResolvedValue()

        await changePassword(mockCtx, mockDb, mockBranding, mockToken, {
          oldPassword: mockOldPassword,
          newPassword: mockNewPassword
        })

        expect(utils.verifyPassword).toHaveBeenCalledWith(mockOldPassword, mockAccount.hash, mockAccount.salt)
        expect(utils.setPassword).toHaveBeenCalledWith(mockCtx, mockDb, mockBranding, mockAccountId, mockNewPassword)
      })

      test('should fail if old password is incorrect', async () => {
        const mockAccount = {
          uuid: mockAccountId,
          hash: 'old-hash',
          salt: 'old-salt'
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
        jest.spyOn(utils, 'verifyPassword').mockReturnValue(false)

        await expect(
          changePassword(mockCtx, mockDb, mockBranding, mockToken, {
            oldPassword: mockOldPassword,
            newPassword: mockNewPassword
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

        expect(utils.setPassword).not.toHaveBeenCalled()
      })

      test('should fail if account not found', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)

        await expect(
          changePassword(mockCtx, mockDb, mockBranding, mockToken, {
            oldPassword: mockOldPassword,
            newPassword: mockNewPassword
          })
        ).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, { account: mockAccountId }))
        )
      })
    })

    describe('requestPasswordReset', () => {
      const frontUrl = 'https://front.example.com'

      beforeEach(() => {
        ;(getMetadata as jest.Mock).mockImplementation((key) => {
          switch (key) {
            case accountPlugin.metadata.FrontURL:
              return frontUrl
            default:
              return undefined
          }
        })
      })

      test.each([mockEmail, 'legacy-user'])('should send reset password email for %s', async (value) => {
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value,
          key: `email:${value}`
        }

        const mockAccount = {
          uuid: mockAccountId
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)

        await requestPasswordReset(mockCtx, mockDb, mockBranding, mockToken, {
          email: value
        })
      })

      test('should give the reset token a one hour expiry', async () => {
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId })

        await requestPasswordReset(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })

        expect(generateToken).toHaveBeenCalledWith(mockAccountId, undefined, { restoreEmail: mockEmail }, undefined, {
          exp: expect.any(Number)
        })
        const options = (generateToken as jest.Mock).mock.calls.at(-1)?.[4]
        expect(options.exp).toBeGreaterThan(Math.floor(Date.now() / 1000))
      })

      test('should send the sign up letter for an unknown email or a person without an account', async () => {
        jest.spyOn(utils, 'sendNoAccountEmail').mockResolvedValue({ sent: true, retryOn: 1 })
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`
        }

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)
        await expect(
          requestPasswordReset(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })
        ).resolves.toBeUndefined()

        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(null)
        await expect(
          requestPasswordReset(mockCtx, mockDb, mockBranding, mockToken, { email: mockEmail })
        ).resolves.toBeUndefined()

        expect(utils.sendNoAccountEmail).toHaveBeenCalledTimes(2)
        expect(utils.sendNoAccountEmail).toHaveBeenCalledWith(mockCtx, mockBranding, mockEmail)
        expect(global.fetch).not.toHaveBeenCalled()
      })
    })

    describe('restorePassword', () => {
      test('should restore password and return login info', async () => {
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: undefined
        }
        const mockPerson = {
          uuid: mockAccountId,
          firstName: 'John',
          lastName: 'Doe'
        }
        const mockAccount = { uuid: mockAccountId }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { restoreEmail: mockEmail }
        })
        jest
          .spyOn(utils, 'getEmailSocialId')
          .mockImplementationOnce(async () => mockSocialId)
          .mockImplementationOnce(async () => ({ ...mockSocialId, verifiedOn: Date.now() }))
        jest.spyOn(utils, 'setPassword').mockResolvedValue()
        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue(mockAccount)
        const result = await restorePassword(mockCtx, mockDb, mockBranding, mockToken, {
          password: mockNewPassword
        })

        expect(result).toEqual({
          account: mockAccountId,
          name: 'John Doe',
          token: expect.any(String),
          socialId: mockSocialId._id
        })

        expect(utils.setPassword).toHaveBeenCalledWith(mockCtx, mockDb, mockBranding, mockAccountId, mockNewPassword)
        expect(mockDb.socialId.update).toHaveBeenCalledWith(
          { key: mockSocialId.key },
          { verifiedOn: expect.any(Number) }
        )
      })

      test('should fail if restore email not in token', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: {} // No restoreEmail
        })

        await expect(
          restorePassword(mockCtx, mockDb, mockBranding, mockToken, {
            password: mockNewPassword
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
      })

      test('should fail if email not found', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { restoreEmail: mockEmail }
        })
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(null)

        await expect(
          restorePassword(mockCtx, mockDb, mockBranding, mockToken, {
            password: mockNewPassword
          })
        ).rejects.toThrow(
          new PlatformError(
            new Status(Severity.ERROR, platform.status.SocialIdNotFound, {
              value: mockEmail,
              type: SocialIdType.EMAIL
            })
          )
        )
      })

      test('rejects password recovery for a blocked administrator', async () => {
        const previous = process.env.ADMIN_EMAILS
        process.env.ADMIN_EMAILS = mockEmail
        const mockSocialId = {
          _id: 'social-id' as PersonId,
          personUuid: mockAccountId,
          type: SocialIdType.EMAIL,
          value: mockEmail,
          key: `email:${mockEmail}`,
          verifiedOn: 1
        }
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { restoreEmail: mockEmail }
        })
        jest.spyOn(utils, 'getEmailSocialId').mockResolvedValue(mockSocialId)
        jest.spyOn(utils, 'setPassword').mockResolvedValue()
        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue({ firstName: 'Admin', lastName: '' })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId, blockedOn: 1 })
        try {
          const methods = getMethods()
          if (methods.restorePassword === undefined) throw new Error('Missing method')
          const response = await methods.restorePassword(
            mockCtx,
            mockDb,
            mockBranding,
            { id: 1, params: { password: mockNewPassword } },
            mockToken
          )
          expect(response.error.code).toBe(platform.status.AccountBlocked)
          expect(utils.setPassword).not.toHaveBeenCalled()
        } finally {
          if (previous === undefined) delete process.env.ADMIN_EMAILS
          else process.env.ADMIN_EMAILS = previous
        }
      })

      test('rejects a blocked non-admin recovery token', async () => {
        const previous = process.env.ADMIN_EMAILS
        process.env.ADMIN_EMAILS = 'admin@example.com'
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId,
          extra: { restoreEmail: mockEmail }
        })
        jest.spyOn(utils, 'setPassword').mockResolvedValue()
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: mockAccountId, blockedOn: 1 })
        try {
          const methods = getMethods()
          if (methods.restorePassword === undefined) throw new Error('Missing method')
          const response = await methods.restorePassword(
            mockCtx,
            mockDb,
            mockBranding,
            { id: 1, params: { password: mockNewPassword } },
            mockToken
          )
          expect(response.error.code).toBe(platform.status.AccountBlocked)
          expect(utils.setPassword).not.toHaveBeenCalled()
        } finally {
          if (previous === undefined) delete process.env.ADMIN_EMAILS
          else process.env.ADMIN_EMAILS = previous
        }
      })
    })

    describe('password policy', () => {
      const useStrictness = (value: string | undefined): void => {
        ;(getMetadata as jest.Mock).mockImplementation((key: any) =>
          key === accountPlugin.metadata.PasswordStrictness ? value : undefined
        )
      }

      afterEach(() => {
        ;(getMetadata as jest.Mock).mockReset()
        jest.restoreAllMocks()
      })

      test('getPasswordPolicy serves the preset the account is configured with', async () => {
        useStrictness('normal')

        const policy = await getPasswordPolicy(mockCtx, mockDb, mockBranding, mockToken, {})

        expect(policy).toEqual({ strictness: 'normal', validations: passwordRequirements.normal })
      })

      test('getPasswordPolicy falls back to none without a valid PASSWORD_STRICTNESS', async () => {
        useStrictness('strikt')

        const policy = await getPasswordPolicy(mockCtx, mockDb, mockBranding, mockToken, {})

        expect(policy.strictness).toBe('none')
      })

      test('restorePassword rejects a password the policy does not allow', async () => {
        useStrictness('normal')
        jest.spyOn(utils, 'setPassword').mockResolvedValue()

        await expect(
          restorePassword(mockCtx, mockDb, mockBranding, mockToken, { password: '12345678' })
        ).rejects.toThrow(
          new PlatformError(
            new Status(Severity.ERROR, platform.status.PasswordPolicyViolation, {
              rule: 'MinSpecialChars',
              count: 1
            })
          )
        )
        expect(utils.setPassword).not.toHaveBeenCalled()
      })

      test('changePassword rejects a weak new password after the old one is verified', async () => {
        useStrictness('normal')
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: mockAccountId })
        ;(mockDb.account.findOne as jest.Mock).mockResolvedValue({
          uuid: mockAccountId,
          hash: 'old-hash',
          salt: 'old-salt'
        })
        jest.spyOn(utils, 'verifyPassword').mockReturnValue(true)
        jest.spyOn(utils, 'setPassword').mockResolvedValue()

        await expect(
          changePassword(mockCtx, mockDb, mockBranding, mockToken, {
            oldPassword: mockOldPassword,
            newPassword: '12345678'
          })
        ).rejects.toThrow(
          new PlatformError(
            new Status(Severity.ERROR, platform.status.PasswordPolicyViolation, {
              rule: 'MinSpecialChars',
              count: 1
            })
          )
        )
        expect(utils.setPassword).not.toHaveBeenCalled()
      })

      test('none accepts anything, including passwords that were allowed before the policy existed', () => {
        useStrictness(undefined)

        expect(() => {
          assertPasswordPolicy('1')
        }).not.toThrow()
      })

      test('a Cyrillic password satisfies the case rules but still needs a special character', () => {
        useStrictness('normal')

        expect(() => {
          assertPasswordPolicy('Пароль123')
        }).toThrow(
          new PlatformError(
            new Status(Severity.ERROR, platform.status.PasswordPolicyViolation, {
              rule: 'MinSpecialChars',
              count: 1
            })
          )
        )
        expect(() => {
          assertPasswordPolicy('Пароль123!')
        }).not.toThrow()
      })
    })
  })

  describe('info operations', () => {
    const mockCtx = {
      error: jest.fn(),
      info: jest.fn()
    } as unknown as MeasureContext

    const mockBranding = null
    const mockToken = 'test-token'
    const mockAccountId = 'account-uuid' as AccountUuid

    const mockDb = {
      person: {
        findOne: jest.fn()
      },
      socialId: {
        find: jest.fn()
      }
    } as unknown as AccountDB

    beforeEach(() => {
      jest.clearAllMocks()
    })

    describe('getSocialIds', () => {
      test('should return confirmed social ids', async () => {
        const mockSocialIds: SocialId[] = [
          {
            _id: 'social-id-1' as PersonId,
            personUuid: mockAccountId,
            type: SocialIdType.EMAIL,
            value: 'test@example.com',
            key: 'email:test@example.com',
            verifiedOn: Date.now()
          },
          {
            _id: 'social-id-2' as PersonId,
            personUuid: mockAccountId,
            type: SocialIdType.GITHUB,
            value: 'testuser',
            key: 'github:testuser',
            verifiedOn: Date.now()
          }
        ]

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.socialId.find as jest.Mock).mockResolvedValue(mockSocialIds)

        const result = await getSocialIds(mockCtx, mockDb, mockBranding, mockToken, {
          confirmed: true,
          includeDeleted: false
        })

        expect(result).toEqual(mockSocialIds)
        expect(mockDb.socialId.find).toHaveBeenCalledWith({
          personUuid: mockAccountId,
          verifiedOn: { $gt: 0 }
        })
      })

      test('should exclude deleted social ids when requested', async () => {
        const mockSocialIds: SocialId[] = [
          {
            _id: 'social-id-1' as PersonId,
            personUuid: mockAccountId,
            type: SocialIdType.EMAIL,
            value: 'test@example.com',
            key: 'email:test@example.com',
            verifiedOn: Date.now()
          },
          {
            _id: 'social-id-2' as PersonId,
            personUuid: mockAccountId,
            type: SocialIdType.GITHUB,
            value: 'testuser',
            key: 'github:testuser',
            verifiedOn: Date.now(),
            isDeleted: true
          }
        ]

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.socialId.find as jest.Mock).mockResolvedValue(mockSocialIds)

        const result = await getSocialIds(mockCtx, mockDb, mockBranding, mockToken, {
          confirmed: true,
          includeDeleted: false
        })

        expect(result).toEqual([mockSocialIds[0]])
      })

      test('should fail when requesting unconfirmed social ids', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })

        await expect(
          getSocialIds(mockCtx, mockDb, mockBranding, mockToken, {
            confirmed: false,
            includeDeleted: false
          })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

        expect(mockDb.socialId.find).not.toHaveBeenCalled()
      })
    })

    describe('getPerson', () => {
      test('should return person info', async () => {
        const mockPerson = {
          uuid: mockAccountId,
          firstName: 'John',
          lastName: 'Doe'
        }

        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(mockPerson)

        const result = await getPerson(mockCtx, mockDb, mockBranding, mockToken)

        expect(result).toEqual(mockPerson)
        expect(mockDb.person.findOne).toHaveBeenCalledWith({ uuid: mockAccountId })
      })

      test('should fail if person not found', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: mockAccountId
        })
        ;(mockDb.person.findOne as jest.Mock).mockResolvedValue(null)

        await expect(getPerson(mockCtx, mockDb, mockBranding, mockToken)).rejects.toThrow(
          new PlatformError(new Status(Severity.ERROR, platform.status.PersonNotFound, { person: mockAccountId }))
        )
      })
    })

    describe('getAccountInfo', () => {
      const callerAccount = 'caller-account-uuid' as AccountUuid
      const otherAccount = 'other-account-uuid' as AccountUuid

      const accountInfoDb = {
        account: {
          findOne: jest.fn()
        }
      } as unknown as AccountDB

      beforeEach(() => {
        jest.clearAllMocks()
      })

      test('returns own info when accountId matches caller', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(accountInfoDb.account.findOne as jest.Mock).mockResolvedValue({
          uuid: callerAccount,
          timezone: 'America/New_York',
          locale: 'en-US',
          tfaSecret: 'secret'
        })

        const result = await getAccountInfo(mockCtx, accountInfoDb, mockBranding, mockToken, {
          accountId: callerAccount
        })

        expect(result).toEqual({ timezone: 'America/New_York', locale: 'en-US' })
        expect(accountInfoDb.account.findOne).toHaveBeenCalledWith({ uuid: callerAccount })
      })

      test('rejects cross-account lookup for non-admin, non-service caller', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })

        await expect(
          getAccountInfo(mockCtx, accountInfoDb, mockBranding, mockToken, { accountId: otherAccount })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))

        expect(accountInfoDb.account.findOne).not.toHaveBeenCalled()
      })

      test('allows admin to read other account info', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: { admin: 'true' } })
        ;(accountInfoDb.account.findOne as jest.Mock).mockResolvedValue({
          uuid: otherAccount,
          timezone: 'Europe/London',
          locale: 'en-GB',
          tfaSecret: null
        })

        const result = await getAccountInfo(mockCtx, accountInfoDb, mockBranding, mockToken, {
          accountId: otherAccount
        })

        expect(result).toEqual({ timezone: 'Europe/London', locale: 'en-GB' })
        expect(accountInfoDb.account.findOne).toHaveBeenCalledWith({ uuid: otherAccount })
      })

      test('allows workspace service token to read other account info', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccount,
          extra: { service: 'workspace' }
        })
        ;(accountInfoDb.account.findOne as jest.Mock).mockResolvedValue({
          uuid: otherAccount,
          timezone: 'Asia/Tokyo',
          locale: 'ja-JP',
          tfaSecret: null
        })

        const result = await getAccountInfo(mockCtx, accountInfoDb, mockBranding, mockToken, {
          accountId: otherAccount
        })

        expect(result).toEqual({ timezone: 'Asia/Tokyo', locale: 'ja-JP' })
      })

      test('throws BadRequest when accountId is missing', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })

        await expect(
          getAccountInfo(mockCtx, accountInfoDb, mockBranding, mockToken, { accountId: '' as AccountUuid })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))

        expect(accountInfoDb.account.findOne).not.toHaveBeenCalled()
      })

      test('throws AccountNotFound when account does not exist', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(accountInfoDb.account.findOne as jest.Mock).mockResolvedValue(null)

        await expect(
          getAccountInfo(mockCtx, accountInfoDb, mockBranding, mockToken, { accountId: callerAccount })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.AccountNotFound, {})))
      })
    })
  })

  describe('social id lookups', () => {
    const callerAccount = 'caller-account-uuid' as AccountUuid
    const otherPerson = 'other-person-uuid' as PersonUuid
    const socialId = 'social-id-1' as PersonId
    const socialKey = 'email:victim@example.com'

    const lookupDb = {
      socialId: {
        findOne: jest.fn()
      },
      account: {
        findOne: jest.fn()
      }
    } as unknown as AccountDB

    beforeEach(() => {
      jest.clearAllMocks()
    })

    describe('findSocialIdBySocialKey', () => {
      test('resolves own social id', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: callerAccount })

        expect(await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })).toBe(socialId)
      })

      test('hides a foreign social id from a regular caller', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })).toBeUndefined()
      })

      test('returns undefined rather than throwing, so existence stays indistinguishable', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue(null)
        const missing = await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })
        const foreign = await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })

        expect(foreign).toEqual(missing)
      })

      test('allows the system account', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: systemAccountUuid, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })).toBe(socialId)
      })

      test('hides a foreign social id from a global admin', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: { admin: 'true' } })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })).toBeUndefined()
      })

      test('allows the tool service', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: { service: 'tool' } })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })).toBe(socialId)
      })

      test('does not exempt an arbitrary service that is not on the list', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccount,
          extra: { service: 'some-other-service' }
        })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey })).toBeUndefined()
      })

      test('throws BadRequest on an empty social key', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })

        await expect(
          findSocialIdBySocialKey(mockCtx, lookupDb, mockBranding, mockToken, { socialKey: '' })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))
        expect(lookupDb.socialId.findOne).not.toHaveBeenCalled()
      })
    })

    describe('findPersonBySocialId', () => {
      test('resolves own person', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: callerAccount })

        expect(await findPersonBySocialId(mockCtx, lookupDb, mockBranding, mockToken, { socialId })).toBe(callerAccount)
      })

      test('hides a foreign person from a regular caller', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findPersonBySocialId(mockCtx, lookupDb, mockBranding, mockToken, { socialId })).toBeUndefined()
        expect(lookupDb.account.findOne).not.toHaveBeenCalled()
      })

      test.each(['workspace', 'tool', 'aibot'])('allows a %s service token', async (service) => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
          account: callerAccount,
          extra: { service }
        })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findPersonBySocialId(mockCtx, lookupDb, mockBranding, mockToken, { socialId })).toBe(otherPerson)
      })

      test.each([
        { account: callerAccount, extra: { service: 'aibot', guest: 'true' } },
        { account: readOnlyGuestAccountUuid, extra: { service: 'aibot' } }
      ])('does not exempt a guest service token: %p', async (decoded) => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue(decoded)
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: otherPerson })

        expect(await findPersonBySocialId(mockCtx, lookupDb, mockBranding, mockToken, { socialId })).toBeUndefined()
      })

      test('still honours requireAccount for an own social id', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })
        ;(lookupDb.socialId.findOne as jest.Mock).mockResolvedValue({ _id: socialId, personUuid: callerAccount })
        ;(lookupDb.account.findOne as jest.Mock).mockResolvedValue(null)

        expect(
          await findPersonBySocialId(mockCtx, lookupDb, mockBranding, mockToken, { socialId, requireAccount: true })
        ).toBeUndefined()
        expect(lookupDb.account.findOne).toHaveBeenCalledWith({ uuid: callerAccount })
      })

      test('throws BadRequest on an empty social id', async () => {
        ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, extra: {} })

        await expect(
          findPersonBySocialId(mockCtx, lookupDb, mockBranding, mockToken, { socialId: '' as PersonId })
        ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {})))
        expect(lookupDb.socialId.findOne).not.toHaveBeenCalled()
      })
    })
  })

  describe('hasWorkspacePermission', () => {
    const callerAccount = 'caller-account-uuid' as AccountUuid
    const otherAccount = 'other-account-uuid' as AccountUuid
    const workspace = 'workspace-uuid' as WorkspaceUuid
    const permission = 'some-permission'

    const permDb = {
      getWorkspaceRole: jest.fn(),
      hasWorkspacePermission: jest.fn().mockResolvedValue(true)
    } as unknown as AccountDB

    beforeEach(() => {
      jest.clearAllMocks()
      ;(permDb.hasWorkspacePermission as jest.Mock).mockResolvedValue(true)
    })

    test('allows querying own permission without a role check', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, workspace, extra: {} })

      expect(
        await hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, {
          accountId: callerAccount,
          permission
        })
      ).toBe(true)
      expect(permDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('rejects querying somebody else below Maintainer', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, workspace, extra: {} })
      ;(permDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)

      await expect(
        hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, { accountId: otherAccount, permission })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
      expect(permDb.hasWorkspacePermission).not.toHaveBeenCalled()
    })

    test('allows a Maintainer to query somebody else', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, workspace, extra: {} })
      ;(permDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.Maintainer)

      expect(
        await hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, {
          accountId: otherAccount,
          permission
        })
      ).toBe(true)
    })

    test('allows the system account to query somebody else', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: systemAccountUuid, workspace, extra: {} })

      expect(
        await hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, {
          accountId: otherAccount,
          permission
        })
      ).toBe(true)
      expect(permDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('throws WorkspaceNotFound when the token carries no workspace', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, workspace: null, extra: {} })

      await expect(
        hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, { accountId: callerAccount, permission })
      ).rejects.toMatchObject({ status: { code: platform.status.WorkspaceNotFound } })
      expect(permDb.hasWorkspacePermission).not.toHaveBeenCalled()
    })

    test('rejects when the caller holds no role in the workspace at all', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerAccount, workspace, extra: {} })
      ;(permDb.getWorkspaceRole as jest.Mock).mockResolvedValue(null)

      await expect(
        hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, { accountId: otherAccount, permission })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
    })

    test('rejects a global admin without a workspace role', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: callerAccount,
        workspace,
        extra: { admin: 'true' }
      })
      ;(permDb.getWorkspaceRole as jest.Mock).mockResolvedValue(null)

      await expect(
        hasWorkspacePermission(mockCtx, permDb, mockBranding, mockToken, { accountId: otherAccount, permission })
      ).rejects.toThrow(new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {})))
      expect(permDb.hasWorkspacePermission).not.toHaveBeenCalled()
    })
  })

  describe('checkJoin', () => {
    const mockInvite = {
      id: 'invite-uuid',
      workspaceUuid: 'workspace-uuid' as WorkspaceUuid,
      role: AccountRole.User,
      expiresOn: 0,
      remainingUses: -1
    }

    test('should return workspace login info if user is already a member', async () => {
      const mockEmail = 'user@example.com'
      ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue({ value: mockEmail })

      jest.spyOn(utils, 'getWorkspaceInvite').mockResolvedValue(mockInvite)
      jest.spyOn(utils, 'checkInvite').mockResolvedValue(mockInvite.workspaceUuid)
      jest.spyOn(utils, 'getWorkspaceById').mockResolvedValue(mockWorkspace as any)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.User)

      const mockLoginInfo = {
        account: mockAccount.uuid,
        role: AccountRole.User,
        token: 'workspace-token'
      }
      jest.spyOn(utils, 'selectWorkspace').mockResolvedValue(mockLoginInfo as any)

      const result = await checkJoin(mockCtx, mockDb, mockBranding, mockToken, { inviteId: 'invite-uuid' })

      expect(result).toEqual({
        account: mockAccount.uuid,
        role: AccountRole.User,
        token: 'workspace-token'
      })
      expect(mockDb.getWorkspaceRole).toHaveBeenCalledWith(mockAccount.uuid, mockWorkspace.uuid)
      expect(mockDb.updateWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should not let the anonymous account join or change its role', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: readOnlyGuestAccountUuid,
        workspace: mockWorkspace.uuid,
        extra: {}
      })
      jest.spyOn(utils, 'getWorkspaceInvite').mockResolvedValue({ ...mockInvite, role: AccountRole.Guest })
      jest.spyOn(utils, 'checkInvite').mockResolvedValue(mockInvite.workspaceUuid)
      jest.spyOn(utils, 'getWorkspaceById').mockResolvedValue(mockWorkspace as any)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(AccountRole.ReadOnlyGuest)
      jest.spyOn(utils, 'selectWorkspace').mockResolvedValue({ role: AccountRole.ReadOnlyGuest } as any)

      await expect(checkJoin(mockCtx, mockDb, mockBranding, mockToken, { inviteId: 'invite-uuid' })).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
      )
      expect(mockDb.updateWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should throw Forbidden error if user is not a member', async () => {
      const mockEmail = 'user@example.com'
      ;(mockDb.socialId.findOne as jest.Mock).mockResolvedValue({ value: mockEmail })

      jest.spyOn(utils, 'getWorkspaceInvite').mockResolvedValue(mockInvite)
      jest.spyOn(utils, 'checkInvite').mockResolvedValue(mockInvite.workspaceUuid)
      jest.spyOn(utils, 'getWorkspaceById').mockResolvedValue(mockWorkspace as any)
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(null)

      await expect(checkJoin(mockCtx, mockDb, mockBranding, mockToken, { inviteId: 'invite-uuid' })).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
      )

      expect(mockDb.getWorkspaceRole).toHaveBeenCalledWith(mockAccount.uuid, mockWorkspace.uuid)
    })
  })
})

describe('getSubscriptions', () => {
  const mockCtx = {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  } as unknown as MeasureContext

  const mockBranding = null
  const workspaceUuid = 'test-workspace-uuid' as WorkspaceUuid
  const accountUuid = 'test-account-uuid' as AccountUuid

  let mockDb: any

  beforeEach(() => {
    jest.clearAllMocks()

    mockDb = {
      subscription: {
        find: jest.fn()
      },
      getWorkspaceRole: jest.fn()
    }
  })

  test('should return active subscriptions for workspace owner', async () => {
    const mockSubscriptions = [
      {
        id: 'sub-1',
        workspaceUuid,
        accountUuid,
        provider: 'polar',
        providerSubscriptionId: 'polar-sub-123',
        type: 'tier',
        status: 'active',
        plan: 'pro'
      }
    ]

    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: {}
    })

    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.Owner)
    mockDb.subscription.find.mockResolvedValue(mockSubscriptions)

    const result = await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})

    expect(result).toEqual(mockSubscriptions)
    expect(mockDb.subscription.find).toHaveBeenCalledWith({
      workspaceUuid,
      status: { $in: ['active', 'trialing'] }
    })
    expect(mockDb.getWorkspaceRole).toHaveBeenCalledWith(accountUuid, workspaceUuid)
  })

  test('returns the licensed self-host tier without stored subscriptions', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: accountUuid, workspace: workspaceUuid, extra: {} })
    ;(getMetadata as jest.Mock).mockImplementation((key) => {
      if (key === accountPlugin.metadata.LicenseEdition) return 'licensed'
      if (key === accountPlugin.metadata.LicenseCanRunPayment) return false
      if (key === accountPlugin.metadata.LicenseMaxUsers) return 3
    })
    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.Owner)
    const result = await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})
    expect(result).toMatchObject([
      {
        plan: 'corporate',
        provider: 'selfhost',
        status: 'active',
        limits: { usersLimit: 0, storageLimitGB: 0, tokenLimit: 0, windowMonthLimit: 0 }
      }
    ])
    expect(mockDb.subscription.find).not.toHaveBeenCalled()
    ;(getMetadata as jest.Mock).mockReset()
  })

  test.each([
    ['licensed', true],
    ['dev', true]
  ])('keeps subscriptions for edition %s and payment %s', async (edition, canRunPayment) => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: accountUuid, workspace: workspaceUuid, extra: {} })
    ;(getMetadata as jest.Mock).mockImplementation((key) => {
      if (key === accountPlugin.metadata.LicenseEdition) return edition
      if (key === accountPlugin.metadata.LicenseCanRunPayment) return canRunPayment
    })
    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.Owner)
    mockDb.subscription.find.mockResolvedValue([])
    await expect(getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})).resolves.toEqual([])
    expect(mockDb.subscription.find).toHaveBeenCalled()
    ;(getMetadata as jest.Mock).mockReset()
  })

  test.each([
    ['community', 10],
    ['dev', 0]
  ])('uses Dev limits for %s without payment', async (edition, maxUsers) => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: accountUuid, workspace: workspaceUuid, extra: {} })
    ;(getMetadata as jest.Mock).mockImplementation((key) => {
      if (key === accountPlugin.metadata.LicenseEdition) return edition
      if (key === accountPlugin.metadata.LicenseCanRunPayment) return false
      if (key === accountPlugin.metadata.LicenseMaxUsers) return maxUsers
    })
    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.Owner)
    mockDb.subscription.find.mockResolvedValue([{ plan: 'business', status: 'active' }])
    await expect(getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})).resolves.toMatchObject([
      {
        plan: 'dev',
        provider: 'selfhost',
        limits: { usersLimit: 0, storageLimitGB: 0, windowMonthLimit: 0 }
      }
    ])
    expect(mockDb.subscription.find).not.toHaveBeenCalled()
    ;(getMetadata as jest.Mock).mockReset()
  })

  test('should return all subscriptions when activeOnly=false', async () => {
    const mockSubscriptions = [
      {
        id: 'sub-1',
        status: 'active'
      },
      {
        id: 'sub-2',
        status: 'canceled'
      }
    ]

    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: {}
    })

    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.Owner)
    mockDb.subscription.find.mockResolvedValue(mockSubscriptions)

    const result = await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', { activeOnly: false })

    expect(result).toEqual(mockSubscriptions)
    expect(mockDb.subscription.find).toHaveBeenCalledWith({ workspaceUuid })
  })

  test('should allow maintainer to view subscriptions', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: {}
    })

    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.Maintainer)
    mockDb.subscription.find.mockResolvedValue([])

    await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})

    expect(mockDb.getWorkspaceRole).toHaveBeenCalled()
    expect(mockDb.subscription.find).toHaveBeenCalled()
  })

  test('should allow regular member (User role) to view subscriptions', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: {}
    })

    mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.User)
    mockDb.subscription.find.mockResolvedValue([])

    await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})
    expect(mockDb.subscription.find).toHaveBeenCalled()
  })

  test('should reject user without workspace membership', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: {}
    })

    mockDb.getWorkspaceRole.mockResolvedValue(null)

    await expect(getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})).rejects.toThrow(PlatformError)
  })

  test('should allow service to query any workspace', async () => {
    const serviceWorkspaceUuid = 'different-workspace' as WorkspaceUuid

    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: { service: 'billing' }
    })

    mockDb.subscription.find.mockResolvedValue([])

    await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', { workspaceUuid: serviceWorkspaceUuid })

    expect(mockDb.subscription.find).toHaveBeenCalledWith({
      workspaceUuid: serviceWorkspaceUuid,
      status: { $in: ['active', 'trialing'] }
    })
    expect(mockDb.getWorkspaceRole).not.toHaveBeenCalled()
  })

  test('service/admin token without explicit uuid scopes to its own workspace, not all', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: workspaceUuid,
      extra: { admin: 'true' }
    })

    mockDb.subscription.find.mockResolvedValue([])

    await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})

    expect(mockDb.subscription.find).toHaveBeenCalledWith({
      workspaceUuid,
      status: { $in: ['active', 'trialing'] }
    })
  })

  test('workspace-less service token with no explicit uuid queries all workspaces', async () => {
    // pod-tbank-subscriptions calls it this way, with the payment service token.
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: undefined,
      extra: { service: 'payment' }
    })

    mockDb.subscription.find.mockResolvedValue([])

    await getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})

    expect(mockDb.subscription.find).toHaveBeenCalledWith({ status: { $in: ['active', 'trialing'] } })
  })

  test('should reject non-service users without workspace in token', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: accountUuid,
      workspace: undefined,
      extra: {}
    })

    await expect(getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', {})).rejects.toThrow(PlatformError)
  })

  test('a public-link guest token cannot read subscriptions of another workspace', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: utils.GUEST_ACCOUNT,
      workspace: workspaceUuid,
      extra: { service: 'transactor', linkId: 'link-1', guest: 'true' }
    })
    mockDb.getWorkspaceRole.mockResolvedValue(null)
    const params = { workspaceUuid: 'victim-ws' as WorkspaceUuid }

    await expect(getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(PlatformError)
    expect(mockDb.subscription.find).not.toHaveBeenCalled()
  })

  test('a service outside the caller list is treated as a user', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: readOnlyGuestAccountUuid,
      workspace: workspaceUuid,
      extra: { service: 'love', meetingId: 'meeting-1' }
    })
    mockDb.getWorkspaceRole.mockResolvedValue(null)
    const params = { workspaceUuid: 'victim-ws' as WorkspaceUuid }

    await expect(getSubscriptions(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(PlatformError)
    expect(mockDb.subscription.find).not.toHaveBeenCalled()
  })
})

describe('getSubscriptionById', () => {
  const mockCtx = {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  } as unknown as MeasureContext

  let mockDb: any

  beforeEach(() => {
    jest.clearAllMocks()

    mockDb = {
      subscription: {
        findOne: jest.fn().mockResolvedValue({ id: 'sub-1', workspaceUuid: 'victim-ws' })
      },
      getWorkspaceRole: jest.fn().mockResolvedValue(null)
    }
  })

  test('payment service reads a subscription of any workspace', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: systemAccountUuid,
      workspace: undefined,
      extra: { service: 'payment' }
    })

    const result = await getSubscriptionById(mockCtx, mockDb, null, 'test-token', { subscriptionId: 'sub-1' })
    expect(result).toEqual({ id: 'sub-1', workspaceUuid: 'victim-ws' })
  })

  test('a GitHub guest token cannot read a subscription of another workspace', async () => {
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: 'github-guest' as AccountUuid,
      workspace: 'attacker-ws' as WorkspaceUuid,
      extra: { service: 'github', linkId: 'github-guest', guest: 'true' }
    })

    const read = getSubscriptionById(mockCtx, mockDb, null, 'test-token', { subscriptionId: 'sub-1' })
    await expect(read).rejects.toThrow(PlatformError)
  })
})

describe('merge specified persons', () => {
  const mockCtx = {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  } as unknown as MeasureContext

  const mockBranding = null
  const workspaceUuid = 'caller-workspace-uuid' as WorkspaceUuid
  const callerUuid = 'caller-account-uuid' as AccountUuid
  const primaryPerson = 'primary-person-uuid' as PersonUuid
  const secondaryPerson = 'secondary-person-uuid' as PersonUuid
  const params = { primaryPerson, secondaryPerson }

  let mockDb: any

  beforeEach(() => {
    jest.clearAllMocks()
    jest.restoreAllMocks()

    mockDb = {
      account: {
        findOne: jest.fn().mockResolvedValue(null)
      },
      person: {
        findOne: jest.fn().mockImplementation(async ({ uuid }: { uuid: PersonUuid }) => ({ uuid }))
      },
      socialId: {
        find: jest.fn().mockResolvedValue([])
      },
      getWorkspaceRole: jest.fn().mockResolvedValue(null)
    }
    ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
      account: callerUuid,
      workspace: workspaceUuid,
      extra: {}
    })
  })

  // The caller maintains the workspace, and neither merged person belongs to another one.
  const asWorkspaceMaintainer = (): void => {
    mockDb.getWorkspaceRole.mockImplementation(async (account: AccountUuid) =>
      account === callerUuid ? AccountRole.Maintainer : null
    )
  }

  describe('mergeSpecifiedPersons', () => {
    test('should throw BadRequest for empty params', async () => {
      await expect(
        mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', {
          primaryPerson: '' as PersonUuid,
          secondaryPerson
        })
      ).rejects.toThrow(PlatformError)

      expect(mockDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should throw Forbidden for a token without workspace', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({ account: callerUuid, extra: {} })
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(
        PlatformError
      )

      expect(spy).not.toHaveBeenCalled()
      // Pins the workspace guard itself rather than the role lookup that follows it.
      expect(mockDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should throw Forbidden when caller is below Maintainer', async () => {
      mockDb.getWorkspaceRole.mockResolvedValue(AccountRole.User)
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(
        PlatformError
      )

      expect(spy).not.toHaveBeenCalled()
    })

    test('should throw Forbidden when the secondary person is an account of another workspace', async () => {
      asWorkspaceMaintainer()
      mockDb.account.findOne.mockImplementation(async ({ uuid }: { uuid: AccountUuid }) =>
        uuid === secondaryPerson ? { uuid } : null
      )
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(
        PlatformError
      )

      expect(spy).not.toHaveBeenCalled()
    })

    test('should throw Forbidden when the primary person is an account of another workspace', async () => {
      asWorkspaceMaintainer()
      mockDb.account.findOne.mockImplementation(async ({ uuid }: { uuid: AccountUuid }) =>
        uuid === primaryPerson ? { uuid } : null
      )
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(
        PlatformError
      )

      expect(spy).not.toHaveBeenCalled()
    })

    test('should merge workspace contacts without accounts for a Maintainer', async () => {
      asWorkspaceMaintainer()
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)

      expect(spy).toHaveBeenCalledWith(mockDb, primaryPerson, secondaryPerson)
    })

    test('should merge a contact into a member of the caller workspace', async () => {
      mockDb.getWorkspaceRole.mockImplementation(async (account: AccountUuid) =>
        account === secondaryPerson ? null : AccountRole.Maintainer
      )
      mockDb.account.findOne.mockImplementation(async ({ uuid }: { uuid: AccountUuid }) =>
        uuid === primaryPerson ? { uuid } : null
      )
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)

      expect(spy).toHaveBeenCalledWith(mockDb, primaryPerson, secondaryPerson)
    })

    test('should throw Forbidden when a login capable social id would move onto a foreign account', async () => {
      // A maintainer minting a person that carries their own email and merging it into a
      // co-member would hand them that member's account through password recovery.
      mockDb.getWorkspaceRole.mockImplementation(async (account: AccountUuid) =>
        account === secondaryPerson ? null : AccountRole.Maintainer
      )
      mockDb.account.findOne.mockImplementation(async ({ uuid }: { uuid: AccountUuid }) =>
        uuid === primaryPerson ? { uuid } : null
      )
      mockDb.socialId.find.mockResolvedValue([{ _id: 'attacker-email', type: SocialIdType.EMAIL }])
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(
        PlatformError
      )

      expect(spy).not.toHaveBeenCalled()
    })

    test('should allow a login capable social id to move onto the caller own account', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: primaryPerson as unknown as AccountUuid,
        workspace: workspaceUuid,
        extra: {}
      })
      mockDb.getWorkspaceRole.mockImplementation(async (account: AccountUuid) =>
        account === secondaryPerson ? null : AccountRole.Maintainer
      )
      mockDb.account.findOne.mockImplementation(async ({ uuid }: { uuid: AccountUuid }) =>
        uuid === primaryPerson ? { uuid } : null
      )
      mockDb.socialId.find.mockResolvedValue([{ _id: 'own-email', type: SocialIdType.EMAIL }])
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)

      expect(spy).toHaveBeenCalledWith(mockDb, primaryPerson, secondaryPerson)
    })

    test('should throw Forbidden when merging the platform guest account', async () => {
      asWorkspaceMaintainer()
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(
        mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', {
          primaryPerson: readOnlyGuestAccountUuid,
          secondaryPerson
        })
      ).rejects.toThrow(PlatformError)

      expect(spy).not.toHaveBeenCalled()
    })

    test('should merge for an allowed service token', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: systemAccountUuid,
        extra: { service: 'tool' }
      })
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)

      expect(spy).toHaveBeenCalledWith(mockDb, primaryPerson, secondaryPerson)
      expect(mockDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should refuse a global admin token that is not a workspace maintainer', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: callerUuid,
        extra: { admin: 'true' }
      })
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(null)
      const spy = jest.spyOn(utils, 'doMergePersons').mockResolvedValue()

      await expect(mergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).rejects.toThrow(
        new PlatformError(new Status(Severity.ERROR, platform.status.Forbidden, {}))
      )

      expect(spy).not.toHaveBeenCalled()
    })
  })

  describe('canMergeSpecifiedPersons', () => {
    beforeEach(() => {
      asWorkspaceMaintainer()
    })

    // The merge dialog awaits this predicate without a catch, so refusals must be answered,
    // not thrown: a rejection leaves it spinning on a disabled Save button forever.
    test('should return false without looking persons up when caller does not maintain a workspace', async () => {
      mockDb.getWorkspaceRole.mockResolvedValue(null)

      expect(await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).toBe(false)
      expect(mockDb.person.findOne).not.toHaveBeenCalled()
    })

    test('should return false when a person is an account of another workspace', async () => {
      mockDb.account.findOne.mockImplementation(async ({ uuid }: { uuid: AccountUuid }) =>
        uuid === secondaryPerson ? { uuid } : null
      )

      expect(await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).toBe(false)
      expect(mockDb.person.findOne).not.toHaveBeenCalled()
    })

    test('should return false for equal persons without authorizing or looking them up', async () => {
      const result = await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', {
        primaryPerson,
        secondaryPerson: primaryPerson
      })

      expect(result).toBe(false)
      expect(mockDb.person.findOne).not.toHaveBeenCalled()
      expect(mockDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should return true for a Maintainer when secondary has no verified social ids', async () => {
      const result = await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)

      expect(result).toBe(true)
      expect(mockDb.socialId.find).toHaveBeenCalledWith({ personUuid: secondaryPerson, verifiedOn: { $ne: null } })
    })

    test('should return false when secondary person has verified social ids', async () => {
      mockDb.socialId.find.mockResolvedValue([{ _id: 'verified-social-id' }])

      const result = await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)

      expect(result).toBe(false)
    })

    test('should allow an allowed service token', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: systemAccountUuid,
        extra: { service: 'tool' }
      })

      expect(await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).toBe(true)
      expect(mockDb.getWorkspaceRole).not.toHaveBeenCalled()
    })

    test('should refuse a global admin token that is not a workspace maintainer', async () => {
      ;(decodeTokenVerbose as jest.Mock).mockReturnValue({
        account: callerUuid,
        extra: { admin: 'true' }
      })
      ;(mockDb.getWorkspaceRole as jest.Mock).mockResolvedValue(null)

      expect(await canMergeSpecifiedPersons(mockCtx, mockDb, mockBranding, 'test-token', params)).toBe(false)
    })
  })
})
