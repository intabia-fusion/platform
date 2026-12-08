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
  type PersonUuid,
  type Ref,
  type Space,
  toFindResult,
  type Tx,
  TxFactory,
  type TxRemoveDoc,
  type TxUpdateDoc
} from '@hcengineering/core'
import type { TriggerControl } from '@hcengineering/server-core'
import contact, { type Person } from '@hcengineering/contact'
import calendar, { AccessLevel, type Event } from '@hcengineering/calendar'
import love, {
  MeetingStatus,
  type MeetingMinutes,
  type MeetingEventLink,
  type PermanentMeeting,
  type Room
} from '@hcengineering/love'
import { OnEventUpdate } from '../index'

// -- Fixtures --

const meetingRef = 'meeting:1' as Ref<MeetingMinutes>
const roomRef = 'room:1' as Ref<Room>
const eventRef = 'event:1' as Ref<Event>
const personA = 'person:a' as Ref<Person>
const personB = 'person:b' as Ref<Person>
const accountA = 'account:a' as AccountUuid
const accountB = 'account:b' as AccountUuid

function createMeetingDoc (opts?: { status?: MeetingStatus, members?: AccountUuid[] }): MeetingMinutes {
  return {
    _id: meetingRef,
    _class: love.class.MeetingMinutes,
    space: meetingRef as unknown as Ref<Space>,
    name: 'Test Meeting',
    description: '',
    private: false,
    archived: false,
    members: opts?.members ?? [accountA],
    owners: [accountA],
    status: opts?.status ?? MeetingStatus.Pending,
    roomId: roomRef,
    modifiedOn: Date.now(),
    modifiedBy: core.account.System
  } as unknown as MeetingMinutes
}

function createEvent (opts?: {
  participants?: Array<Ref<Person>>
  date?: number
  eventId?: string
  access?: AccessLevel
}): Event {
  const ev = {
    _id: eventRef,
    _class: calendar.class.Event,
    space: core.space.Workspace as unknown as Ref<Space>,
    eventId: opts?.eventId ?? 'E1',
    // The trigger only follows the master; participant copies mirror it and must not fan back.
    access: opts?.access ?? AccessLevel.Owner,
    title: 'Test Event',
    description: '',
    date: opts?.date ?? Date.now(),
    dueDate: (opts?.date ?? Date.now()) + 3600000,
    participants: opts?.participants ?? [personA],
    modifiedOn: Date.now(),
    modifiedBy: 'creator' as PersonId,
    allDay: false
  } as unknown as Event
  return ev
}

function createPersonDoc (id: Ref<Person>, uuid?: PersonUuid): Person {
  return {
    _id: id,
    _class: contact.class.Person,
    space: contact.space.Contacts,
    name: 'Test,Person',
    city: '',
    avatarType: 'COLOR',
    personUuid: uuid,
    modifiedOn: Date.now(),
    modifiedBy: core.account.System
  } as unknown as Person
}

/**
 * A permanent meeting: a space that keeps the id of its master series in `event`. A participant's
 * copy of the series is a document of its own, so this field is what tells the master apart.
 */
function createMeetingSpace (opts?: {
  id?: string
  event?: string
  members?: AccountUuid[]
  owners?: AccountUuid[]
}): PermanentMeeting {
  return {
    _id: (opts?.id ?? 'meeting:space:1') as Ref<PermanentMeeting>,
    _class: love.class.PermanentMeeting,
    space: core.space.Space,
    name: 'Test Permanent Meeting',
    private: true,
    archived: false,
    members: opts?.members ?? [accountA],
    owners: opts?.owners ?? [accountA],
    event: (opts?.event ?? (eventRef as string)) as Ref<Event>,
    modifiedOn: Date.now(),
    modifiedBy: core.account.System
  } as unknown as PermanentMeeting
}

function createUpdateTx (ops: Partial<Event>, objectClass: Ref<Class<Doc>> = calendar.class.Event): TxUpdateDoc<Event> {
  return {
    _id: generateId(),
    _class: core.class.TxUpdateDoc,
    space: core.space.DerivedTx,
    objectId: eventRef,
    objectClass: objectClass as Ref<Class<Event>>,
    objectSpace: core.space.Workspace as unknown as Ref<Space>,
    modifiedOn: Date.now(),
    modifiedBy: 'creator' as PersonId,
    operations: ops
  } satisfies TxUpdateDoc<Event>
}

