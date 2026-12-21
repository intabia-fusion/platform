//
// Copyright © 2024 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion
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

import activity, { ActivityInfoMessage } from '@hcengineering/activity'
import { RestClient } from '@hcengineering/api-client'
import attachment, { Attachment } from '@hcengineering/attachment'
import calendar, { AccessLevel, type Event, type ReccuringEvent } from '@hcengineering/calendar'
import contact, { Person, type SocialIdentityRef } from '@hcengineering/contact'
import core, {
  Data,
  SortingOrder,
  MeasureContext,
  Ref,
  Space,
  TxFactory,
  TxOperations,
  generateId,
  getDiffUpdate,
  systemAccountUuid,
  type AccountUuid,
  type Blob,
  type Doc,
  type DocumentClassQuery,
  type DocumentQuery,
  type PersonId,
  type Timestamp,
  type TxApplyResult,
  type WorkspaceUuid,
  DocumentUpdate,
  SocialIdType
} from '@hcengineering/core'
import love, {
  LIVE_MEETING_STATUSES,
  type MeetingAccess,
  type MeetingEventLink,
  type MeetingLinkKind,
  MeetingMinutes,
  type PermanentMeeting,
  MeetingStatus,
  meetingMasterQuery,
  occurrencePin,
  resolveOccurrence,
  type OccurrenceOverride,
  SCHEDULED_JOIN_LEAD_MS,
  SCHEDULED_MEETING_WINDOW_MS,
  Office,
  ParticipantInfo,
  ParticipantMetadata,
  PendingRecording,
  RecordingFormat,
  RecordingState,
  RecordingStatus,
  Room,
  TranscriptionState,
  UserMeetingInvite,
  getFreeRoomPlace
} from '@hcengineering/love'
import { Asset, IntlString } from '@hcengineering/platform'
import { generateToken } from '@hcengineering/server-token'
import { getClient, getTxOperations } from './client'
import { RecordingPreset } from './preset'

/** Outcome of resolving a meeting link to a session. */
export type ResolveSessionResult =
  | { meeting: MeetingMinutes, created?: boolean }
  /** No occurrence is open right now; `nextOccurrence` is when one will be, if ever. */
  | { error: 'no-occurrence', nextOccurrence?: Timestamp }
  /** The meeting is open but nobody has started it, and this caller may not (create: false).
   *  `occurrence` is absent for a permanent meeting - it is open at every hour, not at one. */
  | { error: 'not-started', occurrence?: Timestamp }
  | { error: 'not-found' }
  | { error: 'conflict' }

/** A meeting a link may point at: a calendar series, or a permanent meeting with no time. */
interface MeetingTargetBase {
  /** What a link carries: the master's `eventId`, or the permanent meeting's `_id`. */
  pointer: string
  title: string
  link?: Pick<MeetingEventLink, 'linkVersion' | 'meetingAccess' | 'linkId'>
  lastMeetingEnd?: Timestamp
  permanent?: boolean
  nextOccurrence?: Timestamp
}

export type MeetingTarget =
  | (MeetingTargetBase & {
    kind: 'event'
    master: Event
    /** Read once with the target: `resolveSession` judges the same slot with them. */
    overrides?: OccurrenceOverride[]
  })
  | (MeetingTargetBase & {
    kind: 'meeting'
    meeting: PermanentMeeting
    series?: Event
    overrides?: OccurrenceOverride[]
  })

/** The policy keys a client may change; the password and the link version are love's own. */
export type MeetingAccessPatch = Partial<Pick<MeetingAccess, 'start' | 'past' | 'afterTtl'>>

// 2x poll interval: don't force-finish meetings younger than this (see checkUnfinishedMeetings)
export const UNFINISHED_MEETING_GRACE_MS = 60_000

export class WorkspaceClient {
  private client!: RestClient

  // Serialises seat allocation per meeting: concurrent joins would read the same snapshot
  // and pick one cell. Static, since meeting refs are globally unique.
  private static readonly seatQueue = new Map<Ref<MeetingMinutes>, Promise<unknown>>()

  private static readonly workspaces = new Map<WorkspaceUuid, WorkspaceClient>()
  private static readonly connectingWorkspaces = new Map<WorkspaceUuid, Promise<void>>()

  private constructor (
    private readonly workspace: WorkspaceUuid,
    private readonly ctx: MeasureContext
  ) {}

  static async create (workspace: WorkspaceUuid, ctx: MeasureContext): Promise<WorkspaceClient> {
    return await WorkspaceClient.getWorkspaceClient(workspace, ctx)
  }

  async close (): Promise<void> {}

  private static async initWorkspaceClient (workspace: WorkspaceUuid, ctx: MeasureContext): Promise<void> {
    if (WorkspaceClient.connectingWorkspaces.has(workspace)) {
      return await WorkspaceClient.connectingWorkspaces.get(workspace)
    }

    const initPromise = (async () => {
      try {
        if (!WorkspaceClient.workspaces.has(workspace)) {
          const instance = new WorkspaceClient(workspace, ctx)
          await instance.initClient(workspace)
          WorkspaceClient.workspaces.set(workspace, instance)
        }
      } catch (err: any) {
        ctx.error('Failed to initialize workspace client', { error: err?.message ?? String(err), workspace })
      } finally {
        WorkspaceClient.connectingWorkspaces.delete(workspace)
      }
    })()

    WorkspaceClient.connectingWorkspaces.set(workspace, initPromise)
    await initPromise
  }

  static async getWorkspaceClient (workspace: WorkspaceUuid, ctx: MeasureContext): Promise<WorkspaceClient> {
    await WorkspaceClient.initWorkspaceClient(workspace, ctx)
    const client = WorkspaceClient.workspaces.get(workspace)
    if (client === undefined) {
      throw new Error(`Failed to get workspace client for ${workspace}`)
    }
    return client
  }

  static async closeAll (): Promise<void> {
    for (const workspace of WorkspaceClient.workspaces.values()) {
      await workspace.close()
    }
    WorkspaceClient.workspaces.clear()
    WorkspaceClient.connectingWorkspaces.clear()
  }

  private async initClient (workspace: WorkspaceUuid): Promise<RestClient> {
    const token = generateToken(systemAccountUuid, workspace, { service: 'love' })
    this.client = await getClient(token, workspace)
    return this.client
  }

  async saveFile (
    uuid: string,
    name: string,
    blob: Blob,
    preset: RecordingPreset,
    meetingMinutes?: Ref<MeetingMinutes>
  ): Promise<void> {
    this.ctx.info('Save recording', { workspace: this.workspace, meetingMinutes })
    // Drive file creation disabled: shared Drive bypasses room privacy ACL. TODO: revisit with per-room ACL support.
    const data = {
      file: uuid as Ref<Blob>,
      size: blob.size,
      type: blob.contentType,
      lastModified: blob.modifiedOn,
      // hardcoded values from preset we use
      // https://docs.livekit.io/realtime/egress/overview/#EncodingOptionsPreset
      metadata: {
        originalHeight: preset.height,
        originalWidth: preset.width
      }
    }
    await this.attachToMeetingMinutes({ ...data, name }, meetingMinutes)
  }

