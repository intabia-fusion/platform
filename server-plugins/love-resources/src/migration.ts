//
// Copyright © 2024 Hardcore Engineering Inc.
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

import contact, {
  type SocialIdentity,
  type SocialIdentityRef,
  type Person,
  type Employee
} from '@hcengineering/contact'
import {
  type AttachedDoc,
  generateId,
  makeCollabId,
  makeCollabYdocId,
  type Blob,
  type MarkupBlobRef,
  TxOperations,
  type Ref,
  type Space,
  type Timestamp,
  type Domain,
  type PersonId,
  type AccountUuid
} from '@hcengineering/core'
import drive from '@hcengineering/drive'
import activity, { type DocUpdateMessage } from '@hcengineering/activity'
import type { Event, RecurringRule } from '@hcengineering/calendar'
import {
  MeetingStatus,
  type RoomLanguage,
  RoomType,
  type TranscriptionState,
  createDefaultRooms,
  descriptionMarkup,
  defaultMeetingAccess,
  isOffice,
  loveId,
  type Floor,
  type Room,
  type MeetingEventLink,
  type MeetingMinutes,
  type PermanentMeeting,
  type RecordingState
} from '@hcengineering/love'
import {
  createDefaultSpace,
  migrateSpace,
  tryMigrate,
  tryUpgrade,
  type MigrateOperation,
  type MigrationClient,
  type MigrationUpgradeClient
} from '@hcengineering/model'
import calendar, { AccessLevel } from '@hcengineering/calendar'
import { DOMAIN_EVENT } from '@hcengineering/calendar/model'
import core, { DOMAIN_SPACE } from '@hcengineering/core'
import { DOMAIN_LOVE, DOMAIN_LOVE_PENDING, DOMAIN_MEETING_MINUTES } from '@hcengineering/love/model'
import love from '@hcengineering/love'

const DOMAIN_ACTIVITY = 'activity' as Domain
const DOMAIN_ATTACHMENT = 'attachment' as Domain
const DOMAIN_CHANNEL = 'channel' as Domain
const DOMAIN_CONTACT = 'contact' as Domain

// Old MeetingMinutes interface before migration to Space (extends AttachedDoc which extends Doc)
interface OldMeetingMinutes extends AttachedDoc {
  // Old MeetingMinutes fields (from plugins/love/src/types.ts before Space migration)
  title: string
  description: MarkupBlobRef | null
  status: MeetingStatus
  transcriptionState: TranscriptionState
  recordingState: RecordingState
  meetingEnd?: Timestamp
  meetingScheduledDate?: Timestamp
  transcription?: number
  messages?: number
  attachments?: number
  recordings?: number
  language: RoomLanguage
  startWithRecording?: boolean
  startWithTranscription?: boolean
}

function isMissingTableError (err: unknown): boolean {
  if (err instanceof Error) {
    const code = 'code' in err ? (err as Error & { code: string }).code : undefined
    return code === '42P01' || err.message.includes('does not exist')
  }
  return false
}

async function createDefaultFloor (tx: TxOperations): Promise<void> {
  const current = await tx.findOne(love.class.Floor, {
    _id: love.ids.MainFloor
  })
  if (current === undefined) {
    await tx.createDoc(
      love.class.Floor,
      core.space.Workspace,
      {
        name: 'Main'
      },
      love.ids.MainFloor
    )
  }
}

async function createRooms (client: MigrationUpgradeClient, language?: string): Promise<void> {
  const tx = new TxOperations(client, core.account.System)
  const ops = tx.apply()
  const rooms = await client.findAll(love.class.Room, {})
  for (const room of rooms) {
    await ops.remove(room)
  }
  const employees = await client.findAll(contact.mixin.Employee, { active: true })

  const data = await createDefaultRooms(
    employees.map((p) => p._id),
    true,
    false,
    false,
    language
  )
  for (const room of data) {
    const _class = isOffice(room) ? love.class.Office : love.class.Room
    await ops.createDoc(_class, core.space.Workspace, room, room._id)
  }
  await ops.commit()
}

