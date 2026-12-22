import type { TRoom as Room, TPermanentMeeting as PermanentMeeting } from './model'

import { AttachedDoc, MarkupBlobRef, Ref, Space, Timestamp, WorkspaceUuid } from '@hcengineering/core'

export enum RoomType {
  Video,
  Audio,
  Reception,
  // The one service room every scheduled meeting runs in - it holds no place on a floor grid,
  // sessions are told apart by MeetingMinutes, not by the room.
  Scheduled
}

export type { TFloor as Floor } from './model'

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

export type { TRoom as Room } from './model'

export type { TOffice as Office } from './model'

// transient data for status
export type { TParticipantInfo as ParticipantInfo } from './model'

export type { TRoomInfo as RoomInfo } from './model'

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
export type { TMeeting as MeetingEventLink } from './model'

export type { TMeetingSchedule as MeetingSchedule } from './model'

export type { TDevicesPreference as DevicesPreference } from './model'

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
export type { TPermanentMeeting as PermanentMeeting } from './model'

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
export type { TUserMeetingInvite as UserMeetingInvite } from './model'
