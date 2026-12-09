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
import type { RecurringRule } from '@hcengineering/calendar'
import type { Timestamp } from '@hcengineering/core'
import type { OccurrenceOverride } from '@hcengineering/love'
import {
  meetingHeaderOccurrence,
  nextOccurrence,
  periodRules,
  retimedRules,
  ruleToPeriod,
  seriesNextOccurrence
} from '../period'

const DAY = 24 * 60 * 60 * 1000
const WEEK = 7 * DAY
const MONTH = 30 * DAY

// Friday, the 6th of November 2026, 10:00 local time: the weekday and the day of month matter for
// the rules built from a period.
const start = new Date(2026, 10, 6, 10, 0, 0, 0).getTime() as Timestamp

describe('periodRules', () => {
  it('keeps a week as a weekly rule on the weekday of the meeting', () => {
    expect(periodRules(start, WEEK)).toEqual([{ freq: 'WEEKLY', interval: 1, byDay: ['FR'] }])
  })

  it('keeps two weeks as a fortnightly rule', () => {
    expect(periodRules(start, 2 * WEEK)).toEqual([{ freq: 'WEEKLY', interval: 2, byDay: ['FR'] }])
  })

  it('keeps a month as a monthly rule on the day of month of the meeting', () => {
    expect(periodRules(start, MONTH)).toEqual([{ freq: 'MONTHLY', interval: 1, byMonthDay: [6] }])
  })

  it('falls back to days for a period that is neither weeks nor months', () => {
    expect(periodRules(start, 3 * DAY)).toEqual([{ freq: 'DAILY', interval: 3 }])
  })
})

describe('ruleToPeriod', () => {
  it('is the inverse of periodRules for the periods the editor offers', () => {
    for (const period of [DAY, 3 * DAY, WEEK, 2 * WEEK, MONTH, 3 * MONTH]) {
      expect(ruleToPeriod(periodRules(start, period)[0])).toBe(period)
    }
  })

  it('shows a year as months, not as 52 weeks', () => {
    const yearly: RecurringRule = { freq: 'YEARLY', interval: 1 }
    expect(ruleToPeriod(yearly)).toBe(12 * MONTH)
    expect(periodRules(start, ruleToPeriod(yearly))[0].freq).toBe('MONTHLY')
  })

  it('defaults to a week when the meeting has no rule yet', () => {
    expect(ruleToPeriod(undefined)).toBe(WEEK)
  })
})

describe('retimedRules', () => {
  it('replaces the period and keeps the end date', () => {
    const previous: RecurringRule = { freq: 'WEEKLY', interval: 1, byDay: ['FR'], endDate: start + 30 * DAY }
    const [rule] = retimedRules(start, 2 * WEEK, previous)

    expect(rule.freq).toBe('WEEKLY')
    expect(rule.interval).toBe(2)
    expect(rule.endDate).toBe(previous.endDate)
  })

  it('keeps the number of occurrences', () => {
    const previous: RecurringRule = { freq: 'WEEKLY', interval: 1, byDay: ['FR'], count: 10 }
    const [rule] = retimedRules(start, MONTH, previous)

    expect(rule.freq).toBe('MONTHLY')
    expect(rule.count).toBe(10)
    expect(rule.endDate).toBeUndefined()
  })

  it('builds a plain rule when there was none', () => {
    expect(retimedRules(start, WEEK)).toEqual([{ freq: 'WEEKLY', interval: 1, byDay: ['FR'] }])
  })
})

