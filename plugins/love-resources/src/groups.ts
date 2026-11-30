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
import type { PersonId, Ref, TxOperations } from '@hcengineering/core'
import love, { type MeetingGroup, type PermanentMeeting } from '@hcengineering/love'
import { makeRank } from '@hcengineering/rank'
import core, { getCurrentAccount, SortingOrder } from '@hcengineering/core'

/**
 * Groups are personal: everybody makes their own, and nobody sees the groups of somebody else.
 * The one thing a group cannot own is the grouping of a meeting of another author - a meeting
 * carries a single `group`, written by the person who created it - so the meetings of other
 * authors that this person grouped are listed in `MeetingGroup.meetings` instead.
 */
function isMine (doc: { createdBy?: PersonId }): boolean {
  const mine = new Set<PersonId>(getCurrentAccount().socialIds.filter((it) => it !== undefined))
  return doc.createdBy !== undefined && mine.has(doc.createdBy)
}

/** The groups of this person: a group somebody else made is not theirs to see or to pick. */
export function myGroups (groups: MeetingGroup[]): MeetingGroup[] {
  return groups.filter(isMine)
}

/**
 * The group this person put the meeting into, if any. The group of the meeting's author is not
 * considered: a meeting invited into somebody else's group is ungrouped here until this person
 * groups it themselves.
 */
export function myGroupOf (meeting: PermanentMeeting, groups: MeetingGroup[]): MeetingGroup | undefined {
  return groups.find((it) => it._id === meeting.group || (it.meetings?.includes(meeting._id) ?? false))
}

/** A section of the groups tab: a group of this person and the meetings it holds. */
export interface MeetingGroupSection {
  /** Absent for the meetings this person has not grouped yet. */
  group?: MeetingGroup
  meetings: PermanentMeeting[]
}

/**
 * The rows of the groups tab: one section per group of this person in the order of the groups, and
 * the meetings left over last, under "Not specified". A group with no meetings is skipped - the tab
 * is a list of meetings, and an empty header would only add noise.
 */
export function meetingGroupSections (
  meetings: PermanentMeeting[],
  groups: MeetingGroup[]
): MeetingGroupSection[] {
  const byName = (a: PermanentMeeting, b: PermanentMeeting): number => (a.name ?? '').localeCompare(b.name ?? '')
  const ordered = [...groups].sort((a, b) => (a.rank ?? '').localeCompare(b.rank ?? ''))
  const sections: MeetingGroupSection[] = []
  const grouped = new Set<Ref<PermanentMeeting>>()
  for (const group of ordered) {
    const own = meetings.filter((it) => it.group === group._id || (group.meetings?.includes(it._id) ?? false))
    if (own.length === 0) continue
    for (const meeting of own) grouped.add(meeting._id)
    sections.push({ group, meetings: own.sort(byName) })
  }
  const rest = meetings.filter((it) => !grouped.has(it._id)).sort(byName)
  // The section of the ungrouped rows stays even when it is empty: it is the target of a drag that
  // takes a meeting out of a group.
  if (rest.length > 0 || meetings.length > 0) sections.push({ meetings: rest })
  return sections
}

/**
 * Moves an item of `ids` from `from` to `to` and returns the new order. Kept pure and separate from
 * the component: the drag-and-drop code only has to say where, and the test can check the result.
 */
