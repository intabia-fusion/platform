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

import calendar, { saveUTC, type Calendar, type Event } from '@hcengineering/calendar'
import core, {
  type AccountUuid,
  type MarkupBlobRef,
  type PersonId,
  type Ref,
  type Space,
  type TxOperations
} from '@hcengineering/core'
import love, {
  defaultMeetingAccess,
  meetingOccurrences,
  descriptionMarkup,
  RoomType,
  type PermanentMeeting,
  type Room
} from '@hcengineering/love'
import {
  createPermanentMeetingWithSchedule,
  createPermanentMeeting,
  defaultMeetingStart,
  isScheduleComplete,
  localScheduleDate,
  scheduleEnd,
  upcomingMeetingSlots,
  retryMeetingSave,
  savedGuestPassword,
  updatePermanentMeetingWithSchedule,
  withOwners,
  type NewPermanentMeetingInput,
  type PermanentMeetingInput,
  type ScheduleContext
} from '../permanentMeetingSchedule'
import { periodRules } from '../period'

const me = 'account:me' as AccountUuid
const other = 'account:other' as AccountUuid
const calendarId = 'calendar:1' as Ref<Calendar>
const space = 'space:1' as Ref<Space>
const meetingId = 'permanent:new' as Ref<PermanentMeeting>

it('requires a complete positive interval only when the schedule is enabled', () => {
  expect(isScheduleComplete(false)).toBe(true)
  expect(isScheduleComplete(true)).toBe(false)
  expect(isScheduleComplete(true, startDate)).toBe(false)
  expect(isScheduleComplete(true, startDate, startDate)).toBe(false)
  expect(isScheduleComplete(true, startDate, startDate + HOUR)).toBe(true)
})

it('defaults the end to one hour after the selected start', () => {
  expect(scheduleEnd(undefined)).toBeUndefined()
  expect(scheduleEnd(startDate)).toBe(startDate + HOUR)
  expect(scheduleEnd(startDate, 2 * HOUR)).toBe(startDate + 2 * HOUR)
  expect(scheduleEnd(startDate, undefined, true)).toBe(new Date(startDate).setHours(23, 59, 59, 999))
  expect(scheduleEnd(startDate, 2 * HOUR, true)).toBe(startDate + 2 * HOUR)
})

it('round trips all-day dates and leaves timed dates unchanged', () => {
  const date = new Date(2026, 0, 15, 23, 59, 59, 999).getTime()
  expect(localScheduleDate(saveUTC(date), true)).toBe(date)
  expect(localScheduleDate(date, false)).toBe(date)
})

it('rounds the suggested start up after fifteen minutes', () => {
  const today = new Date(2026, 9, 18).getTime()
  expect(defaultMeetingStart(today, new Date(2026, 9, 18, 11, 17).getTime())).toBe(
    new Date(2026, 9, 18, 11, 45).getTime()
  )
  expect(defaultMeetingStart(today, new Date(2026, 9, 18, 11, 15).getTime())).toBe(
    new Date(2026, 9, 18, 11, 30).getTime()
  )
  expect(defaultMeetingStart(today, new Date(2026, 9, 18, 23, 50).getTime())).toBe(
    new Date(2026, 9, 19, 0, 15).getTime()
  )
  expect(defaultMeetingStart(new Date(2026, 9, 22).getTime(), new Date(2026, 9, 18, 23, 50).getTime())).toBe(
    new Date(2026, 9, 22, 0, 15).getTime()
  )
})

it('offers three slots in the popup and six in the wizard, including after midnight', () => {
  expect(upcomingMeetingSlots(new Date(2026, 9, 18, 11, 26).getTime())).toEqual([
    new Date(2026, 9, 18, 12).getTime(),
    new Date(2026, 9, 18, 13).getTime(),
    new Date(2026, 9, 18, 14).getTime()
  ])
  expect(upcomingMeetingSlots(new Date(2026, 9, 18, 23).getTime(), 6)).toEqual([
    new Date(2026, 9, 19, 0).getTime(),
    new Date(2026, 9, 19, 1).getTime(),
    new Date(2026, 9, 19, 2).getTime(),
    new Date(2026, 9, 19, 3).getTime(),
    new Date(2026, 9, 19, 4).getTime(),
    new Date(2026, 9, 19, 5).getTime()
  ])
})

interface Recorded {
  method: string
  // Everything the writer passes, positional: the assertions below read it by index.
  args: any[]
}

// The documents the fake client answers with: no store, just what a test needs to be found.
interface FakeDocs {
  meeting?: PermanentMeeting
  events?: Array<Record<string, any>>
  /** The event write of a create dies: the meeting document is already there. */
  failAddCollection?: boolean
  failCreateMixin?: boolean
  failEventUpdate?: boolean
  failEventUpdateCommitted?: boolean
}

function createFakeClient (docs: FakeDocs = {}): { client: TxOperations, calls: Recorded[] } {
  const calls: Recorded[] = []
  const client = {
    getHierarchy: () => ({ hasMixin: (doc: Record<string, unknown>, mixin: string) => doc[mixin] !== undefined }),
    findOne: async (cls: any, query: any) => {
      calls.push({ method: 'findOne', args: [cls, query] })
      if (cls === love.class.PermanentMeeting) return docs.meeting
      if (cls === calendar.class.Event) {
        return docs.events?.find((it) => query?._id === undefined || it._id === query._id)
      }
      return undefined
    },
    findAll: async (cls: any, query: any) => {
      calls.push({ method: 'findAll', args: [cls, query] })
      if (cls === calendar.class.Event) {
        const events = docs.events ?? []
        // The writer asks by the link's back-reference; an event that never got its link does not match.
        const key = Object.keys(query ?? {}).find((it) => it.endsWith('.permanentMeeting'))
        return key === undefined ? events : events.filter((it) => it.permanentMeeting === query[key])
      }
      return []
    },
    addCollection: async (...args: any[]) => {
      calls.push({ method: 'addCollection', args })
      if (docs.failAddCollection === true) throw new Error('network is down')
      if (docs.failCreateMixin === true || docs.failEventUpdate === true || docs.failEventUpdateCommitted === true) {
        docs.events?.push({ ...args[5], _id: args[6], _class: args[0], space: args[1] })
      }
      return args[6]
    },
    createMixin: async (...args: any[]) => {
      calls.push({ method: 'createMixin', args })
      if (docs.failCreateMixin === true) throw new Error('network is down')
      const event = docs.events?.find((item) => item._id === args[0])
      if (event !== undefined) event[args[3]] = args[4]
      return undefined
    },
    updateMixin: async (...args: any[]) => {
      calls.push({ method: 'updateMixin', args })
      return undefined
    },
    createDoc: async (...args: any[]) => {
      calls.push({ method: 'createDoc', args })
      return meetingId
    },
    update: async (...args: any[]) => {
      calls.push({ method: 'update', args })
      if (args[1].event !== undefined && docs.failEventUpdateCommitted === true) {
        if (docs.meeting !== undefined) docs.meeting.event = args[1].event
        throw new Error('network is down')
      }
      if (docs.failEventUpdate === true && args[1].event !== undefined) throw new Error('network is down')
      return undefined
    },
    // The meeting keeps the reference to its event, and the writer sets it through `updateDoc`: the
    // fake has to answer it, or every create path throws on a method the test client lacks.
    updateDoc: async (...args: any[]) => {
      calls.push({ method: 'updateDoc', args })
      return undefined
    },
    removeDoc: async (...args: any[]) => {
      calls.push({ method: 'removeDoc', args })
      return undefined
    }
  } as unknown as TxOperations
  return { client, calls }
}