describe('nextOccurrence', () => {
  const base = new Date(2026, 10, 10, 9, 0, 0, 0).getTime() as Timestamp
  const HOUR = 60 * 60 * 1000

  it('keeps a start that is still ahead', () => {
    expect(nextOccurrence(base, WEEK, base - HOUR)).toBe(base)
  })

  it('counts whole periods forward from the start', () => {
    expect(nextOccurrence(base, WEEK, base + HOUR)).toBe(base + WEEK)
    expect(nextOccurrence(base, WEEK, base + WEEK + HOUR)).toBe(base + 2 * WEEK)
  })

  it('has no next occurrence for a one-off in the past', () => {
    expect(nextOccurrence(base, undefined, base + HOUR)).toBeUndefined()
  })

  it('ignores a period that is not positive', () => {
    expect(nextOccurrence(base, 0, base + HOUR)).toBeUndefined()
  })

  it('takes the 31st of the month from the rule instead of 30 days later', () => {
    const jan31 = new Date(2026, 0, 31, 10, 0, 0, 0).getTime() as Timestamp
    const mar1 = new Date(2026, 2, 1, 12, 0, 0, 0).getTime() as Timestamp
    const rule: RecurringRule = { freq: 'MONTHLY', interval: 1, byMonthDay: [31] }

    expect(nextOccurrence(jan31, MONTH, mar1, rule)).toBe(new Date(2026, 2, 31, 10, 0, 0, 0).getTime())
  })

  it('keeps the 31st later in March', () => {
    const jan31 = new Date(2026, 0, 31, 10, 0, 0, 0).getTime() as Timestamp
    const mar15 = new Date(2026, 2, 15, 12, 0, 0, 0).getTime() as Timestamp
    const rule: RecurringRule = { freq: 'MONTHLY', interval: 1, byMonthDay: [31] }

    expect(nextOccurrence(jan31, MONTH, mar15, rule)).toBe(new Date(2026, 2, 31, 10, 0, 0, 0).getTime())
  })

  it('builds a weekly rule from the period and gives the next Monday', () => {
    // Monday the 9th of November 2026, asked for on the Wednesday after it.
    const monday = new Date(2026, 10, 9, 10, 0, 0, 0).getTime() as Timestamp
    const wednesday = new Date(2026, 10, 11, 12, 0, 0, 0).getTime() as Timestamp

    expect(nextOccurrence(monday, WEEK, wednesday)).toBe(new Date(2026, 10, 16, 10, 0, 0, 0).getTime())
  })

  it('builds a daily rule from the period and gives the next day', () => {
    expect(nextOccurrence(base, DAY, base + HOUR)).toBe(base + DAY)
  })

  it('has no next occurrence when the rule ends before the window', () => {
    const rule: RecurringRule = { freq: 'WEEKLY', interval: 1, byDay: ['TU'], endDate: base + DAY }

    expect(nextOccurrence(base, WEEK, base + 2 * WEEK, rule)).toBeUndefined()
  })
})