export function moveItem<T> (ids: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids
  const next = [...ids]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** Puts the moved meeting into the target group right before `beforeId` (or at the end). */
export function mergeMeetingIntoGroup (
  meetings: Array<{ _id: Ref<PermanentMeeting>, group?: Ref<MeetingGroup> }>,
  moved: Ref<PermanentMeeting>,
  targetGroup: Ref<MeetingGroup> | undefined,
  beforeId?: Ref<PermanentMeeting>
): Array<{ _id: Ref<PermanentMeeting>, group?: Ref<MeetingGroup> }> {
  const movedDoc = meetings.find((it) => it._id === moved)
  if (movedDoc === undefined) return meetings
  const rest = meetings.filter((it) => it._id !== moved)
  const index = beforeId !== undefined ? rest.findIndex((it) => it._id === beforeId) : -1
  const insertAt = index === -1 ? rest.length : index
  const next = [...rest]
  next.splice(insertAt, 0, { ...movedDoc, group: targetGroup })
  return next
}

/**
 * Puts the meeting into `target`, or takes it out of every group when there is none. A meeting is
 * in one group at a time, so it is taken out of the others first.
 */
export async function assignMeetingToGroup (
  client: TxOperations,
  meeting: PermanentMeeting,
  target: MeetingGroup | undefined,
  groups: MeetingGroup[]
): Promise<void> {
  for (const group of groups) {
    if (group._id === target?._id) continue
    const kept = (group.meetings ?? []).filter((it) => it !== meeting._id)
    if (kept.length !== (group.meetings?.length ?? 0)) {
      await client.update(group, { meetings: kept })
    }
  }
  // A meeting of another author may still point at a group of this person: the field was written
  // before a group belonged to one person only. The group is mine, so clearing it is mine to do.
  const stale = meeting.group !== undefined && groups.some((it) => it._id === meeting.group)
  // The `group` field of a meeting is written by its author and read by the calendar, the forms and
  // the meeting's own window, so only the author points it at a group. Everybody else keeps their
  // grouping in the list of their own group, where it belongs to them alone.
  if (isMine(meeting)) {
    if (target === undefined) {
      if (meeting.group !== undefined) await client.update(meeting, { $unset: { group: 1 } })
    } else if (meeting.group !== target._id) {
      await client.update(meeting, { group: target._id })
    }
    return
  }
  if (stale && meeting.group !== target?._id) {
    await client.update(meeting, { $unset: { group: 1 } })
  }
  if (target !== undefined && target.meetings?.includes(meeting._id) !== true) {
    await client.update(target, { meetings: [...(target.meetings ?? []), meeting._id] })
  }
}

/** Creates a group and moves the given meetings into it, out of the groups they were in. */
export async function createMeetingGroup (
  client: TxOperations,
  name: string,
  meetings: PermanentMeeting[],
  groups: MeetingGroup[]
): Promise<Ref<MeetingGroup>> {
  // The new group goes after the last one.
  const last = await client.findOne(love.class.MeetingGroup, {}, { sort: { rank: SortingOrder.Descending } })
  const id = await client.createDoc(love.class.MeetingGroup, core.space.Workspace, {
    name,
    rank: makeRank(last?.rank, undefined)
  })
  // Meetings of other authors are listed by the group itself: one write for the whole set.
  const foreign = meetings.filter((it) => !isMine(it)).map((it) => it._id)
  if (foreign.length > 0) {
    await client.updateDoc(love.class.MeetingGroup, core.space.Workspace, id, { meetings: foreign })
  }
  // Merging moves the meetings out of the groups they were in rather than copying them.
  for (const group of groups) {
    const kept = (group.meetings ?? []).filter((it) => !foreign.includes(it))
    if (kept.length !== (group.meetings?.length ?? 0)) {
      await client.update(group, { meetings: kept })
    }
  }
  for (const meeting of meetings) {
    if (!isMine(meeting)) {
      // The same stale field as in `assignMeetingToGroup`: a meeting of another author pointing at
      // a group of mine was written before groups became personal.
      if (meeting.group !== undefined && groups.some((it) => it._id === meeting.group)) {
        await client.update(meeting, { $unset: { group: 1 } })
      }
      continue
    }
    if (meeting.group !== id) await client.update(meeting, { group: id })
  }
  return id
}

/** Renames a group in place; an empty name is ignored so a stray Enter cannot blank the header. */
export async function renameMeetingGroup (client: TxOperations, group: MeetingGroup, name: string): Promise<void> {
  const trimmed = name.trim()
  if (trimmed === '' || trimmed === group.name) return
  await client.diffUpdate(group, { name: trimmed })
}

/**
 * Removes a group. Its meetings stay and become ungrouped: a group is a way to sort meetings, not
 * something that owns them. The copy of the group on the series is cleared by the server trigger.
 */
export async function deleteMeetingGroup (client: TxOperations, group: MeetingGroup): Promise<void> {
  const meetings = await client.findAll(love.class.PermanentMeeting, { group: group._id })
  for (const meeting of meetings) {
    await client.update(meeting, { $unset: { group: 1 } })
  }
  await client.remove(group)
}