function createContext (
  setGuestPassword = jest.fn(async () => {}),
  setMeetingAccess = jest.fn(async () => {})
): ScheduleContext {
  return {
    calendarId,
    space,
    timeZone: 'Europe/Moscow',
    me,
    primarySocialId: 'social:me' as PersonId,
    language: 'ru',
    setGuestPassword,
    setMeetingAccess
  }
}

const WEEK = 7 * 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const startDate = new Date('2026-11-10T09:00:00Z').getTime()

function input (opts?: Partial<PermanentMeetingInput>): NewPermanentMeetingInput {
  return {
    name: 'Daily standup',
    startDate,
    duration: HOUR,
    period: WEEK,
    members: [other],
    reminderBefore: 15 * 60 * 1000,
    ...opts
  }
}

function find (calls: Recorded[], method: string): Recorded[] {
  return calls.filter((it) => it.method === method)
}

describe('createPermanentMeetingWithSchedule', () => {
  it.each([undefined, WEEK])('stores all-day dates in UTC for period %s', async (period) => {
    const { client, calls } = createFakeClient()
    const start = new Date(2026, 0, 15).getTime()
    const end = new Date(2026, 0, 15, 23, 59, 59, 999).getTime()
    await createPermanentMeetingWithSchedule(
      client,
      input({ startDate: start, duration: end - start, allDay: true, period }),
      createContext()
    )
    const event = find(calls, 'addCollection')[0].args[5]
    expect(event.date).toBe(Date.UTC(2026, 0, 15))
    expect(event.dueDate).toBe(Date.UTC(2026, 0, 15, 23, 59, 59, 999))
    if (period !== undefined) expect(event.originalStartTime).toBe(event.date)
  })

  it('creates no calendar reminder when reminders are disabled', async () => {
    const { client, calls } = createFakeClient()
    await createPermanentMeetingWithSchedule(client, input({ reminderBefore: 0 }), createContext())
    expect(find(calls, 'addCollection')[0].args[5].reminders).toEqual([])
  })

  it('keeps the final day of a multi-day all-day meeting', async () => {
    const { client, calls } = createFakeClient()
    const end = startDate + 2 * 24 * HOUR
    await createPermanentMeetingWithSchedule(
      client,
      input({ allDay: true, duration: end - startDate }),
      createContext()
    )
    expect(find(calls, 'addCollection')[0].args[5].dueDate).toBe(saveUTC(end))
  })

  it('rejects an incomplete calendar schedule before writing', async () => {
    const { client, calls } = createFakeClient()
    await expect(
      createPermanentMeetingWithSchedule(client, input({ startDate: undefined }), createContext())
    ).rejects.toThrow('A meeting in the calendar requires a valid schedule')
    expect(calls).toHaveLength(0)
  })

  it('uses the supplied meeting id for a retryable create', async () => {
    const { client, calls } = createFakeClient()
    await createPermanentMeeting(
      client,
      {
        name: 'Daily standup',
        type: RoomType.Video,
        language: 'en',
        startWithRecording: false,
        startWithTranscription: false,
        members: [me],
        owners: [me],
        duration: HOUR
      },
      meetingId
    )
    const created = find(calls, 'createDoc')[0]
    expect(created.args[3]).toBe(meetingId)
    expect(created.args[2].duration).toBe(HOUR)
  })

  it('creates the series and the meeting, and links them both ways', async () => {
    const { client, calls } = createFakeClient()

    const result = await createPermanentMeetingWithSchedule(client, input(), createContext())

    const series = find(calls, 'addCollection')
    expect(series).toHaveLength(1)
    expect(series[0].args[0]).toBe(calendar.class.ReccuringEvent)
    expect(series[0].args[5].rules).toEqual(periodRules(startDate, WEEK))
    expect(series[0].args[5].date).toBe(startDate)
    expect(series[0].args[5].dueDate).toBe(startDate + HOUR)

    const meeting = find(calls, 'createDoc').filter((call) => call.args[0] === love.class.PermanentMeeting)
    expect(meeting).toHaveLength(1)
    expect(meeting[0].args[0]).toBe(love.class.PermanentMeeting)
    // The period is stored on the meeting as well: the panel shows it without reading the series.
    expect(meeting[0].args[2].repeatEvery).toBe(WEEK)
    expect(meeting[0].args[2].reminderBefore).toBe(15 * 60 * 1000)
    // The creator is always a member, even when the form did not include them.
    expect(meeting[0].args[2].members).toEqual([me, other])

    const mixin = find(calls, 'createMixin')
    expect(mixin).toHaveLength(1)
    expect(mixin[0].args[3]).toBe(love.mixin.MeetingEventLink)
    expect(mixin[0].args[4]).toMatchObject({ permanentMeeting: meetingId })
    expect(mixin[0].args[4]).not.toHaveProperty('meetingAccess')
    expect(mixin[0].args[4]).not.toHaveProperty('linkVersion')
    // The meeting is written first and names its event, so a failure after this point is a retry
    // of one meeting, not a second create.
    const meetingIndex = calls.findIndex((it) => it.method === 'createDoc')
    const eventIndex = calls.findIndex((it) => it.method === 'addCollection')
    expect(meetingIndex).toBeGreaterThanOrEqual(0)
    expect(meetingIndex).toBeLessThan(eventIndex)
    expect(meeting[0].args[2].event).toBe(series[0].args[6])
    expect(find(calls, 'updateMixin')).toHaveLength(0)

    expect(result.meeting).toBe(meetingId)
  })

  it('creates the selected recurrence without dropping weekdays or its end', async () => {
    const { client, calls } = createFakeClient()
    const rules = [{ freq: 'WEEKLY' as const, byDay: ['MO', 'WE'], count: 8, endDate: startDate + 8 * WEEK }]
    await createPermanentMeetingWithSchedule(client, input({ rules }), createContext())
    expect(find(calls, 'addCollection')[0].args[5].rules).toEqual(rules)
  })

  it('keeps the collaborative description snapshot and the supplied meeting id', async () => {
    const { client, calls } = createFakeClient()
    const descriptionRef = 'blob:description' as MarkupBlobRef
    await createPermanentMeetingWithSchedule(
      client,
      { ...input({ description: 'Agenda' }), descriptionRef },
      createContext(),
      meetingId
    )
    const meeting = find(calls, 'createDoc')[0]
    expect(meeting.args[2]).toMatchObject({ description: 'Agenda', descriptionRef })
    expect(meeting.args[3]).toBe(meetingId)
    expect(find(calls, 'addCollection')[0].args[5].description).toBe(descriptionMarkup('Agenda'))
  })

  it('creates a one-off event when no period is given', async () => {
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(client, input({ period: undefined }), createContext())

    const series = find(calls, 'addCollection')
    expect(series[0].args[0]).toBe(calendar.class.Event)
    expect(series[0].args[5].rules).toBeUndefined()
    expect(find(calls, 'createDoc')[0].args[2].repeatEvery).toBeUndefined()
  })

  it('sets the guest password through the meeting service', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const { client } = createFakeClient()

    await createPermanentMeetingWithSchedule(
      client,
      input({ guestPassword: 'secret' }),
      createContext(setGuestPassword)
    )

    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', 'link')
  })

  it('reports the password failure and keeps the created meeting', async () => {
    const setGuestPassword = jest.fn(async () => {
      throw new Error('love is down')
    })
    const { client, calls } = createFakeClient()

    const result = await createPermanentMeetingWithSchedule(
      client,
      input({ guestPassword: 'secret' }),
      createContext(setGuestPassword)
    )

    // The meeting exists: the form keeps it and the next save only sets the password, so a retry
    // cannot leave a second document behind.
    expect(find(calls, 'createDoc').filter((call) => call.args[0] === love.class.PermanentMeeting)).toHaveLength(1)
    expect(result.meeting).toBe(meetingId)
    expect(result.passwordFailed).toBe(true)
  })

  it('keeps the meeting standalone: no room is read and the language comes from the caller', async () => {
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(client, input(), createContext())

    expect(find(calls, 'findOne').filter((call) => call.args[0] === love.class.Room)).toHaveLength(0)
    expect(find(calls, 'createMixin')[0].args[4]).toMatchObject({ language: 'ru', private: false })
  })

  it('creates the meeting as an always-open room: a link holder may start the session', async () => {
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(client, input(), createContext())

    // `start: 'members'` (the default) would make a guest wait for a participant to start it,
    // which is the opposite of what a permanent meeting's link promises.
    expect(find(calls, 'createDoc')[0].args[2]).toMatchObject({
      meetingAccess: expect.objectContaining({ start: 'link' })
    })
  })

  it('creates no series at all when the meeting is asked to stay out of the calendar', async () => {
    const { client, calls } = createFakeClient()

    const result = await createPermanentMeetingWithSchedule(
      client,
      input({ calendar: false, startDate: undefined, duration: undefined }),
      createContext()
    )

    expect(result.meeting).toBe(meetingId)

    // Nothing in the calendar: no event, no mixin, no back-reference to hang them on.
    expect(find(calls, 'addCollection')).toHaveLength(0)
    expect(find(calls, 'createMixin')).toHaveLength(0)
    expect(find(calls, 'updateMixin')).toHaveLength(0)

    // The schedule lives on the meeting, and the flag is written explicitly - the column and the
    // link both read it.
    const meeting = find(calls, 'createDoc')[0].args[2]
    expect(meeting.calendar).toBe(false)
    expect(meeting.startDate).toBeUndefined()
    expect(meeting.duration).toBeUndefined()
    expect(meeting.timeZone).toBe('Europe/Moscow')
    expect(meeting.repeatEvery).toBe(WEEK)
  })

  it('keeps the description on a meeting without a schedule', async () => {
    const { client, calls } = createFakeClient()
    await createPermanentMeetingWithSchedule(client, input({ calendar: false, description: 'Agenda' }), createContext())
    expect(find(calls, 'createDoc')[0].args[2].description).toBe('Agenda')
  })

  it('leaves the calendar flag absent when the meeting goes to the calendar', async () => {
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(client, input(), createContext())

    // Absent means "in the calendar": documents created before the flag keep their series.
    expect(find(calls, 'createDoc')[0].args[2].calendar).toBeUndefined()
    expect(find(calls, 'createDoc')[0].args[2].startDate).toBe(startDate)
  })

  it('keeps a meeting created from the section out of the planner', async () => {
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(client, input(), createContext())

    expect(find(calls, 'createDoc')[0].args[2].planner).toBeUndefined()
  })

  it('opens the link through the same service call that sets the password', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(
      client,
      input({ guestPassword: 'secret' }),
      createContext(setGuestPassword)
    )

    // The guest link may not work without the password the user asked for.
    expect(find(calls, 'createDoc')[0].args[2].meetingAccess).toMatchObject({
      start: 'members',
      guestAccess: 'closed'
    })
    // The hash, the policy and the opening travel in one service write: a client write next to it
    // could read the document before the hash landed and put the old access back.
    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', 'link')
    expect(calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)).toHaveLength(0)
  })

  it('leaves guest access closed when the requested password fails', async () => {
    const setGuestPassword = jest.fn(async () => {
      throw new Error('love is down')
    })
    const { client, calls } = createFakeClient()

    await createPermanentMeetingWithSchedule(
      client,
      input({ guestPassword: 'secret' }),
      createContext(setGuestPassword)
    )

    expect(find(calls, 'createDoc')[0].args[2].meetingAccess).toMatchObject({
      start: 'members',
      guestAccess: 'closed'
    })
    // Nothing opened the link: the password never reached the service.
    expect(find(calls, 'update')).toHaveLength(0)
  })

  it('keeps the meeting and the event ref when the event write fails', async () => {
    const { client, calls } = createFakeClient({ failAddCollection: true })

    const result = await createPermanentMeetingWithSchedule(client, input(), createContext())

    // Without the meeting and its ref the form retries a create and leaves a second event behind.
    expect(result.meeting).toBe(meetingId)
    expect(result.setupFailed).toBe(true)
    const stored = find(calls, 'createDoc')[0].args[2].event
    expect(stored).toBeDefined()
    expect(find(calls, 'addCollection')[0].args[6]).toBe(stored)
  })

  it('creates one meeting across two saves that follow a failed write', async () => {
    const first = createFakeClient({ failAddCollection: true })
    const created = await createPermanentMeetingWithSchedule(first.client, input(), createContext())
    const meeting = {
      _id: created.meeting,
      name: 'Daily standup',
      repeatEvery: WEEK,
      event: find(first.calls, 'createDoc')[0].args[2].event,
      startDate,
      duration: HOUR
    } as unknown as PermanentMeeting
    const retry = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      retry.client,
      meeting,
      input({ startDate: undefined, duration: undefined }),
      createContext()
    )

    expect(find(retry.calls, 'createDoc')).toHaveLength(1)
    // The retry took the ref the meeting already carried: both event writes name the same event.
    expect(find(retry.calls, 'addCollection')[0].args[6]).toBe(meeting.event)
  })
})