async function createReception (client: MigrationUpgradeClient): Promise<void> {
  const tx = new TxOperations(client, core.account.System)
  const current = await tx.findOne(love.class.Room, {
    _id: love.ids.Reception
  })
  if (current !== undefined) return
  await tx.createDoc(
    love.class.Room,
    core.space.Workspace,
    {
      name: 'Reception',
      type: RoomType.Reception,
      floor: '' as Ref<Floor>,
      width: 100,
      height: 0,
      x: 0,
      y: 0,
      language: 'en',
      startWithTranscription: false,
      startWithRecording: false,
      startPrivate: false,
      description: null
    },
    love.ids.Reception
  )
}

// One floor and one room per workspace, idempotent by fixed _id like MainFloor: the floor
// renders as a calendar, yet a session without `roomId` never gets a ParticipantInfo.
async function createScheduledFloor (client: MigrationUpgradeClient): Promise<void> {
  const tx = new TxOperations(client, core.account.System)

  const floor = await tx.findOne(love.class.Floor, { _id: love.ids.ScheduledFloor })
  if (floor === undefined) {
    await tx.createDoc(love.class.Floor, core.space.Workspace, { name: 'Scheduled' }, love.ids.ScheduledFloor)
  }

  const room = await tx.findOne(love.class.Room, { _id: love.ids.ScheduledRoom })
  if (room !== undefined) return
  await tx.createDoc(
    love.class.Room,
    core.space.Workspace,
    {
      name: 'Scheduled',
      type: RoomType.Scheduled,
      floor: love.ids.ScheduledFloor,
      width: 100,
      height: 0,
      x: 0,
      y: 0,
      // Media settings of a scheduled meeting come from its own mixin, not from this room.
      language: 'en',
      startWithTranscription: false,
      startWithRecording: false,
      startPrivate: false,
      description: null
    },
    love.ids.ScheduledRoom
  )
}

// `MeetingStatus.Scheduled` is gone from the enum, but old documents still carry its value.
// A migration describes data as it was, so the literal stays.
const OLD_STATUS_SCHEDULED = 7 as MeetingStatus

// The mixin is stored flat under its own id, so a whole-object write is the only way to touch
// several of its fields at once.
const MEETING_MIXIN = love.mixin.MeetingEventLink as string

interface OldMeetingEvent extends Event {
  'love:mixin:MeetingEventLink'?: OldMeetingLink & Partial<MeetingEventLink>
  recurringEventId?: string
  rules?: RecurringRule[]
}

interface OldMeetingLink {
  room?: Ref<Room>
  meetingId?: Ref<MeetingMinutes>
}

// Master events carry the mixin, participant copies only mirror it - and both share `eventId`,
// so the master is the one to write to.
async function masterEventsByMeeting (client: MigrationClient): Promise<Map<Ref<MeetingMinutes>, OldMeetingEvent>> {
  const res = new Map<Ref<MeetingMinutes>, OldMeetingEvent>()
  const iterator = await client.traverse<OldMeetingEvent>(DOMAIN_EVENT, {
    [MEETING_MIXIN]: { $exists: true },
    access: AccessLevel.Owner,
    // A materialized override carries `access: Owner` and the series' `eventId`, so it answers
    // this query too - and `stripMixinFromNonMasters` then wipes what was written to it.
    _class: { $ne: calendar.class.ReccuringInstance }
  })
  try {
    while (true) {
      const docs = await iterator.next(500)
      if (docs === null || docs.length === 0) break
      for (const doc of docs) {
        const link = doc['love:mixin:MeetingEventLink']
        if (link?.meetingId === undefined) continue
        res.set(link.meetingId, doc)
      }
    }
  } finally {
    await iterator.close()
  }
  return res
}

