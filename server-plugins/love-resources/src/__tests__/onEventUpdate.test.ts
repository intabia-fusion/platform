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

function createMeetingDoc (opts?: {
  status?: MeetingStatus
  members?: AccountUuid[]
  eventId?: string
  occurrence?: number
}): MeetingMinutes {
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
    eventId: opts?.eventId ?? 'E1',
    occurrence: opts?.occurrence,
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
  space?: Ref<Space>
}): Event {
  const ev = {
    _id: eventRef,
    _class: calendar.class.Event,
    space: opts?.space ?? (core.space.Workspace as unknown as Ref<Space>),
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
  objectClass: Ref<Class<Doc>> = calendar.class.ReccuringInstance,
  objectSpace: Ref<Space> = core.space.Workspace as unknown as Ref<Space>
): Tx {
  return {
    _id: generateId(),
    _class: core.class.TxCreateDoc,
    space: core.space.DerivedTx,
    objectId: generateId(),
    objectClass: objectClass as Ref<Class<Doc>>,
    objectSpace,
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
      asIf: (doc: Doc | undefined, mixin: string) => {
        const data = (doc as (Doc & Record<string, object>) | undefined)?.[mixin]
        return data === undefined ? undefined : { ...doc, ...data }
      },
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

function matchesSession (meeting: MeetingMinutes, query: any): boolean {
  if (query.eventId !== undefined && query.eventId !== meeting.eventId) return false
  if (query.occurrence !== undefined && query.occurrence !== meeting.occurrence) return false
  if (Array.isArray(query.status?.$in) && !(query.status.$in as MeetingStatus[]).includes(meeting.status)) return false
  return true
}

/** A master stored as `ReccuringEvent` and a plain `Event` answer the same in these fakes. */
function isEventQuery (clazz: Ref<Class<Doc>>): boolean {
  return clazz === calendar.class.Event || clazz === calendar.class.ReccuringEvent
}

function buildFindAll (opts: { meeting?: MeetingMinutes, event?: Event, persons?: Person[] }): FindAllFn {
  return (_class, query) => {
    if (_class === love.class.MeetingMinutes) {
      return opts.meeting !== undefined && matchesSession(opts.meeting, query) ? [opts.meeting] : []
    }
    if (isEventQuery(_class)) {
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
    it('sends the parent roster changes as deltas', async () => {
      const meeting = createMeetingSpace({ members: [accountA, accountB] })
      const accountC = 'account:c' as AccountUuid
      const personC = 'person:c' as Ref<Person>
      const event = {
        ...createEvent({ participants: [personA, personC] }),
        [love.mixin.MeetingEventLink]: { permanentMeeting: meeting._id }
      }
      const persons = [createPersonDoc(personA, accountA), createPersonDoc(personC, accountC)]
      const control = createMockControl((clazz, query) => {
        if (clazz === calendar.class.Event) return [event]
        if (clazz === love.class.PermanentMeeting) return [meeting]
        if (clazz === contact.class.Person) {
          return persons.filter((person) =>
            Array.isArray(query._id?.$in) ? query._id.$in.includes(person._id) === true : person._id === query._id
          )
        }
        return []
      })

      const result = await OnEventUpdate([createUpdateTx({ participants: [personA, personC] })], control)
      const operations = result
        .filter(
          (tx): tx is TxUpdateDoc<PermanentMeeting> =>
            tx._class === core.class.TxUpdateDoc && (tx as TxUpdateDoc<Doc>).objectClass === love.class.PermanentMeeting
        )
        .map((tx) => tx.operations)
      expect(operations).toContainEqual({ $pull: { members: { $in: [accountB] } } })
      expect(operations).toContainEqual({ $push: { members: { $each: [accountC], $position: 0 } } })
    })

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
        if (isEventQuery(_class)) return [createEvent({ eventId: 'E1' })]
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
          if (isEventQuery(clazz)) return query._id === master._id ? [master] : []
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
        if (isEventQuery(clazz)) {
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
        if (isEventQuery(clazz)) {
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
    // An occurrence is a copy of the series with an eventId of its own; the session is filed under
    // the master's eventId. `recurringEventId` is the only thing tying the two together.
    function createOccurrence (opts: {
      eventId: string
      recurringEventId: string
      originalStartTime: number
      access?: AccessLevel
    }): Event {
      return {
        ...createEvent({ access: opts.access }),
        _class: calendar.class.ReccuringInstance,
        eventId: opts.eventId,
        recurringEventId: opts.recurringEventId,
        originalStartTime: opts.originalStartTime
      } as unknown as Event
    }

    it('ends the session of the cancelled occurrence', async () => {
      // Deleting one occurrence replaces it with a copy marked `isCancelled`; its session is already
      // running and its card is gone from the calendar, so nobody could end it any more.
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
          event: createEvent()
        })
      )

      const result = await OnEventUpdate(
        [
          createCreateTx({
            eventId: 'occ-1',
            recurringEventId: 'E1',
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

    it('stamps the finish as a system tx', async () => {
      // The love service closes a LiveKit room only for a `Finished` tx the system wrote; a trigger
      // tx carries the person of whoever made the edit unless it says otherwise.
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
          event: createEvent()
        })
      )

      // The pipeline builds this factory per tx author; the plain mock factory is the system.
      control.txFactory = new TxFactory('person:participant' as PersonId)

      const result = await OnEventUpdate(
        [
          createCreateTx({
            eventId: 'occ-1',
            recurringEventId: 'E1',
            originalStartTime: occurrence,
            date: occurrence,
            isCancelled: true
          })
        ],
        control
      )

      const finish = result.filter(
        (tx) =>
          tx._class === core.class.TxUpdateDoc &&
          (tx as TxUpdateDoc<MeetingMinutes>).objectClass === love.class.MeetingMinutes
      ) as Array<TxUpdateDoc<MeetingMinutes>>
      expect(finish).toHaveLength(1)
      expect(finish[0].modifiedBy).toBe(core.account.System)
    })

    it('asks the query for that very occurrence, not for the whole series', async () => {
      const occurrence = Date.now() + 3600000
      const queries: any[] = []
      const control = createMockControl((_class, query) => {
        if (_class === love.class.MeetingMinutes) {
          queries.push(query)
          return [createMeetingDoc({ status: MeetingStatus.Active, occurrence })]
        }
        if (isEventQuery(_class)) return [createEvent()]
        return []
      })

      await OnEventUpdate(
        [
          createCreateTx({
            eventId: 'occ-1',
            recurringEventId: 'E1',
            originalStartTime: occurrence,
            date: occurrence,
            isCancelled: true
          })
        ],
        control
      )

      expect(queries).toHaveLength(1)
      expect(queries[0].eventId).toBe('E1')
      expect(queries[0].occurrence).toBe(occurrence)
    })

    it('finishes the occurrence session marked cancelled in place', async () => {
      const occurrence = Date.now() + 3600000
      const event = createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence })
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
          event
        })
      )

      const result = await OnEventUpdate([createUpdateTx({ isCancelled: true } as unknown as Partial<Event>)], control)

      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
    })

    // A session opened from the meeting list is filed by `meeting` + `occurrence` and carries no
    // `eventId`, so a lookup by the series comes back empty even though the call is running.
    function findAllInPlace (instance: Event, master: Event, session: MeetingMinutes): FindAllFn {
      return (clazz, query) => {
        if (isEventQuery(clazz)) {
          if (query._id !== undefined) return query._id === instance._id ? [instance] : []
          return query.eventId === master.eventId ? [master] : []
        }
        if (clazz === love.class.MeetingMinutes) return matchesSession(session, query) ? [session] : []
        if (clazz === love.class.PermanentMeeting) return [createMeetingSpace()]
        return []
      }
    }

    function cancelledInPlace (space: Ref<Space>, occurrence: number): Event {
      return {
        ...createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence }),
        space
      }
    }

    it('finishes a permanent-meeting session when the occurrence is cancelled in place', async () => {
      const occurrence = Date.now() + 3600000
      const instance = cancelledInPlace('calendar:space:organiser' as Ref<Space>, occurrence)
      const master = createEvent({ space: 'calendar:space:organiser' as Ref<Space> })
      const session = {
        ...createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
        eventId: undefined,
        meeting: 'meeting:space:1'
      } as unknown as MeetingMinutes
      const control = createMockControl(findAllInPlace(instance, master, session))

      const result = await OnEventUpdate(
        [createUpdateTx({ isCancelled: true } as unknown as Partial<Event>, calendar.class.ReccuringInstance)],
        control
      )

      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
    })

    it('leaves the session running when the cancelled occurrence lives in a participant calendar', async () => {
      const occurrence = Date.now() + 3600000
      const instance = cancelledInPlace('calendar:space:participant' as Ref<Space>, occurrence)
      const master = createEvent({ space: 'calendar:space:organiser' as Ref<Space> })
      const session = {
        ...createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
        eventId: undefined,
        meeting: 'meeting:space:1'
      } as unknown as MeetingMinutes
      const control = createMockControl(findAllInPlace(instance, master, session))

      const result = await OnEventUpdate(
        [createUpdateTx({ isCancelled: true } as unknown as Partial<Event>, calendar.class.ReccuringInstance)],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    // The migration strips the mixin from a persisted occurrence: only its master can say the
    // series is a meeting, so an in-place cancellation has to resolve the link there.
    function findAllPersistedCopy (instance: Event, master: Event, session: MeetingMinutes): FindAllFn {
      return (clazz, query) => {
        if (isEventQuery(clazz)) {
          if (query._id !== undefined) return query._id === instance._id ? [instance] : []
          return query.eventId === master.eventId ? [master] : []
        }
        if (clazz === love.class.MeetingMinutes) return matchesSession(session, query) ? [session] : []
        return []
      }
    }

    function meetingOnlySession (occurrence: number): MeetingMinutes {
      return {
        ...createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
        eventId: undefined,
        meeting: 'meeting:space:1'
      } as unknown as MeetingMinutes
    }

    function linkedMaster (space: Ref<Space> = core.space.Workspace as unknown as Ref<Space>): Event {
      const master = createEvent({ space })
      ;(master as any)[love.mixin.MeetingEventLink] = { permanentMeeting: 'meeting:space:1' }
      return master
    }

    it('finishes the session of a persisted occurrence cancelled in place without a mixin', async () => {
      // The document the update lands on carries no mixin; the master's calendar is where the
      // session of the meeting was opened.
      const occurrence = Date.now() + 3600000
      const instance = createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence })
      const control = createMockControl(findAllPersistedCopy(instance, linkedMaster(), meetingOnlySession(occurrence)))
      ;(control.hierarchy as any).hasMixin = (doc: Doc, mixin: Ref<Class<Doc>>) => (doc as any)[mixin] !== undefined

      const result = await OnEventUpdate(
        [createUpdateTx({ isCancelled: true } as unknown as Partial<Event>, calendar.class.ReccuringInstance)],
        control
      )

      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
    })

    it('leaves the session running when the persisted copy is cancelled in a participant calendar', async () => {
      const occurrence = Date.now() + 3600000
      const instance = {
        ...createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence }),
        space: 'calendar:space:participant' as Ref<Space>
      }
      const control = createMockControl(
        findAllPersistedCopy(
          instance,
          linkedMaster('calendar:space:organiser' as Ref<Space>),
          meetingOnlySession(occurrence)
        )
      )
      ;(control.hierarchy as any).hasMixin = (doc: Doc, mixin: Ref<Class<Doc>>) => (doc as any)[mixin] !== undefined

      const result = await OnEventUpdate(
        [createUpdateTx({ isCancelled: true } as unknown as Partial<Event>, calendar.class.ReccuringInstance)],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    it('finishes nothing when the cancelled occurrence belongs to a series that is not a meeting', async () => {
      const occurrence = Date.now() + 3600000
      const instance = createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence })
      const control = createMockControl(findAllPersistedCopy(instance, createEvent(), meetingOnlySession(occurrence)))
      ;(control.hierarchy as any).hasMixin = (doc: Doc, mixin: Ref<Class<Doc>>) => (doc as any)[mixin] !== undefined

      const result = await OnEventUpdate(
        [createUpdateTx({ isCancelled: true } as unknown as Partial<Event>, calendar.class.ReccuringInstance)],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    it('finishes the session when the cancelled occurrence is removed', async () => {
      // Truncating a series removes its materialised occurrences, each of which is a copy with its
      // own eventId: the session to end is still the one filed under the master.
      const occurrence = Date.now() + 3600000
      const instance = createOccurrence({
        eventId: 'occ-1',
        recurringEventId: 'E1',
        originalStartTime: occurrence
      })
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
          event: instance
        })
      )

      const result = await OnEventUpdate([createRemoveTx(calendar.class.ReccuringInstance)], control)

      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
    })

    // `deleteRecHandler` persists an `isCancelled` copy in the calendar of whoever deletes it,
    // carrying the master's eventId: only its space tells it from the series' own occurrence.
    function findAllForRemoval (instance: Event, master: Event, session: MeetingMinutes): FindAllFn {
      return (clazz, query) => {
        if (isEventQuery(clazz)) {
          if (query._id !== undefined) return query._id === instance._id ? [instance] : []
          return query.eventId === master.eventId ? [master] : []
        }
        if (clazz === love.class.MeetingMinutes) return matchesSession(session, query) ? [session] : []
        return []
      }
    }

    function removedInstance (space: Ref<Space>): Event {
      const occurrence = Date.now() + 3600000
      const instance = {
        ...createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence }),
        space
      }
      return instance
    }

    it('leaves the session running when the removed occurrence lives in a participant calendar', async () => {
      const instance = removedInstance('calendar:space:participant' as Ref<Space>)
      const master = createEvent({ space: 'calendar:space:organiser' as Ref<Space> })
      const session = createMeetingDoc({
        status: MeetingStatus.Active,
        occurrence: (instance as any).originalStartTime
      })
      const control = createMockControl(findAllForRemoval(instance, master, session))

      const result = await OnEventUpdate([createRemoveTx(calendar.class.ReccuringInstance, instance._id)], control)

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    it('finishes the session when the occurrence is removed from the calendar of its master', async () => {
      const instance = removedInstance('calendar:space:organiser' as Ref<Space>)
      const master = createEvent({ space: 'calendar:space:organiser' as Ref<Space> })
      const session = createMeetingDoc({
        status: MeetingStatus.Active,
        occurrence: (instance as any).originalStartTime
      })
      const control = createMockControl(findAllForRemoval(instance, master, session))

      const result = await OnEventUpdate([createRemoveTx(calendar.class.ReccuringInstance, instance._id)], control)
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
        [
          createCreateTx({
            eventId: 'occ-1',
            recurringEventId: 'E1',
            originalStartTime: Date.now(),
            date: Date.now()
          })
        ],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    // A session opened from the meeting list is filed by `meeting` + `occurrence`, not by the series.
    function findAllMeetingSessions (session: MeetingMinutes, master: Event, meeting: PermanentMeeting): FindAllFn {
      return (clazz, query) => {
        if (clazz === love.class.MeetingMinutes) {
          return matchesSession(session, query) && query.meeting === session.meeting ? [session] : []
        }
        if (isEventQuery(clazz)) return [master]
        if (clazz === love.class.PermanentMeeting) return query.event === master._id ? [meeting] : []
        return []
      }
    }

    function meetingSession (occurrence: number): MeetingMinutes {
      const session = createMeetingDoc({ status: MeetingStatus.Active, occurrence })
      return { ...session, eventId: undefined, meeting: 'meeting:space:1' } as unknown as MeetingMinutes
    }

    function cancelOccurrence (occurrence: number): Tx {
      return createCreateTx({
        eventId: 'occ-1',
        recurringEventId: 'E1',
        originalStartTime: occurrence,
        date: occurrence,
        isCancelled: true
      })
    }

    it('finishes a permanent-meeting session pinned to the cancelled occurrence', async () => {
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        findAllMeetingSessions(meetingSession(occurrence), createEvent(), createMeetingSpace())
      )

      const result = await OnEventUpdate([cancelOccurrence(occurrence)], control)
      const ops = getUpdateOps(result)

      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
      expect(ops[0].meetingEnd).toBeDefined()
    })

    it('leaves the session of another occurrence of that meeting running', async () => {
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        findAllMeetingSessions(meetingSession(occurrence + 86400000), createEvent(), createMeetingSpace())
      )

      const result = await OnEventUpdate([cancelOccurrence(occurrence)], control)

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    // deleteRecHandler writes the cancelled copy into the calendar space of the copy's holder: only
    // the organiser's space says the meeting itself is off.
    it('ignores a cancellation written into a participant own calendar', async () => {
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
          event: createEvent({ space: 'calendar:space:organiser' as Ref<Space> })
        })
      )

      const result = await OnEventUpdate(
        [
          createCreateTx(
            {
              eventId: 'occ-1',
              recurringEventId: 'E1',
              originalStartTime: occurrence,
              date: occurrence,
              isCancelled: true
            },
            calendar.class.ReccuringInstance,
            'calendar:space:participant' as Ref<Space>
          )
        ],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(0)
    })

    it('ends the occurrence cancelled in the organiser own calendar', async () => {
      const occurrence = Date.now() + 3600000
      const control = createMockControl(
        buildFindAll({
          meeting: createMeetingDoc({ status: MeetingStatus.Active, occurrence }),
          event: createEvent({ space: 'calendar:space:organiser' as Ref<Space> })
        })
      )

      const result = await OnEventUpdate(
        [
          createCreateTx(
            {
              eventId: 'occ-1',
              recurringEventId: 'E1',
              originalStartTime: occurrence,
              date: occurrence,
              isCancelled: true
            },
            calendar.class.ReccuringInstance,
            'calendar:space:organiser' as Ref<Space>
          )
        ],
        control
      )

      expect(getUpdateOps(result)).toHaveLength(1)
      expect(getUpdateOps(result)[0].status).toBe(MeetingStatus.Finished)
    })

    it('finishes the session of a persisted occurrence that carries no mixin', async () => {
      // The migration strips the mixin from a persisted ReccuringInstance: the removed document
      // cannot say whether it belongs to a meeting, its master can.
      const occurrence = Date.now() + 3600000
      const instance = createOccurrence({ eventId: 'occ-1', recurringEventId: 'E1', originalStartTime: occurrence })
      const master: Event = { ...createEvent() }
      ;(master as any)[love.mixin.MeetingEventLink] = { permanentMeeting: 'meeting:space:1' }
      const session = createMeetingDoc({ status: MeetingStatus.Active, occurrence })
      const control = createMockControl((clazz, query) => {
        if (isEventQuery(clazz)) {
          if (query._id !== undefined) return query._id === instance._id ? [instance] : []
          return query.eventId === 'E1' ? [master] : []
        }
        if (clazz === love.class.MeetingMinutes) {
          return query.eventId === 'E1' && matchesSession(session, query) ? [session] : []
        }
        return []
      })
      ;(control.hierarchy as any).hasMixin = (doc: Doc, mixin: Ref<Class<Doc>>) => (doc as any)[mixin] !== undefined

      const result = await OnEventUpdate([createRemoveTx(calendar.class.ReccuringInstance, instance._id)], control)

      expect(getUpdateOps(result)).toHaveLength(1)
      expect(getUpdateOps(result)[0].status).toBe(MeetingStatus.Finished)
    })
  })

  describe('master lookup', () => {
    // A persisted copy matches `{ eventId, access: Owner }` too: only the class keeps it apart.
    // The copies come first - an unsorted `[0]` hit one of them and the cancellation was skipped.
    function findAllAmongCopies (
      copy: Event,
      master: Event,
      session: MeetingMinutes,
      asked: Array<Ref<Class<Doc>>>
    ): FindAllFn {
      const docs = [copy, master]
      return (clazz, query) => {
        if (clazz === love.class.MeetingMinutes) return matchesSession(session, query) ? [session] : []
        if (clazz !== calendar.class.Event && clazz !== calendar.class.ReccuringEvent) return []
        if (query._id !== undefined) return docs.filter((it) => it._id === query._id)
        asked.push(clazz)
        return docs.filter((it) => it._class === clazz && it.eventId === query.eventId)
      }
    }

    const organizerSpace = 'calendar:space:organiser' as Ref<Space>

    function persistedCopy (occurrence: number): Event {
      return {
        ...createEvent({ space: organizerSpace }),
        _class: calendar.class.ReccuringInstance,
        eventId: 'occ-1',
        recurringEventId: 'E1',
        originalStartTime: occurrence
      } as unknown as Event
    }

    function seriesMaster (): Event {
      const master: Event = { ...createEvent({ space: organizerSpace }), _class: calendar.class.ReccuringEvent }
      ;(master as any)[love.mixin.MeetingEventLink] = { permanentMeeting: 'meeting:space:1' }
      return master
    }

    function copyWithMixinCheck (
      copy: Event,
      master: Event,
      session: MeetingMinutes,
      asked: Array<Ref<Class<Doc>>>
    ): TriggerControl {
      const control = createMockControl(findAllAmongCopies(copy, master, session, asked))
      ;(control.hierarchy as any).hasMixin = (doc: Doc, mixin: Ref<Class<Doc>>) => (doc as any)[mixin] !== undefined
      return control
    }

    it('resolves the master of a cancelled occurrence by ReccuringEvent, not any Owner match', async () => {
      const occurrence = Date.now() + 3600000
      const asked: Array<Ref<Class<Doc>>> = []
      const session = createMeetingDoc({ status: MeetingStatus.Active, occurrence })
      const control = copyWithMixinCheck(persistedCopy(occurrence), seriesMaster(), session, asked)

      const result = await OnEventUpdate(
        [createUpdateTx({ isCancelled: true } as unknown as Partial<Event>, calendar.class.ReccuringInstance)],
        control
      )

      expect(asked[0]).toBe(calendar.class.ReccuringEvent)
      const ops = getUpdateOps(result)
      expect(ops).toHaveLength(1)
      expect(ops[0].status).toBe(MeetingStatus.Finished)
    })

    it('ends the session when a second occurrence is cancelled next to a persisted copy', async () => {
      const occurrence = Date.now() + 7200000
      const asked: Array<Ref<Class<Doc>>> = []
      const session = createMeetingDoc({ status: MeetingStatus.Active, occurrence })
      const control = copyWithMixinCheck(persistedCopy(occurrence), seriesMaster(), session, asked)

      const result = await OnEventUpdate(
        [
          createCreateTx(
            {
              eventId: 'occ-2',
              recurringEventId: 'E1',
              originalStartTime: occurrence,
              date: occurrence,
              isCancelled: true
            },
            calendar.class.ReccuringInstance,
            organizerSpace
          )
        ],
        control
      )

      expect(asked[0]).toBe(calendar.class.ReccuringEvent)
      expect(getUpdateOps(result)).toHaveLength(1)
      expect(getUpdateOps(result)[0].status).toBe(MeetingStatus.Finished)
    })

    it('ends the session when the organizer deletes their persisted copy', async () => {
      const occurrence = Date.now() + 3600000
      const asked: Array<Ref<Class<Doc>>> = []
      const copy = persistedCopy(occurrence)
      const session = createMeetingDoc({ status: MeetingStatus.Active, occurrence })
      const control = copyWithMixinCheck(copy, seriesMaster(), session, asked)

      const result = await OnEventUpdate([createRemoveTx(calendar.class.ReccuringInstance, copy._id)], control)

      expect(asked[0]).toBe(calendar.class.ReccuringEvent)
      expect(getUpdateOps(result)).toHaveLength(1)
      expect(getUpdateOps(result)[0].status).toBe(MeetingStatus.Finished)
    })
  })
})
