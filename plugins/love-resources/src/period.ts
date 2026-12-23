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
import { type Event, type ReccuringEvent, type RecurringRule } from '@hcengineering/calendar'
import type { Timestamp } from '@hcengineering/core'
import { meetingOccurrences, type OccurrenceOverride } from '@hcengineering/love'

// The dialog speaks in "every N days/weeks/months", the calendar in recurrence rules. Both
// directions live here, apart from the components, so the conversion is the same everywhere.

const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

export function repeatEveryUnit (msec: number): { unit: 'day' | 'week' | 'month', count: number } {
  if (msec >= 30 * DAY_MS && msec % (30 * DAY_MS) === 0) return { unit: 'month', count: msec / (30 * DAY_MS) }
  if (msec >= 7 * DAY_MS && msec % (7 * DAY_MS) === 0) return { unit: 'week', count: msec / (7 * DAY_MS) }
  // Anything shorter than a day keeps the day as the unit: it is the smallest period the form has.
  return { unit: 'day', count: msec >= DAY_MS && msec % DAY_MS === 0 ? msec / DAY_MS : 1 }
}

/** The period of a rule in milliseconds, something the editor can show as a number and a unit. */
export function ruleToPeriod (rule: RecurringRule | undefined): number {
  if (rule === undefined) return 7 * DAY_MS
  const interval: number = Math.max(1, rule.interval ?? 1)
  switch (rule.freq) {
    case 'DAILY':
      return interval * DAY_MS
    case 'WEEKLY':
      return interval * 7 * DAY_MS
    case 'MONTHLY':
      return interval * 30 * DAY_MS
    case 'YEARLY':
      return interval * 12 * 30 * DAY_MS
    default:
      return 7 * DAY_MS
  }
}

/** The rule that repeats every `period`, anchored on the weekday or the day of month it starts on. */
export function periodRules (date: Timestamp, period: number): RecurringRule[] {
  const WEEK = 7 * DAY_MS
  const MONTH = 30 * DAY_MS
  if (period >= MONTH && period % MONTH === 0) {
    return [{ freq: 'MONTHLY', interval: period / MONTH, byMonthDay: [new Date(date).getDate()] }]
  }
  if (period >= WEEK && period % WEEK === 0) {
    return [{ freq: 'WEEKLY', interval: period / WEEK, byDay: [WEEKDAYS[new Date(date).getDay()]] }]
  }
  return [{ freq: 'DAILY', interval: Math.max(1, Math.round(period / DAY_MS)) }]
}

/**
 * The rule with a new period but the same ending: a card that changes "every week" to "every
 * month" must not drop "until the 1st of December" or "after 10 times".
 */
export function retimedRules (date: Timestamp, period: number, previous?: RecurringRule): RecurringRule[] {
  const [base] = periodRules(date, period)
  return [
    {
      ...base,
      endDate: previous?.endDate,
      count: previous?.count
    }
  ]
}

/**
 * The rule of a series moved to another day. A weekly rule keeps its weekdays and a monthly
 * one its days of month; only the anchor follows. A rule with neither has nothing to move.
 */
export function movedRule (rule: RecurringRule, from: Timestamp, to: Timestamp): RecurringRule | undefined {
  if ((rule.byDay?.length ?? 0) > 0) {
    const oldDay = WEEKDAYS[new Date(from).getDay()]
    const newDay = WEEKDAYS[new Date(to).getDay()]
    return { ...rule, byDay: rule.byDay?.map((it) => (it === oldDay ? newDay : it)) }
  }
  if ((rule.byMonthDay?.length ?? 0) > 0) {
    const oldDate = new Date(from).getDate()
    const newDate = new Date(to).getDate()
    return { ...rule, byMonthDay: rule.byMonthDay?.map((it) => (it === oldDate ? newDate : it)) }
  }
  return undefined
}

// One step of a rule, a bit larger than the average length of its unit: a month has 31 days in a
// window, a year 366.
const RULE_STEP_MS: Record<string, number> = {
  DAILY: DAY_MS,
  WEEKLY: 7 * DAY_MS,
  MONTHLY: 31 * DAY_MS,
  YEARLY: 366 * DAY_MS
}

/** How far the search for the next occurrence grows before it calls the series over. */
const LOOKAHEAD_CAP_MS = 3 * 365 * DAY_MS

/**
 * The next occurrence of a series as the calendar expands it, so `rdate`, `exdate` and a
 * cancelled or moved occurrence of one date count; no series keeps `nextOccurrence`.
 */
export function seriesNextOccurrence (
  master: Event,
  now: Timestamp,
  overrides: OccurrenceOverride[] = []
): Timestamp | undefined {
  const rule = (master as ReccuringEvent).rules?.[0]
  const step = (RULE_STEP_MS[rule?.freq ?? 'DAILY'] ?? DAY_MS) * (rule?.interval ?? 1)
  // A flat window would call a yearly series over for most of the year.
  let horizon = Math.max(90 * DAY_MS, 2 * step)
  while (true) {
    const next = meetingOccurrences(master, now, now + horizon, overrides)[0]
    // Past this a schedule is not "the next meeting" any more.
    if (next !== undefined || horizon >= LOOKAHEAD_CAP_MS) return next
    // Three cancelled months in a row hide the next occurrence behind the first window.
    horizon *= 2
  }
}

export function currentOrNextOccurrence (
  master: Event,
  now: Timestamp,
  overrides: Array<OccurrenceOverride & { dueDate?: Timestamp }> = []
): Timestamp | undefined {
  const duration = Math.max(0, master.dueDate - master.date)
  const longest = Math.max(
    duration,
    ...overrides.map((it) => Math.max(0, (it.dueDate ?? it.date + duration) - it.date))
  )
  const current = meetingOccurrences(master, now - longest, now + 1, overrides).find((date) => {
    const override = overrides.find((it) => it.date === date && it.isCancelled !== true)
    return (override?.dueDate ?? date + duration) > now
  })
  return current ?? seriesNextOccurrence(master, now, overrides)
}

export function meetingHeaderOccurrence (
  master: Event,
  now: Timestamp,
  overrides: OccurrenceOverride[] = []
): Timestamp | undefined {
  const recurring = master as ReccuringEvent
  if ((recurring.rules?.length ?? 0) === 0 && (recurring.rdate?.length ?? 0) === 0) return master.date
  return seriesNextOccurrence(master, now, overrides)
}

export function durationUnit (value: number | undefined): { unit: 'minutes' | 'hours' | 'days', count: number } {
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  const duration = value !== undefined && value % day === day - 1 ? value + 1 : (value ?? 0)
  if (duration <= 0) return { unit: 'minutes', count: 0 }
  if (duration % hour !== 0) return { unit: 'minutes', count: Math.round(duration / minute) }
  if (duration % day !== 0) return { unit: 'hours', count: Math.round(duration / hour) }
  return { unit: 'days', count: Math.round(duration / day) }
}
