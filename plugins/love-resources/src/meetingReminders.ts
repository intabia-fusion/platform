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
import type { Event } from '@hcengineering/calendar'
import type { Client } from '@hcengineering/core'
import { translate } from '@hcengineering/platform'
import { onClient } from '@hcengineering/presentation'
import love from './plugin'
import { joinMeetingBySession, seriesIdOf } from './meetings'
import { dueReminders, reminderEvents, TICK_MS } from './meetingReminderLead'

// The reminder is due when the lead time of a meeting occurrence runs out. Nothing on the server
// delivers it: there is no scheduler for calendar events, so the client that is open does.
const FIRED_KEY = 'love-meeting-reminders'

function readFired (): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(FIRED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function rememberFired (fired: Set<string>): void {
  // The list only has to cover occurrences that may still be in the window, and dates are unique
  // enough to bound it by size rather than by time.
  const keep = Array.from(fired).slice(-200)
  localStorage.setItem(FIRED_KEY, JSON.stringify(keep))
}

async function show (event: Event, minutesLeft: number): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const body = await translate(love.string.MeetingReminderBody, {
    title: event.title,
    minutes: Math.max(1, Math.round(minutesLeft))
  })
  const notification = new Notification(event.title, { body })
  notification.onclick = () => {
    window.focus()
    void joinMeetingBySession(seriesIdOf(event), 'event')
    notification.close()
  }
}

async function tick (client: Client): Promise<void> {
  const now = Date.now()
  const events = await reminderEvents(client, now)
  if (events.length === 0) return

  const fired = readFired()

  for (const occurrence of dueReminders(events, now, fired, client.getHierarchy())) {
    rememberFired(fired)
    await show(occurrence, (occurrence.date - now) / 60000)
  }
}

// One timer for the whole tab: `onClient` runs again after a re-login in the same tab, and a
// second interval would send every reminder twice. The client reference is kept fresh instead.
let timer: ReturnType<typeof setInterval> | undefined
let activeClient: Client | undefined

onClient((client) => {
  activeClient = client
  if (timer !== undefined) return
  // Permission is asked once, on the first meeting reminder the account could get.
  if ('Notification' in window && Notification.permission === 'default') {
    void Notification.requestPermission()
  }
  timer = setInterval(() => {
    const current = activeClient
    if (current === undefined) return
    void tick(current).catch((err) => {
      console.error('[meetingReminders] tick failed', err)
    })
  }, TICK_MS)
})