describe('seriesNextOccurrence', () => {
  const HOUR_MS = 60 * 60 * 1000
  // Monday the 9th of November 2026 and the Wednesday of the same week.
  const monday = new Date(2026, 10, 9, 9, 0, 0, 0).getTime() as Timestamp
  const wednesday = new Date(2026, 10, 11, 9, 0, 0, 0).getTime() as Timestamp
  const tuesday = new Date(2026, 10, 10, 9, 0, 0, 0).getTime() as Timestamp

  function series (opts: Record<string, unknown> = {}): any {
    return {
      _id: 'event:1',
      _class: 'calendar:class:ReccuringEvent',
      space: 'space:1',
      eventId: 'E1',
      date: monday,
      dueDate: monday + HOUR_MS,
      rules: [{ freq: 'WEEKLY', interval: 1, byDay: ['MO', 'WE'] }],
      rdate: [],
      exdate: [],
      ...opts
    }
  }

  it('keeps the actual date of a one-off after it starts', () => {
    expect(meetingHeaderOccurrence(series({ rules: [] }), monday + HOUR_MS)).toBe(monday)
  })

  it('uses the next non-cancelled occurrence for the header', () => {
    const cancelled: OccurrenceOverride[] = [{ originalStartTime: wednesday, date: wednesday, isCancelled: true }]
    expect(meetingHeaderOccurrence(series(), monday + HOUR_MS, cancelled)).toBe(monday + WEEK)
  })

  it('answers with the next weekday of the rule', () => {
    expect(seriesNextOccurrence(series(), monday - DAY)).toBe(monday)
  })

  it('skips a cancelled occurrence', () => {
    // Baseline: the Wednesday of the week is the one after Monday.
    expect(seriesNextOccurrence(series(), monday + HOUR_MS)).toBe(wednesday)
    // Wednesday cancelled: the next answer is the Monday a week later.
    const noWednesday: OccurrenceOverride[] = [{ originalStartTime: wednesday, date: wednesday, isCancelled: true }]
    expect(seriesNextOccurrence(series(), monday + HOUR_MS, noWednesday)).toBe(monday + WEEK)
    // Asked before Monday, the cancelled Wednesday is gone and Monday answers.
    expect(seriesNextOccurrence(series(), monday - DAY, noWednesday)).toBe(monday)
  })

  it('skips an excluded date', () => {
    expect(seriesNextOccurrence(series({ exdate: [monday] }), monday - DAY)).toBe(wednesday)
  })

  it('reports a moved occurrence at its new date', () => {
    const overrides: OccurrenceOverride[] = [{ originalStartTime: monday, date: tuesday }]

    expect(seriesNextOccurrence(series(), monday - DAY, overrides)).toBe(tuesday)
  })

  it('includes an extra date', () => {
    const onlyMonday = { rules: [{ freq: 'WEEKLY', interval: 1, byDay: ['MO'] }], rdate: [wednesday] }

    expect(seriesNextOccurrence(series(onlyMonday), monday + HOUR_MS)).toBe(wednesday)
  })

  it('has no next occurrence when the rule ended', () => {
    const ended = { rules: [{ freq: 'WEEKLY', interval: 1, byDay: ['MO'], endDate: monday }] }

    expect(seriesNextOccurrence(series(ended), monday + 2 * DAY)).toBeUndefined()
  })

  it('keeps a monthly 31st on the 31st', () => {
    const jan31 = new Date(2026, 0, 31, 10, 0, 0, 0).getTime() as Timestamp
    const mar1 = new Date(2026, 2, 1, 12, 0, 0, 0).getTime() as Timestamp
    const monthly = series({
      date: jan31,
      dueDate: jan31 + HOUR_MS,
      rules: [{ freq: 'MONTHLY', interval: 1, byMonthDay: [31] }]
    })

    expect(seriesNextOccurrence(monthly, mar1)).toBe(new Date(2026, 2, 31, 10, 0, 0, 0).getTime())
  })

  it('looks past three cancelled monthly occurrences', () => {
    const tenth = new Date(2026, 0, 10, 10, 0, 0, 0).getTime() as Timestamp
    const feb1 = new Date(2026, 1, 1, 12, 0, 0, 0).getTime() as Timestamp
    const monthly = series({
      date: tenth,
      dueDate: tenth + HOUR_MS,
      rules: [{ freq: 'MONTHLY', interval: 1, byMonthDay: [10] }]
    })
    const cancelled = [1, 2, 3].map((month) => {
      const at = new Date(2026, month, 10, 10, 0, 0, 0).getTime()
      return { originalStartTime: at, date: at, isCancelled: true }
    })

    expect(seriesNextOccurrence(monthly, feb1, cancelled)).toBe(new Date(2026, 4, 10, 10, 0, 0, 0).getTime())
  })

  it('looks past the first window for an extra date far out', () => {
    const onlyExtra = { date: monday, dueDate: monday + HOUR_MS, rules: [], rdate: [monday + 400 * DAY] }

    expect(seriesNextOccurrence(series(onlyExtra), monday + HOUR_MS)).toBe(monday + 400 * DAY)
  })

  it('gives up on a series that ended before the cap', () => {
    const ended = { rules: [{ freq: 'MONTHLY', interval: 1, byMonthDay: [10], endDate: monday - DAY }] }

    expect(seriesNextOccurrence(series(ended), monday + 40 * DAY)).toBeUndefined()
  })
})
