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

import calendar, { AccessLevel, type Calendar, type Event } from '@hcengineering/calendar'
import core, {
  ClassifierKind,
  Hierarchy,
  type Class,
  type Client,
  type Doc,
  type Markup,
  type PersonId,
  type Ref,
  type Space
} from '@hcengineering/core'
import love from '@hcengineering/love'
import type { IntlString } from '@hcengineering/platform'
import {
  claimDueReminders as claim,
  DEFAULT_MEETING_REMINDER,
  dueReminders as due,
  leadOf as lead,
  reminderEvents,
  REMINDER_LOOKAHEAD,
  reminderKeyOf,
  TICK_MS
} from '../meetingReminderLead'

// The reminder presets come from the UI module; only the lead labels of it are reachable here.
jest.mock('@hcengineering/ui', () => ({
  __esModule: true,
  default: { string: { Minutes: 'Minutes', Hours: 'Hours', Days: 'Days' } }
}))

const mixin = love.mixin.MeetingEventLink
const hierarchy = new Hierarchy()
const baseClass: Class<Doc> = {
  _id: core.class.Doc,
  _class: core.class.Class,
  space: core.space.Model,
  modifiedOn: 0,
  modifiedBy: 'person' as PersonId,
  label: '' as IntlString,
  kind: ClassifierKind.CLASS
}
jest
  .spyOn(hierarchy, 'getClass')
  .mockReturnValueOnce({ ...baseClass, _id: mixin, extends: calendar.class.Event })
  .mockReturnValueOnce({ ...baseClass, _id: calendar.class.Event })
const leadOf = (event: Event): number => lead(event, hierarchy)
const claimDueReminders = (events: Event[], now: number, fired: Set<string>): Event[] =>
  claim(events, now, fired, hierarchy)
const dueReminders = (events: Event[], now: number, fired: Set<string>): Event[] => due(events, now, fired, hierarchy)
const minute = 60 * 1000
const start = new Date('2026-03-02T10:00:00Z').getTime()
const baseEvent: Event = {
  _id: 'event' as Ref<Event>,
  _class: calendar.class.Event,
  space: 'space-1' as Ref<Space>,
  modifiedOn: 0,
  modifiedBy: 'person' as PersonId,
  attachedTo: 'parent' as Ref<Doc>,
  attachedToClass: core.class.Doc,
  collection: 'events',
  eventId: 'E1',
  title: '',
  description: '' as Markup,
  calendar: 'calendar' as Ref<Calendar>,
  allDay: false,
  date: start,
  dueDate: start + 60 * minute,
  participants: [],
  access: AccessLevel.Owner,
  user: 'person' as PersonId,
  blockTime: true
}

// A virtual occurrence: `getAllEvents` copies the master and mints a fresh random `eventId`
// for it.
function occurrence (extra: Record<string, unknown> = {}): Event {
  const event = {
    ...baseEvent,
    _id: 'ev-instance' as Ref<Event>,
    _class: calendar.class.ReccuringInstance,
    space: 'space-1' as Ref<Space>,
    eventId: 'random-1',
    recurringEventId: 'E1',
    date: start,
    dueDate: start + 60 * minute,
    ...extra
  }
  return event
}

describe('leadOf', () => {
  it('reads the lead from the mixin nested under its id', () => {
    // Storage keeps a mixin on the row of the event it extends, under the mixin id.
    expect(leadOf(occurrence({ [mixin]: { reminderBefore: 60 * minute } }))).toBe(60 * minute)
    expect(leadOf(occurrence({ [mixin]: { reminderBefore: 0 } }))).toBe(0)
  })

  it('ignores a reminderBefore lying flat on the event', () => {
    // The flat attribute is readable in no real document: reading it made every reminder
    // a 15-minute one.
    expect(leadOf(occurrence({ reminderBefore: 60 * minute }))).toBe(DEFAULT_MEETING_REMINDER)
  })

  it('falls back to a quarter of an hour when the meeting says nothing', () => {
    expect(leadOf(occurrence({ [mixin]: {} }))).toBe(15 * minute)
  })
})

