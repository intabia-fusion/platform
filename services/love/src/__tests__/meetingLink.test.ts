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
import { type Ref, type WorkspaceUuid, TxProcessor } from '@hcengineering/core'
import love, {
  buildMeetingLinkPayload,
  defaultMeetingAccess,
  MeetingStatus,
  type MeetingMinutes
} from '@hcengineering/love'
import { GuestManager } from '../guests'
import { WorkspaceClient } from '../workspaceClient'
import { decodeToken } from '@hcengineering/server-token'
import { createMockContext } from './test-helpers'

jest.mock('../workspaceClient')
jest.mock('@hcengineering/server-token')

const workspace = 'workspace-1' as WorkspaceUuid
const meetingId = 'meeting-1' as Ref<MeetingMinutes>
const day = 24 * 60 * 60 * 1000

function req (body: Record<string, any>): any {
  return { body: { shortId: 'S1', ...body }, headers: {} }
}

function res (): any {
  return { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() }
}

// Fixtures name a series by its master; `pointer`/`title`/`kind` are what findMeetingTarget adds.
function wsClientWith (target: any, session: any): any {
  const resolved =
    target === undefined
      ? undefined
      : {
          kind: 'event',
          pointer: target.master?.eventId,
          title: target.master?.title,
          ...target,
          ...(target.kind === 'meeting' && target.meeting === undefined ? { meeting: {} } : {})
        }
  return {
    findMeetingTarget: jest.fn().mockResolvedValue(resolved),
    readMeetingById: jest.fn().mockResolvedValue(session?.meeting),
    resolveSession: jest.fn().mockResolvedValue(session),
    findMeetingById: jest.fn(),
    ensurePersonByName: jest.fn().mockResolvedValue('person-1')
  }
}

const liveSession = { meeting: { _id: meetingId, status: MeetingStatus.Active } }

// The last pointer a fixture built - what the short link of the mocked account service points at.
let issued: string | undefined

function pointer (linkVersion = 1): string {
  issued = buildMeetingLinkPayload({ eventId: 'E1', workspace, linkVersion })
  return issued
}

function permanentPointer (linkVersion = 1): string {
  issued = buildMeetingLinkPayload({ eventId: 'PM1', workspace, linkVersion, kind: 'meeting' })
  return issued
}

