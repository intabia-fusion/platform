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

import core, { readOnlyGuestAccountUuid, Ref, systemAccountUuid, WorkspaceUuid } from '@hcengineering/core'
import love, {
  defaultMeetingAccess,
  MeetingMinutes,
  MeetingStatus,
  PermanentMeeting,
  RecordingState,
  RoomType,
  TranscriptionState
} from '@hcengineering/love'
import { Person } from '@hcengineering/contact'
import config from '../config'
import { GuestManager } from '../guests'
import { WorkspaceClient } from '../workspaceClient'
import { hashGuestPassword } from '../passwords'
import { decodeToken, generateToken } from '@hcengineering/server-token'
import type { RoomServiceClient } from 'livekit-server-sdk'
import { createHmac } from 'crypto'
import { createMockContext } from './test-helpers'

jest.mock('../workspaceClient')
jest.mock('@hcengineering/server-token')
// The account service that proves the caller is a member; `mockLoginInfo` is its answer.
let mockLoginInfo: any
jest.mock('@hcengineering/server-client', () => ({
  getAccountClient: () => ({ getLoginInfoByToken: async () => mockLoginInfo })
}))
jest.mock('@hcengineering/account-client', () => ({
  ...jest.requireActual('@hcengineering/account-client'),
  isWorkspaceLoginInfo: () => true
}))

const workspace = 'workspace-1' as WorkspaceUuid
const meetingId = 'meeting-1' as Ref<MeetingMinutes>
const personRef = 'person-1' as Ref<Person>
const day = 24 * 60 * 60 * 1000

function createMockReq (body: Record<string, any>): any {
  return { body, headers: {} }
}

function createMockRes (): any {
  return {
    status: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis()
  }
}

function createMockRoomClient (): jest.Mocked<RoomServiceClient> {
  return {
    listRooms: jest.fn().mockResolvedValue([{ name: `${workspace}_${meetingId}` }]),
    deleteRoom: jest.fn().mockResolvedValue(undefined)
  } as unknown as jest.Mocked<RoomServiceClient>
}

function createMockWsClient (): jest.Mocked<WorkspaceClient> {
  return {
    findMeetingById: jest.fn(),
    readMeetingById: jest.fn(),
    findMeetingTarget: jest.fn().mockImplementation(async () => undefined),
    resolveSession: jest.fn(),
    ensurePersonByName: jest.fn(),
    isMeetingParticipant: jest.fn()
  } as unknown as jest.Mocked<WorkspaceClient>
}

const validDecoded = { workspace, extra: { meetingId } } as any

describe('GuestManager.handleGuestJoin', () => {
  let roomClient: ReturnType<typeof createMockRoomClient>
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = createMockRoomClient()
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(validDecoded)
    manager = new GuestManager(createMockContext(), roomClient as any)
  })

  it('returns 403 when meeting is Finished', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished
    } as unknown as MeetingMinutes)
    const req = createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' })
    const res = createMockRes()

    await manager.handleGuestJoin(req, res)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.send).toHaveBeenCalledWith({ error: 'Meeting has already finished.' })
    // An ad-hoc session has no parent: its own document is the answer, not a session of a series.
    expect(wsClient.resolveSession.mock.calls).toHaveLength(0)
  })

  it('returns 404 when meeting is Active but no LiveKit room exists', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    roomClient.listRooms.mockResolvedValue([])
    const req = createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' })
    const res = createMockRes()

    await manager.handleGuestJoin(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.send).toHaveBeenCalledWith({ error: 'Meeting room not found.' })
  })

  it('returns 200 with token/roomName/person when Active, room exists and person is created', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const req = createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' })
    const res = createMockRes()

    await manager.handleGuestJoin(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const payload = res.send.mock.calls[0][0]
    expect(payload.roomName).toBe(`${workspace}_${meetingId}`)
    expect(payload.person).toBe(personRef)
    expect(typeof payload.token).toBe('string')
  })

  it('returns 500 when ensurePersonByName fails to produce a person', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    wsClient.ensurePersonByName.mockResolvedValue(undefined)
    const req = createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' })
    const res = createMockRes()

    await manager.handleGuestJoin(req, res)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.send).toHaveBeenCalledWith({ error: 'Failed to create guest identity' })
  })

  // A guest is shown to others by this name, and a nameless person would also collapse every
  // anonymous visitor of a link into one identity.
  it('refuses a guest without a first and last name', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: '   ', lastName: 'Doe' }), res)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.send).toHaveBeenCalledWith({ error: 'Please enter your first and last name' })
    expect(wsClient.ensurePersonByName.mock.calls).toHaveLength(0)
  })

  // Without a client token a fresh Person was created on every join, so the same guest appeared
  // as several people; the derived one is stable for the link and the name.
  it('derives the same person token when the client sends none', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    wsClient.ensurePersonByName.mockResolvedValue(personRef)

    await manager.handleGuestJoin(
      createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }),
      createMockRes()
    )
    await manager.handleGuestJoin(
      createMockReq({ token: 'guest-token', firstName: 'john', lastName: 'doe' }),
      createMockRes()
    )

    const calls = wsClient.ensurePersonByName.mock.calls
    expect(calls[0][0]).toMatch(/^guest-link:[0-9a-f]{32}$/)
    expect(calls[1][0]).toBe(calls[0][0])
  })

  it('uses the person token the client sent', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    wsClient.ensurePersonByName.mockResolvedValue(personRef)

    await manager.handleGuestJoin(
      createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe', personToken: 'client-token' }),
      createMockRes()
    )

    expect(wsClient.ensurePersonByName.mock.calls[0]).toEqual(['client-token', 'John', 'Doe'])
  })
})

