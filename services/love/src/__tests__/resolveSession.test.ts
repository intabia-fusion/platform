//
// Copyright © 2026 Intabia Fusion.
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
import calendar, { AccessLevel } from '@hcengineering/calendar'
import contact from '@hcengineering/contact'
import { type Class, type Doc, type DocumentQuery, type Ref } from '@hcengineering/core'
import love, { MeetingStatus } from '@hcengineering/love'
import { WorkspaceClient } from '../workspaceClient'
import { createMockContext } from './test-helpers'

const hour = 60 * 60 * 1000
const start = new Date('2026-03-02T10:00:00Z').getTime()

interface FakeOpts {
  events?: any[]
  failEventRead?: boolean
  /** Calendar overrides of the series: cancelled and moved occurrences. */
  instances?: any[]
  meetings?: any[]
  permanentMeetings?: any[]
  /** Link mixin rows: the series of a meeting that keeps no `event` on itself. */
  links?: any[]
  persons?: any[]
  identities?: any[]
  /** commit() verdicts, consumed in order; missing entries mean success. */
  commits?: boolean[]
  /** Rows a losing commit reveals - a session another creator opened first. */
  onLostCommit?: () => void
}

function makeClient (opts: FakeOpts): { wc: WorkspaceClient, created: any[], applyIds: string[], notMatches: any[] } {
  const created: any[] = []
  const applyIds: string[] = []
  const notMatches: any[] = []
  const commits = [...(opts.commits ?? [])]

  const match = (rows: any[], query: any): any[] =>
    rows.filter((row) =>
      Object.entries(query).every(([key, cond]: [string, any]) => {
        if (key === '$or') {
          // The Postgres adapter does not translate `$or`: it compares the column with an
          // array and fails with 42883 - moved occurrences unreadable, joins into them a 403.
          throw new Error('operator does not exist: text = text[]')
        }
        const value = row[key]
        if (cond !== null && typeof cond === 'object') {
          if (cond.$in !== undefined) return (cond.$in as any[]).includes(value)
          if (cond.$gte !== undefined) return value >= cond.$gte
          // `meetingMasterQuery` excludes the occurrence class this way.
          if (cond.$ne !== undefined) return value !== cond.$ne
        }
        return value === cond
      })
    )

  const rowsFor = (_class: Ref<Class<Doc>>): any[] => {
    if (_class === calendar.class.Event) return opts.events ?? []
    if (_class === calendar.class.ReccuringInstance) return opts.instances ?? []
    if (_class === love.class.MeetingMinutes) return opts.meetings ?? []
    if (_class === love.class.PermanentMeeting) return opts.permanentMeetings ?? []
    if (_class === love.mixin.MeetingEventLink) return opts.links ?? []
    if (_class === contact.class.Person) return opts.persons ?? []
    if (_class === contact.class.SocialIdentity) return opts.identities ?? []
    return []
  }

  const client = {
    findOne: jest.fn(async <T extends Doc>(_class: Ref<Class<T>>, query: DocumentQuery<T>) => {
      // A freshly created session must be readable back, exactly as from a real database.
      if (_class === calendar.class.Event && opts.failEventRead === true) throw new Error('event read failed')
      if (_class === love.class.MeetingMinutes) {
        const fresh = created.find((it) => (query as any)._id === it._id)
        if (fresh !== undefined) return fresh
      }
      return match(rowsFor(_class as Ref<Class<Doc>>), query)[0]
    }),
    findAll: jest.fn(async <T extends Doc>(_class: Ref<Class<T>>, query: DocumentQuery<T>) =>
      match(rowsFor(_class as Ref<Class<Doc>>), query)
    ),
    // `finishMeeting` writes the status; the row is mutated so a later read sees Finished.
    update: jest.fn(async (doc: any, ops: any) => {
      Object.assign(doc, ops)
    }),
    remove: jest.fn(async (doc: any) => {})
  }

  const txOps = {
    getHierarchy: () => ({ asIf: (doc: any, mixin: string) => doc[mixin] }),
    apply: (id: string) => {
      applyIds.push(id)
      let pending: any
      return {
        notMatch: jest.fn((_cls: any, query: any) => notMatches.push(query)),
        createDoc: jest.fn(async (_class: any, space: any, data: any, _id: any) => {
          pending = { ...data, _id, _class }
          return _id
        }),
        commit: jest.fn(async () => {
          const verdict = commits.length > 0 ? commits.shift() : true
          if (verdict === true) created.push(pending)
          else opts.onLostCommit?.()
          return { result: verdict }
        })
      }
    }
  }

  const wc = Object.create(WorkspaceClient.prototype)
  wc.ctx = createMockContext()
  wc.client = client
  wc.txOps = txOps
  wc.workspace = 'ws-1'
  return { wc: wc as WorkspaceClient, created, applyIds, notMatches }
}