describe('claimDueReminders', () => {
  it('uses personal reminder settings, including an empty list', () => {
    expect(
      claimDueReminders(
        [occurrence({ reminders: [], [mixin]: { reminderBefore: 15 * minute } })],
        start - minute,
        new Set()
      )
    ).toHaveLength(0)
    expect(
      claimDueReminders(
        [occurrence({ reminders: [60 * minute], [mixin]: { reminderBefore: 0 } })],
        start - 60 * minute,
        new Set()
      )
    ).toHaveLength(1)
  })

  it('claims each personal lead once', () => {
    const fired = new Set<string>()
    const event = occurrence({ reminders: [60 * minute, 15 * minute] })
    expect(claimDueReminders([event], start - 60 * minute, fired)).toHaveLength(1)
    expect(claimDueReminders([event], start - 15 * minute, fired)).toHaveLength(1)
    expect(claimDueReminders([event], start - minute, fired)).toHaveLength(0)
  })
  it('says nothing for a meeting with its reminders off', () => {
    const fired = new Set<string>()
    const event = occurrence({ [mixin]: { reminderBefore: 0 } })

    expect(claimDueReminders([event], start - minute, fired)).toHaveLength(0)
  })

  it('is due an hour before a meeting with an hour of lead', () => {
    const fired = new Set<string>()
    const event = occurrence({ [mixin]: { reminderBefore: 60 * minute } })

    expect(claimDueReminders([event], start - 60 * minute - 1, fired)).toHaveLength(0)
    expect(claimDueReminders([event], start - 60 * minute, fired)).toHaveLength(1)
  })

  it('is due a quarter of an hour before by default', () => {
    const fired = new Set<string>()
    const event = occurrence()

    expect(claimDueReminders([event], start - 15 * minute - 1, fired)).toHaveLength(0)
    expect(claimDueReminders([event], start - 15 * minute, fired)).toHaveLength(1)
  })

  it('names an occurrence by its series, not by the random id of the copy', () => {
    expect(reminderKeyOf(occurrence())).toBe(reminderKeyOf(occurrence({ eventId: 'random-2' })))
  })

  it('shows one notification for two ticks over the same occurrence', () => {
    const fired = new Set<string>()
    const now = start - 10 * minute

    expect(claimDueReminders([occurrence({ [mixin]: {} })], now, fired)).toHaveLength(1)
    // The next tick expands the series again and hands back a copy with a different eventId.
    expect(claimDueReminders([occurrence({ [mixin]: {}, eventId: 'random-2' })], now + 30 * 1000, fired)).toHaveLength(
      0
    )
  })
})

describe('dueReminders', () => {
  // A series master, the way the query hands it over: the mixed lead lives on its mixin.
  function master (lead: number): Event {
    const event = {
      ...baseEvent,
      _id: 'ev-master' as Ref<Event>,
      _class: calendar.class.ReccuringEvent,
      space: 'space-1' as Ref<Space>,
      eventId: 'E1',
      date: start,
      dueDate: start + 60 * minute,
      rules: [{ freq: 'WEEKLY', interval: 1 }],
      rdate: [],
      exdate: [],
      [mixin]: { reminderBefore: lead }
    }
    return event
  }

  it('covers the longest lead the form offers', () => {
    // The window is what makes a long lead reachable at all; an hour could only fire an hour early.
    expect(REMINDER_LOOKAHEAD).toBe(24 * 60 * minute)
  })

  it('fires a two-hour lead on the tick that reaches it', () => {
    // Three hours ahead the lead has not run out yet.
    expect(dueReminders([master(2 * 60 * minute)], start - 3 * 60 * minute, new Set())).toHaveLength(0)
    // Two hours ahead it is due, and the occurrence is beyond the old one-hour expansion window.
    expect(dueReminders([master(2 * 60 * minute)], start - 2 * 60 * minute, new Set())).toHaveLength(1)
  })

  it('fires a missed two-hour lead while the meeting has not started', () => {
    expect(dueReminders([master(2 * 60 * minute)], start - 60 * minute, new Set())).toHaveLength(1)
  })

  it('says nothing for a meeting with its reminders off', () => {
    expect(dueReminders([master(0)], start - minute, new Set())).toHaveLength(0)
  })

  it('inherits disabled reminders for a moved occurrence without settings', () => {
    const moved = occurrence({
      originalStartTime: start,
      date: start + minute,
      dueDate: start + 61 * minute,
      [mixin]: { reminderBefore: 15 * minute }
    })
    expect(dueReminders([master(0), moved], start, new Set())).toHaveLength(0)
  })

  it('inherits personal reminders and respects an exception with reminders disabled', () => {
    const series = { ...master(15 * minute), reminders: [60 * minute] }
    const moved = occurrence({ originalStartTime: start, date: start + minute, dueDate: start + 61 * minute })
    expect(dueReminders([series, moved], start - 59 * minute, new Set())).toHaveLength(1)
    expect(dueReminders([series, { ...moved, reminders: [] }], start - 59 * minute, new Set())).toHaveLength(0)
  })

  it('shows one notification for two ticks over the same occurrence', () => {
    const fired = new Set<string>()
    const now = start - 60 * minute

    expect(dueReminders([master(60 * minute)], now, fired)).toHaveLength(1)
    expect(dueReminders([master(60 * minute)], now + TICK_MS, fired)).toHaveLength(0)
  })
})