describe('guest link pointer payload', () => {
  let manager: GuestManager
  let roomClient: any

  beforeEach(() => {
    jest.clearAllMocks()
    issued = undefined
    // The pointer is only a pointer: the account service is what proves a link was actually issued.
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ payload: issued }) })) as any
    roomClient = { listRooms: jest.fn().mockResolvedValue([{ name: `${workspace}_${meetingId}` }]) }
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('refuses a forged pointer that carries no short id', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 2 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(
      req({ token: pointer(2), shortId: undefined, firstName: 'A', lastName: 'B' }),
      response
    )

    // A copied `linkVersion` is not a credential, and this one was never issued.
    expect(response.status).toHaveBeenCalledWith(401)
    expect(response.send).toHaveBeenCalledWith({ error: 'Invalid or expired token' })
  })

  it('refuses a pointer whose short id resolves to a different payload', async () => {
    const forged = pointer(2)
    // The short id belongs to the earlier, revoked link.
    pointer(1)
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 2 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: forged, firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(401)
    expect(response.send).toHaveBeenCalledWith({ error: 'Invalid or expired token' })
    expect(wsClient.resolveSession).not.toHaveBeenCalled()
  })

  it('accepts the pointer its short id was issued for', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 1 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(200)
    expect(wsClient.resolveSession).toHaveBeenCalled()
  })

  it('opens a meeting addressed by its series, without decoding a token', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 1 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), response)

    // A pointer is not a credential - nothing is verified by signature here.
    expect(decodeToken).not.toHaveBeenCalled()
    expect(wsClient.resolveSession).toHaveBeenCalledWith(
      'E1',
      expect.any(Number),
      false,
      'event',
      expect.objectContaining({ pointer: 'E1' })
    )
  })

  it('refuses a link issued before the meeting was revoked', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 2 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(1), firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(403)
    expect(response.send).toHaveBeenCalledWith({ error: 'Link has been revoked.' })
    expect(wsClient.resolveSession).not.toHaveBeenCalled()
  })

  it('refuses a link once the series is over and its ttl has passed', async () => {
    const wsClient = wsClientWith(
      {
        master: { eventId: 'E1' },
        link: { linkVersion: 1, meetingAccess: defaultMeetingAccess },
        lastMeetingEnd: Date.now() - 30 * day
      },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), response)

    expect(response.status).toHaveBeenCalledWith(403)
    expect(response.send).toHaveBeenCalledWith({ error: 'Link has expired.' })
  })

  it('keeps a recurring link alive long after the last session', async () => {
    const wsClient = wsClientWith(
      {
        master: { eventId: 'E1' },
        link: { linkVersion: 1, meetingAccess: defaultMeetingAccess },
        nextOccurrence: Date.now() + day,
        lastMeetingEnd: Date.now() - 30 * day
      },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), response)

    expect(response.status).not.toHaveBeenCalledWith(403)
  })

  it('lets a guest open the session when the link is a permanent room', async () => {
    const wsClient = wsClientWith(
      {
        master: { eventId: 'E1' },
        link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, start: 'link' } },
        nextOccurrence: Date.now() + day
      },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), res())

    expect(wsClient.resolveSession).toHaveBeenCalledWith(
      'E1',
      expect.any(Number),
      true,
      'event',
      expect.objectContaining({ pointer: 'E1' })
    )
  })

  it('makes a guest wait for a participant when only members may start', async () => {
    const wsClient = wsClientWith(
      {
        master: { eventId: 'E1' },
        link: { linkVersion: 1, meetingAccess: defaultMeetingAccess },
        nextOccurrence: Date.now() + day
      },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)

    await manager.handleGuestJoin(req({ token: pointer(), firstName: 'A', lastName: 'B' }), res())

    expect(wsClient.resolveSession).toHaveBeenCalledWith(
      'E1',
      expect.any(Number),
      false,
      'event',
      expect.objectContaining({ pointer: 'E1' })
    )
  })

  it('withholds the name of a finished series when past access is none', async () => {
    const series = {
      master: { eventId: 'E1', title: 'Board sync' },
      link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, past: 'none' } },
      lastMeetingEnd: Date.now() - 60 * 1000
    }
    const wsClient = wsClientWith(series, { error: 'no-occurrence' })
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ title: undefined })
  })

  it('still names a finished series when past access is last', async () => {
    const series = {
      master: { eventId: 'E1', title: 'Board sync' },
      link: { linkVersion: 1, meetingAccess: defaultMeetingAccess },
      lastMeetingEnd: Date.now() - 60 * 1000
    }
    const wsClient = wsClientWith(series, { error: 'no-occurrence' })
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ title: 'Board sync' })
  })

  it('names an upcoming occurrence regardless of past access', async () => {
    const series = {
      master: { eventId: 'E1', title: 'Board sync' },
      link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, past: 'none' } },
      nextOccurrence: Date.now() + day
    }
    const wsClient = wsClientWith(series, { error: 'no-occurrence', nextOccurrence: Date.now() + day })
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ title: 'Board sync' })
  })

  it('tells the lobby to wait when the meeting is still ahead', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1', title: 'Standup' }, link: { linkVersion: 1 }, nextOccurrence: Date.now() + day },
      { error: 'no-occurrence', nextOccurrence: Date.now() + day }
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'before', title: 'Standup' })
  })

  it('tells the lobby the series is over', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1', title: 'Standup' }, link: { linkVersion: 1 }, lastMeetingEnd: Date.now() - 60 * 1000 },
      { error: 'no-occurrence' }
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'after' })
  })

  it('never calls a permanent meeting over, even after a finished session', async () => {
    // A permanent meeting outlives every session: a finished one means the room is free again, and
    // the link stays usable - `after` would tell the guest there is nothing left to join.
    const wsClient = wsClientWith(
      {
        kind: 'meeting',
        pointer: 'PM1',
        title: 'Design corner',
        link: { linkVersion: 1, meetingAccess: defaultMeetingAccess },
        lastMeetingEnd: Date.now() - 60 * 1000
      },
      { meeting: { _id: meetingId, status: MeetingStatus.Finished, meeting: 'PM1' } }
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: permanentPointer() }), response)

    // The join form stays up: a permanent meeting is never over, so the guest is offered the room
    // again - `after` would be the "nothing left to join" screen of a finished series.
    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'live' })
    expect(response.send.mock.calls[0][0].mode).not.toEqual('after')
  })

  it('holds the guest in the lobby until the room actually exists', async () => {
    // A session row is not an open meeting: without a LiveKit room there is nothing to join.
    roomClient.listRooms.mockResolvedValue([])
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 1 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'before', roomFound: false })
  })

  it('opens the meeting once its room is up', async () => {
    const wsClient = wsClientWith(
      { master: { eventId: 'E1' }, link: { linkVersion: 1 }, nextOccurrence: Date.now() + day },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'live', roomFound: true })
  })

  it('routes a permanent-meeting pointer to its own kind', async () => {
    const wsClient = wsClientWith(
      { kind: 'meeting', pointer: 'PM1', title: 'Design corner', link: { linkVersion: 1 } },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestJoin(req({ token: permanentPointer(), firstName: 'A', lastName: 'B' }), response)

    expect(wsClient.findMeetingTarget).toHaveBeenCalledWith('PM1', 'meeting')
    expect(wsClient.resolveSession).toHaveBeenCalledWith(
      'PM1',
      expect.any(Number),
      false,
      'meeting',
      expect.objectContaining({ pointer: 'PM1' })
    )
  })

  it('keeps a permanent link alive however long since the last session', async () => {
    // No series to outlive, so afterTtl never starts counting.
    const wsClient = wsClientWith(
      {
        kind: 'meeting',
        pointer: 'PM1',
        title: 'Design corner',
        permanent: true,
        meeting: { startDate: Date.now() - 500 * day, duration: 3600000 },
        link: { linkVersion: 1, meetingAccess: defaultMeetingAccess },
        lastMeetingEnd: Date.now() - 400 * day
      },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: permanentPointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'live' })
  })

  it('expires a one-off meeting link after its configured TTL', async () => {
    const wsClient = wsClientWith(
      {
        kind: 'meeting',
        pointer: 'PM1',
        title: 'One-off',
        permanent: false,
        meeting: { startDate: Date.now() + 3 * day, duration: 3600000 },
        link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, afterTtl: day } },
        lastMeetingEnd: Date.now() - 2 * day
      },
      liveSession
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: permanentPointer() }), response)

    expect(response.status).toHaveBeenCalledWith(403)
    expect(response.send).toHaveBeenCalledWith({ error: 'Link has expired.' })
  })

  it('offers to join a permanent meeting before anything has run', async () => {
    // No occurrence and no session, but a permanent meeting is an always-open room: the lobby must
    // show the join form, not a "wait for the host" screen - a guest may be the first one in.
    const wsClient = wsClientWith(
      {
        kind: 'meeting',
        pointer: 'PM1',
        title: 'Design corner',
        link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, start: 'link' } }
      },
      { error: 'not-started' }
    )
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: permanentPointer() }), response)

    expect(response.send.mock.calls[0][0]).toMatchObject({ mode: 'live', title: 'Design corner' })
  })

  it('reports a pointer to a meeting that no longer exists', async () => {
    const wsClient = wsClientWith(undefined, liveSession)
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()

    await manager.handleGuestInfo(req({ token: pointer() }), response)

    expect(response.status).toHaveBeenCalledWith(404)
  })
})