// A `Scheduled` session may still be a meeting that took place (old code re-armed the status),
// so it is kept as `Finished`; every session the master names is pinned for an old guest link.
export async function meetingSettingsToMixin (client: MigrationClient): Promise<void> {
  const byMeeting = await masterEventsByMeeting(client)
  if (byMeeting.size === 0) return

  const rooms = await client.find<Room>(DOMAIN_LOVE, { _class: { $in: [love.class.Room, love.class.Office] } })
  const roomType = new Map(rooms.map((it) => [it._id, it.type]))

  const sessions = await client.find<MeetingMinutes>(DOMAIN_SPACE, {
    _class: love.class.MeetingMinutes,
    _id: { $in: [...byMeeting.keys()] }
  })

  for (const session of sessions) {
    const event = byMeeting.get(session._id)
    if (event === undefined) continue

    // The series is what an old guest link resolves against, so every session of one gets it - a
    // status-7 one included, which is kept below as a meeting that took place.
    const pin = {
      eventId: event.eventId,
      // Set by meeting-minutes-to-space-v2; a session without one belongs to the series start.
      occurrence: session.occurrence ?? event.date
    }
    if (session.status === OLD_STATUS_SCHEDULED) {
      const type = session.roomId !== undefined ? roomType.get(session.roomId) : undefined
      const link = event['love:mixin:MeetingEventLink']
      const mixin: Partial<MeetingEventLink> & OldMeetingLink = {
        ...link,
        // Reception is not a media mode; anything but Audio behaves as Video.
        type: type === RoomType.Audio ? RoomType.Audio : RoomType.Video,
        linkVersion: 1,
        meetingAccess: defaultMeetingAccess,
        private: session.private,
        language: session.language,
        startWithRecording: session.startWithRecording ?? false,
        startWithTranscription: session.startWithTranscription ?? false
      }
      // Master only - copies keep the stale mixin until it is stripped below, and the calendar
      // trigger re-mirrors the new one from the master afterwards.
      await client.update(DOMAIN_EVENT, { _id: event._id }, { [MEETING_MIXIN]: mixin })
      // `meetingEnd` and everything attached to the session stay: it was a real meeting.
      await client.update(DOMAIN_SPACE, { _id: session._id }, { ...pin, status: MeetingStatus.Finished })
    } else {
      await client.update(DOMAIN_SPACE, { _id: session._id }, pin)
    }
  }

  client.logger.log('meeting settings moved onto the event mixin', {
    events: byMeeting.size,
    sessions: sessions.length
  })
}

// F1 §12.4: the mixin belongs to the master alone. On a copy the calendar trigger re-mirrors it;
// on a persisted ReccuringInstance it would be a permanent link owned by one occurrence.
export async function stripMixinFromNonMasters (client: MigrationClient): Promise<void> {
  await client.update(
    DOMAIN_EVENT,
    { [MEETING_MIXIN]: { $exists: true }, access: { $ne: AccessLevel.Owner } },
    { $unset: { [MEETING_MIXIN]: true } }
  )
  await client.update(
    DOMAIN_EVENT,
    { [MEETING_MIXIN]: { $exists: true }, _class: calendar.class.ReccuringInstance },
    { $unset: { [MEETING_MIXIN]: true } }
  )
}

const DAY_MS = 24 * 60 * 60 * 1000

// Same numbers as `ruleToPeriod` in love-resources: a model cannot import from a plugin.
function ruleToPeriod (rule: RecurringRule | undefined): number | undefined {
  if (rule === undefined) return undefined
  const interval = Math.max(1, rule.interval ?? 1)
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
      return undefined
  }
}

/**
 * A one-off meeting was a bare calendar event with the meeting mixin and the lists read
 * `PermanentMeeting` only, so each gets a meeting document linked to it.
 */