type FindAllFn = (_class: Ref<Class<Doc>>, query: any) => Doc[]

function createRemoveTx (
  objectClass: Ref<Class<Doc>> = calendar.class.Event,
  objectId: Ref<Event> = eventRef
): TxRemoveDoc<Event> {
  return {
    _id: generateId(),
    _class: core.class.TxRemoveDoc,
    space: core.space.DerivedTx,
    objectId,
    objectClass: objectClass as Ref<Class<Event>>,
    objectSpace: core.space.Workspace as unknown as Ref<Space>,
    modifiedOn: Date.now(),
    modifiedBy: 'creator' as PersonId
  } satisfies TxRemoveDoc<Event>
}

function createCreateTx (
  attributes: Record<string, any>,
  objectClass: Ref<Class<Doc>> = calendar.class.ReccuringInstance
): Tx {
  return {
    _id: generateId(),
    _class: core.class.TxCreateDoc,
    space: core.space.DerivedTx,
    objectId: generateId(),
    objectClass: objectClass as Ref<Class<Doc>>,
    objectSpace: core.space.Workspace as unknown as Ref<Space>,
    modifiedOn: Date.now(),
    modifiedBy: 'creator' as PersonId,
    attributes
  } as unknown as Tx
}

function createMockControl (findAllImpl: FindAllFn, removed: Doc[] = []): TriggerControl {
  return {
    ctx: {
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      newChild: jest.fn().mockReturnThis(),
      contextData: { broadcast: { targets: {} } }
    } as unknown as MeasureContext,
    workspace: { url: 'test-ws', uuid: 'test-ws-uuid', dataId: 'test-data', accountsUrl: '' } as any,
    branding: null,
    findAll: jest.fn(async (_ctx: any, _class: Ref<Class<Doc>>, query: any) => {
      return toFindResult(findAllImpl(_class, query))
    }),
    txFactory: new TxFactory(core.account.System, true),
    hierarchy: {
      // Only ReccuringEvent/Instance derive from Event here - enough to tell a series apart.
      isDerived: (_class: Ref<Class<Doc>>, base: Ref<Class<Doc>>) =>
        _class === base ||
        (base === calendar.class.Event &&
          (_class === calendar.class.ReccuringEvent || _class === calendar.class.ReccuringInstance)),
      hasMixin: (_doc: Doc, _mixin: Ref<Class<Doc>>) => true,
      // The mixin carries no session reference any more; fabricating one hid the fact that the
      // trigger could never find a meeting.
      as: (doc: Doc) => ({ ...doc }) as unknown as MeetingEventLink
    } as any,
    modelDb: {} as any,
    removedMap: new Map(removed.map((it) => [it._id, it])),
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

function buildFindAll (opts: { meeting?: MeetingMinutes, event?: Event, persons?: Person[] }): FindAllFn {
  return (_class, query) => {
    if (_class === love.class.MeetingMinutes) {
      return opts.meeting !== undefined ? [opts.meeting] : []
    }
    if (_class === calendar.class.Event) {
      return opts.event !== undefined ? [opts.event] : []
    }
    if (_class === contact.class.Person) {
      const person = opts.persons?.find((p) => p._id === query._id)
      return person !== undefined ? [person] : []
    }
    return []
  }
}

function getUpdateOps (txes: Tx[]): any[] {
  return txes
    .filter((tx) => tx._class === core.class.TxUpdateDoc)
    .map((tx) => (tx as TxUpdateDoc<MeetingMinutes>).operations)
}

// -- Tests --

describe('OnEventUpdate', () => {
  describe('date update', () => {
    it('leaves a running session alone when the event is moved', async () => {
      // Timing lives on the event now; a session that is already under way keeps its own start.
      const newDate = Date.now() + 86400000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc(),
          event: createEvent({ date: newDate })
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ date: newDate })], control)

      expect(getUpdateOps(result)).toHaveLength(0)
    })
  })

  describe('members update with $push', () => {
    it('should use $push to add new members', async () => {
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ members: [accountA] }),
          event: createEvent({ participants: [personA, personB] }),
          persons: [createPersonDoc(personA, accountA), createPersonDoc(personB, accountB)]
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ participants: [personA, personB] })], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(1)
      // Should use $push, NOT full members array replacement
      expect(ops[0].$push).toBeDefined()
      expect(ops[0].$push.members).toBeDefined()
      expect(ops[0].$push.members.$each).toEqual([accountB])
      // Should NOT have flat members field
      expect(ops[0].members).toBeUndefined()
    })

    it('should not produce update when all participants already members', async () => {
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ members: [accountA, accountB] }),
          event: createEvent({ participants: [personA, personB] }),
          persons: [createPersonDoc(personA, accountA), createPersonDoc(personB, accountB)]
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ participants: [personA, personB] })], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(0)
    })

    it('should skip participants without personUuid', async () => {
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ members: [accountA] }),
          event: createEvent({ participants: [personA, personB] }),
          persons: [
            createPersonDoc(personA, accountA),
            createPersonDoc(personB, undefined) // no personUuid
          ]
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ participants: [personA, personB] })], control)
      const ops = getUpdateOps(result)

      // No new members to add (personA already member, personB has no uuid)
      expect(ops).toHaveLength(0)
    })
  })

  describe('status filtering', () => {
    it('should skip update when meeting is not Scheduled', async () => {
      const newDate = Date.now() + 86400000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active }),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ date: newDate })], control)

      expect(result).toHaveLength(0)
    })

    it('should skip update when meeting is Finished', async () => {
      const newDate = Date.now() + 86400000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Finished }),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ date: newDate })], control)

      expect(result).toHaveLength(0)
    })
  })

  describe('finding the session', () => {
    it('finds the session of the series, not a reference on the event', async () => {
      // The mixin holds no session id any more - looking one up there found nothing at all.
      const control = createMockControl((_class, query) => {
        if (_class === love.class.MeetingMinutes) {
          return query.eventId === 'E1' ? [createMeetingDoc()] : []
        }
        if (_class === calendar.class.Event) return [createEvent({ eventId: 'E1' })]
        if (_class === contact.class.Person) return [createPersonDoc(personB, accountB as unknown as PersonUuid)]
        return []
      })

      const result = await OnEventUpdate([createUpdateTx({ participants: [personA, personB] })], control)

      expect(getUpdateOps(result)).toHaveLength(1)
    })

    it('follows a recurring series, not only a plain event', async () => {
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc(),
          event: createEvent(),
          persons: [createPersonDoc(personB, accountB as unknown as PersonUuid)]
        })
      )

      const tx = createUpdateTx({ participants: [personA, personB] }, calendar.class.ReccuringEvent)
      const result = await OnEventUpdate([tx], control)

      expect(getUpdateOps(result)).toHaveLength(1)
    })

    it('ignores a participant copy of the event', async () => {
      // Copies mirror the master; reacting to them would fan the same edit out repeatedly.
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc(),
          event: createEvent({ access: AccessLevel.Reader }),
          persons: [createPersonDoc(personB, accountB as unknown as PersonUuid)]
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ participants: [personA, personB] })], control)

      expect(getUpdateOps(result)).toHaveLength(0)
    })
  })

  describe('series removal', () => {
    it('finishes the live session when the series is deleted', async () => {
      // The meeting panel lives on the event, so a deleted event would strand a running session.
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active }),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate([createRemoveTx()], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
      expect(typeof ops[0].meetingEnd).toBe('number')
    })

    it('ignores removal of a participant copy', async () => {
      // Only the master carries the series; a participant dropping their copy ends nothing.
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active }),
          event: createEvent({ access: AccessLevel.Reader })
        })
      )

      const result = await OnEventUpdate([createRemoveTx()], control)

      expect(result).toHaveLength(0)
    })

    it('ignores removal of a document that is not an event', async () => {
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active }),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate([createRemoveTx(love.class.MeetingMinutes)], control)

      expect(result).toHaveLength(0)
    })
  })

  describe('meeting of the deleted series', () => {
    // The meeting keeps the id of its series; a deleted series used to leave the meeting behind as a
    // row in the meetings list that pointed at an event nobody could open.
    function findAllWithMeetings (meetings: PermanentMeeting[]): FindAllFn {
      return (clazz, query) => {
        if (clazz === love.class.PermanentMeeting) {
          const event = query.event as string | undefined
          return meetings.filter((it) => event === undefined || (it.event as string | undefined) === event)
        }
        return buildFindAll({ meeting: createMeetingDoc(), event: createEvent() })(clazz, query)
      }
    }

    function getRemoveClasses (txes: Tx[]): string[] {
      return txes.filter((it) => it._class === core.class.TxRemoveDoc).map((it) => (it as TxRemoveDoc<Doc>).objectClass)
    }

    it('removes the meeting when its master series is deleted', async () => {
      const control = createMockControl(findAllWithMeetings([createMeetingSpace()]))

      const result = await OnEventUpdate([createRemoveTx()], control)
      const removed = result.filter((it) => it._class === core.class.TxRemoveDoc) as Array<TxRemoveDoc<Doc>>

      expect(removed).toHaveLength(1)
      expect(removed[0].objectClass).toBe(love.class.PermanentMeeting)
      expect(removed[0].objectId).toBe('meeting:space:1')
      expect(removed[0].objectSpace).toBe(core.space.Space)
    })

    it('removes a meeting that keeps no series id on itself', async () => {
      // A meeting created before the id of its series was stored on the document carries only the
      // link mixin, and a lookup by `event` found nothing - the card went, the meeting stayed.
      const master = createEvent({ access: AccessLevel.Owner })
      ;(master as any)[love.mixin.MeetingEventLink] = { permanentMeeting: 'meeting:space:1' }
      const meeting = { ...createMeetingSpace(), event: undefined }
      const control = createMockControl(
        (clazz, query) => {
          if (clazz === love.class.PermanentMeeting) {
            if (query.event !== undefined) return []
            return query._id === meeting._id ? [meeting] : []
          }
          if (clazz === calendar.class.Event) return query._id === master._id ? [master] : []
          return []
        },
        [master]
      )

      const result = await OnEventUpdate([createRemoveTx()], control)
      const removed = result.filter((it) => it._class === core.class.TxRemoveDoc) as Array<TxRemoveDoc<Doc>>

      expect(removed).toHaveLength(1)
      expect(removed[0].objectClass).toBe(love.class.PermanentMeeting)
      expect(removed[0].objectId).toBe('meeting:space:1')
    })

    it('keeps the meeting when a participant deletes their own copy', async () => {
      // A copy has an id of its own, so it never matches the series the meeting points at: the copy
      // goes, the meeting of the others stays.
      const copy: Event = { ...createEvent({ access: AccessLevel.Reader }), _id: 'event:copy' as Ref<Event> }
      const control = createMockControl((clazz, query) => {
        if (clazz === love.class.PermanentMeeting) {
          const meeting = createMeetingSpace({ event: 'event:master' })
          return meeting.event === query.event ? [meeting] : []
        }
        if (clazz === calendar.class.Event) {
          return copy._id === query._id ? [copy] : []
        }
        return []
      })

      const result = await OnEventUpdate([createRemoveTx(calendar.class.Event, copy._id)], control)

      expect(result).toHaveLength(0)
    })

    it('does not ask for a meeting that is already being removed', async () => {
      // Deleting a meeting removes its series itself, and that removal comes back through this
      // trigger - a second removal of the meeting would only log an error.
      const meeting = createMeetingSpace()
      const control = createMockControl(findAllWithMeetings([meeting]), [meeting])

      const result = await OnEventUpdate([createRemoveTx()], control)

      expect(getRemoveClasses(result)).toHaveLength(0)
    })

    it('leaves meetings of other series alone', async () => {
      const control = createMockControl(
        findAllWithMeetings([createMeetingSpace({ id: 'meeting:space:other', event: 'event:other' })])
      )

      const result = await OnEventUpdate([createRemoveTx()], control)

      expect(getRemoveClasses(result)).toHaveLength(0)
    })
  })

  describe('copy removed by its owner', () => {
    // A copy removed while its owner stays a participant is simply materialised again on the next
    // update of the series, so dropping the card has to mean leaving the meeting.
    const socialA = 'social:a' as PersonId
    const socialB = 'social:b' as PersonId

    function createCopy (opts?: { access?: AccessLevel, user?: PersonId }): Event {
      const copy: Event = {
        ...createEvent({ access: opts?.access ?? AccessLevel.Reader }),
        _id: 'event:copy' as Ref<Event>,
        user: opts?.user ?? socialA
      }
      ;(copy as any)[love.mixin.MeetingEventLink] = { permanentMeeting: 'meeting:space:1' }
      return copy
    }

    function findAllForLeave (opts: {
      meeting: PermanentMeeting
      master?: Event
      copy: Event
      persons?: Person[]
    }): FindAllFn {
      const identities = new Map<PersonId, Ref<Person>>([
        [socialA, personA],
        [socialB, personB]
      ])
      return (clazz, query) => {
        if (clazz === love.class.PermanentMeeting) {
          // The series lookup of the reverse cascade asks by `event`, the departure asks by `_id`.
          if (query.event !== undefined) return opts.meeting.event === query.event ? [opts.meeting] : []
          return opts.meeting._id === query._id ? [opts.meeting] : []
        }
        if (clazz === calendar.class.Event) {
          if (query._id !== undefined) return opts.copy._id === query._id ? [opts.copy] : []
          if (query.eventId !== undefined) {
            return opts.master !== undefined && opts.master.eventId === query.eventId ? [opts.master] : []
          }
          return []
        }
        if (clazz === contact.class.SocialIdentity) {
          const ids = (query._id?.$in ?? []) as PersonId[]
          return ids
            .filter((id) => identities.has(id))
            .map(
              (id) =>
                ({
                  _id: id,
                  _class: contact.class.SocialIdentity,
                  space: contact.space.Contacts,
                  attachedTo: identities.get(id),
                  type: 'EMAIL',
                  value: id,
                  key: '',
                  modifiedOn: Date.now(),
                  modifiedBy: core.account.System
                }) as unknown as Doc
            )
        }
        if (clazz === contact.class.Person) {
          return (opts.persons ?? []).filter((p) => query._id === undefined || p._id === query._id)
        }
        return []
      }
    }

    function removeCopyTx (by: PersonId): TxRemoveDoc<Event> {
      const tx = createRemoveTx(calendar.class.Event, 'event:copy' as Ref<Event>)
      return { ...tx, modifiedBy: by }
    }

    it('takes a member out of the meeting', async () => {
      const copy = createCopy()
      const meeting = createMeetingSpace({ members: [accountA, accountB], owners: [accountB] })
      const control = createMockControl(
        findAllForLeave({
          meeting,
          copy,
          persons: [createPersonDoc(personA, accountA as unknown as PersonUuid)]
        }),
        [copy]
      )

      const result = await OnEventUpdate([removeCopyTx(socialA)], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(1)
      expect(ops[0].$pull?.members).toBe(accountA)
    })

    it('drops a participant that is not a member from the series', async () => {
      // An invitation used to land on the series only: there is no member list to leave, so the
      // participant list of the master is what keeps the copy coming back.
      const copy = createCopy()
      const meeting = createMeetingSpace({ members: [], owners: [accountB] })
      const master = { ...createEvent({ access: AccessLevel.Owner }), participants: [personA, personB] }
      const control = createMockControl(
        findAllForLeave({
          meeting,
          master,
          copy,
          persons: [createPersonDoc(personA, accountA as unknown as PersonUuid)]
        }),
        [copy]
      )

      const result = await OnEventUpdate([removeCopyTx(socialA)], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(1)
      expect(ops[0].participants).toEqual([personB])
    })

    it('keeps the copy owner in the meeting when someone else removes the copy', async () => {
      // Only the owner of the copy departs. An administrator cleaning up copies is not a departure.
      const copy = createCopy()
      const meeting = createMeetingSpace({ members: [accountA, accountB], owners: [accountB] })
      const control = createMockControl(
        findAllForLeave({
          meeting,
          copy,
          persons: [createPersonDoc(personA, accountA as unknown as PersonUuid)]
        }),
        [copy]
      )

      const result = await OnEventUpdate([removeCopyTx(socialB)], control)

      expect(result).toHaveLength(0)
    })

    it('keeps an owner of the meeting even when they remove their own card', async () => {
      // The server puts an owner straight back into the member list, so a departure would be a lie.
      const copy = createCopy()
      const meeting = createMeetingSpace({ members: [accountA, accountB], owners: [accountA] })
      const control = createMockControl(
        findAllForLeave({
          meeting,
          copy,
          persons: [createPersonDoc(personA, accountA as unknown as PersonUuid)]
        }),
        [copy]
      )

      const result = await OnEventUpdate([removeCopyTx(socialA)], control)

      expect(result).toHaveLength(0)
    })
  })

  describe('tx filtering', () => {
    it('should ignore TxMixin transactions', async () => {
      const tx = createUpdateTx({ date: Date.now() + 86400000 })
      ;(tx as any)._class = core.class.TxMixin

      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc(),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate([tx], control)

      expect(result).toHaveLength(0)
    })

    it('should ignore TxCreateDoc transactions', async () => {
      const tx = createUpdateTx({ date: Date.now() + 86400000 })
      ;(tx as any)._class = core.class.TxCreateDoc

      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc(),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate([tx], control)

      expect(result).toHaveLength(0)
    })
  })

  describe('combined updates', () => {
    it('should handle date and members update in single tx', async () => {
      const newDate = Date.now() + 86400000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ members: [accountA] }),
          event: createEvent({ participants: [personA, personB], date: newDate }),
          persons: [createPersonDoc(personA, accountA), createPersonDoc(personB, accountB)]
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ date: newDate, participants: [personA, personB] })], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(1)
      expect(ops[0].meetingScheduledDate).toBeUndefined()
      expect(ops[0].$push.members.$each).toEqual([accountB])
    })
  })

  describe('cancelled occurrence', () => {
    it('ends the session of the cancelled occurrence', async () => {
      // Deleting one occurrence replaces it with a copy marked `isCancelled`; its session is already
      // running and its card is gone from the calendar, so nobody could end it any more.
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        buildFindAll({ meeting: createMeetingDoc({ status: MeetingStatus.Active }), event: createEvent() })
      )

      const result = await OnEventUpdate(
        [
          createCreateTx({
            eventId: 'E1',
            originalStartTime: occurrence,
            date: occurrence,
            isCancelled: true
          })
        ],
        control
      )

      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
      expect(ops[0].meetingEnd).toBeDefined()
    })

    it('asks the query for that very occurrence, not for the whole series', async () => {
      const occurrence = Date.now() + 3600000
      const queries: any[] = []
      const control = createMockControl((_class, query) => {
        if (_class === love.class.MeetingMinutes) {
          queries.push(query)
          return [createMeetingDoc({ status: MeetingStatus.Active })]
        }
        if (_class === calendar.class.Event) return [createEvent()]
        return []
      })

      await OnEventUpdate(
        [createCreateTx({ eventId: 'E1', originalStartTime: occurrence, date: occurrence, isCancelled: true })],
        control
      )

      expect(queries).toHaveLength(1)
      expect(queries[0].eventId).toBe('E1')
      expect(queries[0].occurrence).toBe(occurrence)
    })

    it('finishes the occurrence session marked cancelled in place', async () => {
      const occurrence = Date.now() + 3600000
      const event = { ...createEvent(), originalStartTime: occurrence }
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active }),
          event: event as Event
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ isCancelled: true } as unknown as Partial<Event>)], control)

      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
    })

    it('ignores a copy that is created without the cancellation mark', async () => {
      // Moving one occurrence also replaces it with a copy: that copy is not a cancellation.
      const control = createMockControl(
        buildFindAll({ meeting: createMeetingDoc({ status: MeetingStatus.Active }), event: createEvent() })
      )

      const result = await OnEventUpdate(
        [createCreateTx({ eventId: 'E1', originalStartTime: Date.now(), date: Date.now() })],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(0)
    })
  })
})
