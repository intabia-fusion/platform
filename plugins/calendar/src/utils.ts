import { AccountUuid, Data, type PersonId, Ref, Timestamp, generateId } from '@hcengineering/core'
import { Person } from '@hcengineering/contact'
import { zonedTimeToUtc } from 'date-fns-tz'
import calendar, {
  AccessLevel,
  BusySlot,
  Calendar,
  PrimaryCalendar,
  Event,
  ExternalCalendar,
  ReccuringEvent,
  ReccuringInstance,
  RecurringRule,
  RsvpStatus,
  RsvpSummary
} from '.'

export function saveUTC (date: Timestamp): Timestamp {
  const utcdate = new Date(date)
  return Date.UTC(
    utcdate.getFullYear(),
    utcdate.getMonth(),
    utcdate.getDate(),
    utcdate.getHours(),
    utcdate.getMinutes(),
    utcdate.getSeconds(),
    utcdate.getMilliseconds()
  )
}

function getInstance (event: ReccuringEvent, date: Timestamp): ReccuringInstance {
  const diff = event.dueDate - event.date
  return {
    ...event,
    recurringEventId: event.eventId,
    date,
    dueDate: date + diff,
    originalStartTime: date,
    _class: calendar.class.ReccuringInstance,
    eventId: generateEventId(),
    _id: generateId(),
    virtual: true
  }
}