export async function eventMeetingsToPermanent (client: MigrationClient): Promise<void> {
  const iterator = await client.traverse<OldMeetingEvent>(DOMAIN_EVENT, {
    [MEETING_MIXIN]: { $exists: true },
    access: AccessLevel.Owner,
    _class: { $ne: calendar.class.ReccuringInstance },
    recurringEventId: { $exists: false }
  })
  try {
    while (true) {
      const events = await iterator.next(500)
      if (events === null || events.length === 0) break
      const unlinked = events.filter(
        (event) => client.hierarchy.asIf(event, love.mixin.MeetingEventLink)?.permanentMeeting === undefined
      )
      const existing =
        unlinked.length === 0
          ? []
          : await client.find<PermanentMeeting>(DOMAIN_SPACE, {
            _class: love.class.PermanentMeeting,
            event: { $in: unlinked.map((event) => event._id) }
          })
      const existingByEvent = new Map(existing.reverse().map((meeting) => [meeting.event, meeting._id]))
      const missing = unlinked.filter((event) => !existingByEvent.has(event._id))
      const identities =
        missing.length === 0
          ? []
          : await client.find<SocialIdentity>(DOMAIN_CHANNEL, {
            _class: contact.class.SocialIdentity,
            _id: { $in: missing.map((event) => event.createdBy as SocialIdentityRef) }
          })
      const persons =
        missing.length === 0
          ? []
          : await client.find<Person>(DOMAIN_CONTACT, {
            _id: {
              $in: [
                ...missing.flatMap((event) => (event.participants ?? []) as Array<Ref<Person>>),
                ...identities.map((it) => it.attachedTo)
              ]
            }
          })
      const personById = new Map<string, Person>(persons.map((person) => [person._id, person]))
      const identityById = new Map(identities.map((identity) => [identity._id, identity]))
      for (const event of events) {
        const link = client.hierarchy.asIf(event, love.mixin.MeetingEventLink)
        if (link === undefined) continue

        let meetingId = link.permanentMeeting
        if (meetingId === undefined) {
          // A run interrupted between the create and the mixin write leaves a meeting nobody points at:
          // it is reused, or the rerun would add a second one.
          meetingId = existingByEvent.get(event._id)

          if (meetingId === undefined) {
            const identity = identityById.get(event.createdBy as SocialIdentityRef)
            const creator =
              identity !== undefined
                ? (personById.get(identity.attachedTo)?.personUuid as AccountUuid | undefined)
                : undefined
            const members = [
              creator,
              ...(event.participants ?? []).map((id) => personById.get(id)?.personUuid as AccountUuid | undefined)
            ]
              .filter((it): it is AccountUuid => it !== undefined)
              .filter((it, idx, all) => all.indexOf(it) === idx)
            meetingId = generateId()
            const period = ruleToPeriod(event.rules?.[0])

            await client.create<PermanentMeeting>(DOMAIN_SPACE, {
              _id: meetingId,
              _class: love.class.PermanentMeeting,
              space: core.space.Space,
              name: event.title,
              description: event.description ?? '',
              descriptionRef: null,
              private: true,
              archived: false,
              members,
              owners: creator !== undefined ? [creator] : [],
              type: RoomType.Video,
              language: (link.language ?? 'en') as RoomLanguage,
              startWithRecording: link.startWithRecording ?? false,
              startWithTranscription: link.startWithTranscription ?? false,
              // The event is in the calendar by definition: it is the calendar that holds it.
              calendar: true,
              // The calendar event is the series: the meeting keeps its id, and the planner edits through it.
              event: event._id,
              ...(link.room !== undefined ? { room: link.room } : {}),
              ...(period !== undefined ? { repeatEvery: period } : {}),
              startDate: event.date,
              duration: event.dueDate !== undefined ? Math.max(0, event.dueDate - event.date) : undefined,
              timeZone: event.timeZone,
              reminderBefore: link.reminderBefore,
              meetingAccess: { ...defaultMeetingAccess, start: 'link' },
              createdOn: event.createdOn,
              createdBy: event.createdBy,
              modifiedOn: event.modifiedOn,
              modifiedBy: event.modifiedBy,
              ...(link.planner === true ? { planner: true } : {})
            })
          }

          // The mixin is replaced as a whole: a partial update would drop the fields it already carries.
          await client.update(
            DOMAIN_EVENT,
            { _id: event._id },
            {
              [love.mixin.MeetingEventLink]: { ...event['love:mixin:MeetingEventLink'], permanentMeeting: meetingId }
            }
          )
        }
        // The sessions of the series move with it: a guest link names a session, and the meeting is
        // where that session's policy is read from now.
        await client.update(
          DOMAIN_SPACE,
          { _class: love.class.MeetingMinutes, eventId: event.eventId },
          { meeting: meetingId }
        )
      }
    }
  } finally {
    await iterator.close()
  }
}