  async attachToMeetingMinutes (
    data: Omit<Data<Attachment>, 'attachedToClass' | 'attachedTo' | 'collection'>,
    ref?: Ref<MeetingMinutes>
  ): Promise<void> {
    if (ref === undefined) return

    const meeting = await this.client.findOne(love.class.MeetingMinutes, { _id: ref })
    if (meeting === undefined) {
      this.ctx.error('Meeting not found', { _id: ref })
      return
    }

    await this.client.addCollection(
      attachment.class.Attachment,
      meeting._id,
      meeting._id,
      meeting._class,
      'attachments',
      data
    )
  }

  /** Add an ActivityInfoMessage to a MeetingMinutes document. */
  async addActivityToMeeting (
    message: IntlString,
    ref: Ref<MeetingMinutes>,
    props?: Record<string, any>,
    icon?: string,
    modifiedBy?: PersonId
  ): Promise<void> {
    if (ref === undefined) return

    const meeting = await this.client.findOne(love.class.MeetingMinutes, { _id: ref })
    if (meeting === undefined) {
      this.ctx.error('Meeting not found', { _id: ref })
      return
    }

    await this.client.addCollection<MeetingMinutes, ActivityInfoMessage>(
      activity.class.ActivityInfoMessage,
      meeting._id,
      meeting._id,
      meeting._class,
      'activity',
      {
        message,
        props: props ?? {},
        icon: icon as Asset
      },
      undefined, // id
      undefined, // modifiedOn
      modifiedBy // modifiedBy - use participant's PersonId
    )
    this.ctx.info('[WorkspaceClient.addActivityToMeeting] Added activity message', { meeting: meeting._id, message })
  }

  /** Activate meeting (set status to Active). */
  async activateMeeting (ref: Ref<MeetingMinutes>): Promise<boolean> {
    if (ref === undefined) return false

    const meeting = await this.client.findOne(love.class.MeetingMinutes, { _id: ref })
    if (meeting === undefined) {
      this.ctx.error('Meeting not found', { _id: ref })
      return false
    }

    // Never resurrect a finished meeting - a stale client reconnecting with an old meetingId must not flip it back Active.
    if (meeting.status === MeetingStatus.Finished || meeting.meetingEnd !== undefined) {
      if (meeting.status !== MeetingStatus.Finished) {
        await this.client.update(meeting, { status: MeetingStatus.Finished })
      }
      this.ctx.warn('Refusing to re-activate finished meeting', { meeting: meeting._id })
      return false
    }

    await this.client.update(meeting, { status: MeetingStatus.Active })
    const current = await this.client.findOne(love.class.MeetingMinutes, { _id: ref })
    if (current === undefined) return false
    if (current.meetingEnd !== undefined) {
      if (current.status !== MeetingStatus.Finished) {
        await this.client.update(current, { status: MeetingStatus.Finished })
      }
      return false
    }
    if (current.status === MeetingStatus.Finished) return false
    this.ctx.info('Activated meeting', { meeting: meeting._id })
    return true
  }

  /** Mark meeting as finished and clean up all ParticipantInfo entries for it. */
  async finishMeeting (ref: Ref<MeetingMinutes>, meetingEnd?: number): Promise<void> {
    if (ref === undefined) return

    const meeting = await this.client.findOne(love.class.MeetingMinutes, { _id: ref })
    if (meeting === undefined) {
      this.ctx.error('Meeting not found', { _id: ref })
      return
    }

    // Finishing is terminal now: a session covers one gathering, and the next occurrence of the
    // series opens a new one. Re-arming existed only to keep a Scheduled document reusable.
    const endTs = meetingEnd ?? Date.now()
    // Finished twice - room_finished webhook, then polling seeing the room gone: keep the first end.
    const upd: DocumentUpdate<MeetingMinutes> =
      meeting.status === MeetingStatus.Finished ? {} : { status: MeetingStatus.Finished, meetingEnd: endTs }
    if (meeting.transcriptionState === TranscriptionState.Transcribing) {
      upd.transcriptionState = TranscriptionState.Finished
    }
    if (meeting.recordingState === RecordingState.Recording) {
      upd.recordingState = RecordingState.Finished
    }
    if (Object.keys(upd).length > 0) {
      await this.client.update(meeting, upd)
      this.ctx.info('Marked meeting as finished', { meeting: meeting._id, meetingEnd: endTs })
    }

    await this.cleanupParticipantInfosForMeeting(ref)
    // Drop pending knock invites for this meeting, else they linger until the 30s TransientTTL expires.
    // A repeated finish must reuse the stored end, not `now`, or it would sweep the next meeting's knocks.
    await this.cleanupInvitesForMeeting(ref, meeting.roomId, meeting.meetingEnd ?? endTs)
  }