function masterEvent (extra: Record<string, unknown> = {}): any {
  return {
    _id: 'ev-master',
    _class: calendar.class.Event,
    eventId: 'E1',
    access: AccessLevel.Owner,
    date: start,
    dueDate: start + hour,
    title: 'Weekly sync',
    [love.mixin.MeetingEventLink]: {},
    participants: ['person-1'],
    user: 'social-1',
    ...extra
  }
}

function liveSession (extra: Record<string, unknown> = {}): any {
  return { _id: 'mm-live', _class: love.class.MeetingMinutes, eventId: 'E1', status: MeetingStatus.Active, ...extra }
}

function permanentMeeting (extra: Record<string, unknown> = {}): any {
  return {
    _id: 'PM1',
    _class: love.class.PermanentMeeting,
    name: 'Design corner',
    members: ['acc-1'],
    owners: ['acc-1'],
    private: false,
    language: 'en',
    ...extra
  }
}

/** The calendar card of a permanent meeting: an event whose mixin points back at the meeting. */
function permanentSeries (extra: Record<string, unknown> = {}, link: Record<string, unknown> = {}): any {
  return masterEvent({
    [love.mixin.MeetingEventLink]: { linkVersion: 1, permanentMeeting: 'PM1', ...link },
    ...extra
  })
}

