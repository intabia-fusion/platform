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
import { type WorkspaceUuid } from '@hcengineering/core'
import { buildMeetingLinkPayload } from '@hcengineering/love'
import { GuestManager } from '../guests'
import { WorkspaceClient } from '../workspaceClient'
import { hashGuestPassword } from '../passwords'
import { createMockContext } from './test-helpers'

jest.mock('../workspaceClient')

const workspace = 'workspace-1' as WorkspaceUuid

function req (body: Record<string, any>, ip = '1.2.3.4'): any {
  return { body: { shortId: 'S1', ...body }, headers: {}, ip }
}

function res (): any {
  return { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() }
}

// The payload the mocked short link of the account service points at.
let issued: string | undefined

function pointer (): string {
  issued = buildMeetingLinkPayload({ eventId: 'E1', workspace, linkVersion: 1 })
  return issued
}

function wsClientWith (stored: any): any {
  return {
    findMeetingTarget: jest.fn().mockResolvedValue({
      kind: 'event',
      pointer: 'E1',
      master: { eventId: 'E1' },
      title: 'Protected meeting',
      link: { linkVersion: 1, meetingAccess: { start: 'link', afterTtl: 0, past: 'last', guestPassword: stored } }
    }),
    resolveSession: jest.fn().mockResolvedValue({ meeting: { _id: 'm1', status: 0 } }),
    readMeetingById: jest.fn().mockResolvedValue({ _id: 'm1', status: 0 })
  }
}

describe('guest access closed until the requested password lands', () => {
  // `start: 'members'` keeps a guest from *opening* a session; joining one a member started still
  // works through it. `guestAccess: 'closed'` is what holds the link shut in between.
  let manager: GuestManager
  let wsClient: any

  function wsClientWith (meetingAccess: any): any {
    return {
      findMeetingTarget: jest.fn().mockResolvedValue({
        kind: 'event',
        pointer: 'E1',
        master: { eventId: 'E1' },
        title: 'Design corner',
        link: { linkVersion: 1, meetingAccess }
      }),
      resolveSession: jest.fn().mockResolvedValue({ meeting: { _id: 'm1', status: 0 } }),
      readMeetingById: jest.fn().mockResolvedValue({ _id: 'm1', status: 0 }),
      ensurePersonByName: jest.fn().mockResolvedValue('person-1')
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    issued = undefined
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ payload: issued }) })) as any
    manager = new GuestManager(createMockContext(), {
      listRooms: jest.fn().mockResolvedValue([{ name: 'room' }])
    } as any)
  })

  function closed (): any {
    return { start: 'members', afterTtl: 0, past: 'last', guestAccess: 'closed' }
  }

  it('guestInfo answers 403 for a closed link', async () => {
    wsClient = wsClientWith(closed())
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.status).toHaveBeenCalledWith(403)
    expect(response.send).toHaveBeenCalledWith({ error: 'Guest access is closed' })
    expect(wsClient.resolveSession).not.toHaveBeenCalled()
  })

  it('guestJoin answers 403 for a closed link even with a member-started session', async () => {
    wsClient = wsClientWith(closed())
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(403)
    expect(response.send).toHaveBeenCalledWith({ error: 'Guest access is closed' })
    expect(wsClient.resolveSession).not.toHaveBeenCalled()
  })

  it('lets the same link through once the password is applied', async () => {
    wsClient = wsClientWith({
      ...closed(),
      guestAccess: 'open',
      guestPassword: await hashGuestPassword('correct-horse')
    })
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(
      req({ token: pointer(), password: 'correct-horse', firstName: 'A', lastName: 'B' }),
      response
    )

    expect(response.status).toHaveBeenCalledWith(200)
    expect(wsClient.resolveSession).toHaveBeenCalled()
  })

  it('does not request a password after the hash is cleared', async () => {
    wsClient = wsClientWith({ ...closed(), guestAccess: 'open', guestPassword: null })
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()
    await manager.handleGuestInfo(req({ token: pointer() }), response)
    expect(response.status).toHaveBeenCalledWith(200)
    expect(response.send).not.toHaveBeenCalledWith(expect.objectContaining({ guestPasswordRequired: true }))
  })
})

