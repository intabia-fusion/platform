/**
  Copyright © 2026 Intabia Fusion.

  Licensed under the Eclipse Public License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License. You may
  obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

  See the License for the specific language governing permissions and
  limitations under the License.
*/

import core, {
  type AccountUuid,
  type Class,
  type Doc,
  generateId,
  type MeasureContext,
  type PersonId,
  type Ref,
  type Space,
  toFindResult,
  type Tx,
  TxFactory,
  type TxUpdateDoc
} from '@hcengineering/core'
import type { TriggerControl } from '@hcengineering/server-core'
import calendar, { AccessLevel, type Event } from '@hcengineering/calendar'
import contact, { type Person } from '@hcengineering/contact'
import love, { MeetingStatus, type MeetingMinutes, type PermanentMeeting } from '@hcengineering/love'
import { OnPermanentMeetingUpdate } from '../index'

// -- Fixtures --

const meetingId = 'permanent:1' as Ref<PermanentMeeting>
const spaceId = 'permanent:space' as Ref<Space>
const ownerA = 'account:a' as AccountUuid
const ownerB = 'account:b' as AccountUuid
const memberC = 'account:c' as AccountUuid
const creator = 'account:creator' as AccountUuid
const creatorSocialId = 'social:creator' as PersonId

function createPermanentMeeting (opts?: {
  owners?: AccountUuid[]
  members?: AccountUuid[]
  createdBy?: PersonId
}): PermanentMeeting {
  const owners = opts?.owners ?? [ownerA]
  return {
    _id: meetingId,
    _class: love.class.PermanentMeeting,
    space: spaceId,
    name: 'Daily standup',
    description: '',
    private: true,
    archived: false,
    members: opts?.members ?? [ownerA, memberC],
    owners,
    descriptionRef: null,
    type: 0,
    language: 'en',
    createdBy: opts?.createdBy,
    modifiedOn: Date.now(),
    modifiedBy: core.account.System
  } as unknown as PermanentMeeting
}

function createUpdateTx (
  ops: Record<string, any>,
  objectClass: Ref<Class<Doc>> = love.class.PermanentMeeting,
  txClass: Ref<Class<Doc>> = core.class.TxUpdateDoc
): Tx {
  return {
    _id: generateId(),
    _class: txClass,
    space: core.space.DerivedTx,
    objectId: meetingId,
    objectClass: objectClass as Ref<Class<PermanentMeeting>>,
    objectSpace: spaceId,
    modifiedOn: Date.now(),
    modifiedBy: 'creator' as PersonId,
    operations: ops
  } satisfies TxUpdateDoc<PermanentMeeting> as unknown as Tx
}

function createRemoveTx (objectClass: Ref<Class<Doc>> = love.class.PermanentMeeting): Tx {
  return {
    _id: generateId(),
    _class: core.class.TxRemoveDoc,
    space: core.space.DerivedTx,
    objectId: meetingId,
    objectClass: objectClass as Ref<Class<PermanentMeeting>>,
    objectSpace: spaceId,
    modifiedOn: Date.now(),
    modifiedBy: 'creator' as PersonId
  } as unknown as Tx
}

function createSession (id: string): MeetingMinutes {
  return {
    _id: id as Ref<MeetingMinutes>,
    _class: love.class.MeetingMinutes,
    space: id as unknown as Ref<Space>,
    name: 'Session',
    status: MeetingStatus.Active,
    members: [ownerA],
    owners: [ownerA],
    meeting: meetingId,
    modifiedOn: Date.now(),
    modifiedBy: core.account.System
  } as unknown as MeetingMinutes
}

