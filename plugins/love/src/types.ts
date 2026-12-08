import { Event, Schedule } from '@hcengineering/calendar'
import { Person } from '@hcengineering/contact'
import {
  AccountUuid,
  AttachedDoc,
  Doc,
  MarkupBlobRef,
  Rank,
  Ref,
  Space,
  Timestamp,
  WorkspaceUuid
} from '@hcengineering/core'
import { Preference } from '@hcengineering/preference'

export enum RoomType {
  Video,
  Audio,
  Reception,
  // The one service room every scheduled meeting runs in - it holds no place on a floor grid,
  // sessions are told apart by MeetingMinutes, not by the room.
  Scheduled
}

export interface Floor extends Doc {
  name: string
  /**
   * Manual position in the office navigator, a LexoRank. A drop writes the moved floor only, its
   * neighbours keep their values. Floors without one sort after the ranked ones, by name.
   */
  rank?: Rank
}

/**
 * Transcription state for MeetingMinutes - stored in DB as activity status
 */
export enum TranscriptionState {
  NotStarted = 0,
  Transcribing = 1,
  Finished = 2
}

/**
 * Recording state for MeetingMinutes - stored in DB as activity status
 */
export enum RecordingState {
  NotStarted = 0,
  Recording = 1,
  Finished = 2
}

export type RoomLanguage =
  | 'bg'
  | 'ca'
  | 'zh'
  | 'zh-TW'
  | 'zh-HK'
  | 'cs'
  | 'da'
  | 'nl'
  | 'en'
  | 'en-US'
  | 'en-AU'
  | 'en-GB'
  | 'en-NZ'
  | 'en-IN'
  | 'et'
  | 'fi'
  | 'nl-BE'
  | 'fr'
  | 'fr-CA'
  | 'de'
  | 'de-CH'
  | 'el'
  | 'hi'
  | 'hu'
  | 'id'
  | 'it'
  | 'ja'
  | 'ko'
  | 'lv'
  | 'lt'
  | 'ms'
  | 'no'
  | 'pl'
  | 'pt'
  | 'pt-br'
  | 'pt-PT'
  | 'ro'
  | 'ru'
  | 'sk'
  | 'es'
  | 'es-419'
  | 'sv'
  | 'th'
  | 'tr'
  | 'uk'
  | 'vi'

export interface RoomMetadata {
  projectKey?: string
  workspaceId?: WorkspaceUuid
  meetingId?: Ref<MeetingMinutes>
  language?: RoomLanguage

  // Status for operations
  transcription?: boolean
  recording?: boolean

  /** When the office owner left. Set by the love webhook, cleared once they are back. */
  ownerLeftAt?: number

  /** When the last human left an agent-only room. Set by the love polling, cleared once anyone is back. */
  humansLeftAt?: number
}

export interface ParticipantMetadata {
  isGuest?: boolean
  x?: number
  y?: number
}

export interface Room extends Doc {
  name: string
  type: RoomType
  floor: Ref<Floor>
  width: number
  height: number
  x: number
  y: number
  language: RoomLanguage
  startWithTranscription: boolean
  startWithRecording: boolean
  startPrivate: boolean
  description: MarkupBlobRef | null
  attachments?: number
  messages?: number
}

export interface Office extends Room {
  person: Ref<Person> | null
}

// transient data for status
export interface ParticipantInfo extends Doc {
  kind: 'user' | 'agent'
  // isActive: boolean (disabled until server connection to check it for all active meetings)
  person: Ref<Person>
  name: string
  meeting: Ref<MeetingMinutes>
  room?: Ref<Room>
  x: number
  y: number
  sessionId: string | null
  account: AccountUuid | null
}

export interface RoomInfo extends Doc {
  persons: Ref<Person>[]
  room: Ref<Room>
  isOffice: boolean
}

export interface MeetingAccess {
  /** Who may open a new session outside an occurrence window. */
  start: 'members' | 'link'
  /** How long the link outlives the series, ms; `null` - forever, from the last session's end
   *  and only with no future occurrence left - else a weekly meeting dies weekly. */
  afterTtl: number | null
  /** What the link gives access to once the series is over. */
  past: 'none' | 'last'
  /** Whether a guest may join at all; absent - open. A password not yet applied keeps it `closed`. */
  guestAccess?: 'open' | 'closed'
  /** pbkdf2-sha256 hash+salt, base64. Absent or null - no password. Written only by the love service. */
  guestPassword?: { hash: string, salt: string } | null
}

export const defaultMeetingAccess: MeetingAccess = {
  start: 'members',
  afterTtl: 7 * 24 * 60 * 60 * 1000,
  past: 'last'
}