describe('GuestManager.handleGuestInfo', () => {
  let roomClient: any
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = { listRooms: jest.fn().mockResolvedValue([{ name: `${workspace}_${meetingId}` }]) }
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(validDecoded)
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('returns meetingStatus and roomFound true when room exists', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      status: MeetingStatus.Active,
      name: 'Test'
    } as unknown as MeetingMinutes)
    const req = createMockReq({ token: 'guest-token' })
    const res = createMockRes()

    await manager.handleGuestInfo(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const payload = res.send.mock.calls[0][0]
    expect(payload.meetingStatus).toBe(MeetingStatus.Active)
    expect(payload.roomFound).toBe(true)
  })

  it('returns roomFound false but still 200 when listRooms throws', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      status: MeetingStatus.Active,
      name: 'Test'
    } as unknown as MeetingMinutes)
    roomClient.listRooms.mockRejectedValue(new Error('livekit down'))
    const req = createMockReq({ token: 'guest-token' })
    const res = createMockRes()

    await manager.handleGuestInfo(req, res)

    expect(res.status).toHaveBeenCalledWith(200)
    const payload = res.send.mock.calls[0][0]
    expect(payload.roomFound).toBe(false)
  })

  it('reports "after" for a finished session of a series', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      status: MeetingStatus.Finished,
      name: 'Test'
    } as unknown as MeetingMinutes)
    roomClient.listRooms.mockResolvedValue([])

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.send.mock.calls[0][0].mode).toBe('after')
  })

  it('never reports "after" for a permanent meeting: its session ends, the meeting does not', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      status: MeetingStatus.Finished,
      name: 'Daily standup',
      meeting: 'permanent-1'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      meeting: {},
      pointer: 'permanent-1',
      title: 'Daily standup',
      link: { meetingAccess: { ...defaultMeetingAccess, start: 'link' } }
    } as any)
    // The finished session is not the answer any more: the meeting itself is open between sessions.
    wsClient.resolveSession.mockResolvedValue({ error: 'not-started' })
    roomClient.listRooms.mockResolvedValue([])

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.send.mock.calls[0][0].mode).toBe('live')
  })

  // A one-off meeting answers `no-occurrence` on both sides of its window: only the date the
  // resolver returned tells the two apart, so the lobby must not offer the join form either time.
  it('waits before the window of a one-off meeting', async () => {
    const startsAt = Date.now() + 3600000
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      name: 'Design corner',
      meeting: 'PM1'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      meeting: {},
      pointer: 'PM1',
      title: 'Design corner',
      link: {}
    } as any)
    wsClient.resolveSession.mockResolvedValue({ error: 'no-occurrence', nextOccurrence: startsAt })

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.send.mock.calls[0][0]).toMatchObject({ mode: 'before', nextOccurrence: startsAt })
    const join = createMockRes()
    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), join)
    expect(join.status).toHaveBeenCalledWith(403)
    expect(join.send).toHaveBeenCalledWith({ error: 'Meeting has not started yet.', nextOccurrence: startsAt })
  })

  it('reports a one-off meeting whose window is over', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      name: 'Design corner',
      meeting: 'PM1'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      meeting: {},
      pointer: 'PM1',
      title: 'Design corner',
      link: {}
    } as any)
    wsClient.resolveSession.mockResolvedValue({ error: 'no-occurrence', nextOccurrence: Date.now() - 3600000 })

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.send.mock.calls[0][0]).toMatchObject({ mode: 'after' })
  })

  it('resolves the lobby of a permanent meeting without asking for its target twice', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      name: 'Design corner',
      meeting: 'PM1'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      meeting: {},
      pointer: 'PM1',
      title: 'Design corner',
      link: { meetingAccess: { ...defaultMeetingAccess, start: 'link' } }
    } as any)
    wsClient.resolveSession.mockResolvedValue({ error: 'not-started' })

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.send.mock.calls[0][0]).toMatchObject({ mode: 'live', title: 'Design corner' })
    // The gate resolves the target once; the lobby reads it from that same answer.
    expect(wsClient.findMeetingTarget.mock.calls).toHaveLength(1)
    expect(wsClient.findMeetingTarget.mock.calls[0]).toEqual(['PM1', 'meeting'])
  })

  it.each([undefined, Date.now()])('waits for a member to start a meeting (startDate: %s)', async (startDate) => {
    const permanentId = 'PM1' as Ref<PermanentMeeting>
    const session: MeetingMinutes = {
      _id: meetingId,
      _class: love.class.MeetingMinutes,
      space: core.space.Space,
      modifiedBy: core.account.System,
      modifiedOn: 0,
      name: '',
      description: '',
      private: false,
      members: [],
      archived: false,
      descriptionRef: null,
      summary: null,
      status: MeetingStatus.Active,
      transcriptionState: TranscriptionState.NotStarted,
      recordingState: RecordingState.NotStarted,
      language: 'en',
      meeting: permanentId
    }
    const meeting: PermanentMeeting = {
      _id: permanentId,
      _class: love.class.PermanentMeeting,
      space: core.space.Space,
      modifiedBy: core.account.System,
      modifiedOn: 0,
      name: '',
      description: '',
      private: false,
      members: [],
      archived: false,
      descriptionRef: null,
      type: RoomType.Video,
      language: 'en',
      startDate
    }
    wsClient.readMeetingById.mockResolvedValue(session)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      meeting,
      pointer: 'PM1',
      title: 'Design corner',
      link: { meetingAccess: { ...defaultMeetingAccess, start: 'members' } }
    })
    wsClient.resolveSession.mockResolvedValue({ error: 'not-started' })

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.send.mock.calls[0][0]).toMatchObject({ mode: 'before' })
  })

  it('returns 404 when meeting is missing', async () => {
    wsClient.readMeetingById.mockResolvedValue(undefined)
    const req = createMockReq({ token: 'guest-token' })
    const res = createMockRes()

    await manager.handleGuestInfo(req, res)

    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.send).toHaveBeenCalledWith({ error: 'Meeting not found' })
  })

  it('returns 401 when token is invalid', async () => {
    ;(decodeToken as jest.Mock).mockImplementation(() => {
      throw new Error('bad token')
    })
    const req = createMockReq({ token: 'bad-token' })
    const res = createMockRes()

    await manager.handleGuestInfo(req, res)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.send).toHaveBeenCalledWith({ error: 'Invalid or expired token' })
  })
})