describe('withOwners', () => {
  it('keeps an owner the list lost', () => {
    // The server pushes the owner back (`OnPermanentMeetingUpdate`), so the form must not show
    // otherwise.
    expect(withOwners([other], [me])).toEqual([me, other])
  })

  it('leaves a list that already has every owner as it is', () => {
    const members = [me, other]
    expect(withOwners(members, [me])).toBe(members)
  })

  it('adds nothing when there are no owners', () => {
    expect(withOwners([other], [])).toEqual([other])
  })
})

describe('updatePermanentMeetingWithSchedule', () => {
  it.each([undefined, WEEK])('updates all-day dates in UTC for period %s', async (period) => {
    const master = {
      _id: 'event:1',
      _class: period === undefined ? calendar.class.Event : calendar.class.ReccuringEvent,
      space,
      date: Date.UTC(2026, 0, 15),
      dueDate: Date.UTC(2026, 0, 15, 23, 59, 59, 999),
      allDay: true
    }
    const meeting = {
      _id: meetingId,
      name: 'Meeting',
      event: master._id,
      repeatEvery: period
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })
    const start = new Date(2026, 0, 16).getTime()
    const end = new Date(2026, 0, 16, 23, 59, 59, 999).getTime()
    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: start, duration: end - start, allDay: true, period }),
      createContext()
    )
    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)?.args[1]
    expect(update.date).toBe(Date.UTC(2026, 0, 16))
    expect(update.dueDate).toBe(Date.UTC(2026, 0, 16, 23, 59, 59, 999))
  })

  it('moves the weekday of an all-day series using the displayed day', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: Date.UTC(2026, 0, 15),
      dueDate: Date.UTC(2026, 0, 15, 23, 59, 59, 999),
      allDay: true,
      rules: [{ freq: 'WEEKLY', interval: 1, byDay: ['TH'] }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Meeting',
      event: master._id,
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })
    const start = new Date(2026, 0, 16).getTime()
    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: start, duration: 24 * HOUR - 1, allDay: true }),
      createContext()
    )
    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)?.args[1]
    expect(update.rules[0].byDay).toEqual(['FR'])
  })

  it('keeps the final day when an all-day meeting is rescheduled', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR
    }
    const meeting = {
      _id: meetingId,
      name: 'Meeting',
      event: master._id,
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })
    const end = startDate + 2 * 24 * HOUR
    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ allDay: true, duration: end - startDate }),
      createContext()
    )
    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].dueDate).toBe(saveUTC(end))
  })

  it('keeps the original and removes a replacement when its link fails', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      [love.mixin.MeetingEventLink]: { permanentMeeting: meetingId }
    }
    const meeting: PermanentMeeting = {
      _id: meetingId,
      _class: love.class.PermanentMeeting,
      space,
      name: 'Meeting',
      description: '',
      descriptionRef: null,
      private: true,
      archived: false,
      members: [me],
      type: RoomType.Video,
      language: 'ru',
      modifiedOn: 0,
      modifiedBy: core.account.System,
      event: master._id as Ref<Event>,
      startDate,
      duration: HOUR
    }
    const { client, calls } = createFakeClient({ meeting, events: [master], failCreateMixin: true })

    await expect(
      updatePermanentMeetingWithSchedule(client, meeting, input({ period: undefined }), createContext())
    ).rejects.toThrow('network is down')

    const replacement = find(calls, 'addCollection')[0].args[6]
    expect(find(calls, 'removeDoc').map((call) => call.args[2])).toEqual([replacement])
    expect(calls.some((call) => call.method === 'update' && call.args[1].event !== undefined)).toBe(false)
    expect(calls.some((call) => call.method === 'update' && call.args[1].$unset?.repeatEvery === 1)).toBe(false)
  })

  it('keeps the original and removes a replacement when switching the meeting reference fails', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      [love.mixin.MeetingEventLink]: { permanentMeeting: meetingId }
    }
    const meeting: PermanentMeeting = {
      _id: meetingId,
      _class: love.class.PermanentMeeting,
      space,
      name: 'Meeting',
      description: '',
      descriptionRef: null,
      private: true,
      archived: false,
      members: [me],
      type: RoomType.Video,
      language: 'ru',
      modifiedOn: 0,
      modifiedBy: core.account.System,
      event: master._id as Ref<Event>,
      startDate,
      duration: HOUR
    }
    const { client, calls } = createFakeClient({ meeting, events: [master], failEventUpdate: true })

    await expect(
      updatePermanentMeetingWithSchedule(client, meeting, input({ period: undefined }), createContext())
    ).rejects.toThrow('network is down')

    const replacement = find(calls, 'addCollection')[0].args[6]
    expect(find(calls, 'removeDoc').map((call) => call.args[2])).toEqual([replacement])
    expect(calls.some((call) => call.method === 'updateMixin' && call.args[0] === replacement)).toBe(true)
  })

  it('keeps the replacement when the reference write succeeded without acknowledgement', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      [love.mixin.MeetingEventLink]: { permanentMeeting: meetingId }
    }
    const meeting: PermanentMeeting = {
      _id: meetingId,
      _class: love.class.PermanentMeeting,
      space,
      name: 'Meeting',
      description: '',
      descriptionRef: null,
      private: true,
      archived: false,
      members: [me],
      type: RoomType.Video,
      language: 'ru',
      modifiedOn: 0,
      modifiedBy: core.account.System,
      event: master._id as Ref<Event>,
      startDate,
      duration: HOUR
    }
    const { client, calls } = createFakeClient({ meeting, events: [master], failEventUpdateCommitted: true })

    await updatePermanentMeetingWithSchedule(client, meeting, input({ period: undefined }), createContext())

    const replacement = find(calls, 'addCollection')[0].args[6]
    expect(find(calls, 'removeDoc').map((call) => call.args[2])).toEqual([master._id])
    expect(meeting.event).toBe(replacement)
  })

  it('writes explicit reminders, including an empty list when disabled', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      [love.mixin.MeetingEventLink]: { permanentMeeting: meetingId }
    }
    const meeting: PermanentMeeting = {
      _id: meetingId,
      _class: love.class.PermanentMeeting,
      space,
      name: 'Meeting',
      description: '',
      descriptionRef: null,
      private: true,
      archived: false,
      members: [me],
      type: RoomType.Video,
      language: 'ru',
      modifiedOn: 0,
      modifiedBy: core.account.System,
      event: master._id as Ref<Event>,
      repeatEvery: WEEK
    }
    for (const reminders of [[300000], []]) {
      const { client, calls } = createFakeClient({ meeting, events: [master] })
      await updatePermanentMeetingWithSchedule(client, meeting, input({ reminders }), createContext())
      expect(calls.find((call) => call.method === 'update' && call.args[0] === master)?.args[1].reminders).toEqual(
        reminders
      )
    }
  })

  it('saves member additions and removals as deltas', async () => {
    const removed = 'account:removed' as AccountUuid
    const meeting: PermanentMeeting = {
      _id: meetingId,
      _class: love.class.PermanentMeeting,
      space,
      name: 'Meeting',
      description: '',
      descriptionRef: null,
      private: true,
      archived: false,
      members: [me, removed],
      type: RoomType.Video,
      language: 'ru',
      modifiedOn: 0,
      modifiedBy: core.account.System
    }
    const { client, calls } = createFakeClient()

    await updatePermanentMeetingWithSchedule(client, meeting, input(), createContext())

    const updates = find(calls, 'update').map((call) => call.args[1])
    expect(updates).toContainEqual({ $pull: { members: { $in: [removed] } } })
    expect(updates).toContainEqual({ $push: { members: { $each: [other], $position: 0 } } })
  })

  it('updates the meeting itself and every series pointing at it', async () => {
    const { client, calls } = createFakeClient()
    // The fake `findAll` returns the series the back-reference points at.
    const doc = { _id: meetingId, name: 'Old name', members: [me, other] }
    const meeting = doc as unknown as PermanentMeeting

    await updatePermanentMeetingWithSchedule(client, meeting, input({ name: 'New name' }), createContext())

    const updates = find(calls, 'update')
    expect(updates[0].args[0]).toBe(meeting)
    expect(updates[0].args[1]).toMatchObject({ name: 'New name', repeatEvery: WEEK })
    // Nothing else to update: the fake client answers `findAll` with an empty list.
    expect(updates).toHaveLength(1)
  })

  it('clears the room of a repeating meeting: it holds no room of its own', async () => {
    const { client, calls } = createFakeClient()
    const doc = { _id: meetingId, name: 'Daily standup' }
    const meeting = doc as unknown as PermanentMeeting

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ period: WEEK, room: 'room:1' as Ref<Room> }),
      createContext()
    )

    const update = find(calls, 'update')[0]
    expect(update.args[1].$unset).toEqual({ room: 1 })
    expect(update.args[1].room).toBeUndefined()
    expect(update.args[1].repeatEvery).toBe(WEEK)
  })

  it('writes the room of a one-off meeting and clears the old period', async () => {
    const { client, calls } = createFakeClient()
    const doc = { _id: meetingId, name: 'Daily standup' }
    const meeting = doc as unknown as PermanentMeeting

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ period: undefined, room: 'room:1' as Ref<Room> }),
      createContext()
    )

    const update = find(calls, 'update')[0]
    expect(update.args[1].$unset).toEqual({ repeatEvery: 1 })
    expect(update.args[1].room).toBe('room:1')
    expect(update.args[1].repeatEvery).toBeUndefined()
  })

  it('severs the link before removing the series, so the meeting survives', async () => {
    const master = { _id: 'event:1', _class: calendar.class.ReccuringEvent, space, date: startDate }
    const meeting = { _id: meetingId, name: 'Daily standup', event: 'event:1' } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(client, meeting, input({ calendar: false }), createContext())

    const removed = calls.findIndex((it) => it.method === 'removeDoc' && it.args[2] === master._id)
    // Both pointers go first: the server trigger deletes a meeting that still names the old
    // series.
    const unlinked = calls.findIndex(
      (it) => it.method === 'updateMixin' && it.args[0] === master._id && it.args[4].$unset?.permanentMeeting === 1
    )
    const unsetEvent = calls.findIndex(
      (it) => it.method === 'update' && it.args[0] === meeting && it.args[1].$unset?.event === 1
    )
    const update = find(calls, 'update')[0].args[1]
    expect(update.$unset).toMatchObject({ startDate: 1, duration: 1, repeatEvery: 1 })
    expect(update.startDate).toBeUndefined()
    expect(update.duration).toBeUndefined()
    expect(update.repeatEvery).toBeUndefined()
    expect(removed).toBeGreaterThanOrEqual(0)
    expect(unlinked).toBeGreaterThanOrEqual(0)
    expect(unlinked).toBeLessThan(removed)
    expect(unsetEvent).toBeGreaterThanOrEqual(0)
    expect(unsetEvent).toBeLessThan(removed)
    expect(calls.filter((it) => it.method === 'removeDoc' && it.args[0] === love.class.PermanentMeeting)).toHaveLength(
      0
    )
  })

  it('clears a reserved event reference when the schedule is removed', async () => {
    const meeting = { _id: meetingId, name: 'Daily standup', event: 'event:reserved' } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient()

    await updatePermanentMeetingWithSchedule(client, meeting, input({ calendar: false }), createContext())

    expect(calls.some((call) => call.method === 'update' && call.args[1].$unset?.event === 1)).toBe(true)
  })

  it('builds the series from the meeting schedule when the caller did not pass one', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      startDate,
      duration: HOUR
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: undefined, duration: undefined, calendar: true }),
      createContext()
    )

    const series = find(calls, 'addCollection')
    expect(series).toHaveLength(1)
    expect(series[0].args[5].date).toBe(startDate)
    expect(series[0].args[5].dueDate).toBe(startDate + HOUR)
  })

  it('creates the series with the given date for a meeting that has none', async () => {
    // The booking path writes a meeting without `startDate`: the first save passes the form's date.
    const meeting = { _id: meetingId, name: 'Booked meeting' } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(client, meeting, input({ calendar: true }), createContext())

    const series = find(calls, 'addCollection')
    expect(series).toHaveLength(1)
    expect(series[0].args[5].date).toBe(startDate)
    expect(series[0].args[5].dueDate).toBe(startDate + HOUR)
  })

  it('writes the start policy through the service, never as a client snapshot', async () => {
    const hash = 'hash:abc'
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      meetingAccess: { ...defaultMeetingAccess, guestPassword: hash }
    } as unknown as PermanentMeeting
    const setMeetingAccess = jest.fn(async () => {})
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startAccess: 'link' }),
      createContext(undefined, setMeetingAccess)
    )

    // The service merges the change into the policy it stores, so the hash cannot be dropped by a
    // snapshot read before the password write landed.
    expect(setMeetingAccess).toHaveBeenCalledWith(meetingId, { start: 'link' })
    expect(calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)).toHaveLength(0)
  })

  it('keeps the series end and the event description when only the name changes', async () => {
    const endDate = startDate + 4 * WEEK
    const description = descriptionMarkup('Agenda')
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      description,
      rules: [{ freq: 'WEEKLY', interval: 1, endDate, count: 7 }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ name: 'Renamed', startDate: undefined, duration: undefined, description: undefined }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update).toBeDefined()
    expect(update?.args[1]).toMatchObject({ title: 'Renamed' })
    expect(update?.args[1].date).toBeUndefined()
    expect(update?.args[1].dueDate).toBeUndefined()
    // The markup is the series' own: a rename must not replace it with anything.
    expect(update?.args[1].description).toBeUndefined()
    // The rule is untouched: rebuilding it from the period dropped every weekday but the first.
    expect(update?.args[1].rules).toBeUndefined()
  })

  it('keeps the weekdays of a Monday and Wednesday series on a rename', async () => {
    const rules = [{ freq: 'WEEKLY', interval: 1, byDay: ['MO', 'WE'] }]
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      rules
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ name: 'Renamed', startDate: undefined, duration: undefined }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules).toBeUndefined()

    const editedRules = [
      { freq: 'WEEKLY' as const, interval: 1, byDay: ['MO', 'WE'], count: 8, endDate: startDate + 8 * WEEK }
    ]
    const edited = createFakeClient({ events: [master] })
    await updatePermanentMeetingWithSchedule(edited.client, meeting, input({ rules: editedRules }), createContext())
    expect(edited.calls.find((it) => it.method === 'update' && it.args[0] === master)?.args[1].rules).toEqual(
      editedRules
    )

    const removed = createFakeClient({ events: [master] })
    await updatePermanentMeetingWithSchedule(
      removed.client,
      meeting,
      input({ period: undefined, rules: [] }),
      createContext()
    )
    expect(find(removed.calls, 'removeDoc').some((it) => it.args[2] === master._id)).toBe(true)
    expect(find(removed.calls, 'addCollection')[0].args[0]).toBe(calendar.class.Event)
  })

  it('leaves the rule alone when it already repeats with the incoming period', async () => {
    const rules = [{ freq: 'MONTHLY', interval: 1, byMonthDay: [10] }]
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      rules
    }
    // The stored period is stale: the series itself says the meeting is monthly.
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ period: 30 * 24 * HOUR, startDate: undefined, duration: undefined }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules).toBeUndefined()
  })

  it('sets the guest password on a retry without creating a second meeting', async () => {
    const setGuestPassword = jest.fn(async () => {})
    // The meeting the failed create left behind: the retry is an update, not another create.
    const meeting = { _id: meetingId, name: 'Daily standup', repeatEvery: WEEK } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ guestPassword: 'secret', startDate: undefined, duration: undefined }),
      createContext(setGuestPassword)
    )

    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', undefined)
    expect(find(calls, 'createDoc')).toHaveLength(0)
  })

  it('keeps the end of the recurrence when the period changes', async () => {
    const endDate = startDate + 4 * WEEK
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      rules: [{ freq: 'WEEKLY', interval: 1, endDate, count: 5 }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ period: 2 * WEEK, startDate: undefined, duration: undefined }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules[0]).toMatchObject({ interval: 2, endDate, count: 5 })
  })

  it('writes the description when the user changes it', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      rules: [{ freq: 'WEEKLY', interval: 1 }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: undefined, duration: undefined, description: 'New agenda' }),
      createContext()
    )

    const eventUpdate = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(eventUpdate?.args[1].description).toBe(descriptionMarkup('New agenda'))
    const meetingUpdate = calls.find(
      (it) => it.method === 'update' && it.args[0] === meeting && it.args[1].description !== undefined
    )
    expect(meetingUpdate?.args[1].description).toBe('New agenda')
  })

  it('records the event id before rebuilding a calendar event', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      startDate,
      duration: HOUR,
      repeatEvery: WEEK,
      calendar: false
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting, failAddCollection: true })

    await expect(
      updatePermanentMeetingWithSchedule(client, meeting, input({ calendar: true }), createContext())
    ).rejects.toThrow('network is down')
    const savedRef = calls.find((it) => it.method === 'update' && it.args[1].event !== undefined)
    expect(savedRef?.args[1].event).toBe(find(calls, 'addCollection')[0].args[6])
    expect(calls.findIndex((it) => it === savedRef)).toBeLessThan(
      calls.findIndex((it) => it.method === 'addCollection')
    )
  })

  it('reuses the stored event id when the form holds an older meeting', async () => {
    const stale = {
      _id: meetingId,
      name: 'Daily standup',
      startDate,
      duration: HOUR,
      repeatEvery: WEEK,
      calendar: false
    } as unknown as PermanentMeeting
    const meeting: PermanentMeeting = { ...stale, event: 'event:reserved' as Ref<Event> }
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(client, stale, input({ calendar: true }), createContext())

    expect(find(calls, 'addCollection')[0].args[6]).toBe('event:reserved')
    expect(calls.filter((it) => it.method === 'update' && it.args[1].event !== undefined)).toHaveLength(0)
  })

  it('re-adds the series of a planner meeting to the personal calendar', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      planner: true,
      startDate,
      duration: HOUR,
      repeatEvery: WEEK,
      calendar: false
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: undefined, duration: undefined, calendar: true }),
      createContext()
    )

    const series = find(calls, 'addCollection')
    expect(series).toHaveLength(1)
    // The series comes back to the Planner it was made on, not to the meetings calendar.
    expect(series[0].args[5].calendar).toBe(calendarId)
    expect(find(calls, 'createMixin')[0].args[4].planner).toBe(true)
  })

  it('re-adds the series of a meeting made in the section to the meetings calendar', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      startDate,
      duration: HOUR,
      repeatEvery: WEEK,
      calendar: false
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: undefined, duration: undefined, calendar: true }),
      createContext()
    )

    expect(find(calls, 'addCollection')[0].args[5].calendar).toBe(`${me}_meetings_calendar`)
  })

  it('moves the weekday anchor when a weekly series moves to another day', async () => {
    const monday = new Date('2026-11-09T09:00:00Z').getTime()
    const tuesday = new Date('2026-11-10T09:00:00Z').getTime()
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: monday,
      dueDate: monday + HOUR,
      rules: [{ freq: 'WEEKLY', interval: 1, byDay: ['MO', 'WE'] }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: tuesday, duration: undefined }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules).toEqual([{ freq: 'WEEKLY', interval: 1, byDay: ['TU', 'WE'] }])
  })

  it('preserves every rule when a series moves', async () => {
    const monday = new Date('2026-11-09T09:00:00Z').getTime()
    const tuesday = new Date('2026-11-10T09:00:00Z').getTime()
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: monday,
      dueDate: monday + HOUR,
      rules: [
        { freq: 'WEEKLY', interval: 1, byDay: ['MO'] },
        { freq: 'WEEKLY', interval: 2, byDay: ['WE'] }
      ]
    }
    const meeting: PermanentMeeting = {
      _id: meetingId,
      _class: love.class.PermanentMeeting,
      space,
      modifiedOn: 0,
      modifiedBy: 'social:me' as PersonId,
      name: 'Daily standup',
      description: '',
      descriptionRef: null,
      type: RoomType.Video,
      language: 'en',
      private: true,
      archived: false,
      members: [me],
      event: 'event:1' as Ref<Event>,
      repeatEvery: WEEK
    }
    const { client, calls } = createFakeClient({ events: [master] })
    await updatePermanentMeetingWithSchedule(client, meeting, input({ startDate: tuesday }), createContext())
    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules).toEqual([
      { freq: 'WEEKLY', interval: 1, byDay: ['TU'] },
      { freq: 'WEEKLY', interval: 2, byDay: ['WE'] }
    ])
  })

  it('moves the day-of-month anchor of a monthly series', async () => {
    const march31 = new Date('2026-03-31T09:00:00Z').getTime()
    const april30 = new Date('2026-04-30T09:00:00Z').getTime()
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: march31,
      dueDate: march31 + HOUR,
      rules: [{ freq: 'MONTHLY', interval: 1, byMonthDay: [31] }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: 30 * 24 * HOUR
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: april30, duration: undefined, period: 30 * 24 * HOUR }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules).toEqual([{ freq: 'MONTHLY', interval: 1, byMonthDay: [30] }])
  })

  it('leaves a rule with no weekday or day-of-month anchor alone on a move', async () => {
    const monday = new Date('2026-11-09T09:00:00Z').getTime()
    const tuesday = new Date('2026-11-10T09:00:00Z').getTime()
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: monday,
      dueDate: monday + HOUR,
      rules: [{ freq: 'DAILY', interval: 1 }]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: 24 * HOUR
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: tuesday, duration: undefined, period: 24 * HOUR }),
      createContext()
    )

    const update = calls.find((it) => it.method === 'update' && it.args[0] === master)
    expect(update?.args[1].rules).toBeUndefined()
  })

  it('keeps the existing start policy when changing only the password', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { ...defaultMeetingAccess, start: 'members' }
    } as unknown as PermanentMeeting
    const { client } = createFakeClient({ meeting })
    const setGuestPassword = jest.fn(async () => {})

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ guestPassword: 'secret' }),
      createContext(setGuestPassword)
    )

    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', undefined)
  })

  it('opens the link only through the service call that sets the password', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const setMeetingAccess = jest.fn(async () => {})
    // The retry of a create whose password failed: the meeting is closed for guests.
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { ...defaultMeetingAccess, start: 'members' }
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ guestPassword: 'secret', startDate: undefined, duration: undefined }),
      createContext(setGuestPassword, setMeetingAccess)
    )

    // The service shuts the link, lands the hash and opens it again with the requested policy in the
    // same write: the client must not write the policy next to it.
    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', undefined)
    expect(setMeetingAccess).not.toHaveBeenCalled()
    expect(calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)).toHaveLength(0)
  })

  it('applies the password of a save that changes the kind of the meeting', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const setMeetingAccess = jest.fn(async () => {})
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR,
      rules: [{ freq: 'WEEKLY', interval: 1 }],
      description: 'rich description',
      externalParticipants: ['guest@example.com'],
      reminders: [300000, 600000]
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      event: 'event:1',
      repeatEvery: WEEK,
      startDate,
      duration: HOUR
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting, events: [master] })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ period: undefined, guestPassword: 'secret', startDate: undefined, duration: undefined }),
      createContext(setGuestPassword, setMeetingAccess)
    )

    const created = calls.findIndex((call) => call.method === 'addCollection')
    const removed = calls.findIndex((call) => call.method === 'removeDoc')
    const linked = calls.findIndex((call) => call.method === 'update' && call.args[1].event !== undefined)
    expect(created).toBeLessThan(linked)
    expect(linked).toBeLessThan(removed)
    expect(calls[created].args[5]).toMatchObject({
      description: 'rich description',
      externalParticipants: ['guest@example.com'],
      reminders: [300000, 600000]
    })

    // The rebuilt series must not cost the password: the kind-change branch used to return first.
    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', undefined)
    expect(setMeetingAccess).not.toHaveBeenCalled()
    expect(calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)).toHaveLength(0)
  })

  it('writes no password change when the field is empty', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const setMeetingAccess = jest.fn(async () => {})
    const hash = 'hash:abc'
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { ...defaultMeetingAccess, guestPassword: hash }
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ guestPassword: savedGuestPassword(''), startDate: undefined, duration: undefined }),
      createContext(setGuestPassword, setMeetingAccess)
    )

    // A Save with an empty field is not a removal: only the Clear button removes the password.
    expect(setGuestPassword).not.toHaveBeenCalled()
    expect(calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)).toHaveLength(0)
  })

  it('keeps the stored password when the save carries none', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const hash = 'hash:abc'
    // A failed replacement left the link shut and the old hash in place; a plain rename follows.
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { start: 'members', guestAccess: 'closed', guestPassword: hash }
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: undefined, duration: undefined }),
      createContext(setGuestPassword)
    )

    // A save that carries no password is not a request to touch the policy at all.
    expect(setGuestPassword).not.toHaveBeenCalled()
    const written = calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)
    expect(written).toHaveLength(0)
  })

  it('removes the stored password when the save asks for that', async () => {
    const setGuestPassword = jest.fn(async () => {})
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { start: 'members', guestAccess: 'closed', guestPassword: 'hash:abc' }
    } as unknown as PermanentMeeting
    const { client } = createFakeClient({ meeting })

    await updatePermanentMeetingWithSchedule(
      client,
      meeting,
      input({ startDate: undefined, duration: undefined, guestPassword: null }),
      createContext(setGuestPassword)
    )

    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, null)
  })

  it('leaves a shut link alone on a save that carries no password', async () => {
    const setGuestPassword = jest.fn(async () => {})
    // The form opened before the closing write: its copy still says the link is open.
    const stale = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { ...defaultMeetingAccess, start: 'members' }
    } as unknown as PermanentMeeting
    const stored = {
      ...stale,
      meetingAccess: { ...defaultMeetingAccess, start: 'members', guestAccess: 'closed' }
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting: stored })

    await updatePermanentMeetingWithSchedule(
      client,
      stale,
      input({ startDate: undefined, duration: undefined }),
      createContext(setGuestPassword)
    )

    // A rename is not a request to remove a password: the document keeps the shut link it has.
    expect(setGuestPassword).not.toHaveBeenCalled()
    expect(calls.filter((it) => it.method === 'update' && it.args[1].meetingAccess !== undefined)).toHaveLength(0)
  })
})