function createMockControl (
  meeting: PermanentMeeting | undefined,
  sessions: MeetingMinutes[] = [],
  creatorAccount?: AccountUuid,
  series: Event[] = [],
  persons: Person[] = []
): TriggerControl {
  return {
    ctx: {
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      newChild: jest.fn().mockReturnThis(),
      contextData: {
        broadcast: { targets: {} },
        // The trigger resolves `createdBy` (a social id) through this map.
        socialStringsToUsers:
          creatorAccount !== undefined ? new Map([[creatorSocialId, { accountUuid: creatorAccount }]]) : new Map(),
        account: { uuid: ownerA, socialIds: [] }
      }
    } as unknown as MeasureContext,
    workspace: { url: 'test-ws', uuid: 'test-ws-uuid', dataId: 'test-data', accountsUrl: '' } as any,
    branding: null,
    findAll: jest.fn(async (_ctx: any, _class: Ref<Class<Doc>>, query: any) => {
      if (_class === love.class.MeetingMinutes) {
        return toFindResult(sessions.filter((it) => query.meeting === it.meeting))
      }
      if (_class === calendar.class.Event) {
        return toFindResult(series)
      }
      if (_class === contact.class.Person) {
        const accounts: AccountUuid[] = query.personUuid?.$in ?? []
        return toFindResult(
          persons.filter(
            (it) => it.personUuid !== undefined && accounts.includes(it.personUuid as unknown as AccountUuid)
          )
        )
      }
      const matched = _class === love.class.PermanentMeeting && meeting !== undefined && query._id === meeting._id
      return toFindResult(matched ? [meeting] : [])
    }),
    txFactory: new TxFactory(core.account.System, true),
    hierarchy: {} as any,
    modelDb: {} as any,
    removedMap: new Map(),
    userStatusMap: new Map(),
    cache: new Map(),
    contextCache: new Map(),
    withScope: async <T>(_scope: string, fn: () => Promise<T>) => await fn(),
    txes: [],
    apply: jest.fn().mockResolvedValue({}),
    queryFind: jest.fn().mockResolvedValue([]),
    storageAdapter: {} as any,
    serviceAdaptersManager: {} as any,
    lowLevel: {} as any,
    domainRequest: jest.fn().mockResolvedValue({})
  } as unknown as TriggerControl
}

function getPushed (
  txes: Tx[],
  field: 'members' | 'owners',
  objectClass: Ref<Class<Doc>> = love.class.PermanentMeeting
): AccountUuid[] | undefined {
  const updates = txes.filter(
    (tx) => tx._class === core.class.TxUpdateDoc && (tx as TxUpdateDoc<PermanentMeeting>).objectClass === objectClass
  ) as Array<TxUpdateDoc<PermanentMeeting>>
  // `$push` is either a bare ref or an `$each` position: this trigger writes the position.
  for (const update of updates) {
    const ops = update.operations as {
      $push?: { members?: { $each: AccountUuid[] }, owners?: { $each: AccountUuid[] } }
    }
    const pushed = ops.$push?.[field]?.$each
    if (pushed !== undefined) return pushed
  }
  return undefined
}

function getPushedMembers (txes: Tx[]): AccountUuid[] | undefined {
  return getPushed(txes, 'members')
}

function getFinishedSessions (txes: Tx[]): string[] {
  return txes
    .filter((tx) => tx._class === core.class.TxUpdateDoc)
    .filter((tx) => (tx as TxUpdateDoc<MeetingMinutes>).objectClass === love.class.MeetingMinutes)
    .map((tx) => (tx as TxUpdateDoc<MeetingMinutes>).objectId)
}

/** A participant person for an account, the way the workspace keeps them. */
function personOf (account: AccountUuid, id: string): Person {
  return { _id: id as Ref<Person>, _class: contact.class.Person, personUuid: account } as unknown as Person
}

/** The participant list a trigger asked the series to carry. */
function getSeriesParticipants (txes: Tx[]): Array<Ref<Person>> | undefined {
  for (const tx of txes) {
    if (tx._class !== core.class.TxUpdateDoc) continue
    const ops = (tx as TxUpdateDoc<Doc>).operations as { participants?: Array<Ref<Person>> }
    if (ops.participants !== undefined) return ops.participants
  }
  return undefined
}

// -- Tests --