describe('GuestManager legacy token parent gate', () => {
  // No series in a permanent-meeting session: the policy lives on the meeting, not the token.
  const permanentSession = { _id: meetingId, status: MeetingStatus.Active, name: 'Design corner', meeting: 'PM1' }
  let roomClient: any
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager

  function target (link: any): any {
    return { kind: 'meeting', meeting: {}, pointer: 'PM1', title: 'Design corner', link }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = createMockRoomClient()
    wsClient = createMockWsClient()
    wsClient.readMeetingById.mockResolvedValue(permanentSession as unknown as MeetingMinutes)
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(validDecoded)
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('refuses a guest when the session cannot be read', async () => {
    wsClient.readMeetingById.mockRejectedValue(new Error('transactor is down'))
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(res.status).toHaveBeenCalledWith(503)
    expect(res.send).toHaveBeenCalledWith({ error: 'Meeting is unavailable' })
    expect(wsClient.findMeetingById.mock.calls).toHaveLength(0)
    expect(wsClient.resolveSession.mock.calls).toHaveLength(0)
  })

  it('reads the legacy session once and joins through the read document', async () => {
    wsClient.findMeetingTarget.mockResolvedValue(
      target({
        linkVersion: 1,
        meetingAccess: { ...defaultMeetingAccess, start: 'link' },
        nextOccurrence: Date.now() + day
      })
    )
    wsClient.resolveSession.mockResolvedValue({
      meeting: permanentSession as unknown as MeetingMinutes
    })
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.readMeetingById.mock.calls).toHaveLength(2)
    expect(wsClient.findMeetingById.mock.calls).toHaveLength(0)
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('rejects a JWT whose session parent link was revoked', async () => {
    wsClient.findMeetingTarget.mockResolvedValue(
      target({ linkVersion: 2, meetingAccess: defaultMeetingAccess, nextOccurrence: Date.now() + day })
    )
    const res = createMockRes()

    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.send).toHaveBeenCalledWith({ error: 'Link has been revoked.' })
  })

  it('refuses a JWT of a link whose guest access is closed', async () => {
    wsClient.findMeetingTarget.mockResolvedValue(
      target({ linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, guestAccess: 'closed' } })
    )
    const res = createMockRes()

    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.send).toHaveBeenCalledWith({ error: 'Guest access is closed' })
    expect(wsClient.resolveSession.mock.calls).toHaveLength(0)
  })

  it('asks for the password of the parent before revealing a JWT target', async () => {
    const stored = await hashGuestPassword('correct-horse')
    wsClient.findMeetingTarget.mockResolvedValue(
      target({
        linkVersion: 1,
        meetingAccess: { ...defaultMeetingAccess, guestPassword: stored },
        nextOccurrence: Date.now() + day
      })
    )
    const res = createMockRes()

    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send.mock.calls[0][0]).toEqual({
      passwordRequired: true,
      workspace,
      workspaceUrl: null,
      now: expect.any(Number)
    })
  })

  it('refuses a JWT join with a wrong parent password', async () => {
    const stored = await hashGuestPassword('correct-horse')
    wsClient.findMeetingTarget.mockResolvedValue(
      target({
        linkVersion: 1,
        meetingAccess: { ...defaultMeetingAccess, guestPassword: stored },
        nextOccurrence: Date.now() + day
      })
    )
    const res = createMockRes()

    await manager.handleGuestJoin(
      createMockReq({ token: 'guest-token', password: 'nope', firstName: 'John', lastName: 'Doe' }),
      res
    )

    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.send).toHaveBeenCalledWith({ error: 'Wrong password' })
  })
})