describe('savedGuestPassword', () => {
  it('yields nothing for an empty field: only the Clear button removes the password', () => {
    expect(savedGuestPassword('')).toBeUndefined()
  })

  it('passes a typed password through', () => {
    expect(savedGuestPassword('secret')).toBe('secret')
  })
})

describe('retryMeetingSave', () => {
  // A save that follows a create whose later step failed: only the id of the meeting is known.
  it('aborts instead of updating a meeting it could not read', async () => {
    const { client, calls } = createFakeClient()
    const setGuestPassword = jest.fn(async () => {})

    const updated = await retryMeetingSave(
      client,
      meetingId,
      input({ guestPassword: 'secret' }),
      createContext(setGuestPassword)
    )

    expect(updated).toBe('missing')
    expect(find(calls, 'update')).toHaveLength(0)
    expect(setGuestPassword).not.toHaveBeenCalled()
  })

  it('edits the document it read again', async () => {
    const meeting = { _id: meetingId, name: 'Daily standup', repeatEvery: WEEK } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })
    const setGuestPassword = jest.fn(async () => {})

    const updated = await retryMeetingSave(
      client,
      meetingId,
      input({ guestPassword: 'secret', startDate: undefined, duration: undefined }),
      createContext(setGuestPassword)
    )

    expect(updated).toBe('created')
    expect(find(calls, 'findOne')[0].args).toEqual([love.class.PermanentMeeting, { _id: meetingId }])
    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', 'link')
    expect(find(calls, 'createDoc')).toHaveLength(0)
  })

  it('keeps the selected start policy on retry', async () => {
    const meeting = { _id: meetingId, name: 'Daily standup', repeatEvery: WEEK } as unknown as PermanentMeeting
    const { client } = createFakeClient({ meeting })
    const setGuestPassword = jest.fn(async () => {})

    await retryMeetingSave(
      client,
      meetingId,
      input({ guestPassword: 'secret', startAccess: 'members' }),
      createContext(setGuestPassword)
    )

    expect(setGuestPassword).toHaveBeenCalledWith(meetingId, 'secret', 'members')
  })

  it('builds the event the failed create could not write, with the ref the meeting carries', async () => {
    const first = createFakeClient({ failAddCollection: true })
    await createPermanentMeetingWithSchedule(first.client, input(), createContext())
    const ref = find(first.calls, 'createDoc')[0].args[2].event
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      event: ref,
      startDate,
      duration: HOUR
    } as unknown as PermanentMeeting
    const retry = createFakeClient({ meeting })

    const updated = await retryMeetingSave(
      retry.client,
      meetingId,
      input({ startDate: undefined, duration: undefined }),
      createContext()
    )

    expect(updated).toBe('created')
    // One event, under the ref the meeting already names: a retry adds no second one.
    const series = find(retry.calls, 'addCollection')
    expect(series).toHaveLength(1)
    expect(series[0].args[6]).toBe(ref)
    expect(
      retry.calls.filter((it) => it.method === 'createDoc' && it.args[0] === love.class.PermanentMeeting)
    ).toHaveLength(0)
  })

  it('links an event that lost its mixin on a retry', async () => {
    const master = {
      _id: 'event:1',
      _class: calendar.class.ReccuringEvent,
      space,
      date: startDate,
      dueDate: startDate + HOUR
    }
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      event: 'event:1',
      startDate,
      duration: HOUR
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting, events: [master] })

    await retryMeetingSave(client, meetingId, input({ startDate: undefined, duration: undefined }), createContext())

    // A series without the link mixin never reaches its meeting: the retry writes the mixin, and
    // built no second event for it.
    expect(find(calls, 'addCollection')).toHaveLength(0)
    const linked = find(calls, 'createMixin')
    expect(linked).toHaveLength(1)
    expect(linked[0].args[0]).toBe('event:1')
    expect(linked[0].args[4]).toMatchObject({ permanentMeeting: meetingId })
  })

  it('still builds an event on a retry that carries no event ref', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      startDate,
      duration: HOUR
    } as unknown as PermanentMeeting
    const { client, calls } = createFakeClient({ meeting })

    await retryMeetingSave(
      client,
      meetingId,
      input({ startDate: undefined, duration: undefined, calendar: true }),
      createContext()
    )

    // Nothing carries the ref: the writer has to build the series it never saw.
    expect(find(calls, 'addCollection')).toHaveLength(1)
  })
})

