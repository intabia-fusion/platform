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
import { generateRecurringValues, type Event, type ReccuringEvent, type RecurringRule } from '@hcengineering/calendar'
import type { Timestamp } from '@hcengineering/core'
import { meetingOccurrences, type OccurrenceOverride } from '@hcengineering/love'

// The dialog speaks in "every N days/weeks/months", the calendar in recurrence rules. Both
// directions live here, apart from the components, so the conversion is the same everywhere.

const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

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
 * The first occurrence still ahead of `now`. Without a period the start date answers, in the
 * past once it began; `rule` is the recurrence, as milliseconds cannot express a month.
 */
export function nextOccurrence (
  date: Timestamp,
  period: number | undefined,
  now: Timestamp,
  rule?: RecurringRule
): Timestamp | undefined {
  if (date >= now) return date
  if (period === undefined || period <= 0) return undefined
  const recurring = rule ?? periodRules(date, period)[0]
  // Two steps cover the longest gap a rule leaves: a 31st has no February, 61 days between months.
  const step = (RULE_STEP_MS[recurring.freq] ?? DAY_MS) * (recurring.interval ?? 1)
  return generateRecurringValues(recurring, date, now, now + 2 * step)[0]
}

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

export function meetingHeaderOccurrence (
  master: Event,
  now: Timestamp,
  overrides: OccurrenceOverride[] = []
): Timestamp | undefined {
  const recurring = master as ReccuringEvent
  if ((recurring.rules?.length ?? 0) === 0 && (recurring.rdate?.length ?? 0) === 0) return master.date
  return seriesNextOccurrence(master, now, overrides)
}