describe('GuestManager legacy token session', () => {
  const liveId = 'meeting-live' as Ref<MeetingMinutes>
  const seriesTarget = {
    kind: 'event',
    pointer: 'E1',
    title: 'Weekly sync',
    link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, start: 'link' } },
    nextOccurrence: Date.now() + day
  }
  let roomClient: ReturnType<typeof createMockRoomClient>
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager

  function live (): { meeting: MeetingMinutes } {
    return { meeting: { _id: liveId, status: MeetingStatus.Active } as unknown as MeetingMinutes }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = createMockRoomClient()
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(validDecoded)
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('moves a guest from a finished session onto the live one of its series', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      eventId: 'E1'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue(seriesTarget as any)
    wsClient.resolveSession.mockResolvedValue(live())
    const original = await wsClient.readMeetingById(meetingId)
    wsClient.readMeetingById.mockResolvedValueOnce(original).mockResolvedValue(live().meeting)
    wsClient.readMeetingById.mockClear()
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['E1', expect.any(Number), true, 'event', seriesTarget])
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('resolves a permanent-meeting session through its meeting, not the finished document', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      meeting: 'PM1'
    } as unknown as MeetingMinutes)
    const target = {
      kind: 'meeting',
      meeting: {},
      pointer: 'PM1',
      title: 'Design corner',
      link: { meetingAccess: { ...defaultMeetingAccess, start: 'link' } }
    }
    wsClient.findMeetingTarget.mockResolvedValue(target as any)
    wsClient.resolveSession.mockResolvedValue(live())
    const original = await wsClient.readMeetingById(meetingId)
    wsClient.readMeetingById.mockResolvedValueOnce(original).mockResolvedValue(live().meeting)
    wsClient.readMeetingById.mockClear()
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['PM1', expect.any(Number), true, 'meeting', target])
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('reveals the permanent meeting only to its participant in the same workspace', async () => {
    wsClient.readMeetingById.mockResolvedValue({ _id: meetingId, meeting: 'PM1' } as any)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      pointer: 'PM1',
      meeting: { _id: 'PM1' },
      title: 'Meeting',
      link: {}
    } as any)
    wsClient.resolveSession.mockResolvedValue({ error: 'not-started' } as any)
    mockLoginInfo = { workspace, account: 'member' }
    wsClient.isMeetingParticipant.mockResolvedValue(true)
    const request = { ...createMockReq({ token: 'guest-token' }), headers: { authorization: 'Bearer member-token' } }
    const response = createMockRes()

    await manager.handleGuestInfo(request, response)
    expect(response.send).toHaveBeenCalledWith(expect.objectContaining({ permanentMeetingId: 'PM1' }))

    wsClient.isMeetingParticipant.mockResolvedValue(false)
    const stranger = createMockRes()
    await manager.handleGuestInfo(request, stranger)
    expect(stranger.send.mock.calls[0][0].permanentMeetingId).toBeUndefined()

    mockLoginInfo = { workspace: 'other', account: 'member' }
    const otherWorkspace = createMockRes()
    await manager.handleGuestInfo(request, otherWorkspace)
    expect(otherWorkspace.send.mock.calls[0][0].permanentMeetingId).toBeUndefined()
  })

  it('reveals a legacy session only to its member', async () => {
    wsClient.readMeetingById.mockResolvedValue({ _id: meetingId, members: ['member'] } as any)
    mockLoginInfo = { workspace, account: 'member' }
    const request = { ...createMockReq({ token: 'guest-token' }), headers: { authorization: 'Bearer member-token' } }
    const response = createMockRes()

    await manager.handleGuestInfo(request, response)
    expect(response.send).toHaveBeenCalledWith(expect.objectContaining({ memberMeetingId: meetingId }))

    mockLoginInfo = { workspace, account: 'stranger' }
    const stranger = createMockRes()
    await manager.handleGuestInfo(request, stranger)
    expect(stranger.send.mock.calls[0][0].memberMeetingId).toBeUndefined()
  })

  it('makes a legacy guest wait when only members may start the parent', async () => {
    // The old token starts the session through the series, so the series' policy decides, exactly
    // as for a pointer link.
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      eventId: 'E1'
    } as unknown as MeetingMinutes)
    const target = {
      ...seriesTarget,
      link: { linkVersion: 1, meetingAccess: defaultMeetingAccess }
    }
    wsClient.findMeetingTarget.mockResolvedValue(target as any)
    wsClient.resolveSession.mockResolvedValue({ error: 'not-started' })
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['E1', expect.any(Number), false, 'event', target])
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.send).toHaveBeenCalledWith({ error: 'Meeting has not started yet.' })
  })

  it('lets a legacy guest start the parent that opens on its link', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      eventId: 'E1'
    } as unknown as MeetingMinutes)
    const target = {
      ...seriesTarget,
      link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, start: 'link' } }
    }
    wsClient.findMeetingTarget.mockResolvedValue(target as any)
    wsClient.resolveSession.mockResolvedValue(live())
    const original = await wsClient.readMeetingById(meetingId)
    wsClient.readMeetingById.mockResolvedValueOnce(original).mockResolvedValue(live().meeting)
    wsClient.readMeetingById.mockClear()
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['E1', expect.any(Number), true, 'event', target])
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('joins with the gated target, not one resolved again after an unlink', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      eventId: 'E1'
    } as unknown as MeetingMinutes)
    const gated = { ...seriesTarget }
    wsClient.findMeetingTarget.mockResolvedValueOnce(gated as any).mockResolvedValue(undefined)
    wsClient.resolveSession.mockResolvedValue(live())
    const original = await wsClient.readMeetingById(meetingId)
    wsClient.readMeetingById.mockResolvedValueOnce(original).mockResolvedValue(live().meeting)
    wsClient.readMeetingById.mockClear()
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.findMeetingTarget.mock.calls).toHaveLength(1)
    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['E1', expect.any(Number), true, 'event', gated])
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('reports a series without a current occurrence instead of the finished document', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished,
      eventId: 'E1'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({ ...seriesTarget, nextOccurrence: undefined } as any)
    wsClient.resolveSession.mockResolvedValue({ error: 'no-occurrence' })
    const res = createMockRes()

    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(wsClient.resolveSession.mock.calls).toHaveLength(1)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send.mock.calls[0][0]).toMatchObject({ mode: 'after' })
  })
})