export async function backfillMeetingLinks (client: MigrationClient): Promise<void> {
  const iterator = await client.traverse<Event>(DOMAIN_EVENT, {
    access: AccessLevel.Owner,
    _class: { $ne: calendar.class.ReccuringInstance },
    [MEETING_MIXIN]: { $exists: true }
  })
  try {
    while (true) {
      const masters = await iterator.next(500)
      if (masters === null || masters.length === 0) break
      for (const master of masters) {
        const link = client.hierarchy.asIf(master, love.mixin.MeetingEventLink)
        if (link?.permanentMeeting === undefined) continue
        const {
          type,
          room,
          linkId,
          linkVersion,
          meetingAccess,
          private: isPrivate,
          language,
          startWithRecording,
          startWithTranscription,
          reminderBefore,
          permanentMeeting,
          planner
        } = link
        await client.update<Event>(
          DOMAIN_EVENT,
          {
            eventId: master.eventId,
            access: { $ne: AccessLevel.Owner },
            _class: { $ne: calendar.class.ReccuringInstance },
            recurringEventId: { $exists: false }
          },
          {
            [MEETING_MIXIN]: {
              type,
              room,
              linkId,
              linkVersion,
              meetingAccess,
              private: isPrivate,
              language,
              startWithRecording,
              startWithTranscription,
              reminderBefore,
              permanentMeeting,
              planner
            }
          }
        )
      }
    }
  } finally {
    await iterator.close()
  }
}

// A fresh snapshot cannot overwrite an existing collaborative document or its previous snapshot.
export async function migratePermanentMeetingDescriptions (client: MigrationClient): Promise<void> {
  const iterator = await client.traverse<PermanentMeeting>(
    DOMAIN_SPACE,
    { _class: love.class.PermanentMeeting, descriptionRef: null, description: { $nin: [''] } },
    { projection: { _id: 1, description: 1, descriptionRef: 1 } }
  )
  try {
    while (true) {
      const meetings = await iterator.next(1000)
      if (meetings === null || meetings.length === 0) break
      for (const meeting of meetings) {
        if (
          meeting.descriptionRef != null ||
          typeof meeting.description !== 'string' ||
          meeting.description.trim() === ''
        ) {
          continue
        }
        const collab = makeCollabId(love.class.PermanentMeeting, meeting._id, 'descriptionRef')
        if ((await client.storageAdapter.stat(client.ctx, client.wsIds, makeCollabYdocId(collab))) !== undefined) {
          continue
        }
        const blobId = generateId<Blob>()
        const markup = Buffer.from(descriptionMarkup(meeting.description))
        await client.storageAdapter.put(client.ctx, client.wsIds, blobId, markup, 'application/json', markup.length)
        await client.update<PermanentMeeting>(
          DOMAIN_SPACE,
          {
            _id: meeting._id,
            _class: love.class.PermanentMeeting,
            description: meeting.description,
            descriptionRef: meeting.descriptionRef === null ? null : { $exists: false }
          },
          { descriptionRef: blobId }
        )
      }
    }
  } finally {
    await iterator.close()
  }
}