/**
 * Meeting identity, mixed into calendar.class.Event. Lives on the series master only: a persisted
 * ReccuringInstance would carry its own `linkId`. Time and participants stay on the Event.
 */
export interface MeetingEventLink extends Event {
  /** Media mode of the session. Used to be taken from Room.type. */
  type?: RoomType.Video | RoomType.Audio

  /** The room the meeting takes place in. Absent: the session runs in the workspace service room. */
  room?: Ref<Room>

  /** shortId of the permanent link. Absent until the link is first issued. */
  linkId?: string
  /** Bumping it revokes the previous link: new payload, new shortId. */
  linkVersion?: number

  /** Named `meetingAccess`, not `access`: `Event.access` is already the calendar's AccessLevel. */
  meetingAccess?: MeetingAccess

  /** Privacy of future sessions. Drives the Busy badge on the service floor. */
  private?: boolean
  language?: RoomLanguage
  startWithRecording?: boolean
  startWithTranscription?: boolean

  /** Lead time of the meeting reminder in msec; absent or 0 turns the reminder off. */
  reminderBefore?: number

  /** Copy of `PermanentMeeting.group`: a viewlet groups by an attribute of its own class only. */
  group?: Ref<MeetingGroup>

  /** The permanent meeting the series belongs to, so renaming one renames the other. */
  permanentMeeting?: Ref<PermanentMeeting>

  /**
   * Made in the Planner: such a series lives in the personal calendar, so the Planner reads it.
   * A meeting made in the meetings section has no flag and is kept out of the Planner.
   */
  planner?: boolean
}

export interface MeetingSchedule extends Schedule {
  room: Ref<Room>
  /** Set when the recording of a public schedule is also a permanent meeting: a schedule carries no
   *  `eventId`, so it points at the meeting itself instead of a series. */
  meetingId?: Ref<PermanentMeeting>
}

export interface DevicesPreference extends Preference {
  micEnabled: boolean
  noiseCancellation: boolean
  blurRadius: number
  camEnabled: boolean
  // Alert when the user talks while muted. Undefined = enabled (opt-out).
  speakingWhileMutedAlert?: boolean
}

export enum MeetingStatus {
  Active = 0,
  Finished = 1,
  Pending = 2
}

export const transcriptionStateLabel = {
  [TranscriptionState.NotStarted]: 'NotStarted',
  [TranscriptionState.Transcribing]: 'Transcribing',
  [TranscriptionState.Finished]: 'Finished'
}

export const recordingStateLabel = {
  [RecordingState.NotStarted]: 'NotStarted',
  [RecordingState.Recording]: 'Recording',
  [RecordingState.Finished]: 'Finished'
}

// Meeting minutes - now extends Space for access control
export interface MeetingMinutes extends Space {
  // Rich description (MarkupBlobRef) - should sync with Space description
  descriptionRef: MarkupBlobRef | null

  summary: MarkupBlobRef | null

  status: MeetingStatus
  transcriptionState: TranscriptionState
  recordingState: RecordingState
  meetingEnd?: Timestamp

  transcription?: number
  messages?: number
  attachments?: number
  /** Number of active recordings (PendingRecording collection) */
  recordings?: number

  /** Reference to the room where meeting takes place (optional, for navigation) */
  roomId?: Ref<Room>

  /** eventId of the master event this session belongs to. Undefined for an ad-hoc meeting. */
  eventId?: string
  /** The permanent meeting this session belongs to - the counterpart of `eventId` for F4. */
  meeting?: Ref<PermanentMeeting>
  /** Start of the occurrence the session is pinned to - `originalStartTime`, not the actual
   *  start: a moved occurrence keeps the series history stitched to its original point. */
  occurrence?: Timestamp

  language: RoomLanguage

  // If defined, should start with recording
  startWithRecording?: boolean
  // If defined, should start with transcription
  startWithTranscription?: boolean

  traceId?: string
}

/**
 * A meeting with a name and no time: every start opens its own `MeetingMinutes` session, while
 * documents and chat live here, on the parent, so they outlive the sessions (F4).
 */
export interface PermanentMeeting extends Space {
  /** The meeting's own document. Sessions keep their own minutes. */
  descriptionRef: MarkupBlobRef | null

  /** Media mode of every session opened from here. */
  type: RoomType.Video | RoomType.Audio
  language: RoomLanguage
  startWithRecording?: boolean
  startWithTranscription?: boolean

  /** How often the meeting is held, in ms. Set when the meeting is created from the planner. */
  repeatEvery?: number