describe('GuestManager.handleGuestToken', () => {
  // A JWT carries no linkVersion, so a revoked link stays usable through it. A session with a
  // parent hands out the meeting's own pointer link instead.
  let roomClient: any
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager
  let issued: string | undefined

  function req (): any {
    return { body: { meetingId }, headers: { authorization: 'Bearer member-token' } }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    issued = undefined
    mockLoginInfo = { workspace, workspaceUrl: 'ws-url', account: systemAccountUuid }
    roomClient = { listRooms: jest.fn() }
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue({ workspace, account: systemAccountUuid })
    ;(generateToken as jest.Mock).mockReturnValue('raw-jwt-token')
    manager = new GuestManager(createMockContext(), roomClient)
    global.fetch = jest.fn(async (url: any, init: any) => {
      if (String(url).includes('/resolveShortLink/')) return { ok: true, json: async () => ({ payload: issued }) }
      const payload = JSON.parse(init.body).payload
      issued = payload
      return { ok: true, json: async () => ({ shortId: 'short-1' }) }
    }) as any
  })

  it('hands out the meeting link of a session that belongs to a permanent meeting', async () => {
    wsClient.findMeetingById.mockResolvedValue({ _id: meetingId, meeting: 'PM1' } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({
      kind: 'meeting',
      meeting: {},
      pointer: 'PM1',
      title: 'Design corner',
      link: { linkVersion: 3 }
    } as any)
    const res = createMockRes()

    await manager.handleGuestToken(req(), res)

    expect(wsClient.findMeetingTarget.mock.calls).toContainEqual(['PM1', 'meeting'])
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send).toHaveBeenCalledWith({ token: 'short-1' })
    expect(JSON.parse(issued as string)).toEqual({
      eventId: 'PM1',
      workspace,
      linkVersion: 3,
      kind: 'meeting'
    })
  })

  it('hands out the meeting link when the session eventId no longer resolves', async () => {
    // A rebuilt series left the session naming an event that is gone, while its meeting is alive.
    wsClient.findMeetingById.mockResolvedValue({
      _id: meetingId,
      meeting: 'PM1',
      eventId: 'E-GONE'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockImplementation(async (id: string) =>
      id === 'E-GONE'
        ? undefined
        : ({
            kind: 'meeting',
            meeting: {},
            pointer: 'PM1',
            title: 'Design corner',
            link: { linkVersion: 4 }
          } as any)
    )
    const res = createMockRes()

    await manager.handleGuestToken(req(), res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(JSON.parse(issued as string)).toEqual({ eventId: 'PM1', workspace, linkVersion: 4, kind: 'meeting' })
  })

  it('keeps the JWT of an ad-hoc session', async () => {
    wsClient.findMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Active
    } as unknown as MeetingMinutes)
    const res = createMockRes()

    await manager.handleGuestToken(req(), res)

    expect(generateToken).toHaveBeenCalledWith(
      readOnlyGuestAccountUuid,
      workspace,
      expect.objectContaining({ meetingId }),
      expect.anything()
    )
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.send).toHaveBeenCalledWith({ token: 'short-1' })
  })

  it('refuses an invite from a session whose members no longer match the series', async () => {
    // The session keeps the member list it was started with; the series is the current truth.
    mockLoginInfo.account = 'account:removed'
    wsClient.findMeetingById.mockResolvedValue({
      _id: meetingId,
      eventId: 'E1',
      members: ['account:removed']
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue({ kind: 'event', pointer: 'E1', link: {} } as any)
    wsClient.isMeetingParticipant.mockResolvedValue(false)
    const res = createMockRes()

    await manager.handleGuestToken(req(), res)

    expect(wsClient.isMeetingParticipant.mock.calls[0]).toEqual([
      expect.objectContaining({ pointer: 'E1' }),
      'account:removed'
    ])
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('hands out a link from an ad-hoc session to its own member', async () => {
    mockLoginInfo.account = 'account:a'
    wsClient.findMeetingById.mockResolvedValue({
      _id: meetingId,
      members: ['account:a']
    } as unknown as MeetingMinutes)
    const res = createMockRes()

    await manager.handleGuestToken(req(), res)

    expect(wsClient.isMeetingParticipant.mock.calls).toHaveLength(0)
    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('GuestManager legacy token of a rebuilt series', () => {
  // Changing the kind of a meeting removes its old event and makes a new one, so an old token
  // names a dead event - while the session it points at still remembers its meeting.
  const goneToken = { workspace, extra: { meetingId, eventId: 'E-GONE' } } as any
  const permanent = {
    kind: 'meeting',
    meeting: {},
    pointer: 'PM1',
    title: 'Design corner',
    link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, start: 'link' } }
  }
  let roomClient: ReturnType<typeof createMockRoomClient>
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = createMockRoomClient()
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(goneToken)
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('resolves through the meeting the session remembers', async () => {
    wsClient.readMeetingById.mockResolvedValue({ _id: meetingId, meeting: 'PM1' } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockImplementation(async (id: string) =>
      id === 'E-GONE' ? undefined : (permanent as any)
    )
    wsClient.resolveSession.mockResolvedValue({
      meeting: { _id: 'meeting-live', status: MeetingStatus.Active } as unknown as MeetingMinutes
    })
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['PM1', expect.any(Number), true, 'meeting', permanent])
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('prefers the meeting the session names over a stale eventId', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      meeting: 'PM1',
      eventId: 'E-GONE'
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockImplementation(async (id: string) =>
      id === 'E-GONE'
        ? ({
            kind: 'event',
            pointer: 'E-GONE',
            title: 'Old series',
            link: { linkVersion: 1, meetingAccess: { ...defaultMeetingAccess, start: 'link' } },
            nextOccurrence: Date.now() + day
          } as any)
        : (permanent as any)
    )
    wsClient.resolveSession.mockResolvedValue({
      meeting: { _id: 'meeting-live', status: MeetingStatus.Active } as unknown as MeetingMinutes
    })
    wsClient.ensurePersonByName.mockResolvedValue(personRef)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(wsClient.resolveSession.mock.calls[0]).toEqual(['PM1', expect.any(Number), true, 'meeting', permanent])
  })

  it('answers 404 when the vanished event is all the token names', async () => {
    wsClient.readMeetingById.mockResolvedValue({
      _id: meetingId,
      status: MeetingStatus.Finished
    } as unknown as MeetingMinutes)
    wsClient.findMeetingTarget.mockResolvedValue(undefined)
    const res = createMockRes()

    await manager.handleGuestInfo(createMockReq({ token: 'guest-token' }), res)

    expect(res.status).toHaveBeenCalledWith(404)
    expect(wsClient.resolveSession.mock.calls).toHaveLength(0)
  })
})

describe('GuestManager.createGuestToken', () => {
  let roomClient: any
  let wsClient: jest.Mocked<WorkspaceClient>
  let manager: GuestManager
  const loginInfo = { workspace, workspaceUrl: 'ws-url' } as any

  beforeEach(() => {
    jest.clearAllMocks()
    roomClient = { listRooms: jest.fn() }
    wsClient = createMockWsClient()
    wsClient.findMeetingById.mockResolvedValue({ _id: meetingId } as unknown as MeetingMinutes)
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(generateToken as jest.Mock).mockReturnValue('raw-jwt-token')
    manager = new GuestManager(createMockContext(), roomClient)
  })

  it('returns the shortId when createShortLink succeeds', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ shortId: 'short-abc' })
    }) as any

    const result = await manager.createGuestToken(meetingId, loginInfo)

    expect(result).toBe('short-abc')
  })

  it('falls back to the raw JWT when fetch fails', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network error')) as any

    const result = await manager.createGuestToken(meetingId, loginInfo)

    expect(result).toBe('raw-jwt-token')
  })

  it('falls back to the raw JWT when fetch returns a non-ok response', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 }) as any

    const result = await manager.createGuestToken(meetingId, loginInfo)

    expect(result).toBe('raw-jwt-token')
  })
})