describe('guest link password gate', () => {
  let manager: GuestManager
  let roomClient: any
  let wsClient: any

  beforeEach(async () => {
    jest.clearAllMocks()
    issued = undefined
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ payload: issued }) })) as any
    roomClient = { listRooms: jest.fn().mockResolvedValue([{ name: 'room' }]) }
    wsClient = wsClientWith(await hashGuestPassword('correct-horse'))
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('guestInfo reveals nothing but the flag when a password is set', async () => {
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.status).toHaveBeenCalledWith(200)
    const payload = response.send.mock.calls[0][0]
    expect(payload).toEqual({
      passwordRequired: true,
      workspace,
      workspaceUrl: null,
      now: expect.any(Number)
    })
    expect(wsClient.resolveSession).not.toHaveBeenCalled()
  })

  it('guestJoin rejects a missing password', async () => {
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(401)
    expect(response.send).toHaveBeenCalledWith({ error: 'Wrong password' })
  })

  it('guestJoin rejects a wrong password', async () => {
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), password: 'nope', firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(401)
    expect(response.send).toHaveBeenCalledWith({ error: 'Wrong password' })
  })

  it('guestJoin accepts the correct password', async () => {
    wsClient.ensurePersonByName = jest.fn().mockResolvedValue('person-1')
    const response = res()

    await manager.handleGuestJoin(
      req({ token: pointer(), password: 'correct-horse', firstName: 'A', lastName: 'B' }),
      response
    )

    expect(response.status).toHaveBeenCalledWith(200)
    expect(wsClient.resolveSession).toHaveBeenCalled()
  })

  it('locks the link+IP out after 10 failed attempts, until a window passes', async () => {
    for (let i = 0; i < 10; i++) {
      const response = res()
      // eslint-disable-next-line no-await-in-loop
      await manager.handleGuestJoin(
        req({ token: pointer(), password: 'nope', firstName: 'A', lastName: 'B' }),
        response
      )
      expect(response.status).toHaveBeenCalledWith(401)
    }

    const blocked = res()
    await manager.handleGuestJoin(
      req({ token: pointer(), password: 'correct-horse', firstName: 'A', lastName: 'B' }),
      blocked
    )
    expect(blocked.status).toHaveBeenCalledWith(429)
    // Rate limiting must not even ask the workspace for the meeting.
    expect(wsClient.resolveSession).not.toHaveBeenCalled()
  })

  it('does not lock out a different IP', async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      await manager.handleGuestJoin(
        req({ token: pointer(), password: 'nope', firstName: 'A', lastName: 'B' }, '9.9.9.9'),
        res()
      )
    }

    wsClient.ensurePersonByName = jest.fn().mockResolvedValue('person-1')
    const response = res()
    await manager.handleGuestJoin(
      req({ token: pointer(), password: 'correct-horse', firstName: 'A', lastName: 'B' }, '5.5.5.5'),
      response
    )

    expect(response.status).toHaveBeenCalledWith(200)
  })

  it('resets the attempt counter after a successful join', async () => {
    wsClient.ensurePersonByName = jest.fn().mockResolvedValue('person-1')
    for (let i = 0; i < 9; i++) {
      // eslint-disable-next-line no-await-in-loop
      await manager.handleGuestJoin(req({ token: pointer(), password: 'nope', firstName: 'A', lastName: 'B' }), res())
    }
    await manager.handleGuestJoin(
      req({ token: pointer(), password: 'correct-horse', firstName: 'A', lastName: 'B' }),
      res()
    )

    const afterSuccess = res()
    await manager.handleGuestJoin(
      req({ token: pointer(), password: 'nope', firstName: 'A', lastName: 'B' }),
      afterSuccess
    )
    expect(afterSuccess.status).toHaveBeenCalledWith(401)
    expect(afterSuccess.status).not.toHaveBeenCalledWith(429)
  })
})