describe('WorkspaceClient.setGuestPassword ends the pending state of a link', () => {
  const actual = jest.requireActual('../workspaceClient') as typeof import('../workspaceClient')

  function meetingClient (initial: any, failOnPassword = false): { wc: any, meeting: any } {
    const meeting: any = {
      _id: 'PM1',
      name: 'Design corner',
      linkVersion: 1,
      meetingAccess: initial
    }
    const wc = Object.create(actual.WorkspaceClient.prototype)
    wc.ctx = createMockContext()
    wc.client = {
      findOne: jest.fn(async (cls: any, query: any) =>
        cls === love.class.PermanentMeeting && query._id === meeting._id ? meeting : undefined
      ),
      findAll: jest.fn(async () => []),
      update: jest.fn(async (doc: any, update: any) => {
        if (failOnPassword && update['meetingAccess.guestPassword'] !== undefined) {
          throw new Error('write failed')
        }
        TxProcessor.applyUpdate(doc, update)
      })
    }
    return { wc, meeting }
  }

  function targetOf (meeting: any): any {
    return {
      kind: 'meeting',
      pointer: 'PM1',
      title: 'Design corner',
      meeting,
      link: { linkVersion: 1, meetingAccess: meeting.meetingAccess }
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    issued = undefined
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ payload: issued }) })) as any
  })

  it('opens guest access once a password lands', async () => {
    const { wc, meeting } = meetingClient({ start: 'members', guestAccess: 'closed' })

    await wc.setGuestPassword(targetOf(meeting), { hash: 'h', salt: 's' })

    expect(meeting.meetingAccess).toEqual({
      start: 'members',
      guestAccess: 'open',
      guestPassword: { hash: 'h', salt: 's' }
    })
  })

  it('writes the password and opens the link in one update', async () => {
    const { wc, meeting } = meetingClient({ start: 'members', guestAccess: 'closed' })

    await wc.setGuestPassword(targetOf(meeting), { hash: 'h', salt: 's' }, 'link')

    expect(wc.client.update).toHaveBeenCalledTimes(1)
    expect(meeting.meetingAccess).toEqual({
      start: 'link',
      guestAccess: 'open',
      guestPassword: { hash: 'h', salt: 's' }
    })
  })

  it('keeps the existing access when the write fails', async () => {
    const { wc, meeting } = meetingClient({ start: 'members', guestAccess: 'open' }, true)

    await expect(wc.setGuestPassword(targetOf(meeting), { hash: 'h', salt: 's' })).rejects.toThrow('write failed')

    expect(meeting.meetingAccess).toMatchObject({ start: 'members', guestAccess: 'open' })
  })

  it('opens guest access when the password is removed', async () => {
    const { wc, meeting } = meetingClient({
      start: 'members',
      guestAccess: 'closed',
      guestPassword: { hash: 'h', salt: 's' }
    })

    await wc.setGuestPassword(targetOf(meeting), undefined)

    expect(meeting.meetingAccess).toEqual({ start: 'members', guestAccess: 'open', guestPassword: null })
  })

  it('lets the guest back in on the same link', async () => {
    const { wc, meeting } = meetingClient({ start: 'members', guestAccess: 'closed' })
    const wsClient = {
      findMeetingTarget: jest.fn(async () => targetOf(meeting)),
      resolveSession: jest.fn().mockResolvedValue({
        meeting: { _id: meetingId, status: MeetingStatus.Active }
      })
    }
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const manager = new GuestManager(createMockContext(), { listRooms: jest.fn() } as any)

    const before = res()
    await manager.handleGuestInfo(req({ token: permanentPointer() }), before)
    expect(before.status).toHaveBeenCalledWith(403)
    expect(before.send).toHaveBeenCalledWith({ error: 'Guest access is closed' })

    await wc.setGuestPassword(targetOf(meeting), { hash: 'h', salt: 's' })

    const after = res()
    await manager.handleGuestInfo(req({ token: permanentPointer() }), after)
    expect(after.status).toHaveBeenCalledWith(200)
  })
})