describe('GuestManager guest token keys', () => {
  const actual = jest.requireActual('@hcengineering/server-token')
  const wsUuid = '123e4567-e89b-12d3-a456-426614174001' as WorkspaceUuid
  const derivedKey = createHmac('sha256', config.ApiSecret).update('love-guest-token').digest('hex')
  let manager: GuestManager

  beforeEach(() => {
    jest.clearAllMocks()
    ;(generateToken as jest.Mock).mockImplementation(actual.generateToken)
    ;(decodeToken as jest.Mock).mockImplementation(actual.decodeToken)
    const wsClient = createMockWsClient()
    const meeting = { _id: meetingId, status: MeetingStatus.Active } as unknown as MeetingMinutes
    wsClient.findMeetingById.mockResolvedValue(meeting)
    wsClient.readMeetingById.mockResolvedValue(meeting)
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    // No short link: createGuestToken hands back the token itself.
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 }) as any
    manager = new GuestManager(createMockContext(), createMockRoomClient() as any)
  })

  it('signs a new guest link with the derived key, which the raw LiveKit secret does not verify', async () => {
    const token = await manager.createGuestToken(meetingId, { workspace: wsUuid, workspaceUrl: 'ws-url' } as any)

    const payload = actual.decodeToken(token, true, derivedKey)
    expect(payload.extra).toEqual({ meetingId, workspaceUrl: 'ws-url', guest: 'true' })
    expect(() => actual.decodeToken(token, true, config.ApiSecret)).toThrow()

    const res = createMockRes()
    await manager.handleGuestInfo(createMockReq({ token }), res)
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('still accepts a legacy link signed with the raw LiveKit secret', async () => {
    const legacyExtra = { meetingId, workspaceUrl: 'ws-url' }
    const legacy = actual.generateToken(readOnlyGuestAccountUuid, wsUuid, legacyExtra, config.ApiSecret)
    const res = createMockRes()

    await manager.handleGuestInfo(createMockReq({ token: legacy }), res)

    expect(res.status).toHaveBeenCalledWith(200)
  })
})