export const loveOperation: MigrateOperation = {
  async migrate (client: MigrationClient, mode): Promise<void> {
    await tryMigrate(mode, client, loveId, [
      {
        state: 'removeDeprecatedSpace',
        mode: 'upgrade',
        func: async (client: MigrationClient) => {
          await migrateSpace(client, 'love:space:Rooms' as Ref<Space>, core.space.Workspace, [DOMAIN_LOVE])
        }
      },
      {
        state: 'setup-defaults-settings-v3',
        mode: 'upgrade',
        func: async (client: MigrationClient) => {
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Room, language: { $exists: false } },
            { language: 'ru' }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Office, language: { $exists: false } },
            { language: 'ru' }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Room, type: RoomType.Video, startWithTranscription: { $exists: false } },
            { startWithTranscription: true }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Room, startWithTranscription: { $exists: false } },
            { startWithTranscription: true }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Office, startWithTranscription: { $exists: false } },
            { startWithTranscription: true }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Room, type: RoomType.Video, startWithRecording: { $exists: false } },
            { startWithRecording: false }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Room, startWithRecording: { $exists: false } },
            { startWithRecording: false }
          )
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Office, startWithRecording: { $exists: false } },
            { startWithRecording: false }
          )
        }
      },
      {
        state: 'setup-defaults-start-private',
        mode: 'upgrade',
        func: async (client) => {
          // Offices always start private
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Office, startPrivate: { $exists: false } },
            { startPrivate: true }
          )
          // Regular rooms default to not private
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Room, startPrivate: { $exists: false } },
            { startPrivate: false }
          )
        }
      },
      {
        state: 'move-meeting-minutes',
        mode: 'upgrade',
        func: async (client) => {
          await client.move(DOMAIN_LOVE, { _class: love.class.MeetingMinutes }, DOMAIN_MEETING_MINUTES)
        }
      },
      {
        state: 'default-meeting-minutes-status',
        mode: 'upgrade',
        func: async (client) => {
          try {
            await client.update(
              DOMAIN_MEETING_MINUTES,
              { status: { $exists: false } },
              { status: MeetingStatus.Finished }
            )
          } catch (err: unknown) {
            if (isMissingTableError(err)) {
              return // Table does not exist — skip
            }
            throw err
          }
        }
      },
      {
        state: 'meeting-minutes-reindex-v1',
        func: async (client) => {
          try {
            await client.reindex(DOMAIN_MEETING_MINUTES, [love.class.MeetingMinutes])
          } catch (err: unknown) {
            if (isMissingTableError(err)) {
              return // Table does not exist — skip
            }
            throw err
          }
        }
      },
      {
        state: 'office-rooms-to-video-v1',
        mode: 'upgrade',
        func: async (client: MigrationClient) => {
          await client.update(
            DOMAIN_LOVE,
            { _class: love.class.Office, type: RoomType.Audio },
            { type: RoomType.Video }
          )
        }
      },
      {
        state: 'meeting-minutes-to-space-v2',
        mode: 'upgrade',
        func: async (client) => {
          // Check if DOMAIN_MEETING_MINUTES table exists (it may not for new workspaces
          // since MeetingMinutes is now in DOMAIN_SPACE and the old domain is not in the model)
          try {
            const existing = await client.find(
              DOMAIN_MEETING_MINUTES,
              { _class: love.class.MeetingMinutes },
              { limit: 1 }
            )

            const spacemm = await client.find(DOMAIN_SPACE, { _class: love.class.MeetingMinutes }, { limit: 1 })
            if (existing.length === 0 && spacemm.length === 0) {
              client.logger.log('No MeetingMinutes found in DOMAIN_MEETING_MINUTES, skipping migration', {})
              return
            }
          } catch (err: unknown) {
            if (isMissingTableError(err)) {
              client.logger.log('DOMAIN_MEETING_MINUTES does not exist, skipping migration', {})
              return
            }
            throw err
          }

          // Map SocialIdentity._id (PersonId) to Employee.personUuid via attachedTo.

          const socialIdentities = await client.find<SocialIdentity>(DOMAIN_CONTACT, {
            _class: contact.class.SocialIdentity
          })
          const employeeIds = socialIdentities.map((si) => si.attachedTo as Ref<Employee>)
          const employees = await client.find<Employee>(DOMAIN_CONTACT, {
            _class: contact.mixin.Employee,
            _id: { $in: employeeIds }
          })
          const employeeById = new Map(employees.map((e) => [e._id, e]))

          const personIdToAccountUuid = new Map<PersonId, AccountUuid>()
          for (const si of socialIdentities) {
            const employee = employeeById.get(si.attachedTo as Ref<Employee>)
            if (employee?.personUuid != null) {
              personIdToAccountUuid.set(si._id, employee.personUuid)
            }
          }
          client.logger.log('Built PersonId to AccountUuid mapping', { count: personIdToAccountUuid.size })

          // Process MeetingMinutes in batches: read -> transform -> upload to DOMAIN_SPACE -> delete from source
          const iterator = await client.traverse(DOMAIN_MEETING_MINUTES, {
            _class: love.class.MeetingMinutes
          })

          try {
            let processed = 0
            while (true) {
              const meetings = await iterator.next(1000)
              if (meetings == null || meetings.length === 0) break

              // Transform meetings in memory
              const transformedMeetings = meetings.map((meeting) => {
                const m = meeting as unknown as OldMeetingMinutes

                // Convert createdBy (PersonId) to AccountUuid for owners
                const ownerAccount = m.createdBy != null ? personIdToAccountUuid.get(m.createdBy) : undefined

                // Build transformed document for new MeetingMinutes as Space
                const transformed: MeetingMinutes = {
                  // Core Doc fields (preserved from original)
                  _id: m._id as unknown as Ref<MeetingMinutes>,
                  _class: m._class,
                  space: m._id as unknown as Ref<MeetingMinutes>,
                  modifiedOn: m.modifiedOn,
                  modifiedBy: m.modifiedBy,
                  createdOn: m.createdOn,
                  createdBy: m.createdBy,

                  // Space required fields (migrated from old fields)
                  name: m.title ?? '', // title -> name
                  description: '', // Space requires string description (we use descriptionRef for actual content)
                  private: false,
                  archived: false,
                  members: [],
                  owners: ownerAccount != null ? [ownerAccount] : [],

                  // MeetingMinutes specific fields
                  descriptionRef: m.description, // description -> descriptionRef
                  summary: null, // new field
                  roomId: m.attachedToClass === love.class.Room ? (m.attachedTo as Ref<Room>) : undefined,
                  status: m.status,
                  transcriptionState: m.transcriptionState,
                  recordingState: m.recordingState,
                  meetingEnd: m.meetingEnd,
                  // Old meetingScheduledDate; meeting-settings-to-mixin reads it after this state.
                  occurrence: m.meetingScheduledDate,
                  transcription: m.transcription,
                  messages: m.messages,
                  attachments: m.attachments,
                  recordings: m.recordings,
                  language: m.language,
                  startWithRecording: m.startWithRecording,
                  startWithTranscription: m.startWithTranscription
                }

                return transformed
              })

              // Upload to DOMAIN_SPACE
              await client.create(DOMAIN_SPACE, transformedMeetings)

              // Delete from DOMAIN_MEETING_MINUTES
              await client.deleteMany(DOMAIN_MEETING_MINUTES, {
                _id: { $in: meetings.map((m) => m._id) }
              })

              processed += meetings.length
              client.logger.log('...processed MeetingMinutes', { count: processed })
            }
          } finally {
            await iterator.close()
          }

          client.logger.log('Finished migrating MeetingMinutes to DOMAIN_SPACE', {})

          // Update space for all documents attached to MeetingMinutes
          // Get all meeting IDs from DOMAIN_SPACE (they are now Spaces)
          const allMeetings = await client.find(DOMAIN_SPACE, { _class: love.class.MeetingMinutes })
          const meetingIds = new Set(allMeetings.map((m) => m._id))

          if (meetingIds.size > 0) {
            const meetingIdArray = Array.from(meetingIds)

            // Update PendingRecording documents in DOMAIN_LOVE_PENDING
            const pendingIterator = await client.traverse<AttachedDoc>(DOMAIN_LOVE_PENDING, {
              attachedTo: { $in: meetingIdArray }
            })
            try {
              let processed = 0
              while (true) {
                const docs = await pendingIterator.next(1000)
                if (docs == null || docs.length === 0) break

                const operations = docs.map((doc) => ({
                  filter: { _id: doc._id },
                  update: { space: doc.attachedTo as Ref<Space> }
                }))
                await client.bulk(DOMAIN_LOVE_PENDING, operations)
                processed += docs.length
                client.logger.log('...processed PendingRecording spaces', { count: processed })
              }
            } finally {
              await pendingIterator.close()
            }

            // Update Activity messages
            const activityIterator = await client.traverse<AttachedDoc>(DOMAIN_ACTIVITY, {
              attachedTo: { $in: meetingIdArray },
              attachedToClass: love.class.MeetingMinutes
            })
            try {
              let processed = 0
              while (true) {
                const docs = await activityIterator.next(1000)
                if (docs == null || docs.length === 0) break

                const operations = docs.map((doc) => ({
                  filter: { _id: doc._id },
                  update: { space: doc.attachedTo as Ref<Space> }
                }))
                await client.bulk(DOMAIN_ACTIVITY, operations)
                processed += docs.length
                client.logger.log('...processed ActivityMessage spaces', { count: processed })
              }
            } finally {
              await activityIterator.close()
            }

            // Update Activity messages: description -> descriptionRef + update space to meeting id
            const descActivityIterator = await client.traverse<DocUpdateMessage>(DOMAIN_ACTIVITY, {
              _class: activity.class.DocUpdateMessage,
              objectClass: love.class.MeetingMinutes
            })
            try {
              let processed = 0
              while (true) {
                const docs = await descActivityIterator.next(1000)
                if (docs == null || docs.length === 0) break

                const operations = docs
                  .map((doc) => {
                    const update: Record<string, any> = {}
                    // Update space to point to the meeting (objectId) instead of core.space.Workspace
                    if (doc.objectId != null && meetingIds.has(doc.objectId)) {
                      update.space = doc.objectId
                    }
                    if (doc.attributeUpdates?.attrKey === 'description') {
                      update.attributeUpdates = { ...doc.attributeUpdates, attrKey: 'descriptionRef' }
                    }
                    if ((doc.history ?? [])?.some((h) => h.update?.attrKey === 'description')) {
                      update.history = doc.history.map((h: any) => {
                        if (h.update?.attrKey === 'description') {
                          return { ...h, update: { ...h.update, attrKey: 'descriptionRef' } }
                        }
                        return h
                      })
                    }
                    return {
                      filter: { _id: doc._id },
                      update
                    }
                  })
                  .filter((op: any) => Object.keys(op.update).length > 0)
                if (operations.length > 0) {
                  await client.bulk(DOMAIN_ACTIVITY, operations)
                }
                processed += docs.length
                client.logger.log('...processed DocUpdateMessage description->descriptionRef + space', {
                  count: processed,
                  updated: operations.length
                })
              }
            } finally {
              await descActivityIterator.close()
            }

            // Update Attachments
            const attachmentIterator = await client.traverse<AttachedDoc>(DOMAIN_ATTACHMENT, {
              attachedTo: { $in: meetingIdArray },
              attachedToClass: love.class.MeetingMinutes
            })
            try {
              let processed = 0
              while (true) {
                const docs = await attachmentIterator.next(1000)
                if (docs == null || docs.length === 0) break

                const operations = docs.map((doc) => ({
                  filter: { _id: doc._id },
                  update: { space: doc.attachedTo as Ref<Space> }
                }))
                await client.bulk(DOMAIN_ATTACHMENT, operations)
                processed += docs.length
                client.logger.log('...processed Attachment spaces', { count: processed })
              }
            } finally {
              await attachmentIterator.close()
            }
          }
        }
      },
      {
        state: 'meeting-event-migration-v2',
        mode: 'upgrade',
        func: async (client) => {
          await meetingSettingsToMixin(client)
          await stripMixinFromNonMasters(client)
          await eventMeetingsToPermanent(client)
          await backfillMeetingLinks(client)
          await migratePermanentMeetingDescriptions(client)
        }
      }
    ])
  },
  async upgrade (
    state: Map<string, Set<string>>,
    client: () => Promise<MigrationUpgradeClient>,
    mode,
    context?: { language?: string }
  ): Promise<void> {
    const language = context?.language

    await tryUpgrade(mode, state, client, loveId, [
      {
        state: 'initial-defaults',
        func: async (client) => {
          const tx = new TxOperations(client, core.account.System)
          await createDefaultFloor(tx)
        }
      },
      {
        state: 'createRooms_v2',
        func: async (client) => {
          await createRooms(client, language)
        }
      },

      {
        state: 'create-reception',
        func: async (client) => {
          await createReception(client)
        }
      },
      {
        state: 'create-scheduled-floor',
        func: async (client) => {
          await createScheduledFloor(client)
        }
      },
      {
        state: 'create-drive',
        func: async (client) => {
          await createDefaultSpace(
            client,
            love.space.Drive,
            {
              name: 'Records',
              description: 'Office records',
              type: drive.spaceType.DefaultDrive,
              autoJoin: true
            },
            drive.class.Drive
          )
        }
      }
    ])
  }
}