describe('meeting link issuance', () => {
  // The series of a permanent meeting resolves to a `meeting` target: the pointer is the meeting
  // id, and a link minted with the request's `event` kind resolves to nothing.
  it('mints a permanent meeting link from the resolved target', async () => {
    let body: any
    let payload: string | undefined
    global.fetch = jest.fn(async (url: any, init: any) => {
      if (String(url).includes('/resolveShortLink/')) return { ok: true, json: async () => ({ payload }) }
      body = JSON.parse(init.body)
      payload = body.payload
      return { ok: true, json: async () => ({ shortId: 'short-1' }) }
    }) as any
    const manager = new GuestManager(createMockContext(), { listRooms: jest.fn() } as any)
    const target = { kind: 'meeting', pointer: 'PM1', title: 'Design corner', link: { linkVersion: 2 } }

    const shortId = await manager.createMeetingLink(target as any, workspace)

    expect(shortId).toBe('short-1')
    expect(JSON.parse(body.payload)).toEqual({
      eventId: 'PM1',
      workspace,
      linkVersion: 2,
      kind: 'meeting'
    })

    // Joining with the minted link resolves the meeting itself.
    const wsClient = wsClientWith(target, liveSession)
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    const response = res()
    await manager.handleGuestJoin(
      req({ token: body.payload, shortId: 'short-1', firstName: 'A', lastName: 'B' }),
      response
    )

    expect(wsClient.findMeetingTarget).toHaveBeenCalledWith('PM1', 'meeting')
    expect(wsClient.resolveSession).toHaveBeenCalledWith(
      'PM1',
      expect.any(Number),
      false,
      'meeting',
      expect.objectContaining({ pointer: 'PM1' })
    )
  })
})