  /**
   * Whether the meeting is also a series in the calendar and the planner. Undefined means yes: a
   * meeting created before the flag existed always had its series.
   */
  calendar?: boolean
  /**
   * Whether the series lives in the personal calendar of the Planner. Undefined means it lives in
   * the meetings calendar of the section.
   */
  planner?: boolean
  /**
   * Start of the schedule kept on the meeting itself. A meeting with a series keeps it there; this
   * copy is what the "next meeting" column reads when the meeting was not put into the calendar.
   */
  startDate?: Timestamp
  /** Length of a one-off meeting in ms: with no series nothing else says when it ends. */
  duration?: number
  /** Room the session of a one-off meeting runs in; a permanent meeting owns no room. */
  room?: Ref<Room>
  /** Time zone of `startDate`, so a meeting without a series still shows its local time. */
  timeZone?: string

  /**
   * The calendar event of the meeting, kept on the meeting itself. Absent means the meeting lives
   * in the list only: nothing to show in the calendar and nothing for the row to mark as scheduled.
   */
  event?: Ref<Event>

  /** shortId of the permanent link. Absent until the link is first issued. */
  linkId?: string
  /** Bumping it revokes the previous link: new payload, new shortId. */
  linkVersion?: number
  /** Only `start` applies here: with no series there is nothing for `afterTtl`/`past` to follow. */
  meetingAccess?: MeetingAccess

  /** Lead time of the reminder in ms for a meeting with no series; absent or 0 turns it off. */
  reminderBefore?: number

  /** Flat group of the meetings list. */
  group?: Ref<MeetingGroup>
  /** Position inside the group: a LexoRank the list sorts by and a drop rewrites. */
  rank?: Rank

  messages?: number
  attachments?: number
}

/**
 * @public
 *
 * A flat named group of permanent meetings. A group belongs to the person who made it, so a
 * meeting somebody else created is kept in the group's own list instead.
 */
export interface MeetingGroup extends Doc {
  name: string
  rank?: Rank
  /**
   * Meetings of other people this group holds. A meeting carries the group its author gave it, and
   * that field is the author's alone - grouping a meeting of somebody else puts its id here.
   */
  meetings?: Ref<PermanentMeeting>[]
}

/**
 * Recording format type for PendingRecording
 */
export type RecordingFormat = 'video' | 'audio'

/**
 * Recording status for PendingRecording
 */
export type RecordingStatus = 'active' | 'cancelled' | 'completed'

/**
 * Pending recording document created when recording starts.
 * Used to track in-progress recordings until they complete (egress_ended).
 * Attached to MeetingMinutes as a collection to show recording progress in UI.
 */
export interface PendingRecording extends AttachedDoc {
  /** LiveKit egress ID for this recording (set when egress_started webhook arrives) */
  egressId?: string
  /** Recording format: video (room composite) or audio (track) */
  format: RecordingFormat
  /** When the recording started (Unix timestamp in milliseconds) */
  startedAt: Timestamp
  /** Room name from LiveKit (contains workspace and meetingId) */
  roomName: string
  /** Display name for the recording file (e.g., "Room_2024-01-15_12-30-00.mp4") */
  name: string
  /** Current size in bytes (updated via egress_updated webhooks) */
  size?: number
  /** Recording status: active, cancelled (stopping), or completed */
  status: RecordingStatus
}

/**
 * User meeting invite - stored in user's personal space.
 * Lives in DOMAIN_TRANSIENT with TransientTTL=30s; sender refreshes the
 * TTL via a 15s heartbeat (no-op update) while still calling.
 *
 * kind: 'invite-request' - created in sender's space, tracks outgoing invites.
 * kind: 'invite-response' - created in recipient's space (or each owner's
 *   space for a knock) by the server trigger.
 */
export interface UserMeetingInvite extends Doc {
  kind: 'invite-request' | 'invite-response'
  from: Ref<Person>
  to: Ref<Person>
  /** Existing meeting ref (A1, or set on Б by trigger after accept). */
  meeting?: Ref<MeetingMinutes>
  /**
   * Room ref — set ONLY for Б (knock) flow. Sender knows the room but not
   * the meeting; trigger uses it to fan-out to all owners of the active
   * private meeting in that room.
   */
  room?: Ref<Room>
  status: 'pending' | 'accepted' | 'declined'
  /**
   * Recipient's browser session ID set on accept. Multi-tab guard: only
   * the tab whose `presentation.metadata.SessionId` matches this value
   * auto-joins the meeting.
   */
  acceptedSessionId?: string
  /**
   * Sender's browser session ID set when the request is created. Multi-tab
   * guard for the sender: only the tab that started the call reacts to the
   * accept (joins, or creates the A2 meeting).
   */
  senderSessionId?: string
}
