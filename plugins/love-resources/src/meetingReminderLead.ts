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

import calendar, { getAllEvents, type Event } from '@hcengineering/calendar'
import type { Client, Hierarchy, Timestamp } from '@hcengineering/core'
import love, { type MeetingEventLink } from '@hcengineering/love'
import { seriesKeyOf } from './meetingLink'
import { REMINDER_PRESETS } from './reminderOptions'

/** Lead time of the meeting reminder unless the meeting says otherwise: a quarter of an hour. */
export const DEFAULT_MEETING_REMINDER = 15 * 60 * 1000

/** A tick looks back this far for an occurrence that started since the last one. */
export const TICK_MS = 30 * 1000

// The window an occurrence is expanded over: the longest lead the form offers, so a reminder with
// a day of lead is reachable at the tick it is due.
export const REMINDER_LOOKAHEAD = Math.max(...REMINDER_PRESETS)

export function leadOf (event: Event, hierarchy: Hierarchy): number {
  const mixin = hierarchy.asIf<Event, MeetingEventLink>(event, love.mixin.MeetingEventLink)
  return mixin?.reminderBefore ?? DEFAULT_MEETING_REMINDER
}

// A virtual occurrence is rebuilt with a fresh random eventId on every expansion, so the
// series and the date are what identify it across ticks.
export function reminderKeyOf (event: Event): string {
  return `${seriesKeyOf(event)}:${event.date}`
}

export function claimDueReminders (
  occurrences: Event[],
  now: Timestamp,
  fired: Set<string>,
  hierarchy: Hierarchy,
  masters = new Map<string, Event>()
): Event[] {
  const due: Event[] = []
  for (const occurrence of occurrences) {
    const master = masters.get(`${occurrence.space}:${seriesKeyOf(occurrence)}`)
    const reminders = occurrence.reminders ?? master?.reminders ?? [leadOf(master ?? occurrence, hierarchy)]
    for (const lead of new Set(reminders)) {
      if (lead <= 0 || occurrence.date - lead > now || occurrence.date <= now) continue
      const key = `${occurrence.space}:${reminderKeyOf(occurrence)}:${lead}`
      if (fired.has(key)) continue
      fired.add(key)
      due.push(occurrence)
    }
  }
  return due
}

/**
 * What a tick expands: the masters of meetings and the calendar's rows for their
 * occurrences; a cancelled or moved one lives only in its `ReccuringInstance`.
 */
export async function reminderEvents (client: Client, now: Timestamp): Promise<Event[]> {
  // No `$or` here: the storage adapter does not translate it and the query fails with
  // `operator does not exist: text = text[]`. A single `date` bound is enough for a small set.
  const masters = await client.findAll(love.mixin.MeetingEventLink, {
    date: { $lte: now + REMINDER_LOOKAHEAD }
  })
  if (masters.length === 0) return []
  const instances = await client.findAll(calendar.class.ReccuringInstance, {
    recurringEventId: { $in: masters.map((it) => it.eventId) }
  })
  return [...masters, ...instances]
}

/** Reminders of the given events that are due at `now`, each occurrence claimed at most once. */
export function dueReminders (events: Event[], now: Timestamp, fired: Set<string>, hierarchy: Hierarchy): Event[] {
  const occurrences = getAllEvents(events, now - TICK_MS, now + REMINDER_LOOKAHEAD)
  const masters = new Map(
    events
      .filter((event) => event._class === calendar.class.ReccuringEvent)
      .map((event) => [`${event.space}:${event.eventId}`, event])
  )
  return claimDueReminders(occurrences, now, fired, hierarchy, masters)
}