describe('OnPermanentMeetingUpdate', () => {
  it('pushes an owner back when the members list drops them', async () => {
    const control = createMockControl(createPermanentMeeting())

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ members: [memberC] })], control)

    expect(getPushedMembers(result)).toEqual([ownerA])
  })

  it('pushes back every owner the list lost', async () => {
    const control = createMockControl(createPermanentMeeting({ owners: [ownerA, ownerB] }))

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ members: [memberC] })], control)

    expect(getPushedMembers(result)).toEqual([ownerA, ownerB])
  })

  it('leaves a members update alone when an owner stays', async () => {
    const control = createMockControl(createPermanentMeeting())

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ members: [ownerA] })], control)

    expect(result).toHaveLength(0)
  })

  it('pushes an owner back when SpaceMembers pulls them out', async () => {
    const control = createMockControl(createPermanentMeeting())

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ $pull: { members: ownerA } })], control)

    expect(getPushedMembers(result)).toEqual([ownerA])
  })

  it('pushes owners back when they are pulled with $in', async () => {
    const control = createMockControl(createPermanentMeeting({ owners: [ownerA, ownerB] }))

    const result = await OnPermanentMeetingUpdate(
      [createUpdateTx({ $pull: { members: { $in: [ownerA, memberC] } } })],
      control
    )

    expect(getPushedMembers(result)).toEqual([ownerA])
  })

  it('leaves a pull alone when it does not touch an owner', async () => {
    const control = createMockControl(createPermanentMeeting())

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ $pull: { members: memberC } })], control)

    expect(result).toHaveLength(0)
  })

  it('ignores transactions that do not rewrite the members array', async () => {
    const control = createMockControl(createPermanentMeeting())

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ name: 'Renamed' })], control)

    expect(result).toHaveLength(0)
  })

  it('ignores other classes and non-update transactions', async () => {
    const control = createMockControl(createPermanentMeeting())

    const result = await OnPermanentMeetingUpdate(
      [
        createUpdateTx({ members: [memberC] }, love.class.MeetingMinutes as unknown as Ref<Class<Doc>>),
        createUpdateTx({ members: [memberC] }, love.class.PermanentMeeting, core.class.TxCreateDoc)
      ],
      control
    )

    expect(result).toHaveLength(0)
  })

  it('does nothing when the meeting is already gone', async () => {
    const control = createMockControl(undefined)

    const result = await OnPermanentMeetingUpdate([createUpdateTx({ members: [memberC] })], control)

    expect(result).toHaveLength(0)
  })

  describe('creator', () => {
    it('keeps the creator as a member when they are not an owner', async () => {
      // An old document can carry a creator outside `owners`; losing them would leave nobody able to
      // delete the meeting, so the trigger puts them back on a members edit as well.
      const meeting = createPermanentMeeting({ createdBy: creatorSocialId })
      const control = createMockControl(meeting, [], creator)

      const result = await OnPermanentMeetingUpdate([createUpdateTx({ members: [ownerA] })], control)

      expect(getPushedMembers(result)).toEqual([creator])
    })

    it('restores the creator in owners when the update drops them', async () => {
      const meeting = createPermanentMeeting({ createdBy: creatorSocialId })
      const control = createMockControl(meeting, [], creator)

      const result = await OnPermanentMeetingUpdate([createUpdateTx({ owners: [ownerA] })], control)

      expect(getPushed(result, 'owners')).toEqual([creator])
    })

    it('leaves the owners alone when the creator stays', async () => {
      const meeting = createPermanentMeeting({ createdBy: creatorSocialId, owners: [creator, ownerA] })
      const control = createMockControl(meeting, [], creator)

      const result = await OnPermanentMeetingUpdate([createUpdateTx({ owners: [creator, ownerA] })], control)

      expect(result).toHaveLength(0)
    })
  })

  describe('deletion', () => {
    it('ends the running sessions of the deleted meeting', async () => {
      // The panel is the only place that can end a session, and it goes away with the meeting.
      const control = createMockControl(createPermanentMeeting(), [createSession('session:1')])

      const result = await OnPermanentMeetingUpdate([createRemoveTx()], control)

      expect(getFinishedSessions(result)).toEqual(['session:1'])
    })

    it('leaves sessions of other meetings alone', async () => {
      const other = { ...createSession('session:2'), meeting: 'permanent:2' } as unknown as MeetingMinutes
      const control = createMockControl(createPermanentMeeting(), [other])

      const result = await OnPermanentMeetingUpdate([createRemoveTx()], control)

      expect(getFinishedSessions(result)).toHaveLength(0)
    })

    it('ignores removal of another class', async () => {
      const control = createMockControl(createPermanentMeeting(), [createSession('session:1')])

      const result = await OnPermanentMeetingUpdate(
        [createRemoveTx(love.class.MeetingMinutes as unknown as Ref<Class<Doc>>)],
        control
      )

      expect(result).toHaveLength(0)
    })
  })

  it.each([
    [{ group: 'group:1' }, { group: 'group:1' }],
    [{ $unset: { group: 1 } }, { $unset: { group: 1 } }]
  ])('updates the group on the event mixin for %o', async (change, attributes) => {
    const event: Event = {
      _id: 'event:1' as Ref<Event>,
      _class: calendar.class.ReccuringEvent,
      space: spaceId,
      modifiedOn: 0,
      modifiedBy: core.account.System,
      attachedTo: calendar.ids.NoAttached,
      attachedToClass: calendar.class.Event,
      collection: 'events',
      eventId: 'event:1',
      title: '',
      description: '',
      calendar: 'calendar:1' as Ref<import('@hcengineering/calendar').Calendar>,
      allDay: false,
      date: 0,
      dueDate: 0,
      participants: [],
      access: AccessLevel.Owner,
      user: core.account.System,
      blockTime: false
    }
    const control = createMockControl(createPermanentMeeting(), [], undefined, [event])
    const result = await OnPermanentMeetingUpdate([createUpdateTx(change)], control)

    expect(result).toContainEqual(
      expect.objectContaining({
        _class: core.class.TxMixin,
        objectId: event._id,
        mixin: love.mixin.MeetingEventLink,
        attributes
      })
    )
  })

  // Who sees a meeting in the calendar is decided by the participants of its series, not by the
  // space: without this a member who walked out kept the whole series in their planner.
  describe('series participants', () => {
    const series = {
      _id: 'event:1' as Ref<Event>,
      _class: calendar.class.ReccuringEvent,
      space: spaceId,
      participants: [] as Array<Ref<Person>>,
      eventId: 'event:1'
    } as unknown as Event

    it('drops a member who left from the series', async () => {
      const personA = personOf(ownerA, 'person:a')
      const personC = personOf(memberC, 'person:c')
      const event: Event = { ...series, participants: [personA._id, personC._id] }
      const control = createMockControl(createPermanentMeeting(), [], undefined, [event], [personA, personC])

      const result = await OnPermanentMeetingUpdate([createUpdateTx({ $pull: { members: memberC } })], control)

      expect(getSeriesParticipants(result)).toEqual([personA._id])
    })

    it('does not touch the series when the membership did not change', async () => {
      const personA = personOf(ownerA, 'person:a')
      const event: Event = { ...series, participants: [personA._id] }
      const control = createMockControl(createPermanentMeeting(), [], undefined, [event], [personA])

      const result = await OnPermanentMeetingUpdate([createUpdateTx({ title: 'Renamed' })], control)

      expect(getSeriesParticipants(result)).toBeUndefined()
    })
  })
})

