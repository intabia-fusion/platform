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

import calendar, { type Event, type ReccuringInstance } from '@hcengineering/calendar'
import { type Class, type Client, type Doc, type DocumentQuery, type Ref } from '@hcengineering/core'
import { showPopup, type AnyComponent, type AnySvelteComponent } from '@hcengineering/ui'
import view, { type ObjectEditor } from '@hcengineering/view'
import { openDoc } from '@hcengineering/view-resources'

/** The card an event is opened with: the document to open, and the editor the mixin contributed. */
export interface EventCard {
  object: Doc
  /** Absent when a plugin resolver named the document: the owner of the document knows its panel. */
  editor?: AnyComponent | AnySvelteComponent
}

/**
 * A plugin's answer with a window of its own: a meeting card is the meeting's window, not the
 * panel of a document, so the plugin names both the event and the component that draws it.
 */
export interface EventCardWithEditor {
  object: Doc
  editor: AnyComponent | AnySvelteComponent
}

/**
 * A plugin's answer to "which document should this event open as": some events only project a
 * document that lives elsewhere. Resolvers run before the mixin lookup, first answer wins.
 */
export type EventCardResolver = (client: Client, event: Doc) => Promise<Doc | EventCardWithEditor | undefined>

const resolvers: EventCardResolver[] = []

/**
 * Opens the card: the window a plugin names, the panel of a mapped document, or the calendar's
 * quick-edit popup when nothing else claims it.
 */
export async function openEventCard (client: Client, event: Doc, calendarEditor: AnyComponent): Promise<void> {
  const card = await eventCard(client, event, calendarEditor)
  if (card === undefined) {
    showPopup(calendarEditor, { object: event }, 'center')
    return
  }
  if (card.editor !== undefined) {
    showPopup(card.editor, { object: card.object }, 'center')
    return
  }
  await openDoc(client.getHierarchy(), card.object)
}

export function registerEventCardResolver (resolver: EventCardResolver): void {
  resolvers.push(resolver)
}

/**
 * The card an event opens with, or `undefined` for the quick edit. A meeting opens as its
 * own document, found through the mixin of its master, never as the occurrence.
 */
export async function eventCard (
  client: Client,
  event: Doc,
  calendarEditor: AnyComponent
): Promise<EventCard | undefined> {
  for (const resolve of resolvers) {
    const answer = await resolve(client, event)
    if (answer === undefined) continue
    // A window of the plugin's own: it knows the event and the component that edits it.
    const editor = (answer as EventCardWithEditor).editor
    if (editor !== undefined) return { object: (answer as EventCardWithEditor).object, editor }
    return { object: answer as Doc }
  }
  const hierarchy = client.getHierarchy()
  const editorOf = (mixin: Ref<Class<Doc>>): AnyComponent | undefined =>
    hierarchy.classHierarchyMixin<Doc, ObjectEditor>(mixin, view.mixin.ObjectEditor)?.editor

  const classEditor = editorOf(event._class)
  const classCard = classEditor === undefined ? undefined : { object: event, editor: classEditor }

  const candidates = hierarchy.getAllPossibleMixins(event._class).filter((mixin) => {
    const editor = editorOf(mixin)
    return editor !== undefined && editor !== calendarEditor
  })
  if (candidates.length === 0) return classCard

  // An occurrence is a `ReccuringInstance`: the mixin hangs off the master, and the master is the
  // document the card has to show.
  const seriesId = (event as ReccuringInstance).recurringEventId as Ref<Doc> | undefined
  const ids = seriesId === undefined ? [event._id] : [event._id, seriesId]

  let ownerId: Ref<Doc> | undefined
  let owner = candidates.find((it) => hierarchy.hasMixin(event, it))
  if (owner !== undefined) ownerId = event._id
  if (ownerId === undefined) {
    for (const mixin of candidates) {
      const query: DocumentQuery<Doc> = { _id: { $in: ids } }
      const found = await client.findOne(mixin, query)
      if (found !== undefined) {
        owner = mixin
        ownerId = found._id
        break
      }
    }
  }
  if (owner === undefined || ownerId === undefined) {
    return classCard
  }
  const editor = editorOf(owner)
  if (ownerId === event._id) return { object: event, editor }

  // The mixin names only the document it extends; the document is read from the event class.
  const masterQuery: DocumentQuery<Event> = { _id: ownerId as Ref<Event> }
  const master = await client.findOne(calendar.class.Event, masterQuery)
  return { object: master ?? event, editor }
}