describe('guest join after room creation', () => {
  it('closes the room and refuses a session finished during creation', async () => {
    const wsClient = createMockWsClient()
    const active: MeetingMinutes = Object.assign(Object.create(null), { _id: meetingId, status: MeetingStatus.Active })
    const finished: MeetingMinutes = Object.assign(Object.create(null), {
      _id: meetingId,
      status: MeetingStatus.Finished
    })
    wsClient.readMeetingById.mockResolvedValueOnce(active).mockResolvedValueOnce(finished)
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(validDecoded)
    const roomClient = createMockRoomClient()
    const manager = new GuestManager(createMockContext(), roomClient)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(roomClient.deleteRoom.mock.calls).toEqual([[`${workspace}_${meetingId}`]])
    expect(res.status).toHaveBeenCalledWith(403)
    expect(wsClient.ensurePersonByName.mock.calls).toHaveLength(0)
  })

  it('returns 503 without closing a room when the status read fails', async () => {
    const wsClient = createMockWsClient()
    const active: MeetingMinutes = Object.assign(Object.create(null), { _id: meetingId, status: MeetingStatus.Active })
    wsClient.readMeetingById.mockResolvedValueOnce(active).mockRejectedValueOnce(new Error('unavailable'))
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue(validDecoded)
    const roomClient = createMockRoomClient()
    const manager = new GuestManager(createMockContext(), roomClient)
    const res = createMockRes()

    await manager.handleGuestJoin(createMockReq({ token: 'guest-token', firstName: 'John', lastName: 'Doe' }), res)

    expect(res.status).toHaveBeenCalledWith(503)
    expect(roomClient.deleteRoom.mock.calls).toHaveLength(0)
  })
})