it('updates live session members when a meeting member is added', async () => {
  const session = { ...createSession('session:1'), members: [ownerA, 'live:guest' as AccountUuid] }
  const control = createMockControl(createPermanentMeeting(), [session])
  const result = await OnPermanentMeetingUpdate([createUpdateTx({ $push: { members: ownerB } })], control)
  const update = result.find(
    (tx) => (tx as TxUpdateDoc<MeetingMinutes>).objectId === session._id
  ) as TxUpdateDoc<MeetingMinutes>
  expect(update.operations.$push?.members).toEqual({ $each: [memberC, ownerB], $position: 0 })
})

it('revokes a removed parent member while retaining a separately invited live member', async () => {
  const guest = 'live:guest' as AccountUuid
  const session = { ...createSession('session:1'), members: [ownerA, memberC, guest] }
  const control = createMockControl(createPermanentMeeting({ members: [ownerA] }), [session])
  const result = await OnPermanentMeetingUpdate([createUpdateTx({ $pull: { members: { $in: [memberC] } } })], control)
  const update = result.find(
    (tx) => (tx as TxUpdateDoc<MeetingMinutes>).objectId === session._id
  ) as TxUpdateDoc<MeetingMinutes>
  expect(update.operations.$pull?.members).toEqual({ $in: [memberC] })
  expect(update.operations.$push).toBeUndefined()
})