  /** Remove pending UserMeetingInvite rows for a finished meeting (matched by room or by meeting ref). */
  private async cleanupInvitesForMeeting (
    meeting: Ref<MeetingMinutes>,
    roomId: Ref<Room> | undefined,
    endedAt: Timestamp
  ): Promise<void> {
    try {
      const byMeeting = await this.client.findAll<UserMeetingInvite>(love.class.UserMeetingInvite, { meeting })
      // A knock carries only a room, so the room alone cannot say which meeting it is about - but a
      // knock made after this meeting ended cannot be about it. Asking whether another meeting is
      // live instead is a read followed by a delete: one starting between the two lost its knocks.
      const byRoom: UserMeetingInvite[] =
        roomId !== undefined
          ? (await this.client.findAll<UserMeetingInvite>(love.class.UserMeetingInvite, { room: roomId })).filter(
              (it) => it.meeting === meeting || (it.meeting == null && (it.createdOn ?? it.modifiedOn) <= endedAt)
            )
          : []
      const seen = new Set<Ref<UserMeetingInvite>>()
      const all = [...byMeeting, ...byRoom].filter((it) => {
        if (seen.has(it._id)) return false
        seen.add(it._id)
        return true
      })
      for (const inv of all) {
        await this.client.remove(inv).catch((err: any) => {
          this.ctx.warn('[WorkspaceClient.cleanupInvitesForMeeting] Failed to remove invite', {
            id: inv._id,
            error: err?.message ?? String(err)
          })
        })
      }
      this.ctx.info('[WorkspaceClient.cleanupInvitesForMeeting] Dropped invites for finished meeting', {
        meeting,
        count: all.length
      })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.cleanupInvitesForMeeting] Failed', {
        error: err?.message ?? String(err),
        meeting
      })
    }
  }

  /**
   * Remove all ParticipantInfo entries for a given meeting.
   * Called when meeting is finished to ensure no stale participant records remain.
   */
  private async cleanupParticipantInfosForMeeting (meeting: Ref<MeetingMinutes>): Promise<void> {
    try {
      const participantInfos = await this.client.findAll(love.class.ParticipantInfo, { meeting })
      for (const info of participantInfos) {
        await this.client.remove(info)
        this.ctx.info('[WorkspaceClient.cleanupParticipantInfosForMeeting] Removed ParticipantInfo', {
          infoId: info._id,
          person: info.person,
          meeting
        })
      }
      this.ctx.info('[WorkspaceClient.cleanupParticipantInfosForMeeting] Cleaned up participants for meeting', {
        meeting,
        count: participantInfos.length
      })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.cleanupParticipantInfosForMeeting] Failed', {
        error: err?.message ?? String(err),
        meeting
      })
    }
  }

  async checkUnfinishedMeetings (meetingMinutes: Ref<MeetingMinutes>[]): Promise<void> {
    try {
      // Only Active/Pending are force-finished. Grace window avoids racing a Pending doc against a not-yet-visible LiveKit room.
      const meetings = await this.client.findAll(love.class.MeetingMinutes, {
        _id: { $nin: meetingMinutes },
        status: { $in: [MeetingStatus.Active, MeetingStatus.Pending] },
        modifiedOn: { $lt: Date.now() - UNFINISHED_MEETING_GRACE_MS }
      })

      for (const meeting of meetings) {
        await this.finishMeeting(meeting._id, Date.now())
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.checkUnfinishedMeetings] Failed', { error: err?.message ?? String(err) })
    }
  }

  /** Clean up orphaned ParticipantInfo entries that reference finished meetings. */
  async cleanupOrphanedParticipantInfos (): Promise<void> {
    try {
      // Find all ParticipantInfo entries first
      const allParticipantInfos = await this.client.findAll(love.class.ParticipantInfo, {})

      if (allParticipantInfos.length === 0) {
        return
      }

      // Get unique meeting IDs from ParticipantInfo entries
      const meetingIds = [...new Set(allParticipantInfos.map((info) => info.meeting))]

      // Find which of these meetings are finished
      const finishedMeetings = await this.client.findAll(love.class.MeetingMinutes, {
        _id: { $in: meetingIds },
        status: MeetingStatus.Finished
      })

      const finishedMeetingIds = new Set(finishedMeetings.map((m) => m._id))

      // Remove ParticipantInfo entries that reference finished meetings
      let removedCount = 0
      for (const info of allParticipantInfos) {
        if (finishedMeetingIds.has(info.meeting)) {
          await this.client.remove(info)
          removedCount++
          this.ctx.info('[WorkspaceClient.cleanupOrphanedParticipantInfos] Removed orphaned ParticipantInfo', {
            infoId: info._id,
            person: info.person,
            meeting: info.meeting
          })
        }
      }

      if (removedCount > 0) {
        this.ctx.info('[WorkspaceClient.cleanupOrphanedParticipantInfos] Cleaned up orphaned participants', {
          count: removedCount
        })
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.cleanupOrphanedParticipantInfos] Failed', {
        error: err?.message ?? String(err)
      })
    }
  }

  /**
   * Called from webhook when LiveKit reports a participant joined.
   * Ensures there is a ParticipantInfo for the given person and meeting.
   */
  private async withSeatLock<T>(meeting: Ref<MeetingMinutes>, op: () => Promise<T>): Promise<T> {
    const queue = WorkspaceClient.seatQueue
    const prev = queue.get(meeting)
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    queue.set(meeting, gate)
    if (prev !== undefined) await prev
    try {
      return await op()
    } finally {
      release()
      if (queue.get(meeting) === gate) queue.delete(meeting)
    }
  }

  async upsertParticipantFromLiveKit (
    person: Ref<Person>,
    name: string | null,
    account: AccountUuid | null,
    meeting: Ref<MeetingMinutes>,
    sessionId: string,
    meta: ParticipantMetadata
  ): Promise<void> {
    try {
      this.ctx.info('[WorkspaceClient.upsertParticipantFromLiveKit] Starting', { meeting, person, name, sessionId })

      const meetingDoc = await this.client.findOne(love.class.MeetingMinutes, { _id: meeting })
      this.ctx.info('[WorkspaceClient.upsertParticipantFromLivekit] Resolved meeting', {
        meeting,
        meetingDocFound: meetingDoc !== undefined
      })

      if (meetingDoc === undefined) {
        this.ctx.warn('[WorkspaceClient.upsertParticipantFromLivekit] Meeting document not found, cannot proceed', {
          meeting
        })
        return
      }
      const attachedRoom: Ref<Room> | undefined = meetingDoc.roomId

      const infos = await this.client.findAll(love.class.ParticipantInfo, {
        person,
        meeting,
        sessionId
      })

      if (infos.length > 1) {
        // Remove duplicates, keep the first one
        this.ctx.warn('[WorkspaceClient.upsertParticipantFromLivekit] Duplicate ParticipantInfo entries found', {
          person,
          meeting,
          duplicateCount: infos.length - 1
        })
        for (let i = 1; i < infos.length; i++) {
          const infoToRemove = infos[i]
          await this.client.remove(infoToRemove)
          this.ctx.info('[WorkspaceClient.upsertParticipantFromLivekit] Removed duplicate ParticipantInfo', {
            infoId: infoToRemove._id,
            person,
            meeting
          })
        }
        // Keep only the first one for further processing
        infos.splice(1)
      }

      if (infos.length === 1) {
        const info = infos[0]
        // ParticipantInfo already exists - update it with new meeting/session info
        this.ctx.info('[WorkspaceClient.upsertParticipantFromLivekit] Updating existing ParticipantInfo', {
          infoId: info._id,
          person,
          meeting
        })
        // Ensure the `meeting` field is set so clients can reliably discover current meeting
        // for this participant (fixes missing subscribe to join requests / knock notifications).
        await this.client.update(info, {
          meeting,
          room: attachedRoom ?? info.room,
          name: name ?? info.name,
          sessionId,
          account: account ?? info.account
        })
        this.ctx.info('[WorkspaceClient.upsertParticipantFromLivekit] Updated ParticipantInfo', {
          infoId: info._id,
          person,
          meeting
        })
      } else {
        this.ctx.info('[WorkspaceClient.upsertParticipantFromLivekit] Creating new ParticipantInfo', {
          person,
          meeting,
          attachedRoom
        })
        // Read and create under one lock: unsynchronised, two joins read the same snapshot and
        // land on the same cell. The lock is per replica; RoomPreview still spreads what slips through.
        await this.withSeatLock(meeting, async () => {
          const roomDoc =
            attachedRoom != null ? await this.client.findOne(love.class.Room, { _id: attachedRoom }) : undefined

          const participants = await this.client.findAll(love.class.ParticipantInfo, { meeting })

          const place =
            roomDoc !== undefined
              ? getFreeRoomPlace(
                  roomDoc,
                  participants,
                  person,
                  meta.x !== undefined && meta.y !== undefined ? { x: meta.x, y: meta.y } : undefined
                )
              : { x: 0, y: 0 }
          const oid = generateId<ParticipantInfo>()

          await this.client.createDoc(
            love.class.ParticipantInfo,
            core.space.Workspace,
            {
              person,
              name: name ?? '',
              meeting,
              room: attachedRoom,
              x: place.x,
              y: place.y,
              sessionId: sessionId ?? null,
              account: account ?? null,
              // Both callers filter agents out before reaching here; ai-bot creates its own rows.
              kind: 'user'
            },
            oid
          )
        })
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.upsertParticipantFromLivekit] Failed', {
        error: err?.message ?? String(err),
        meeting,
        person
      })
    }
  }

  /**
   * Called from webhook when LiveKit reports a participant left.
   * Removes any ParticipantInfo records associated with the person.
   */
  async removeParticipantFromLiveKit (
    meeting: Ref<MeetingMinutes>,
    person: Ref<Person>,
    sessionId: string
  ): Promise<void> {
    try {
      // Scope to the sid that left: a refresh rejoins before the old sid's participant_left
      // lands. Rows whose event never arrives are swept by the stale-sid check in polling.ts.
      const infos = await this.client.findAll(love.class.ParticipantInfo, { person, meeting, sessionId })
      for (const info of infos) {
        await this.client.remove(info)
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.removeParticipantFromLivekit] Failed', {
        error: err?.message ?? String(err),
        person
      })
    }
  }

  /**
   * Find a Person ref by its id (returns undefined when not found).
   */
  async findPersonRefById (personId: Ref<Person>): Promise<Ref<Person> | undefined> {
    try {
      const persons = await this.client.findAll(contact.class.Person, { _id: personId })
      if (persons.length > 0) return persons[0]._id
      return undefined
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findPersonRefById] Failed', { error: err?.message ?? String(err), personId })
      return undefined
    }
  }

  /**
   * Find a person by name (attempts a few strategies: exact first/last match, full name match, case-insensitive regex).
   * Returns the first matching Person ref or undefined if not found.
   */
  async ensurePersonByName (guestId: string, firstName?: string, lastName?: string): Promise<Ref<Person> | undefined> {
    try {
      const person = await this.client.ensurePerson(SocialIdType.LOVE, guestId, firstName ?? '', lastName ?? '', {
        addGuestEmployee: true
      })
      return person.localPerson as Ref<Person>
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findPersonByName] Failed', {
        error: err?.message ?? String(err),
        firstName,
        lastName
      })
    }
  }

  async getPersonIdByPersonRef (personRef: Ref<Person>, name: string): Promise<PersonId | undefined> {
    try {
      const socialIds = await this.client.findAll(contact.class.SocialIdentity, { attachedTo: personRef }, { limit: 1 })
      if (socialIds.length > 0) {
        return socialIds[0]._id
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.getPersonIdByPersonRef] Failed', {
        error: err?.message ?? String(err),
        personRef
      })
      return undefined
    }
  }

  /**
   * Find MeetingMinutes document by id. Throws when the workspace cannot answer, so a caller that
   * must fail closed can tell "no such session" from "could not read".
   */
  async readMeetingById (meetingId: Ref<MeetingMinutes>): Promise<MeetingMinutes | undefined> {
    return await this.client.findOne(love.class.MeetingMinutes, { _id: meetingId })
  }

  /**
   * Find MeetingMinutes document by id.
   */
  async findMeetingById (meetingId: Ref<MeetingMinutes>): Promise<MeetingMinutes | undefined> {
    try {
      return await this.readMeetingById(meetingId)
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findMeetingById] Failed', { error: err?.message ?? String(err), meetingId })
      return undefined
    }
  }

  /**
   * Everything needed to judge a link: `afterTtl` counts from `lastMeetingEnd`, only once
   * the series has no future occurrence; a permanent meeting has none, hence `kind`.
   */
  async findMeetingTarget (
    id: string,
    kind: MeetingLinkKind = 'event',
    now: number = Date.now()
  ): Promise<MeetingTarget | undefined> {
    if (kind === 'meeting') return await this.permanentMeetingTarget(id as Ref<PermanentMeeting>, now)

    const event = await this.client.findOne(calendar.class.Event, { eventId: id, access: AccessLevel.Owner })
    if (event === undefined) return undefined
    const master = await this.client.findOne(calendar.class.Event, meetingMasterQuery(event))
    if (master === undefined) return undefined

    // The series of a permanent meeting carries no participants; resolving through the back-
    // reference keeps one join rule for an event id and a meeting id alike.
    const link = (await this.getTxOps()).getHierarchy().asIf(master, love.mixin.MeetingEventLink)
    if (link === undefined) return undefined
    const permanent = link.permanentMeeting
    if (permanent !== undefined) {
      const meeting = await this.permanentMeetingTarget(permanent, now, master)
      if (meeting !== undefined) return meeting
      // A back-reference to a missing meeting makes this an orphan, not a plain series:
      // falling through reads as a schedule restriction on a meeting that is gone.
      this.ctx.warn('[findMeetingTarget] Series points at a missing permanent meeting', {
        eventId: master.eventId,
        permanentMeeting: permanent
      })
      return undefined
    }

    const overrides = await this.occurrenceOverrides(master, now)
    const { current, next } = resolveOccurrence(master, now, overrides)
    return {
      kind: 'event',
      master,
      pointer: master.eventId,
      title: master.title,
      link,
      // An occurrence in progress keeps the link alive just as a future one does.
      nextOccurrence: current ?? next,
      lastMeetingEnd: await this.lastSessionEnd({ eventId: master.eventId }),
      overrides
    }
  }

  /** The permanent meeting as a target of its own: it is open between occurrences, not by series. */
  private async permanentMeetingTarget (
    ref: Ref<PermanentMeeting>,
    now: number,
    knownSeries?: Event
  ): Promise<MeetingTarget | undefined> {
    const meeting = await this.client.findOne(love.class.PermanentMeeting, { _id: ref })
    if (meeting === undefined) return undefined
    const series = meeting.event === undefined && knownSeries !== undefined ? knownSeries : await this.seriesOf(meeting)
    if (series === null) return undefined
    const recurring = series !== undefined && ((series as ReccuringEvent).rules?.length ?? 0) > 0
    const overrides = series !== undefined ? await this.occurrenceOverrides(series, now) : undefined
    return {
      kind: 'meeting',
      meeting,
      series,
      overrides,
      permanent: series === undefined || recurring,
      nextOccurrence:
        series !== undefined && !recurring && now < (series.dueDate ?? series.date) ? series.date : undefined,
      pointer: meeting._id,
      title: meeting.name,
      link: { linkVersion: meeting.linkVersion, meetingAccess: meeting.meetingAccess, linkId: meeting.linkId },
      lastMeetingEnd: await this.lastSessionEnd({ meeting: meeting._id })
    }
  }

  /** End of the most recent session of a meeting - what `afterTtl` counts from. */
  private async lastSessionEnd (query: DocumentQuery<MeetingMinutes>): Promise<Timestamp | undefined> {
    const sessions = await this.client.findAll(love.class.MeetingMinutes, query, {
      sort: { meetingEnd: SortingOrder.Descending },
      limit: 1
    })
    return sessions[0]?.meetingEnd
  }

  /**
   * The keys a live session of this target may be filed under. A meeting with a series has two:
   * sessions opened from the meeting list carry `meeting`, ones from the calendar card `eventId`.
   */
  private async sessionQueries (
    target: MeetingTarget,
    series: Event | undefined
  ): Promise<Array<DocumentQuery<MeetingMinutes>>> {
    if (target.kind === 'event') return [{ eventId: target.master.eventId }]
    const queries: Array<DocumentQuery<MeetingMinutes>> = [{ meeting: target.meeting._id }]
    if (series !== undefined) queries.push({ eventId: series.eventId })
    return queries
  }

  private async seriesOf (meeting: PermanentMeeting): Promise<Event | undefined | null> {
    if (meeting.event !== undefined) {
      return (await this.client.findOne(calendar.class.Event, { _id: meeting.event })) ?? null
    }
    // A meeting made before `event` lived on the doc keeps the series only in its link mixin,
    // read the same way the calendar trigger reads it.
    const link = await this.client.findOne(love.mixin.MeetingEventLink, { permanentMeeting: meeting._id })
    if (link === undefined) return undefined
    return (await this.client.findOne(calendar.class.Event, meetingMasterQuery(link))) ?? null
  }

  private async writeMeetingAccess (target: MeetingTarget, patch: Partial<MeetingAccess>): Promise<void> {
    const operations = Object.fromEntries(Object.entries(patch).map(([key, value]) => [`meetingAccess.${key}`, value]))
    if (target.kind === 'meeting') {
      await this.client.update(target.meeting, operations)
    } else {
      await this.client.updateMixin(
        target.master._id,
        target.master._class,
        target.master.space,
        love.mixin.MeetingEventLink,
        operations
      )
    }
  }

  /**
   * Writes the guest password (or clears it) into the target's MeetingAccess - system account only.
   * The password and guest access change in the same database write.
   */
  async setGuestPassword (
    target: MeetingTarget,
    guestPassword: MeetingAccess['guestPassword'],
    start?: MeetingAccess['start']
  ): Promise<void> {
    await this.writeMeetingAccess(target, {
      guestPassword: guestPassword ?? null,
      guestAccess: 'open',
      ...(start !== undefined ? { start } : {})
    })
  }

  /**
   * Writes only the keys the caller sent, without replacing the stored password.
   */
  async setMeetingAccess (target: MeetingTarget, patch: MeetingAccessPatch): Promise<void> {
    const doc = target.kind === 'meeting' ? target.meeting : target.master
    const { _id, _class, space, modifiedOn, modifiedBy } = doc
    const original: Doc & MeetingAccessPatch = {
      _id,
      _class,
      space,
      modifiedOn,
      modifiedBy,
      start: target.link?.meetingAccess?.start,
      afterTtl: target.link?.meetingAccess?.afterTtl,
      past: target.link?.meetingAccess?.past
    }
    const diff = getDiffUpdate<Doc & MeetingAccessPatch>(original, patch)
    if (Object.keys(diff).length === 0) return
    await this.writeMeetingAccess(target, diff)
  }

  /**
   * `linkId` is "absent until the link is first issued", so the issuer fills it in; a revoked
   * link bumps `linkVersion`, and the next issuance stores the new shortId.
   */
  async setMeetingLinkId (target: MeetingTarget, linkId: string): Promise<void> {
    if ((target.link?.linkId ?? '') === linkId) return
    if (target.kind === 'meeting') {
      await this.client.update(target.meeting, { linkId })
    } else {
      await this.client.updateMixin(
        target.master._id,
        target.master._class,
        target.master.space,
        love.mixin.MeetingEventLink,
        { linkId }
      )
    }
  }

  async revokeMeetingLink (target: MeetingTarget): Promise<void> {
    const increment = target.link?.linkVersion === undefined ? 2 : 1
    if (target.kind === 'meeting') {
      await this.client.update(target.meeting, { $inc: { linkVersion: increment } })
    } else {
      await this.client.updateMixin(
        target.master._id,
        target.master._class,
        target.master.space,
        love.mixin.MeetingEventLink,
        {
          $inc: { linkVersion: increment }
        }
      )
    }
  }

  /** Whether this account is invited to the meeting - the check `/meetingLink` gates on. */
  async isMeetingParticipant (target: MeetingTarget, account: AccountUuid): Promise<boolean> {
    // A permanent meeting is a Space: membership is already accounts, no Person to resolve.
    if (target.kind === 'meeting') return target.meeting.members.includes(account)
    const accounts = await this.accountsOf(target.master.participants as Ref<Person>[])
    return accounts.includes(account)
  }

  /**
   * Whether this account may rewrite the guest policy - the check `/meetingPassword` gates on.
   * Managing is not participating: the whole participant list must not own the link.
   */
  async mayManageMeeting (target: MeetingTarget, account: AccountUuid): Promise<boolean> {
    if (target.kind === 'meeting') return target.meeting.owners?.includes(account) === true
    // A series belongs to the calendar space it was made in; a personal one has the person as owner.
    const space = await this.client.findOne(core.class.Space, { _id: target.master.space as Ref<Space> })
    return space?.owners?.includes(account) === true
  }

  /**
   * Kept in the calendar space of whoever holds the series, so reading them needs a system
   * client, which this service is; only overrides that can still change `now` are read.
   */
  private async occurrenceOverrides (master: Event, now: number): Promise<OccurrenceOverride[]> {
    const from = now - SCHEDULED_MEETING_WINDOW_MS
    try {
      // No `$or` here: Postgres does not translate it and the query fails with 42883, so the
      // half of the condition that filters a future original start is applied in memory.
      const instances = await this.client.findAll(calendar.class.ReccuringInstance, {
        recurringEventId: master.eventId as Ref<ReccuringEvent>,
        space: master.space
      })
      return instances
        .filter((it) => it.date >= from || it.originalStartTime >= from)
        .map((it) => ({
          originalStartTime: it.originalStartTime,
          date: it.date,
          isCancelled: it.isCancelled
        }))
    } catch (err: any) {
      // Read as the rules say: a series without its exceptions beats a join that fails outright.
      // Logged as an error: on a healthy workspace this branch is never taken.
      this.ctx.error('[resolveSession] Failed to read occurrence overrides', {
        eventId: master.eventId,
        error: err?.message ?? String(err)
      })
      return []
    }
  }

  /**
   * The session to join for this `eventId`, created if the occurrence is open. Single writer:
   * doing this from the client left a race between the calendar and ad-hoc paths.
   */
  async resolveSession (
    id: string,
    now: number = Date.now(),
    // A lobby only asks what is going on; opening a session there would start meetings by
    // merely looking at the link.
    create: boolean | 'early' = true,
    kind: MeetingLinkKind = 'event',
    // The target a caller has resolved already - every endpoint gates a join with it first.
    resolved?: MeetingTarget
  ): Promise<ResolveSessionResult> {
    const allowEarly = create === 'early'
    const target = resolved ?? (await this.findMeetingTarget(id, kind, now))
    if (target === undefined) return { error: 'not-found' }
    const series = target.kind === 'meeting' ? target.series : undefined
    const queries = await this.sessionQueries(target, series)
    const overrides =
      target.kind === 'event' ? (target.overrides ?? (await this.occurrenceOverrides(target.master, now))) : []

    // Bounded: each turn either returns or loses the notMatch to another creator, whose session
    // the next lookup then finds.
    for (let attempt = 0; attempt < 5; attempt++) {
      let live: MeetingMinutes | undefined
      for (const query of queries) {
        live = await this.client.findOne(love.class.MeetingMinutes, {
          ...query,
          status: { $in: LIVE_MEETING_STATUSES }
        })
        if (live !== undefined) break
      }

      // A permanent meeting has no occurrence to wait for: it is open whenever someone starts it.
      let occurrence: Timestamp | undefined
      let pin: Timestamp | undefined
      const oneOffDate =
        series !== undefined && ((series as ReccuringEvent).rules?.length ?? 0) === 0 ? series.date : undefined
      const movedOneOff = oneOffDate !== undefined && live?.occurrence !== undefined && live.occurrence !== oneOffDate
      if (target.kind === 'event') {
        const { current, next: scheduledNext } = resolveOccurrence(target.master, now, overrides)
        const next =
          scheduledNext ??
          (((target.master as ReccuringEvent).rules?.length ?? 0) === 0 &&
          ((target.master as ReccuringEvent).rdate?.length ?? 0) === 0 &&
          target.master.date > now
            ? target.master.date
            : undefined)
        if (
          current === undefined &&
          live !== undefined &&
          next !== undefined &&
          live.occurrence === occurrencePin(next, overrides)
        ) {
          return { meeting: live }
        }
        occurrence = current ?? (allowEarly ? next : undefined)
        if (occurrence === undefined) return { error: 'no-occurrence', nextOccurrence: next }
        // What a session is pinned to: the moved occurrence keeps its original start.
        pin = occurrencePin(occurrence, overrides)
      } else if (live === undefined || movedOneOff) {
        // A permanent meeting with a series is pinned to the occurrence it is opened in: that pair is
        // what the calendar's cancel and move go by.
        if (series !== undefined) {
          // A repeating series is open at any hour; a one-off runs once, around its own event's time.
          if (((series as ReccuringEvent).rules?.length ?? 0) === 0) {
            const ends = series.date + ((series.dueDate ?? series.date) - series.date)
            if (
              (!allowEarly && now < series.date - SCHEDULED_JOIN_LEAD_MS) ||
              now >= ends + SCHEDULED_MEETING_WINDOW_MS
            ) {
              return { error: 'no-occurrence', nextOccurrence: series.date }
            }
          }
          const seriesOverrides = target.overrides ?? []
          const { current, next } = resolveOccurrence(series, now, seriesOverrides)
          if (allowEarly && oneOffDate === undefined && current === undefined && next === undefined) {
            return { error: 'no-occurrence' }
          }
          pin = occurrencePin(current ?? (allowEarly ? (next ?? oneOffDate) : undefined), seriesOverrides)
        }
      }

      if (live !== undefined) {
        // A session of another slot means the meeting moved; the next join replaces it, so the
        // same link opens the new time; an unpinned session predates the field and is kept.
        if ((target.kind === 'meeting' && !movedOneOff) || live.occurrence === undefined || live.occurrence === pin) {
          return { meeting: live }
        }
        // Only a caller who is about to join may end it: a lobby merely looking must not.
        if (create === false) return { error: 'not-started', occurrence }
        this.ctx.info('Meeting moved, replacing the session of the old slot', {
          meeting: live._id,
          pointer: target.pointer,
          previousOccurrence: live.occurrence,
          occurrence: pin
        })
        await this.finishMeeting(live._id, now)
      }

      if (create === false) return { error: 'not-started', occurrence }

      const created = await this.createSession(target, pin, queries)
      if (created !== undefined) return { meeting: created, created: true }
    }
    return { error: 'conflict' }
  }

  private async createSession (
    target: MeetingTarget,
    occurrence: Timestamp | undefined,
    queries: Array<DocumentQuery<MeetingMinutes>>
  ): Promise<MeetingMinutes | undefined> {
    const master = target.kind === 'event' ? target.master : undefined
    const parent = target.kind === 'meeting' ? target.meeting : undefined
    const hierarchy = (await this.getTxOps()).getHierarchy()
    const link = master !== undefined ? hierarchy.asIf(master, love.mixin.MeetingEventLink) : undefined

    let members: AccountUuid[]
    let owners: AccountUuid[]
    if (parent !== undefined) {
      members = parent.members
      owners = parent.owners ?? []
    } else {
      members = await this.accountsOf((master?.participants ?? []) as Ref<Person>[])
      const owner = await this.accountOfSocialId(master?.user ?? master?.createdBy ?? master?.modifiedBy)
      owners = owner !== undefined ? [owner] : []
    }

    const ops = await this.getTxOps()
    const apply = ops.apply(`love_session_${target.pointer}`)
    // Loses to a concurrent creator instead of opening a second session for the same meeting. One
    // call per key: the adapter has no `$or`, and a meeting with a series can be reached by both.
    for (const query of queries) {
      apply.notMatch(love.class.MeetingMinutes, {
        ...query,
        status: { $in: LIVE_MEETING_STATUSES }
      })
    }

    const _id = generateId<MeetingMinutes>()
    await apply.createDoc(
      love.class.MeetingMinutes,
      _id,
      {
        name: target.title,
        description: '',
        private: parent?.private ?? link?.private ?? false,
        archived: false,
        members,
        owners,
        descriptionRef: null,
        summary: null,
        // Meeting sessions use the service room; legacy event-only sessions keep their configured room.
        roomId: parent !== undefined ? love.ids.ScheduledRoom : (link?.room ?? love.ids.ScheduledRoom),
        status: MeetingStatus.Pending,
        transcriptionState: TranscriptionState.NotStarted,
        recordingState: RecordingState.NotStarted,
        language: parent?.language ?? link?.language ?? 'en',
        startWithRecording: parent?.startWithRecording ?? link?.startWithRecording ?? false,
        startWithTranscription: parent?.startWithTranscription ?? link?.startWithTranscription ?? false,
        ...(parent !== undefined
          ? { meeting: parent._id, ...(occurrence !== undefined ? { occurrence } : {}) }
          : { eventId: target.pointer, occurrence })
      },
      _id
    )

    const { result } = await apply.commit()
    if (!result) return undefined
    return await this.client.findOne(love.class.MeetingMinutes, { _id })
  }

  private txOps?: TxOperations

  // Same REST endpoint as `client`, wrapped so that `apply()`/`notMatch()` are available.
  private async getTxOps (): Promise<TxOperations> {
    if (this.txOps === undefined) {
      const token = generateToken(systemAccountUuid, this.workspace, { service: 'love' })
      this.txOps = await getTxOperations(token, this.workspace)
    }
    return this.txOps
  }

  /** Members of a session are the people invited to the series. */
  private async accountsOf (persons: Ref<Person>[]): Promise<AccountUuid[]> {
    if (persons.length === 0) return []
    const docs = await this.client.findAll(contact.class.Person, { _id: { $in: persons } })
    return docs.map((it) => it.personUuid).filter((it): it is AccountUuid => it != null)
  }

  private async accountOfSocialId (socialId: PersonId | undefined): Promise<AccountUuid | undefined> {
    if (socialId === undefined) return undefined
    const identity = await this.client.findOne(contact.class.SocialIdentity, { _id: socialId as SocialIdentityRef })
    if (identity === undefined) return undefined
    const persons = await this.accountsOf([identity.attachedTo])
    return persons[0]
  }

  /**
   * Returns the Person ref of the Office's owner if `roomRef` points to an
   * Office, otherwise `undefined`.
   */
  async findOfficeOwner (roomRef: Ref<Room>): Promise<Ref<Person> | undefined> {
    try {
      const office = await this.client.findOne(love.class.Office, { _id: roomRef as Ref<Office> })
      return office?.person ?? undefined
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findOfficeOwner] Failed', { error: err?.message ?? String(err), roomRef })
      return undefined
    }
  }

  /**
   * Find all ParticipantInfo entries for a given meeting.
   */
  async findParticipantInfosByMeeting (meeting: Ref<MeetingMinutes>): Promise<ParticipantInfo[]> {
    try {
      return await this.client.findAll(love.class.ParticipantInfo, { meeting })
    } catch (err: any) {
      return []
    }
  }

  /** The Person behind an account, so an endpoint never has to trust a person ref sent by a client. */
  async findPersonByAccount (account: AccountUuid): Promise<Ref<Person> | undefined> {
    try {
      const persons = await this.client.findAll(contact.class.Person, {
        personUuid: account
      })
      return persons[0]?._id
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findPersonByAccount] Failed', {
        error: err?.message ?? String(err),
        account
      })
      return undefined
    }
  }

  /** Every seat this person holds - one row per meeting they are still counted in. */
  async findParticipantInfosByPerson (person: Ref<Person>): Promise<ParticipantInfo[]> {
    try {
      return await this.client.findAll(love.class.ParticipantInfo, { person })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findParticipantInfosByPerson] Failed', {
        error: err?.message ?? String(err),
        person
      })
      return []
    }
  }

  /**
   * Remove a ParticipantInfo entry by its document ID.
   */
  async removeParticipantInfoById (participantInfoId: Ref<ParticipantInfo>): Promise<void> {
    try {
      const info = await this.client.findOne(love.class.ParticipantInfo, { _id: participantInfoId })
      if (info !== undefined) {
        await this.client.remove(info)
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.removeParticipantInfoById] Failed', {
        error: err?.message ?? String(err),
        participantInfoId
      })
    }
  }

  // PendingRecording management

  /**
   * Reserves the meeting+format slot before the egress call. The running-recording check and the
   * insert reach the transactor as one TxApplyIf under a per-slot scope, so two callers racing - two
   * love replicas included - cannot both pass. `undefined` when the slot is taken or the write failed.
   */
  async createPendingRecording (params: {
    meeting: Ref<MeetingMinutes>
    format: RecordingFormat
    roomName: string
    name: string
    /** A reservation still waiting for its egress id holds the slot only if it is younger than this. */
    reservedAfter: Timestamp
  }): Promise<Ref<PendingRecording> | undefined> {
    const meetingDoc = await this.client.findOne(love.class.MeetingMinutes, { _id: params.meeting })
    if (meetingDoc === undefined) {
      this.ctx.error('[WorkspaceClient.createPendingRecording] Meeting not found', { meeting: params.meeting })
      return undefined
    }

    const factory = new TxFactory(core.account.System)
    const create = factory.createTxCollectionCUD(
      meetingDoc._class,
      meetingDoc._id,
      meetingDoc._id,
      'recordings',
      factory.createTxCreateDoc<PendingRecording>(love.class.PendingRecording, meetingDoc._id, {
        format: params.format,
        startedAt: Date.now(),
        roomName: params.roomName,
        name: params.name,
        status: 'active'
      } as unknown as Data<PendingRecording>)
    )
    // Same predicate as RecordingProcessor.findRunningRecording, one clause each: notMatch has no $or.
    const holding = { attachedTo: meetingDoc._id, format: params.format }
    const alive: Array<DocumentQuery<PendingRecording>> = [
      { status: { $in: ['active', 'completed'] }, egressId: { $exists: true } },
      { status: { $in: ['active', 'completed'] }, startedAt: { $gt: params.reservedAfter } },
      // Rows written before `status` existed count as running too, exactly as findRunningRecording
      // reads them - including the age check, or a stale one blocks the meeting forever.
      { status: { $exists: false }, egressId: { $exists: true } },
      { status: { $exists: false }, startedAt: { $gt: params.reservedAfter } }
    ]
    const applyIf = factory.createTxApplyIf(
      core.space.Tx,
      `love:recording:${meetingDoc._id}:${params.format}`,
      [],
      alive.map((query) => ({ _class: love.class.PendingRecording, query: { ...holding, ...query } })) as Array<
        DocumentClassQuery<Doc>
      >,
      [create],
      undefined
    )
    // A throw stays a throw: `undefined` means somebody else holds the slot, and a caller told that
    // drops the recording for good.
    const result = (await this.client.tx(applyIf)) as TxApplyResult
    if (!result.success) {
      this.ctx.info('[WorkspaceClient.createPendingRecording] Slot already held', {
        meeting: params.meeting,
        format: params.format
      })
      return undefined
    }
    const docId = create.objectId as Ref<PendingRecording>
    this.ctx.info('[WorkspaceClient.createPendingRecording] Created', {
      docId,
      meeting: params.meeting,
      format: params.format,
      roomName: params.roomName,
      name: params.name
    })
    return docId
  }

  /**
   * Find a PendingRecording by its egress ID.
   */
  async findPendingRecordingByEgressId (egressId: string): Promise<PendingRecording | undefined> {
    try {
      return await this.client.findOne(love.class.PendingRecording, { egressId })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findPendingRecordingByEgressId] Failed', {
        error: err?.message ?? String(err),
        egressId
      })
      return undefined
    }
  }

  /**
   * Find all PendingRecording entries for a given meeting.
   */
  /** Throws on failure: every caller reads an empty list as "no recording is running". */
  async findPendingRecordingsByMeeting (meeting: Ref<MeetingMinutes>): Promise<PendingRecording[]> {
    return await this.client.findAll(love.class.PendingRecording, { attachedTo: meeting })
  }

  /**
   * Remove a PendingRecording document by its egress ID and return the removed document.
   * Called when egress (recording) ends.
   */
  async removePendingRecording (pendingRecording: PendingRecording): Promise<void> {
    try {
      await this.client.remove(pendingRecording)
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.removePendingRecordingByEgressId] Failed', {
        error: err?.message ?? String(err)
      })
      return undefined
    }
  }

  /**
   * Mark a PendingRecording as cancelled.
   * Called when recording is stopped by user before egress completes.
   */
  async cancelPendingRecording (pendingRecording: PendingRecording): Promise<void> {
    try {
      await this.client.update(pendingRecording, { status: 'cancelled' })
      this.ctx.info('[WorkspaceClient.cancelPendingRecording] Marked as cancelled', {
        docId: pendingRecording._id,
        egressId: pendingRecording.egressId,
        format: pendingRecording.format
      })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.cancelPendingRecording] Failed', {
        error: err?.message ?? String(err),
        docId: pendingRecording._id
      })
    }
  }

  /**
   * Update a PendingRecording's size (called during egress_updated webhooks).
   */
  async updatePendingRecordingSize (egressId: string, size: number): Promise<void> {
    try {
      const pending = await this.client.findOne(love.class.PendingRecording, { egressId })
      if (pending !== undefined) {
        await this.client.update(pending, { size })
        this.ctx.info('[WorkspaceClient.updatePendingRecordingSize] Updated', {
          docId: pending._id,
          egressId,
          size
        })
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.updatePendingRecordingSize] Failed', {
        error: err?.message ?? String(err),
        egressId,
        size
      })
    }
  }

  async updateMeetingTranscriptionState (meetingId: Ref<MeetingMinutes>, state: TranscriptionState): Promise<void> {
    try {
      const meetingDoc = await this.client.findOne(love.class.MeetingMinutes, { _id: meetingId })
      if (meetingDoc === undefined || meetingDoc.transcriptionState === state) return
      await this.client.update(meetingDoc, { transcriptionState: state })
      this.ctx.info('[WorkspaceClient.updateMeetingTranscriptionState] Updated', { meeting: meetingId, state })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.updateMeetingTranscriptionState] Failed', {
        error: err?.message ?? String(err),
        meeting: meetingId,
        state
      })
    }
  }

  /**
   * Update MeetingMinutes recording state.
   */
  async updateMeetingRecordingState (meetingDoc: MeetingMinutes, state: RecordingState): Promise<void> {
    try {
      await this.client.update(meetingDoc, { recordingState: state })
      this.ctx.info('[WorkspaceClient.updateMeetingRecordingState] Updated', { meeting: meetingDoc._id, state })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.updateMeetingRecordingState] Failed', {
        error: err?.message ?? String(err),
        meeting: meetingDoc._id,
        state
      })
    }
  }

  // Returns the status the reservation had when the egress id landed: `cancelled` means
  // stop was pressed while the egress was still coming up.
  async setPendingRecordingEgressId (
    pendingId: Ref<PendingRecording>,
    egressId: string
  ): Promise<RecordingStatus | undefined> {
    try {
      const pending = await this.client.findOne(love.class.PendingRecording, { _id: pendingId })
      if (pending === undefined) return undefined
      await this.client.update(pending, { egressId })
      return pending.status
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.setPendingRecordingEgressId] Failed', {
        error: err?.message ?? String(err),
        pendingId,
        egressId
      })
      return undefined
    }
  }

  /**
   * Remove a PendingRecording document by its document ID.
   */
  async removePendingRecordingById (pendingId: Ref<PendingRecording>): Promise<void> {
    try {
      const pending = await this.client.findOne(love.class.PendingRecording, { _id: pendingId })
      if (pending !== undefined) {
        await this.client.remove(pending)
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.removePendingRecordingById] Failed', {
        error: err?.message ?? String(err),
        pendingId
      })
    }
  }

  /**
   * Find the first active PendingRecording for a meeting.
   */
  async findActivePendingRecording (meeting: Ref<MeetingMinutes>): Promise<PendingRecording | undefined> {
    try {
      return await this.client.findOne(love.class.PendingRecording, { attachedTo: meeting })
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.findActivePendingRecording] Failed', {
        error: err?.message ?? String(err),
        meeting
      })
      return undefined
    }
  }

  /** Clean up orphaned PendingRecording entries that reference finished meetings. */
  async cleanupOrphanedPendingRecordings (): Promise<void> {
    try {
      // Find all PendingRecording entries first
      const allPendingRecordings = await this.client.findAll(love.class.PendingRecording, {})

      if (allPendingRecordings.length === 0) {
        return
      }

      // Get unique meeting IDs from PendingRecording entries
      const meetingIds = [...new Set(allPendingRecordings.map((rec) => rec.attachedTo as Ref<MeetingMinutes>))]

      // Find which of these meetings are finished
      const finishedMeetings = await this.client.findAll(love.class.MeetingMinutes, {
        _id: { $in: meetingIds },
        status: MeetingStatus.Finished
      })

      const finishedMeetingIds = new Set(finishedMeetings.map((m) => m._id))

      // Remove PendingRecording entries that reference finished meetings
      let removedCount = 0
      for (const rec of allPendingRecordings) {
        if (finishedMeetingIds.has(rec.attachedTo as Ref<MeetingMinutes>)) {
          await this.client.remove(rec)
          removedCount++
          this.ctx.info('[WorkspaceClient.cleanupOrphanedPendingRecordings] Removed orphaned PendingRecording', {
            recordingId: rec._id,
            meeting: rec.attachedTo,
            format: rec.format,
            egressId: rec.egressId
          })
        }
      }

      if (removedCount > 0) {
        this.ctx.info('[WorkspaceClient.cleanupOrphanedPendingRecordings] Cleaned up orphaned recordings', {
          count: removedCount
        })
      }
    } catch (err: any) {
      this.ctx.error('[WorkspaceClient.cleanupOrphanedPendingRecordings] Failed', {
        error: err?.message ?? String(err)
      })
    }
  }
}
