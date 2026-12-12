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
// See the License for the specific language governing permissions and
// limitations under the License.
//

import calendar, { type Event, type ReccuringInstance } from '@hcengineering/calendar'
import type { Client, Doc, Ref } from '@hcengineering/core'
import love, { type MeetingEventLink } from '@hcengineering/love'

/** The series an event belongs to: an occurrence names its master, a master is its own series. */
export function seriesKeyOf (event: Event | Doc): string {
  const recurring = (event as ReccuringInstance).recurringEventId
  return recurring ?? ((event as Event).eventId as string) ?? event._id
}

/**
 * The mixin nested inside a document: storage keeps a mixin on the row of the document it
 * extends, so an event fetched by its class carries it and a plain event carries nothing.
 */
function nestedMixin (client: Client, doc: Doc | undefined): MeetingEventLink | undefined {
  return client.getHierarchy().asIf(doc, love.mixin.MeetingEventLink)
}

/** A document fetched by the mixin class: either the mixin itself, or the event that carries it. */
function asMixin (client: Client, doc: MeetingEventLink | undefined): MeetingEventLink | undefined {
  if (doc === undefined) return undefined
  return nestedMixin(client, doc) ?? doc
}

/**
 * The meeting link of an event, `undefined` when it is not one. The calendar returns bare
 * events, so the link is read from the mixin; an occurrence carries none, only its series key.
 */
export async function findMeetingLink (client: Client, event: Event | Doc): Promise<MeetingEventLink | undefined> {
  const hierarchy = client.getHierarchy()
  if (hierarchy.hasMixin(event, love.mixin.MeetingEventLink)) {
    return hierarchy.as<Event, MeetingEventLink>(event as Event, love.mixin.MeetingEventLink)
  }
  const key = seriesKeyOf(event)

  // The first two ask the mixin class, so their answer is the mixin; the last asks the event
  // and only a mixin nested inside it counts - the event itself is not a meeting.
  const byId = asMixin(client, await client.findOne(love.mixin.MeetingEventLink, { _id: key as Ref<MeetingEventLink> }))
  const byEventId = byId ?? asMixin(client, await client.findOne(love.mixin.MeetingEventLink, { eventId: key }))
  // Last resort: the mixin lives on the event row itself, so its own document answers.
  return byEventId ?? nestedMixin(client, await client.findOne(calendar.class.Event, { eventId: key }))
}