export function generateRecurringValues (
  rule: RecurringRule,
  startDate: Timestamp,
  from: Timestamp,
  to: Timestamp,
  timeZone?: string | number
): Timestamp[] {
  let zone =
    typeof timeZone === 'string' && timeZone !== '' && !/^[+-]?\d+$/.test(timeZone)
      ? timeZone
      : Intl.DateTimeFormat().resolvedOptions().timeZone
  try {
    Intl.DateTimeFormat('en-US', { timeZone: zone })
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  })
  const wallTime = (value: Timestamp): Timestamp => {
    const parts = Object.fromEntries(formatter.formatToParts(value).map(({ type, value }) => [type, value]))
    const milliseconds = new Date(value).getUTCMilliseconds()
    return (
      Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`) +
      milliseconds
    )
  }
  const day = 24 * 60 * 60 * 1000
  const realTime = (value: Timestamp): Timestamp => {
    const time = zonedTimeToUtc(new Date(value).toISOString().slice(0, -1), zone).getTime()
    const earlier = time - day + value - wallTime(time - day)
    return earlier < time && wallTime(earlier) === value ? earlier : time
  }
  const startWallTime = wallTime(startDate)
  const currentDate = new Date(startWallTime)
  const wallRule = { ...rule, endDate: rule.endDate === undefined ? undefined : wallTime(rule.endDate) + day }
  const wallFrom = wallTime(from) - day
  const wallTo = wallTime(to) + day
  const instant = (value: Timestamp): Timestamp => (value === startWallTime ? startDate : realTime(value))
  const valid = (value: Timestamp): boolean => wallTime(instant(value)) === value
  let values: Timestamp[]
  switch (rule.freq) {
    case 'DAILY':
      values = generateDailyValues(wallRule, currentDate, wallFrom, wallTo, valid)
      break
    case 'WEEKLY':
      values = generateWeeklyValues(wallRule, currentDate, wallFrom, wallTo, valid)
      break
    case 'MONTHLY':
      values = generateMonthlyValues(wallRule, currentDate, wallFrom, wallTo, valid)
      break
    case 'YEARLY':
      values = generateYearlyValues(wallRule, currentDate, wallFrom, wallTo, valid)
      break
    default:
      throw new Error('Invalid recurring rule frequency')
  }
  const result: Timestamp[] = []
  for (const value of values) {
    const time = instant(value)
    if (wallTime(time) !== value || time < startDate) continue
    if (rule.endDate !== undefined && time > rule.endDate) continue
    if (time >= from && time <= to) result.push(time)
  }
  return result
}

function generateDailyValues (
  rule: RecurringRule,
  currentDate: Date,
  from: Timestamp,
  to: Timestamp,
  valid: (date: Timestamp) => boolean
): Timestamp[] {
  const values: Timestamp[] = []
  const { count, endDate, interval } = rule
  const { bySetPos } = rule
  let i = 0

  while (true) {
    if (bySetPos == null || bySetPos.includes(getSetPos(currentDate))) {
      const res = currentDate.getTime()
      if (currentDate.getTime() > to) break
      if (endDate != null && currentDate.getTime() > endDate) break
      if (res >= from && res <= to) {
        values.push(res)
      }
      if (count === undefined || valid(res)) i++
    }

    currentDate.setUTCDate(currentDate.getUTCDate() + (interval ?? 1))
    if (count !== undefined && i === count) break
  }
  return values
}

function generateWeeklyValues (
  rule: RecurringRule,
  currentDate: Date,
  from: Timestamp,
  to: Timestamp,
  valid: (date: Timestamp) => boolean
): Timestamp[] {
  const values: Timestamp[] = []
  const { count, endDate, interval } = rule
  let { byDay, bySetPos } = rule
  let i = 0

  byDay ??= [getRecurringWeekday(currentDate)]

  while (true) {
    const next = new Date(currentDate).setUTCDate(currentDate.getUTCDate() + (interval ?? 1) * 7)
    const end = new Date(new Date(currentDate).setUTCDate(currentDate.getUTCDate() + 7))
    let date = currentDate
    while (date < end) {
      if (endDate != null && date.getTime() > endDate) return values
      if (date.getTime() > to) return values
      if ((byDay == null || matchesByDay(date, byDay)) && (bySetPos == null || bySetPos.includes(getSetPos(date)))) {
        const res = date.getTime()
        if (res >= from && res <= to) {
          values.push(res)
        }
        if (count === undefined || valid(res)) i++
      }
      date = new Date(date.setUTCDate(date.getUTCDate() + 1))
      if (count !== undefined && i === count) return values
    }

    currentDate = new Date(next)
  }
}

function matchesByDay (date: Date, byDay: string[]): boolean {
  const weekday = getRecurringWeekday(date)
  const dayOfMonth = Math.floor((date.getUTCDate() - 1) / 7) + 1

  for (const byDayItem of byDay) {
    if (byDayItem === weekday) {
      return true
    }

    const pos = parseInt(byDayItem)
    if (isNaN(pos)) continue

    if (pos > 0 && dayOfMonth === pos) {
      return true
    }

    if (pos < 0 && dayOfMonth === getNegativePosition(date, weekday, pos)) {
      return true
    }
  }

  return false
}

function getNegativePosition (date: Date, weekday: string, pos: number): number | undefined {
  const lastDayOfMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  const occurrences = []
  for (let day = lastDayOfMonth; day >= 1; day--) {
    const tempDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), day))
    if (getRecurringWeekday(tempDate) === weekday) {
      occurrences.push(day)
    }
    if (occurrences.length === Math.abs(pos)) {
      return occurrences.pop()
    }
  }
  throw new Error(`Unable to calculate negative position ${pos}`)
}

function generateMonthlyValues (
  rule: RecurringRule,
  currentDate: Date,
  from: Timestamp,
  to: Timestamp,
  valid: (date: Timestamp) => boolean
): Timestamp[] {
  const values: Timestamp[] = []
  const { count, endDate, interval } = rule
  let { byDay, byMonthDay, bySetPos } = rule
  let i = 0
  const start = currentDate.getTime()

  if (byDay == null && byMonthDay == null) {
    byMonthDay = [currentDate.getUTCDate()]
  }

  while (true) {
    const next = new Date(currentDate).setUTCMonth(currentDate.getUTCMonth() + (interval ?? 1), 1)
    const end = new Date(new Date(currentDate).setUTCMonth(currentDate.getUTCMonth() + 1, 1))
    let date = currentDate
    const candidates: Date[] = []

    // If no specific rules are set except byMonthDay (simple monthly recurrence)
    if (byDay == null && bySetPos == null && byMonthDay != null) {
      for (const day of byMonthDay) {
        const originalDate = new Date(currentDate.getTime())
        const sameDate = new Date(
          Date.UTC(
            currentDate.getUTCFullYear(),
            currentDate.getUTCMonth(),
            day,
            originalDate.getUTCHours(),
            originalDate.getUTCMinutes(),
            originalDate.getUTCSeconds(),
            originalDate.getUTCMilliseconds()
          )
        )
        if (sameDate.getUTCMonth() === currentDate.getUTCMonth()) {
          // Valid day for this month
          candidates.push(sameDate)
        }
      }
    } else {
      while (date < end) {
        if (
          (byDay == null || matchesByDay(date, byDay)) &&
          (byMonthDay == null || byMonthDay.includes(date.getUTCDate()))
        ) {
          candidates.push(new Date(date))
        }
        date = new Date(date.setUTCDate(date.getUTCDate() + 1))
      }
    }

    let filtered: Date[] = candidates
    if (bySetPos != null) {
      filtered = bySetPos
        .map((pos) => {
          if (pos === 0) return null // invalid
          const index = pos > 0 ? pos - 1 : candidates.length + pos
          return candidates[index] ?? null
        })
        .filter((d): d is Date => d != null)
    }

    for (const d of filtered) {
      const res = d.getTime()
      if (res < start) continue
      if (res >= from && res <= to) {
        values.push(res)
      }
      if (count === undefined || valid(res)) i++
      if (count !== undefined && i === count) return values
    }
    if (endDate != null && next > endDate) return values
    if (next >= to) return values
    currentDate = new Date(next)
  }
}

function generateYearlyValues (
  rule: RecurringRule,
  currentDate: Date,
  from: Timestamp,
  to: Timestamp,
  valid: (date: Timestamp) => boolean
): Timestamp[] {
  const values: Timestamp[] = []
  const { count, endDate, interval } = rule
  const { byDay, byMonthDay, byYearDay, byWeekNo, byMonth, bySetPos } = rule
  let i = 0
  const start = currentDate.getTime()

  while (true) {
    const next = new Date(currentDate).setUTCFullYear(currentDate.getUTCFullYear() + (interval ?? 1), 0, 1)
    const end = new Date(new Date(currentDate).setUTCFullYear(currentDate.getUTCFullYear() + 1, 0, 1))
    let date = currentDate
    const candidates: Date[] = []

    // If no specific rules are set, only generate an event for the same month/day each year
    if (
      byDay == null &&
      byMonthDay == null &&
      byYearDay == null &&
      byWeekNo == null &&
      byMonth == null &&
      bySetPos == null
    ) {
      const originalDate = new Date(currentDate.getTime())
      const sameDate = new Date(
        Date.UTC(
          currentDate.getUTCFullYear(),
          originalDate.getUTCMonth(),
          originalDate.getUTCDate(),
          originalDate.getUTCHours(),
          originalDate.getUTCMinutes(),
          originalDate.getUTCSeconds(),
          originalDate.getUTCMilliseconds()
        )
      )
      candidates.push(sameDate)
    } else {
      while (date < end) {
        if (
          (byDay == null || matchesByDay(date, byDay)) &&
          (byMonthDay == null || byMonthDay.includes(date.getUTCDate())) &&
          (byYearDay == null || byYearDay.includes(getYearDay(date))) &&
          (byWeekNo == null || byWeekNo.includes(getWeekNumber(date))) &&
          (byMonth == null || byMonth.includes(date.getUTCMonth()))
        ) {
          candidates.push(new Date(date))
        }
        date = new Date(date.setUTCDate(date.getUTCDate() + 1))
      }
    }

    let filtered: Date[] = candidates
    if (bySetPos != null) {
      filtered = bySetPos
        .map((pos) => {
          if (pos === 0) return null // invalid
          const index = pos > 0 ? pos - 1 : candidates.length + pos
          return candidates[index] ?? null
        })
        .filter((d): d is Date => d != null)
    }

    for (const d of filtered) {
      const res = d.getTime()
      if (res < start) continue
      if (res >= from && res <= to) {
        values.push(res)
      }
      if (count === undefined || valid(res)) i++
      if (count !== undefined && i === count) return values
    }
    if (endDate != null && next > endDate) return values
    if (next >= to) return values
    currentDate = new Date(currentDate.setUTCFullYear(currentDate.getUTCFullYear() + (interval ?? 1)))
  }
}

function getSetPos (date: Date): number {
  const month = date.getUTCMonth()
  const year = date.getUTCFullYear()
  const firstOfMonth = new Date(Date.UTC(year, month, 1))
  const daysOffset = firstOfMonth.getUTCDay()
  const day = date.getUTCDate()

  return Math.ceil((day + daysOffset) / 7)
}

function getRecurringWeekday (date: Date): string {
  const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
  const weekday = weekdays[date.getUTCDay()]

  return weekday
}

function getWeekNumber (date: Date): number {
  const firstDayOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const daysOffset = firstDayOfYear.getUTCDay()
  const diff = (date.getTime() - firstDayOfYear.getTime()) / 86400000

  return Math.floor((diff + daysOffset + 1) / 7)
}

function getYearDay (date: Date): number {
  const startOfYear = new Date(Date.UTC(date.getUTCFullYear(), 0, 0))
  const diff = date.getTime() - startOfYear.getTime()

  return Math.floor(diff / 86400000)
}

/**
 * @public
 */
export function getWeekday (date: Date): string {
  const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
  return weekdays[date.getDay()]
}

function getReccuringEventInstances (
  event: ReccuringEvent,
  instances: ReccuringInstance[],
  from: Timestamp,
  to: Timestamp
): ReccuringInstance[] {
  let res: ReccuringInstance[] = []
  for (const rule of event.rules ?? []) {
    const values = generateRecurringValues(rule, event.date, from, to, event.allDay ? 'UTC' : event.timeZone)
    for (const val of values) {
      const instance = getInstance(event, val)
      res.push(instance)
    }
  }
  for (const date of event.rdate ?? []) {
    if (date < from || date > to) continue
    const instance = getInstance(event, date)
    const exists = res.find((p) => p.date === instance.date)
    if (exists === undefined) res.push(instance)
  }

  const excludes = new Set(event.exdate ?? [])
  res = res.filter((p) => !excludes.has(p.date))
  res = res.filter((i) => {
    const override = instances.find((p) => p.originalStartTime === i.originalStartTime)
    return override === undefined
  })
  return res
}

/**
 * @public
 */
export function getAllEvents (events: Event[], from: Timestamp, to: Timestamp): Event[] {
  const base: Event[] = []
  const recur: ReccuringEvent[] = []
  const instances: ReccuringInstance[] = []
  const recurData: ReccuringInstance[] = []
  const instancesMap = new Map<string, ReccuringInstance[]>()
  const seriesByCalendar = new Map<Ref<Calendar>, Map<string, ReccuringEvent>>()
  for (const event of events) {
    if (event._class === calendar.class.ReccuringEvent) {
      const series = event as ReccuringEvent
      recur.push(series)
      const calendarSeries = seriesByCalendar.get(series.calendar) ?? new Map<string, ReccuringEvent>()
      calendarSeries.set(series.eventId, series)
      seriesByCalendar.set(series.calendar, calendarSeries)
    } else if (event._class === calendar.class.ReccuringInstance) {
      const instance = event as ReccuringInstance
      instances.push(instance)
      const arr = instancesMap.get(instance.recurringEventId) ?? []
      arr.push(instance)
      instancesMap.set(instance.recurringEventId, arr)
    } else {
      if (from >= event.dueDate) continue
      if (event.date >= to) continue

      base.push(event)
    }
  }
  for (const rec of recur) {
    const overrides = (instancesMap.get(rec.eventId) ?? []).filter((instance) => instance.calendar === rec.calendar)
    const recEvents = getReccuringEventInstances(rec, overrides, from, to)
    recurData.push(...recEvents)
  }
  const res = [
    ...base,
    ...recurData,
    ...instances
      .filter((p) => {
        return from <= p.dueDate && p.date <= to && p.isCancelled !== true
      })
      .map((instance) => {
        const series = seriesByCalendar.get(instance.calendar)?.get(instance.recurringEventId)
        return { ...instance, rsvp: series?.rsvp, rsvpSummary: series?.rsvpSummary, rsvpMembers: series?.rsvpMembers }
      })
  ].map((it) => ({ ...it, date: Math.max(from, it.date), dueDate: Math.min(to, it.dueDate) }))
  res.sort((a, b) => a.date - b.date)
  return res
}

/**
 * @public
 */
export function generateEventId (): string {
  const id = generateId()
  return encodeToBase32Hex(id)
}

function encodeToBase32Hex (input: string): string {
  const encoder = new TextEncoder()
  const bytes = encoder.encode(input)
  const base32HexDigits = '0123456789abcdefghijklmnopqrstuv'
  let result = ''

  for (let i = 0; i < bytes.length; i += 5) {
    const octets = [
      (bytes[i] ?? 0) >> 3,
      ((bytes[i] & 0x07) << 2) | (bytes[i + 1] >> 6),
      (bytes[i + 1] >> 1) & 0x1f,
      ((bytes[i + 1] & 0x01) << 4) | (bytes[i + 2] >> 4),
      ((bytes[i + 2] & 0x0f) << 1) | (bytes[i + 3] >> 7),
      (bytes[i + 3] >> 2) & 0x1f,
      ((bytes[i + 3] & 0x03) << 3) | (bytes[i + 4] >> 5),
      bytes[i + 4] & 0x1f
    ]

    for (let j = 0; j < 8; j++) {
      result += base32HexDigits.charAt(octets[j])
    }
  }

  return result
}

export function getPrimaryCalendar (
  calendars: Calendar[],
  preference: PrimaryCalendar | undefined,
  acc: AccountUuid
): Ref<Calendar> {
  if (preference?.attachedTo !== undefined) {
    const pref = calendars.find((p) => p._id === preference.attachedTo)
    if (pref !== undefined) return pref._id
  }
  for (const _calendar of calendars) {
    if (
      _calendar._class === calendar.class.ExternalCalendar &&
      !_calendar.hidden &&
      (_calendar as ExternalCalendar).default
    ) {
      return _calendar._id
    }
  }
  return `${acc}_calendar` as Ref<Calendar>
}

/**
 * @public
 *
 * Slot fields mirroring an event. Shared by the server trigger and the migration: both must write
 * the very same shape, or `getDiffUpdate` (which skips `undefined`) freezes the difference forever.
 *
 * `overrides` are the occurrence starts a series gave away to persisted instances - the slot has no
 * notion of an instance, so a master must exclude them the same way `getAllEvents` does.
 */
export function busySlotData (event: Event, person: Ref<Person>, overrides: Timestamp[] = []): Data<BusySlot> {
  const rec = event as ReccuringEvent
  // An override replaces exactly one occurrence, but it inherits `rules` from the master it was
  // cut out of - keeping them would block the whole series at the overridden time.
  const single = (event as ReccuringInstance).recurringEventId !== undefined
  return {
    person,
    eventId: event.eventId,
    date: event.date,
    dueDate: event.dueDate,
    allDay: event.allDay,
    // Empty rather than undefined: getDiffUpdate skips undefined, so turning a public event
    // private would otherwise leave its title on the slot forever.
    title: event.visibility === 'public' ? event.title : '',
    timeZone: event.timeZone,
    // Left unset, not emptied: the client splits slots into plain and recurring by
    // `rules: { $exists: ... }`, and an override is a single occurrence like any plain one.
    rules: single ? undefined : rec.rules,
    exdate: single
      ? undefined
      : rec.rules !== undefined
        ? Array.from(new Set([...(rec.exdate ?? []), ...overrides]))
        : rec.exdate,
    rdate: single ? undefined : rec.rdate
  }
}

/**
 * @public
 *
 * Expands busy slots into plain intervals within the window, merging overlaps
 * per person. Recurring slots are expanded from their rules.
 */
export function getBusyIntervals (
  slots: BusySlot[],
  from: Timestamp,
  to: Timestamp
): Map<Ref<Person>, { date: Timestamp, dueDate: Timestamp }[]> {
  const res = new Map<Ref<Person>, { date: Timestamp, dueDate: Timestamp }[]>()
  for (const slot of slots) {
    const intervals = res.get(slot.person) ?? []
    for (const value of getSlotOccurrences(slot, from, to)) {
      intervals.push({ date: Math.max(from, value), dueDate: Math.min(to, value + slot.dueDate - slot.date) })
    }
    res.set(slot.person, intervals)
  }
  for (const [person, intervals] of res) {
    // A recurring slot may have no occurrence inside the window at all - such a person is free.
    if (intervals.length === 0) res.delete(person)
    else res.set(person, mergeIntervals(intervals))
  }
  return res
}

function getSlotOccurrences (slot: BusySlot, from: Timestamp, to: Timestamp): Timestamp[] {
  const duration = slot.dueDate - slot.date
  if ((slot.rules ?? []).length === 0 && (slot.rdate ?? []).length === 0) {
    return slot.date < to && slot.dueDate > from ? [slot.date] : []
  }
  const values = new Set<Timestamp>()
  // A slot starting before `from` may still be running inside the window.
  const start = from - duration
  for (const rule of slot.rules ?? []) {
    for (const value of generateRecurringValues(rule, slot.date, start, to, slot.allDay ? 'UTC' : slot.timeZone)) {
      values.add(value)
    }
  }
  for (const date of slot.rdate ?? []) {
    if (date >= start && date <= to) values.add(date)
  }
  for (const date of slot.exdate ?? []) {
    values.delete(date)
  }
  return Array.from(values).filter((it) => it + duration > from)
}

function mergeIntervals (
  intervals: { date: Timestamp, dueDate: Timestamp }[]
): { date: Timestamp, dueDate: Timestamp }[] {
  intervals.sort((a, b) => a.date - b.date)
  const res: { date: Timestamp, dueDate: Timestamp }[] = []
  for (const interval of intervals) {
    const last = res[res.length - 1]
    if (last !== undefined && interval.date <= last.dueDate) {
      last.dueDate = Math.max(last.dueDate, interval.dueDate)
    } else {
      res.push({ ...interval })
    }
  }
  return res
}

/**
 * @public
 *
 * Tallies answers from every copy of an event. Only the server sees them all: a copy lives in its
 * owner's space, so one answer per participant is what the master gets told about.
 */
export function collectRsvp (copies: Array<Pick<Event, 'access' | 'rsvp' | 'user'>>): RsvpSummary {
  return tallyRsvp(rsvpByUser(copies).values())
}

function rsvpByUser (copies: Array<Pick<Event, 'access' | 'rsvp' | 'user'>>): Map<PersonId, RsvpStatus> {
  // Keyed by `user`, the one field a copy owns - `participants` is the master's list, the same
  // in every copy, so keying on it collapsed all the answers into one.
  const answers = new Map<PersonId, RsvpStatus>()
  for (const copy of copies) {
    // The master carries no answer of its own; counting it would invent one.
    if (copy.access === AccessLevel.Owner) continue
    const who = copy.user
    if (who === undefined || copy.rsvp === undefined) continue
    answers.set(who, copy.rsvp)
  }

  return answers
}

/** @public */
export function tallyRsvp (statuses: Iterable<RsvpStatus>): RsvpSummary {
  const summary: RsvpSummary = { accepted: 0, declined: 0, tentative: 0 }
  for (const status of statuses) {
    if (status === 'accepted') summary.accepted++
    else if (status === 'declined') summary.declined++
    else summary.tentative++
  }
  return summary
}

/** How many of the invited have not answered yet - silence is not a refusal. */
export function rsvpPending (participants: number, summary: RsvpSummary | undefined): number {
  if (summary === undefined) return participants
  return Math.max(0, participants - summary.accepted - summary.declined - summary.tentative)
}

/**
 * @public
 *
 * The answers behind `collectRsvp`. `user` is a social id
 * only the server resolves. Sorted, so equal passes compare equal and nothing is rewritten.
 */
export function collectRsvpAnswers (
  copies: Array<Pick<Event, 'access' | 'rsvp' | 'user'>>
): Array<{ user: PersonId, status: RsvpStatus }> {
  return [...rsvpByUser(copies).entries()]
    .map(([user, status]) => ({ user, status }))
    .sort((left, right) => (left.user < right.user ? -1 : left.user > right.user ? 1 : 0))
}