describe('WorkspaceClient.resolveSession', () => {
  it('pins an early authorized start to the next occurrence', async () => {
    const { wc, created } = makeClient({ events: [masterEvent()] })

    const result = await wc.resolveSession('E1', start - 2 * hour, 'early', 'event')

    expect(result).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start)
  })

  it('pins an early start to a moved occurrence and skips cancellations', async () => {
    const series = masterEvent({ rules: [{ freq: 'DAILY', interval: 1 }] })
    const instances = [
      { recurringEventId: 'E1', originalStartTime: start, date: start, isCancelled: true },
      { recurringEventId: 'E1', originalStartTime: start + 24 * hour, date: start + 20 * hour }
    ]
    const { wc, created } = makeClient({ events: [series], instances })

    expect(await wc.resolveSession('E1', start - 2 * hour, 'early')).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start + 24 * hour)
  })

  it('pins an early start of a permanent meeting to its series', async () => {
    const meeting = permanentMeeting({ event: 'ev-master' })
    const { wc, created } = makeClient({ events: [permanentSeries()], permanentMeetings: [meeting] })

    expect(await wc.resolveSession('PM1', start - 2 * hour, 'early', 'meeting')).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start)
  })

  it('lets a guest find an already started early session without creating one', async () => {
    const live = liveSession({ occurrence: start })
    const { wc, created } = makeClient({ events: [masterEvent()], meetings: [live] })

    expect(await wc.resolveSession('E1', start - 2 * hour, false)).toEqual({ meeting: live })
    expect(created).toHaveLength(0)
  })

  it('does not hand an unpinned legacy session to a guest before the next occurrence', async () => {
    const live = liveSession()
    const { wc } = makeClient({ events: [masterEvent()], meetings: [live] })

    expect(await wc.resolveSession('E1', start - 2 * hour, false)).toMatchObject({ error: 'no-occurrence' })
  })

  it('starts a long one-off while it is still in progress', async () => {
    const meeting = permanentMeeting({ event: 'ev-master' })
    const { wc, created } = makeClient({
      events: [permanentSeries({ dueDate: start + 24 * hour })],
      permanentMeetings: [meeting]
    })

    expect(await wc.resolveSession('PM1', start + 6 * hour, 'early', 'meeting')).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start)
  })

  it('pins a distant one-off meeting to its date', async () => {
    const meeting = permanentMeeting({ event: 'ev-master' })
    const { wc, created } = makeClient({ events: [permanentSeries()], permanentMeetings: [meeting] })

    expect(await wc.resolveSession('PM1', start - 100 * 24 * hour, 'early', 'meeting')).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start)
  })

  it('pins a distant one-off event to its date', async () => {
    const { wc, created } = makeClient({ events: [masterEvent()] })

    expect(await wc.resolveSession('E1', start - 100 * 24 * hour, 'early')).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start)
  })

  it('does not open an expired recurring permanent meeting without an occurrence', async () => {
    const meeting = permanentMeeting({ event: 'ev-master' })
    const series = permanentSeries({ rules: [{ freq: 'DAILY', interval: 1, count: 1 }] })
    const { wc, created } = makeClient({ events: [series], permanentMeetings: [meeting] })

    expect(await wc.resolveSession('PM1', start + 100 * 24 * hour, 'early', 'meeting')).toEqual({
      error: 'no-occurrence'
    })
    expect(created).toHaveLength(0)
  })

  it('returns the session already running for the series', async () => {
    const { wc, created } = makeClient({ events: [masterEvent()], meetings: [liveSession()] })

    const res = await wc.resolveSession('E1', start)

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-live' }) })
    expect(created).toHaveLength(0)
  })

  it('replaces the session of the slot the meeting was moved away from', async () => {
    // The owner moves the meeting: its date changes, the link does not. The session left in the old
    // slot must not be handed out - the same link has to open the new time.
    const movedMaster = masterEvent({ date: start + 2 * hour, dueDate: start + 3 * hour })
    const stale = liveSession({ occurrence: start, status: MeetingStatus.Pending })
    const { wc, created } = makeClient({
      events: [movedMaster],
      meetings: [stale],
      persons: [{ _id: 'person-1', _class: contact.class.Person, personUuid: 'acc-1' }],
      identities: [{ _id: 'social-1', _class: contact.class.SocialIdentity, attachedTo: 'person-1' }]
    })

    const res = await wc.resolveSession('E1', start + 2 * hour)

    expect(res).toMatchObject({ created: true })
    expect(stale.status).toBe(MeetingStatus.Finished)
    expect(created[0]).toMatchObject({ eventId: 'E1', occurrence: start + 2 * hour })
  })

  it('replaces an active session of another slot as well', async () => {
    // A move during a call finishes that call too.
    const movedMaster = masterEvent({ date: start + 2 * hour, dueDate: start + 3 * hour })
    const stale = liveSession({ occurrence: start, status: MeetingStatus.Active })
    const { wc, created } = makeClient({
      events: [movedMaster],
      meetings: [stale],
      persons: [{ _id: 'person-1', _class: contact.class.Person, personUuid: 'acc-1' }],
      identities: [{ _id: 'social-1', _class: contact.class.SocialIdentity, attachedTo: 'person-1' }]
    })

    await wc.resolveSession('E1', start + 2 * hour)

    expect(stale.status).toBe(MeetingStatus.Finished)
    expect(created).toHaveLength(1)
  })

  it('keeps a session pinned to the same slot', async () => {
    const session = liveSession({ occurrence: start, status: MeetingStatus.Pending })
    const { wc, created } = makeClient({ events: [masterEvent()], meetings: [session] })

    const res = await wc.resolveSession('E1', start)

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-live' }) })
    expect(session.status).toBe(MeetingStatus.Pending)
    expect(created).toHaveLength(0)
  })

  it('does not end a session when a lobby only asks about the meeting', async () => {
    // `create: false` is the lobby's view of the link: looking at it must not kill a running call.
    const movedMaster = masterEvent({ date: start + 2 * hour, dueDate: start + 3 * hour })
    const stale = liveSession({ occurrence: start, status: MeetingStatus.Active })
    const { wc, created } = makeClient({ events: [movedMaster], meetings: [stale] })

    const res = await wc.resolveSession('E1', start + 2 * hour, false)

    expect(res).toMatchObject({ error: 'not-started', occurrence: start + 2 * hour })
    expect(stale.status).toBe(MeetingStatus.Active)
    expect(created).toHaveLength(0)
  })

  it('opens a session pinned to the occurrence and to the service room', async () => {
    const { wc, created, applyIds } = makeClient({
      events: [masterEvent()],
      persons: [{ _id: 'person-1', _class: contact.class.Person, personUuid: 'acc-1' }],
      identities: [{ _id: 'social-1', _class: contact.class.SocialIdentity, attachedTo: 'person-1' }]
    })

    const res = await wc.resolveSession('E1', start)

    expect(res).toMatchObject({ created: true })
    expect(created[0]).toMatchObject({
      eventId: 'E1',
      occurrence: start,
      roomId: love.ids.ScheduledRoom,
      status: MeetingStatus.Pending,
      name: 'Weekly sync',
      members: ['acc-1'],
      owners: ['acc-1']
    })
    // One apply key per series, so concurrent creators contend rather than pass each other.
    expect(applyIds).toEqual(['love_session_E1'])
  })

  it('opens the session in the room the meeting was scheduled in', async () => {
    const { wc, created } = makeClient({
      events: [masterEvent({ [love.mixin.MeetingEventLink]: { linkVersion: 1, room: 'room-1' } })],
      persons: [{ _id: 'person-1', _class: contact.class.Person, personUuid: 'acc-1' }],
      identities: [{ _id: 'social-1', _class: contact.class.SocialIdentity, attachedTo: 'person-1' }]
    })

    await wc.resolveSession('E1', start)

    expect(created[0]).toMatchObject({ roomId: 'room-1' })
  })

  it('refuses outside the occurrence window and says when to come back', async () => {
    const series = masterEvent({ rules: [{ freq: 'DAILY', interval: 1 }] })
    const { wc, created } = makeClient({ events: [series] })

    const res = await wc.resolveSession('E1', start - 3 * hour)

    expect(res).toEqual({ error: 'no-occurrence', nextOccurrence: start })
    expect(created).toHaveLength(0)
  })

  it('does not open an occurrence cancelled in the calendar', async () => {
    // Calendar keeps a cancellation as a ReccuringInstance of the master with `isCancelled`.
    const series = masterEvent({ rules: [{ freq: 'DAILY', interval: 1 }] })
    const cancelled = {
      _id: 'ev-cancelled',
      _class: calendar.class.ReccuringInstance,
      eventId: 'E2',
      recurringEventId: 'E1',
      originalStartTime: start,
      date: start,
      isCancelled: true
    }
    const { wc, created } = makeClient({ events: [series], instances: [cancelled] })

    const res = await wc.resolveSession('E1', start)

    expect(res).toEqual({ error: 'no-occurrence', nextOccurrence: start + 24 * hour })
    expect(created).toHaveLength(0)
  })

  it('ignores a cancellation in a participant calendar', async () => {
    const series = masterEvent({ space: 'owner-calendar', rules: [{ freq: 'DAILY', interval: 1 }] })
    const cancelled = {
      _id: 'reader-cancelled',
      _class: calendar.class.ReccuringInstance,
      space: 'reader-calendar',
      recurringEventId: 'E1',
      originalStartTime: start,
      date: start,
      isCancelled: true
    }
    const { wc } = makeClient({ events: [series], instances: [cancelled], meetings: [liveSession()] })

    expect(await wc.resolveSession('E1', start)).toEqual({ meeting: expect.objectContaining({ _id: 'mm-live' }) })
  })

  it('opens a moved occurrence at its new time instead of the old one', async () => {
    const series = masterEvent({ rules: [{ freq: 'DAILY', interval: 1 }] })
    const moved = {
      _id: 'ev-moved',
      _class: calendar.class.ReccuringInstance,
      eventId: 'E2',
      recurringEventId: 'E1',
      originalStartTime: start,
      date: start + 2 * hour
    }
    const { wc, created } = makeClient({
      events: [series],
      instances: [moved],
      persons: [{ _id: 'person-1', _class: contact.class.Person, personUuid: 'acc-1' }],
      identities: [{ _id: 'social-1', _class: contact.class.SocialIdentity, attachedTo: 'person-1' }]
    })

    expect(await wc.resolveSession('E1', start)).toMatchObject({ error: 'no-occurrence' })
    const res = await wc.resolveSession('E1', start + 2 * hour)

    expect(res).toMatchObject({ created: true })
    // The session is pinned to the slot's **original** start: that is the occurrence identity the
    // series keeps for its history, not the time the calendar moved it to.
    expect(created[0]).toMatchObject({ occurrence: start })
  })

  it('resolves an overridden occurrence through its series master', async () => {
    // The override owns a different eventId; the session still belongs to the series.
    const override = {
      ...masterEvent(),
      _id: 'ev-override',
      _class: calendar.class.ReccuringInstance,
      eventId: 'E2',
      recurringEventId: 'E1'
    }
    const { wc } = makeClient({ events: [masterEvent(), override], meetings: [liveSession()] })

    const res = await wc.resolveSession('E2', start)

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-live' }) })
  })

  it('yields to a creator that won the race and returns their session', async () => {
    const meetings: any[] = []
    const { wc, created } = makeClient({
      events: [masterEvent()],
      meetings,
      commits: [false],
      onLostCommit: () => meetings.push(liveSession({ _id: 'mm-other' }))
    })

    const res = await wc.resolveSession('E1', start)

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-other' }) })
    expect(created).toHaveLength(0)
  })

  it('reuses a session filed under the series when resolving the meeting', async () => {
    // A series session created before the PermanentMeeting existed is filed by `eventId`.
    const { wc, created } = makeClient({
      events: [permanentSeries()],
      permanentMeetings: [permanentMeeting({ event: 'ev-master' })],
      meetings: [liveSession({ _id: 'mm-series' })]
    })

    const res = await wc.resolveSession('PM1', start, true, 'meeting')

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-series' }) })
    expect(created).toHaveLength(0)
  })

  it('reuses a session filed under the meeting when resolving by its series', async () => {
    // A session created from the calendar card once was filed only by `meeting`.
    const { wc, created } = makeClient({
      events: [permanentSeries()],
      permanentMeetings: [permanentMeeting({ event: 'ev-master' })],
      meetings: [liveSession({ _id: 'mm-meeting', eventId: undefined, meeting: 'PM1' })]
    })

    const res = await wc.resolveSession('E1', start)

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-meeting' }) })
    expect(created).toHaveLength(0)
  })

  it('guards both keys of a meeting with a series against a concurrent creator', async () => {
    const { wc, notMatches } = makeClient({
      events: [permanentSeries()],
      permanentMeetings: [permanentMeeting({ event: 'ev-master' })]
    })

    await wc.resolveSession('PM1', start, true, 'meeting')

    expect(notMatches).toEqual([
      expect.objectContaining({ meeting: 'PM1' }),
      expect.objectContaining({ eventId: 'E1' })
    ])
  })

  it('replaces the live session of a one-off meeting moved to another time', async () => {
    const moved = permanentSeries({ date: start + 2 * hour, dueDate: start + 3 * hour })
    const meeting = permanentMeeting({ event: 'ev-master', startDate: start + 2 * hour, duration: hour })
    const stale = liveSession({ meeting: 'PM1', occurrence: start, status: MeetingStatus.Active })
    const { wc, created } = makeClient({ events: [moved], permanentMeetings: [meeting], meetings: [stale] })

    const result = await wc.resolveSession('PM1', start + 2 * hour, true, 'meeting')

    expect(stale.status).toBe(MeetingStatus.Finished)
    expect(result).toMatchObject({ created: true })
    expect(created[0].occurrence).toBe(start + 2 * hour)
  })

  it('replaces a moved event session without legacy schedule fields', async () => {
    const moved = permanentSeries({ date: start + 2 * hour, dueDate: start + 3 * hour })
    const meeting = permanentMeeting({ event: 'ev-master' })
    const stale = liveSession({ meeting: 'PM1', occurrence: start, status: MeetingStatus.Active })
    const { wc, created } = makeClient({ events: [moved], permanentMeetings: [meeting], meetings: [stale] })

    expect(await wc.resolveSession('PM1', start + 2 * hour, true, 'meeting')).toMatchObject({ created: true })
    expect(stale.status).toBe(MeetingStatus.Finished)
    expect(created[0].occurrence).toBe(start + 2 * hour)
  })

  it('ignores a stale start date when the meeting has no event', async () => {
    const meeting = permanentMeeting({ startDate: start, duration: hour, room: 'room-1' })
    const { wc, created } = makeClient({ permanentMeetings: [meeting] })

    const result = await wc.resolveSession('PM1', start - 2 * hour, true, 'meeting')

    expect(result).toMatchObject({ created: true })
    expect(created[0]).toMatchObject({ meeting: 'PM1', roomId: love.ids.ScheduledRoom })
    expect(created[0].occurrence).toBeUndefined()
  })

  it('reuses a pinned legacy session when the meeting has no event', async () => {
    const meeting = permanentMeeting({ startDate: start + 2 * hour, duration: hour })
    const live = liveSession({ eventId: undefined, meeting: 'PM1', occurrence: start })
    const { wc, created } = makeClient({ permanentMeetings: [meeting], meetings: [live] })

    expect(await wc.resolveSession('PM1', start, true, 'meeting')).toEqual({ meeting: live })
    expect(live.status).toBe(MeetingStatus.Active)
    expect(created).toHaveLength(0)
  })

  it('keeps an unpinned legacy one-off session after a move', async () => {
    const meeting = permanentMeeting({ calendar: false, startDate: start + 2 * hour, duration: hour })
    const live = liveSession({ eventId: undefined, meeting: 'PM1' })
    const { wc, created } = makeClient({ permanentMeetings: [meeting], meetings: [live] })

    expect(await wc.resolveSession('PM1', start, true, 'meeting')).toEqual({ meeting: live })
    expect(created).toHaveLength(0)
  })

  it('refuses a one-off meeting with a calendar event before its window', async () => {
    // A one-off shown in the calendar gets an `event` too: it is still one call at `startDate`.
    const meeting = permanentMeeting({
      calendar: false,
      event: 'ev-master',
      startDate: start,
      duration: hour,
      room: 'room-1'
    })
    const { wc, created } = makeClient({ events: [permanentSeries()], permanentMeetings: [meeting] })

    const res = await wc.resolveSession('PM1', start - 2 * hour, true, 'meeting')

    expect(res).toEqual({ error: 'no-occurrence', nextOccurrence: start })
    expect(created).toHaveLength(0)
  })

  it('opens a one-off meeting with a calendar event inside its window', async () => {
    const meeting = permanentMeeting({
      calendar: false,
      event: 'ev-master',
      startDate: start,
      duration: hour,
      room: 'room-1'
    })
    const { wc, created } = makeClient({ events: [permanentSeries()], permanentMeetings: [meeting] })

    const res = await wc.resolveSession('PM1', start, true, 'meeting')

    expect(res).toMatchObject({ created: true })
    expect(created).toHaveLength(1)
  })

  it('keeps a permanent meeting with a repeat interval open outside any window', async () => {
    const { wc, created } = makeClient({
      events: [permanentSeries({ rules: [{ freq: 'DAILY', interval: 1 }] })],
      permanentMeetings: [permanentMeeting({ event: 'ev-master', repeatEvery: hour, startDate: start })]
    })

    const res = await wc.resolveSession('PM1', start + 1000 * hour, true, 'meeting')

    expect(res).toMatchObject({ created: true })
    expect(created).toHaveLength(1)
  })

  it('keeps a meeting without a start date open', async () => {
    // The booking path creates the meeting document without a schedule of its own.
    const { wc, created } = makeClient({ permanentMeetings: [permanentMeeting({})] })

    const res = await wc.resolveSession('PM1', start + 1000 * hour, true, 'meeting')

    expect(res).toMatchObject({ created: true })
    expect(created).toHaveLength(1)
  })

  it('reuses a one-off session that outlived its window', async () => {
    const meeting = permanentMeeting({ calendar: false, startDate: start, duration: hour, room: 'room-1' })
    const { wc, created } = makeClient({
      permanentMeetings: [meeting],
      meetings: [liveSession({ _id: 'mm-one-off', eventId: undefined, meeting: 'PM1' })]
    })

    const res = await wc.resolveSession('PM1', start + 100 * hour, true, 'meeting')

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-one-off' }) })
    expect(created).toHaveLength(0)
  })

  it('finds the series of a meeting through its link mixin', async () => {
    // A meeting created before `event` was kept on the document carries the series only in the mixin.
    const { wc, created } = makeClient({
      events: [permanentSeries()],
      links: [{ _id: 'ev-master', eventId: 'E1', permanentMeeting: 'PM1' }],
      permanentMeetings: [permanentMeeting({})],
      meetings: [liveSession({ _id: 'mm-series' })]
    })

    const res = await wc.resolveSession('PM1', start, true, 'meeting')

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-series' }) })
    expect(created).toHaveLength(0)
  })

  it('finds the master when a legacy back-reference is on an occurrence', async () => {
    const { wc, created } = makeClient({
      events: [permanentSeries()],
      links: [{ eventId: 'E2', recurringEventId: 'E1', permanentMeeting: 'PM1' }],
      permanentMeetings: [permanentMeeting()],
      meetings: [liveSession({ _id: 'mm-series' })]
    })

    expect(await wc.resolveSession('PM1', start, true, 'meeting')).toEqual({
      meeting: expect.objectContaining({ _id: 'mm-series' })
    })
    expect(created).toHaveLength(0)
  })

  it('pins a session of a permanent meeting to the occurrence it opens in', async () => {
    // Without the pin the calendar's cancel has no pair to match the session with.
    const { wc, created } = makeClient({
      events: [permanentSeries({ rules: [{ freq: 'DAILY', interval: 1 }] })],
      permanentMeetings: [permanentMeeting({ event: 'ev-master' })]
    })

    const res = await wc.resolveSession('PM1', start, true, 'meeting')

    expect(res).toMatchObject({ created: true })
    expect(created[0]).toMatchObject({ meeting: 'PM1', occurrence: start })
  })

  it('takes the window of a one-off meeting from its event', async () => {
    const meeting = permanentMeeting({ event: 'ev-master', startDate: start, duration: hour, room: 'room-1' })
    const moved = masterEvent({ date: start + 2 * hour, dueDate: start + 3 * hour })
    const { wc, created } = makeClient({ events: [moved], permanentMeetings: [meeting] })

    const early = await wc.resolveSession('PM1', start, true, 'meeting')
    expect(early).toEqual({ error: 'no-occurrence', nextOccurrence: start + 2 * hour })
    expect(created).toHaveLength(0)

    const atTime = await wc.resolveSession('PM1', start + 2 * hour, true, 'meeting')
    expect(atTime).toMatchObject({ created: true })
    expect(created[0]).toMatchObject({ roomId: love.ids.ScheduledRoom })
  })

  it('refuses a one-off meeting whose event is over', async () => {
    const meeting = permanentMeeting({ event: 'ev-master', startDate: start, duration: hour })
    const { wc, created } = makeClient({ events: [masterEvent()], permanentMeetings: [meeting] })

    const res = await wc.resolveSession('PM1', start + 100 * hour, true, 'meeting')

    expect(res).toEqual({ error: 'no-occurrence', nextOccurrence: start })
    expect(created).toHaveLength(0)
  })

  it('uses the service room despite legacy room fields', async () => {
    const meeting = permanentMeeting({ event: 'ev-master', repeatEvery: 24 * hour, room: 'meeting-room' })
    const series = permanentSeries({ rules: [{ freq: 'DAILY', interval: 1 }] }, { room: 'series-room' })
    const { wc, created } = makeClient({ events: [series], permanentMeetings: [meeting] })

    const res = await wc.resolveSession('PM1', start, true, 'meeting')

    expect(res).toMatchObject({ created: true })
    expect(created[0]).toMatchObject({ roomId: love.ids.ScheduledRoom })
  })

  it('does not open a meeting whose reserved event is missing', async () => {
    const { wc, created } = makeClient({ permanentMeetings: [permanentMeeting({ event: 'ev-master' })] })
    expect(await wc.resolveSession('PM1', start, true, 'meeting')).toEqual({ error: 'not-found' })
    expect(created).toHaveLength(0)
  })

  it('fails closed when the reserved event cannot be read', async () => {
    const { wc, created } = makeClient({
      permanentMeetings: [permanentMeeting({ event: 'ev-master' })],
      failEventRead: true
    })
    await expect(wc.resolveSession('PM1', start, true, 'meeting')).rejects.toThrow('event read failed')
    expect(created).toHaveLength(0)
  })

  it('resolves link lifetime from the event, not the legacy meeting date', async () => {
    const { wc } = makeClient({
      events: [permanentSeries()],
      permanentMeetings: [permanentMeeting({ event: 'ev-master', startDate: start - 100 * hour })]
    })
    expect(await wc.findMeetingTarget('PM1', 'meeting', start - hour)).toMatchObject({
      permanent: false,
      nextOccurrence: start
    })
    expect(await wc.findMeetingTarget('PM1', 'meeting', start + 2 * hour)).toMatchObject({
      permanent: false,
      nextOccurrence: undefined
    })
  })

  it('does not open a meeting whose legacy event reference is missing', async () => {
    const { wc, created } = makeClient({
      permanentMeetings: [permanentMeeting()],
      links: [{ eventId: 'E1', permanentMeeting: 'PM1' }]
    })
    expect(await wc.resolveSession('PM1', start, true, 'meeting')).toEqual({ error: 'not-found' })
    expect(created).toHaveLength(0)
  })

  it('reports a missing event rather than inventing a session', async () => {
    const { wc } = makeClient({ events: [] })
    expect(await wc.resolveSession('E1', start)).toEqual({ error: 'not-found' })
  })

  it('ignores a participant copy when resolving the master', async () => {
    const copy = { ...masterEvent(), _id: 'ev-copy', access: AccessLevel.Reader }
    const { wc, created } = makeClient({ events: [copy] })

    // Only copies exist - there is no series to open a session for.
    expect(await wc.resolveSession('E1', start)).toEqual({ error: 'not-found' })
    expect(created).toHaveLength(0)
  })

  it('reads the master once per join when the caller already resolved the target', async () => {
    // Every endpoint gates a join with `findMeetingTarget` first; resolving it again inside
    // `resolveSession` doubled the calendar reads of one join.
    const { wc } = makeClient({ events: [masterEvent()], meetings: [liveSession()] })
    const client = (wc as any).client as { findOne: jest.Mock }
    const target = await wc.findMeetingTarget('E1', 'event', start)
    expect(target).toBeDefined()
    client.findOne.mockClear()

    const res = await wc.resolveSession('E1', start, true, 'event', target)

    expect(res).toEqual({ meeting: expect.objectContaining({ _id: 'mm-live' }) })
    const masterReads = client.findOne.mock.calls.filter(
      ([cls, query]) => cls === calendar.class.Event && (query as any).eventId === 'E1'
    )
    expect(masterReads).toHaveLength(0)
    // The overrides were read with the target: the series is asked for them once, too.
    const findAll = (wc as any).client.findAll as jest.Mock
    const overrideReads = findAll.mock.calls.filter(([cls]) => cls === calendar.class.ReccuringInstance)
    expect(overrideReads).toHaveLength(1)
  })
})