describe('retry after incomplete creation', () => {
  it('keeps a closed link open for another retry when no password was applied', async () => {
    const meeting = {
      _id: meetingId,
      name: 'Daily standup',
      repeatEvery: WEEK,
      meetingAccess: { ...defaultMeetingAccess, guestAccess: 'closed' }
    } as unknown as PermanentMeeting
    const { client } = createFakeClient({ meeting })

    expect(await retryMeetingSave(client, meetingId, input({ calendar: false }), createContext())).toBe('locked')
  })

  it('returns the created meeting after a successful retry', async () => {
    const meeting = { _id: meetingId, name: 'Daily standup', repeatEvery: WEEK } as unknown as PermanentMeeting
    const { client } = createFakeClient({ meeting })

    expect(await retryMeetingSave(client, meetingId, input({ calendar: false }), createContext())).toBe('created')
  })
})

it('stores a Thursday all-day meeting as Thursday in its New York calendar', async () => {
  const { client, calls } = createFakeClient()
  const start = new Date(2026, 0, 15).getTime()
  const end = new Date(2026, 0, 15, 23, 59, 59, 999).getTime()
  await createPermanentMeetingWithSchedule(
    client,
    input({ startDate: start, duration: end - start, allDay: true, period: WEEK, timeZone: 'America/New_York' }),
    { ...createContext(), timeZone: 'America/New_York' }
  )
  const event = find(calls, 'addCollection')[0].args[5] as Event
  expect(event.date).toBe(Date.UTC(2026, 0, 15))
  expect(event.timeZone).toBe('America/New_York')
  expect(meetingOccurrences(event, Date.UTC(2026, 0, 15), Date.UTC(2026, 0, 23))).toEqual([
    Date.UTC(2026, 0, 15),
    Date.UTC(2026, 0, 22)
  ])
})