describe('reminderEvents', () => {
  const tuesday = start + 24 * 60 * minute
  const wednesday = start + 2 * 24 * 60 * minute

  function weeklyMaster (): Event {
    const event = {
      ...baseEvent,
      _id: 'ev-master' as Ref<Event>,
      _class: calendar.class.ReccuringEvent,
      space: 'space-1' as Ref<Space>,
      eventId: 'E1',
      date: start,
      dueDate: start + 60 * minute,
      rules: [{ freq: 'WEEKLY', interval: 1, byDay: ['MO', 'WE'] }],
      rdate: [],
      exdate: [],
      [mixin]: { reminderBefore: 15 * minute }
    }
    return event
  }

  // A calendar row that replaces the occurrence it names: cancelled, or moved to another day.
  function instance (extra: Record<string, unknown> = {}): Event {
    const event = {
      ...baseEvent,
      _id: 'ev-instance' as Ref<Event>,
      _class: calendar.class.ReccuringInstance,
      space: 'space-1' as Ref<Space>,
      eventId: 'random-1',
      recurringEventId: 'E1',
      originalStartTime: wednesday,
      date: wednesday,
      dueDate: wednesday + 60 * minute,
      [mixin]: { reminderBefore: 15 * minute },
      ...extra
    }
    return event
  }

  function clientWith (events: Event[]): { client: Client, queries: any[][] } {
    const queries: any[][] = []
    const client = {
      findAll: async (cls: any, query: any) => {
        queries.push([cls, query])
        const instances = events.filter((it) => it._class === calendar.class.ReccuringInstance)
        return cls === love.mixin.MeetingEventLink
          ? events.filter((it) => it._class !== calendar.class.ReccuringInstance)
          : instances
      }
    }
    return { client: client as Client, queries }
  }

  it('asks for the occurrences of the masters it found', async () => {
    const { client, queries } = clientWith([weeklyMaster(), instance({ isCancelled: true })])

    await reminderEvents(client, wednesday - 15 * minute)

    expect(queries[1][1]).toEqual({ recurringEventId: { $in: ['E1'] } })
  })

  it('says nothing for a cancelled occurrence', async () => {
    const { client } = clientWith([weeklyMaster(), instance({ isCancelled: true })])
    const now = wednesday - 15 * minute

    const events = await reminderEvents(client, now)
    expect(dueReminders(events, now, new Set())).toHaveLength(0)
  })

  it('reminds a moved occurrence at its new time only', async () => {
    const moved = instance({ originalStartTime: start, date: tuesday, dueDate: tuesday + 60 * minute })
    const { client } = clientWith([weeklyMaster(), moved])

    const mondayNow = start - 15 * minute
    expect(dueReminders(await reminderEvents(client, mondayNow), mondayNow, new Set())).toHaveLength(0)

    const tuesdayNow = tuesday - 15 * minute
    expect(dueReminders(await reminderEvents(client, tuesdayNow), tuesdayNow, new Set())).toHaveLength(1)
  })
})
