//
// Copyright © 2024 Hardcore Engineering Inc.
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

import type { Event, Schedule } from '@hcengineering/calendar'
import {
  type Doc,
  type Space,
  AccountRole,
  type CollectionSize,
  type Domain,
  type MarkupBlobRef,
  type Rank,
  type Ref,
  type Timestamp,
  DOMAIN_TRANSIENT,
  DateRangeMode,
  IndexKind,
  type AccountUuid,
  SocialIdType,
  DOMAIN_SPACE,
  SortingOrder
} from '@hcengineering/core'
import type { Preference } from '@hcengineering/preference'
import contact, { type Person } from '@hcengineering/contact'

import {
  type Floor,
  loveId,
  type MeetingMinutes,
  type MeetingStatus,
  type PendingRecording,
  type PermanentMeeting,
  type RecordingFormat,
  type Room,
  type MeetingAccess,
  type RoomLanguage,
  RoomType,
  type TranscriptionState,
  type RecordingState
} from './index'
import {
  type Builder,
  Collection,
  Collection as PropCollection,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeAny,
  TypeCollaborativeDoc,
  TypeDate,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX,
  TypeBoolean,
  Hidden,
  TypeNumber,
  TypeRank,
  ArrOf,
  TypeAccountUuid
} from '@hcengineering/model'
import calendar from '@hcengineering/calendar'
import core from '@hcengineering/core'
import type { TDoc } from '@hcengineering/model/core'
import preference from '@hcengineering/preference'
import presentation from '@hcengineering/view/presentation'
import view from '@hcengineering/view'
import { createAction, createAttributePresenter, showColorsViewOption } from '@hcengineering/view/model'
import { type OrderOption, type ViewOptionModel } from '@hcengineering/view'
import media from '@hcengineering/media'
import notification, { type MessageNotificationType, type TxNotificationType } from '@hcengineering/notification'
import { getEmbeddedLabel } from '@hcengineering/platform'
import setting from '@hcengineering/setting'
import workbench, { WidgetType } from '@hcengineering/workbench'
import activity, { type ActivityMessageControl } from '@hcengineering/activity'
import chunter from '@hcengineering/chunter'
import attachment from '@hcengineering/attachment'
import time, { type ToDo, type Todoable } from '@hcengineering/time'

import love from './index'

export { loveId } from '@hcengineering/love'
export const DOMAIN_LOVE = 'love' as Domain
export const DOMAIN_LOVE_PENDING = 'love-pending' as Domain
export const DOMAIN_MEETING_MINUTES = 'meeting-minutes' as Domain

export interface TRoom extends Doc {}
@Type(love.class.Room, core.class.Doc, DOMAIN_LOVE)
@UX(love.string.Room, love.icon.Love, undefined, undefined, undefined, undefined, 'name')
export abstract class TRoom {
  @Prop(TypeString(), core.string.Name)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeCollaborativeDoc(), core.string.Description)
  @Index(IndexKind.FullText)
  declare description: MarkupBlobRef | null

  @Prop(TypeRef(love.class.Floor), love.string.Floor)
  @ReadOnly()
  // @Index(IndexKind.Indexed)
  declare floor: Ref<Floor>

  @Prop(TypeString(), love.string.Language, { editor: love.component.RoomLanguageEditor })
  @Hidden()
  declare language: RoomLanguage

  @Prop(TypeBoolean(), love.string.StartWithTranscription, { editor: view.component.BinaryBooleanEditor })
  declare startWithTranscription: boolean

  @Prop(TypeBoolean(), love.string.StartWithRecording, { editor: view.component.BinaryBooleanEditor })
  declare startWithRecording: boolean

  @Prop(TypeBoolean(), love.string.StartPrivate, { editor: view.component.BinaryBooleanEditor })
  declare startPrivate: boolean

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(PropCollection(chunter.class.ChatMessage), activity.string.Messages)
  declare messages?: number

  declare type: RoomType

  declare width: number

  declare height: number

  declare x: number

  declare y: number
}

export interface TOffice extends Room {}
@Type(love.class.Office, love.class.Room)
@UX(love.string.Office, love.icon.Love)
export abstract class TOffice {
  @Prop(TypeRef(contact.mixin.Employee), contact.string.Employee)
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare person: Ref<Person> | null
}

export interface TFloor extends Doc {}
@Type(love.class.Floor, core.class.Doc, DOMAIN_LOVE)
export abstract class TFloor {
  // Drag-and-drop rewrites this LexoRank; the list sorts by it only. Floors made before the
  // list existed carry no rank and sort after the ranked ones.
  /**
   * Manual position in the office navigator, a LexoRank. A drop writes the moved floor only, its
   * neighbours keep their values. Floors without one sort after the ranked ones, by name.
   */
  @Prop(TypeRank(), love.string.MeetingOrder)
  @Hidden()
  @Index(IndexKind.Indexed)
  declare rank?: Rank

  declare name: string
}

export interface TParticipantInfo extends Doc {}
@Type(love.class.ParticipantInfo, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class TParticipantInfo {
  // isActive: boolean (disabled until server connection to check it for all active meetings)
  @Prop(TypeRef(contact.class.Person), getEmbeddedLabel('Person'))
  declare person: Ref<Person>

  @Prop(TypeRef(love.class.MeetingMinutes), love.string.MeetingMinutes)
  declare meeting: Ref<MeetingMinutes>

  @Prop(TypeRef(love.class.Room), love.string.Room)
  declare room?: Ref<Room>

  declare kind: 'user' | 'agent'

  declare name: string

  declare x: number

  declare y: number

  declare sessionId: string | null

  declare account: AccountUuid | null
}

export interface TPendingRecording extends PendingRecording {}
@Type(love.class.PendingRecording, core.class.AttachedDoc, DOMAIN_LOVE_PENDING)
export abstract class TPendingRecording {
  @Prop(TypeRef(love.class.MeetingMinutes), love.string.MeetingMinutes)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<MeetingMinutes>

  @Prop(TypeString(), love.string.Recording)
  declare format: RecordingFormat

  @Prop(TypeTimestamp(), love.string.MeetingStart)
  declare startedAt: Timestamp

  @Prop(TypeString(), core.string.Name)
  declare name: string

  @Prop(TypeNumber(), getEmbeddedLabel('Size'))
  declare size?: number

  @Prop(TypeString(), getEmbeddedLabel('Status'))
  declare status: 'active' | 'cancelled' | 'completed'
}

export interface TDevicesPreference extends Preference {}
@Type(love.class.DevicesPreference, preference.class.Preference)
export abstract class TDevicesPreference {
  declare micEnabled: boolean

  declare noiseCancellation: boolean

  declare blurRadius: number

  declare camEnabled: boolean

  // Alert when the user talks while muted. Undefined = enabled (opt-out).
  declare speakingWhileMutedAlert?: boolean
}

export interface TRoomInfo extends Doc {}
@Type(love.class.RoomInfo, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class TRoomInfo {
  declare persons: Ref<Person>[]

  declare room: Ref<Room>

  declare isOffice: boolean
}

export interface TMeeting extends Event {}
@Mixin(love.mixin.MeetingEventLink, calendar.class.Event)
export abstract class TMeeting {
  // The room the meeting takes place in. Absent means the session runs in the workspace service
  // room, which is where every meeting used to run before the room could be picked.
  /** The room the meeting takes place in. Absent: the session runs in the workspace service room. */
  @Prop(TypeRef(love.class.Room), love.string.Room)
  declare room?: Ref<Room>

  // shortId of the meeting link: absent until the link is first issued, replaced when a bump of
  // `linkVersion` revokes the previous one.

  /** Named `meetingAccess`, not `access`: `Event.access` is already the calendar's AccessLevel. */
  @Prop(TypeAny(love.component.MeetingAccessEditor, love.string.MeetingLinkSettings), love.string.MeetingLinkSettings, {
    editor: love.component.MeetingAccessEditor
  })
  declare meetingAccess?: MeetingAccess

  /** Privacy of future sessions. Drives the Busy badge on the service floor. */
  @Prop(TypeBoolean(), love.string.Private)
  declare private?: boolean

  @Prop(TypeString(), love.string.Language, { editor: love.component.RoomLanguageEditor })
  declare language?: RoomLanguage

  @Prop(TypeBoolean(), love.string.StartWithRecording)
  declare startWithRecording?: boolean

  @Prop(TypeBoolean(), love.string.StartWithTranscription)
  declare startWithTranscription?: boolean

  // Lead time of the meeting reminder in msec. Stored on the mixin, so a copy of the series and the
  // master agree on it: the reminder belongs to the meeting, not to one of its occurrences.

  /** The permanent meeting the series belongs to, so renaming one renames the other. */
  @Index(IndexKind.Indexed)
  declare permanentMeeting?: Ref<PermanentMeeting>

  // Made in the Planner: such a series lives in the personal calendar, so the Planner reads it.
  // A meeting made in the meetings section has no flag and is kept out of the Planner.
  /**
   * Made in the Planner: such a series lives in the personal calendar, so the Planner reads it.
   * A meeting made in the meetings section has no flag and is kept out of the Planner.
   */
  @Prop(TypeBoolean(), love.string.Meeting)
  declare planner?: boolean

  /** Media mode of the session. Used to be taken from Room.type. */
  declare type?: RoomType.Video | RoomType.Audio

  /** shortId of the permanent link. Absent until the link is first issued. */
  declare linkId?: string

  /** Bumping it revokes the previous link: new payload, new shortId. */
  declare linkVersion?: number

  /** Lead time of the meeting reminder in msec; absent or 0 turns the reminder off. */
  declare reminderBefore?: number
}

export interface TMeetingMinutes extends MeetingMinutes, Todoable {}
@Type(love.class.MeetingMinutes, core.class.Space, DOMAIN_SPACE)
@UX(
  love.string.MeetingMinutes,
  love.icon.MeetingMinutes,
  undefined,
  'createdOn',
  undefined,
  love.string.MeetingsMinutes,
  'name'
)
export abstract class TMeetingMinutes {
  // From TSpace we inherit: name, description, private, archived, members, owners

  // Note: description in Space is CollaborativeDoc, but we need MarkupBlobRef
  // Use descriptionRef for MarkupBlobRef storage
  @Prop(TypeCollaborativeDoc(), core.string.Description)
  @Index(IndexKind.FullText)
  declare descriptionRef: MarkupBlobRef | null

  @Prop(TypeCollaborativeDoc(), love.string.Summary, { editor: love.component.MeetingSummaryEditor })
  @Index(IndexKind.FullText)
  declare summary: MarkupBlobRef | null

  @Prop(TypeRef(love.class.Room), love.string.Room)
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare roomId?: Ref<Room>

  @Prop(TypeAny(love.component.MeetingMinutesStatusPresenter, love.string.Status), love.string.Status, {
    editor: love.component.MeetingMinutesStatusPresenter
  })
  @ReadOnly()
  declare status: MeetingStatus

  @Prop(
    TypeAny(love.component.MeetingMinutesTranscriptionStatePresenter, love.string.TranscriptionState),
    love.string.TranscriptionState,
    {
      editor: love.component.MeetingMinutesTranscriptionStatePresenter
    }
  )
  @ReadOnly()
  declare transcriptionState: TranscriptionState

  @Prop(
    TypeAny(love.component.MeetingMinutesRecordingStatePresenter, love.string.RecordingState),
    love.string.RecordingState,
    {
      editor: love.component.MeetingMinutesRecordingStatePresenter
    }
  )
  @ReadOnly()
  declare recordingState: RecordingState

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(Collection(love.class.PendingRecording), love.string.Recording, {
    collectionEditor: love.component.PendingRecordingPresenter
  })
  declare recordings?: number

  @Prop(PropCollection(chunter.class.ChatMessage), love.string.Transcription)
  declare transcription?: number

  @Prop(PropCollection(chunter.class.ChatMessage), activity.string.Messages)
  declare messages?: number

  @Prop(TypeDate(DateRangeMode.DATETIME), love.string.MeetingStart, { editor: view.component.DateTimePresenter })
  @ReadOnly()
  @Index(IndexKind.IndexedDsc)
  declare createdOn: Timestamp

  @Prop(TypeDate(DateRangeMode.DATETIME), love.string.MeetingEnd, { editor: view.component.DateTimePresenter })
  @ReadOnly()
  declare meetingEnd?: Timestamp

  @Prop(Collection(time.class.ToDo), getEmbeddedLabel('Action Items'))
  declare todos?: CollectionSize<ToDo>

  // The whole history of one series is fetched by eventId.
  @Index(IndexKind.Indexed)
  declare eventId?: string

  // The whole history of one permanent meeting is fetched by this ref.
  @Index(IndexKind.Indexed)
  declare meeting?: Ref<PermanentMeeting>

  @Prop(ArrOf(TypeAccountUuid()), love.string.Organizators, { editor: love.component.MeetingAccessAttributeEditor })
  declare owners: AccountUuid[]

  @Prop(ArrOf(TypeAccountUuid()), core.string.Members, { editor: love.component.MeetingAccessAttributeEditor })
  declare members: AccountUuid[]

  @Prop(TypeBoolean(), core.string.Private, { editor: love.component.MeetingPrivateEditor })
  declare private: boolean

  @Prop(TypeBoolean(), core.string.Archived, { editor: view.component.BinaryBooleanEditor })
  @Index(IndexKind.Indexed)
  declare archived: boolean
}

/**
 * A named meeting with no time. Sessions are opened per start and stay terminal; the document,
 * chat and files live here so they survive them (F4).
 */
export interface TPermanentMeeting extends Space {}
@Type(love.class.PermanentMeeting, core.class.Space, DOMAIN_SPACE)
@UX(love.string.Meeting, love.icon.MeetingMinutes, undefined, 'name', undefined, love.string.Meetings, 'name')
export abstract class TPermanentMeeting {
  // From TSpace: name, description, private, archived, members, owners.

  @Prop(TypeBoolean(), core.string.Private, { editor: view.component.BinaryBooleanEditor })
  declare private: boolean

  @Prop(TypeBoolean(), core.string.Archived, { editor: view.component.BinaryBooleanEditor })
  @Index(IndexKind.Indexed)
  declare archived: boolean

  /** The meeting's own document. Sessions keep their own minutes. */
  @Prop(TypeCollaborativeDoc(), core.string.Description)
  @Index(IndexKind.FullText)
  declare descriptionRef: MarkupBlobRef | null

  // Numeric enum, like Room.type: no @Prop, nothing in the UI enumerates it.

  @Prop(TypeBoolean(), love.string.StartWithRecording, { editor: view.component.BinaryBooleanEditor })
  declare startWithRecording?: boolean

  @Prop(TypeBoolean(), love.string.StartWithTranscription, { editor: view.component.BinaryBooleanEditor })
  declare startWithTranscription?: boolean

  // How often the meeting is held, for a permanent meeting created from the planner: the interval
  // the planner already knows (`Schedule.meetingInterval`) is copied here, so the meeting keeps it.
  /** How often the meeting is held, in ms. Set when the meeting is created from the planner. */
  @Prop(TypeNumber(), love.string.RepeatEvery, { editor: love.component.RepeatEveryEditor })
  declare repeatEvery?: number

  // Set when the meeting is a link and a row: no series, nothing in the calendar or Planner.
  // Undefined means "in the calendar", so a meeting made before the flag keeps its series.

  // The series lives in the personal calendar of the Planner: re-adding it after "hide from
  // calendar" has to put it back on the grid, not into the meetings calendar of the section.

  // The schedule kept on the meeting itself. A meeting with a series keeps it on the series; this
  // copy is what the "next meeting" column reads when there is no series to ask.
  /**
   * Start of the schedule kept on the meeting itself. A meeting with a series keeps it there; this
   * copy is what the "next meeting" column reads when the meeting was not put into the calendar.
   */
  @Prop(TypeDate(DateRangeMode.DATETIME), love.string.MeetingStart)
  @ReadOnly()
  declare startDate?: Timestamp

  // A one-off meeting has no series, so the document itself says when it ends.
  /** Length of a one-off meeting in ms: with no series nothing else says when it ends. */
  @Prop(TypeNumber(), love.string.Duration)
  declare duration?: number

  // The room a one-off meeting runs in. A permanent meeting owns no room: its sessions use the
  // workspace service room, so the field stays empty there.
  /** Room the session of a one-off meeting runs in; a permanent meeting owns no room. */
  @Prop(TypeRef(love.class.Room), love.string.Room)
  declare room?: Ref<Room>

  // Kept on the meeting itself: a query by the link mixin's nested field found nothing on some
  // adapters, so the writer could neither update nor remove the series.
  /**
   * The calendar event of the meeting, kept on the meeting itself. Absent means the meeting lives
   * in the list only: nothing to show in the calendar and nothing for the row to mark as scheduled.
   */
  @Prop(TypeRef(calendar.class.Event), love.string.MeetingScheduleSection, {
    editor: love.component.PermanentMeetingScheduleEditor
  })
  @Index(IndexKind.Indexed)
  declare event?: Ref<Event>

  /** shortId of the permanent link. Absent until the link is first issued. */
  @Hidden()
  declare linkId?: string

  /** Bumping it revokes the previous link: new payload, new shortId. */
  @Hidden()
  declare linkVersion?: number

  /** Only `start` applies here: with no series there is nothing for `afterTtl`/`past` to follow. */
  @Prop(TypeAny(love.component.MeetingAccessEditor, love.string.MeetingLinkSettings), love.string.MeetingLinkSettings, {
    editor: love.component.MeetingAccessEditor
  })
  declare meetingAccess?: MeetingAccess

  // Lead time of the reminder for a meeting with no series. A scheduled meeting keeps it on the
  // series mixin, so both places exist: this one is for the always-open room.
  /** Lead time of the reminder in ms for a meeting with no series; absent or 0 turns it off. */
  @Prop(TypeNumber(), love.string.RemindBefore, { editor: love.component.ReminderBeforeEditor })
  declare reminderBefore?: number

  @Prop(PropCollection(chunter.class.ChatMessage), activity.string.Messages)
  declare messages?: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  /** Media mode of every session opened from here. */
  declare type: RoomType.Video | RoomType.Audio

  declare language: RoomLanguage

  /**
   * Whether the meeting is also a series in the calendar and the planner. Undefined means yes: a
   * meeting created before the flag existed always had its series.
   */
  declare calendar?: boolean

  /**
   * Whether the series lives in the personal calendar of the Planner. Undefined means it lives in
   * the meetings calendar of the section.
   */
  declare planner?: boolean

  /** Time zone of `startDate`, so a meeting without a series still shows its local time. */
  declare timeZone?: string
}

export interface TMeetingSchedule extends Schedule {}
@Mixin(love.mixin.MeetingSchedule, calendar.class.Schedule)
export abstract class TMeetingSchedule {
  // Written when the schedule is saved: the booking path creates the meeting itself, because a
  // schedule has no `eventId` to hang a series on. Optional - schedules created earlier carry none.
  /** Set when the recording of a public schedule is also a permanent meeting: a schedule carries no
   *  `eventId`, so it points at the meeting itself instead of a series. */
  @Prop(TypeRef(love.class.PermanentMeeting), love.string.PermanentMeeting)
  declare meetingId?: Ref<PermanentMeeting>

  declare room: Ref<Room>
}

// Placeholder class so that the legacy `meeting-minutes` table is created/kept
// in the DB. Required to restore old backups that still ship this domain;
// the migration `meeting-minutes-to-space` then moves data into DOMAIN_SPACE.
export interface TLegacyMeetingMinutes extends TDoc {}
@Type(love.class.LegacyMeetingMinutes, core.class.Doc, DOMAIN_MEETING_MINUTES)
export abstract class TLegacyMeetingMinutes {}

export interface TUserMeetingInvite extends Doc {}
@Type(love.class.UserMeetingInvite, core.class.Doc, DOMAIN_TRANSIENT)
@UX(love.string.MeetingRequest, love.icon.Invite)
export abstract class TUserMeetingInvite {
  @Prop(TypeString(), love.string.Kind)
  @Index(IndexKind.Indexed)
  declare kind: 'invite-request' | 'invite-response'

  @Prop(TypeRef(contact.class.Person), love.string.From)
  @Index(IndexKind.Indexed)
  declare from: Ref<Person>

  @Prop(TypeRef(contact.class.Person), love.string.To)
  @Index(IndexKind.Indexed)
  declare to: Ref<Person>

  /** Existing meeting ref (A1, or set on Б by trigger after accept). */
  @Prop(TypeRef(love.class.MeetingMinutes), love.string.Meeting)
  declare meeting?: Ref<MeetingMinutes>

  /**
   * Room ref — set ONLY for Б (knock) flow. Sender knows the room but not
   * the meeting; trigger uses it to fan-out to all owners of the active
   * private meeting in that room.
   */
  @Prop(TypeRef(love.class.Room), love.string.Room)
  declare room?: Ref<Room>

  @Prop(TypeString(), love.string.Status)
  declare status: 'pending' | 'accepted' | 'declined'

  /**
   * Recipient's browser session ID set on accept. Multi-tab guard: only
   * the tab whose `presentation.metadata.SessionId` matches this value
   * auto-joins the meeting.
   */
  @Prop(TypeString(), getEmbeddedLabel('AcceptedSessionId'))
  @Hidden()
  declare acceptedSessionId?: string

  /**
   * Sender's browser session ID set when the request is created. Multi-tab
   * guard for the sender: only the tab that started the call reacts to the
   * accept (joins, or creates the A2 meeting).
   */
  @Prop(TypeString(), getEmbeddedLabel('SenderSessionId'))
  @Hidden()
  declare senderSessionId?: string
}

export default love

export function createModel (builder: Builder): void {
  builder.createModel(
    TRoom,
    TFloor,
    TOffice,
    TParticipantInfo,
    TPendingRecording,
    TDevicesPreference,
    TRoomInfo,
    TMeeting,
    TMeetingMinutes,
    TPermanentMeeting,
    TMeetingSchedule,
    TUserMeetingInvite,
    TLegacyMeetingMinutes
  )

  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: love.string.Office,
      icon: love.icon.Love,
      alias: loveId,
      hidden: false,
      position: 'top',
      hasNavigator: true,
      component: love.component.Main,
      order: 400
    },
    love.app.Love
  )

  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: love.string.Office,
      type: WidgetType.Fixed,
      icon: love.icon.Love,
      component: love.component.LoveWidget,
      accessLevel: AccountRole.DocGuest
    },
    love.ids.LoveWidget
  )

  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: love.string.Meeting,
      type: WidgetType.Flexible,
      icon: love.icon.Cam,
      component: love.component.MeetingWidget,
      switcherComponent: love.component.WidgetSwitcher
    },
    love.ids.MeetingWidget
  )

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: workbench.extensions.WorkbenchExtensions,
    component: love.component.WorkbenchExtension
  })

  // A meeting starts from a calendar event, and the Planner is where such an event is made:
  // the switch in the event form turns it into a meeting of the sections.
  builder.createDoc(presentation.class.DocCreateExtension, core.space.Model, {
    ofClass: calendar.class.Event,
    apply: love.function.CreateMeeting,
    components: {
      body: love.component.MeetingData
    }
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: calendar.extensions.EditEventExtensions,
    component: love.component.EditMeetingData
  })

  // Every calendar card of a meeting gets a join badge: the mixin is mirrored onto participant
  // copies, so the marker is visible to everyone in the series, not only to its owner.
  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: calendar.extensions.EventCardExtensions,
    component: love.component.MeetingEventBadge
  })

  builder.createDoc(presentation.class.DocCreateExtension, core.space.Model, {
    ofClass: calendar.class.Schedule,
    apply: love.function.CreateMeetingSchedule,
    components: {
      body: love.component.MeetingScheduleData
    }
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: calendar.extensions.EditScheduleExtensions,
    component: love.component.EditMeetingScheduleData
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: media.extension.StateContext,
    component: love.component.MediaPopupItemExt
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: media.extension.StateIndicator,
    component: love.component.SharingStateIndicator
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: media.extension.StateIndicator,
    component: love.component.SpeakingWhileMutedIndicator
  })

  builder.createDoc(
    setting.class.SettingsCategory,
    core.space.Model,
    {
      name: loveId,
      label: love.string.Office,
      icon: love.icon.Love,
      component: love.component.Settings,
      group: 'settings-account',
      role: AccountRole.Guest,
      feature: 'love',
      order: 1600
    },
    love.ids.Settings
  )

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: love.string.Office,
      icon: love.icon.Love
    },
    love.ids.LoveNotificationGroup
  )

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_LOVE,
    disabled: [{ space: 1 }, { modifiedOn: 1 }, { modifiedBy: 1 }, { createdBy: 1 }, { createdOn: -1 }]
  })

  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: love.string.Office, visible: true },
    love.category.Office
  )

  createAction(
    builder,
    {
      action: love.actionImpl.ToggleMic,
      label: love.string.Microphone,
      icon: love.icon.Mic,
      keyBinding: ['Meta + keyD'],
      category: love.category.Office,
      allowedForEditableContent: 'always',
      input: 'none',
      target: core.class.Doc,
      context: {
        mode: ['workbench', 'browser', 'panel', 'editor', 'input']
      }
    },
    love.action.ToggleMic
  )

  createAction(
    builder,
    {
      action: love.actionImpl.ToggleVideo,
      label: love.string.Camera,
      icon: love.icon.Cam,
      allowedForEditableContent: 'always',
      keyBinding: ['Meta + keyE'],
      category: love.category.Office,
      input: 'none',
      target: core.class.Doc,
      context: {
        mode: ['workbench', 'browser', 'panel', 'editor', 'input']
      }
    },
    love.action.ToggleVideo
  )

  createAction(builder, {
    action: love.actionImpl.CopyGuestLink,
    label: love.string.CopyGuestLink,
    icon: view.icon.Copy,
    category: love.category.Office,
    input: 'focus',
    target: love.class.MeetingMinutes,
    visibilityTester: love.function.CanCopyGuestLink,
    context: {
      mode: 'context'
    }
  })

  createAction(builder, {
    action: love.actionImpl.ToggleRoomPrivacy,
    label: love.string.CloseRoom,
    icon: love.icon.DND,
    category: love.category.Office,
    input: 'focus',
    target: love.class.MeetingMinutes,
    visibilityTester: love.function.CanCloseRoom,
    context: {
      mode: 'context'
    }
  })

  createAction(builder, {
    action: love.actionImpl.ToggleRoomPrivacy,
    label: love.string.OpenRoom,
    icon: love.icon.Open,
    category: love.category.Office,
    input: 'focus',
    target: love.class.MeetingMinutes,
    visibilityTester: love.function.CanOpenRoom,
    context: {
      mode: 'context'
    }
  })

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: love.class.Room,
    components: { input: { component: chunter.component.ChatMessageInput, props: { collection: 'messages' } } }
  })

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: love.class.Office,
    components: { input: { component: chunter.component.ChatMessageInput, props: { collection: 'messages' } } }
  })

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: love.class.MeetingMinutes,
    components: { input: { component: chunter.component.ChatMessageInput, props: { collection: 'messages' } } }
  })

  // Without it the activity feed has no composer, and the chat of a permanent meeting lives there.
  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: love.class.PermanentMeeting,
    components: { input: { component: chunter.component.ChatMessageInput, props: { collection: 'messages' } } }
  })

  builder.mixin(love.class.MeetingMinutes, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.mixin(love.class.PermanentMeeting, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc<ActivityMessageControl<PermanentMeeting>>(activity.class.ActivityMessageControl, core.space.Model, {
    objectClass: love.class.PermanentMeeting,
    skip: [],
    skipFields: ['event']
  })

  builder.mixin(love.class.Room, core.class.Class, activity.mixin.ActivityDoc, {})
  builder.mixin(love.class.Room, core.class.Class, view.mixin.CustomObjectLinkProvider, {
    match: love.function.OfficeDocumentLinkMatch,
    encode: love.function.OfficeDocumentLinkEncode
  })
  builder.mixin(love.class.PermanentMeeting, core.class.Class, view.mixin.CustomObjectLinkProvider, {
    match: love.function.OfficeDocumentLinkMatch,
    encode: love.function.OfficeDocumentLinkEncode
  })

  // Exclude PendingRecording from Activity feed - it should only appear in the recordings collection
  builder.mixin(love.class.PendingRecording, core.class.Class, activity.mixin.IgnoreActivity, {})

  builder.mixin(love.class.MeetingMinutes, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: love.component.MeetingMinutesPresenter
  })

  builder.mixin(love.class.Room, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: love.component.RoomPresenter
  })

  builder.mixin(love.class.Room, core.class.Class, view.mixin.AttributePresenter, {
    presenter: love.component.RoomAttributePresenter
  })

  builder.mixin(love.class.MeetingMinutes, core.class.Class, view.mixin.CollectionEditor, {
    editor: love.component.MeetingMinutesSection
  })

  builder.mixin(love.class.MeetingMinutes, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: love.function.MeetingMinutesTitleProvider
  })

  builder.mixin(love.class.Room, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: love.function.RoomTitleProvider
  })

  builder.mixin(love.class.UserMeetingInvite, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: love.function.UserMeetingInviteTitleProvider
  })

  builder.mixin(love.class.UserMeetingInvite, core.class.Class, core.mixin.TransientTTL, {
    ttl: 30
  })

  builder.mixin(love.class.Room, core.class.Class, view.mixin.ObjectEditor, {
    editor: love.component.EditRoom
  })

  builder.mixin(love.class.MeetingMinutes, core.class.Class, view.mixin.ObjectEditor, {
    editor: love.component.EditMeetingMinutes
  })

  // The panel renders the document, attachments and chat of a permanent meeting off the same
  // generic machinery a session gets; this only supplies the header.
  builder.mixin(love.class.PermanentMeeting, core.class.Class, view.mixin.ObjectEditor, {
    editor: love.component.EditPermanentMeeting
  })

  builder.mixin(love.class.PermanentMeeting, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: love.component.PermanentMeetingPresenter
  })

  // Walking out is a membership edit, not a deletion: the meeting outlives whoever leaves it, and
  // the server puts the owner back if the owner is the one leaving.
  createAction(builder, {
    action: love.actionImpl.LeavePermanentMeeting,
    label: view.string.Leave,
    icon: view.icon.Leave,
    category: love.category.Office,
    target: love.class.PermanentMeeting,
    input: 'focus',
    visibilityTester: love.function.CanLeavePermanentMeeting,
    context: {
      mode: 'context'
    }
  })

  // The generic `Delete` is gated by object permissions a space does not pass, so the tab's
  // selection toolbar needs its own action; the server trigger ends the live sessions.
  createAction(builder, {
    action: view.actionImpl.Delete,
    label: view.string.Delete,
    icon: view.icon.Delete,
    category: love.category.Office,
    override: [view.action.Delete],
    input: 'any',
    target: love.class.PermanentMeeting,
    context: { mode: ['context', 'browser'], group: 'remove' },
    visibilityTester: love.function.CanDeletePermanentMeeting
  })

  // Settings of the meeting open the same window that created it, so the list does not need to be
  // navigated into for a rename or a new period.
  createAction(builder, {
    action: love.actionImpl.EditPermanentMeetingSettings,
    label: love.string.MeetingSettings,
    icon: view.icon.Edit,
    category: love.category.Office,
    target: love.class.PermanentMeeting,
    input: 'focus',
    visibilityTester: love.function.CanEditPermanentMeeting,
    context: { mode: ['context', 'browser'] }
  })

  // A meeting has one scope, so the calendar's own delete (event, following, all) would leave
  // it without its series: this override keeps one Delete entry and drops the series whole.
  createAction(builder, {
    action: love.actionImpl.DeleteMeetingSeries,
    label: view.string.Delete,
    icon: view.icon.Delete,
    category: love.category.Office,
    override: [view.action.Delete, calendar.action.DeleteRecEvent],
    input: 'any',
    target: love.mixin.MeetingEventLink,
    context: { mode: ['context', 'browser'], group: 'remove' }
  })

  // Opened through the mixin (links and lists use Hierarchy.mixinOrClass), so a scheduled meeting
  // gets its own header while a plain calendar event keeps the calendar editor.
  builder.mixin(love.mixin.MeetingEventLink, core.class.Class, view.mixin.ObjectEditor, {
    editor: love.component.EditScheduledMeeting
  })

  // A meeting has one scope, but the calendar editor of a recurring event asks on every save
  // whether it is the occurrence or the series: this window edits the meeting itself.
  createAction(builder, {
    action: love.actionImpl.EditMeetingSettings,
    label: love.string.MeetingSettings,
    icon: view.icon.Edit,
    category: love.category.Office,
    target: love.mixin.MeetingEventLink,
    input: 'focus',
    visibilityTester: love.function.CanEditMeetingSettings,
    context: { mode: ['context', 'browser'] }
  })

  // Past sessions go below the description and attachments, where a panel lists related documents.
  builder.mixin(love.class.PermanentMeeting, core.class.Class, view.mixin.ObjectEditorFooter, {
    editor: love.component.MeetingSessionsFooter
  })
  builder.mixin(love.mixin.MeetingEventLink, core.class.Class, view.mixin.ObjectEditorFooter, {
    editor: love.component.MeetingSessionsFooter
  })

  const hideArchivedOption: ViewOptionModel = {
    key: 'hideArchived',
    type: 'toggle',
    defaultValue: true,
    actionTarget: 'options',
    action: view.function.HideArchived,
    label: view.string.HideArchived
  }

  // Attached to the mixin rather than to Event, so it stays out of the calendar app.
  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.mixin.MeetingEventLink,
      descriptor: calendar.viewlet.Calendar,
      props: { meetingCalendar: true },
      config: [''],
      configOptions: { hiddenKeys: ['title', 'date'] },
      viewOptions: {
        storageKey: love.viewlet.TablePermanentMeetings,
        groupBy: [],
        orderBy: [],
        other: [hideArchivedOption]
      }
    },
    love.viewlet.CalendarScheduledMeetings
  )

  // Attributes a meetings view never shows as a column.
  const MODEL_HIDDEN_KEYS = [
    'description',
    'descriptionRef',
    'meetingAccess',
    'linkId',
    'linkVersion',
    'type',
    'language',
    'messages',
    'attachments',
    'repeatEvery'
  ]

  // A sort key is offered only when the viewlet names it: one entry left the sorting dropdown
  // with a single choice, so the list could not be ordered by creation or change date at all.
  const PERMANENT_MEETING_ORDER: OrderOption[] = [
    ['name', SortingOrder.Ascending],
    ['createdOn', SortingOrder.Descending],
    ['modifiedOn', SortingOrder.Descending]
  ]

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.PermanentMeeting,
      descriptor: view.viewlet.Table,
      config: [
        '',
        {
          key: '',
          presenter: love.component.PermanentMeetingNextPresenter,
          label: love.string.NextOccurrence,
          displayProps: { key: 'next', suffix: true }
        },
        { key: 'members', props: { noJoin: true } },
        {
          key: '',
          presenter: love.component.PermanentMeetingLastSessionPresenter,
          label: love.string.PastLast,
          displayProps: { key: 'lastEnd', suffix: true }
        }
      ],
      configOptions: { hiddenKeys: MODEL_HIDDEN_KEYS, sortable: true },
      viewOptions: {
        groupBy: [],
        groupDepth: 0,
        orderBy: PERMANENT_MEETING_ORDER,
        other: [hideArchivedOption]
      }
    },
    love.viewlet.TablePermanentMeetings
  )

  builder.mixin(love.class.PermanentMeeting, core.class.Class, view.mixin.ClassFilters, {
    filters: ['members', 'createdBy', 'createdOn', 'repeatEvery', 'private'],
    ignoreKeys: [
      'name',
      'description',
      'descriptionRef',
      'meetingAccess',
      'linkId',
      'linkVersion',
      'type',
      'language',
      'room',
      'messages',
      'attachments'
    ]
  })

  builder.mixin(love.class.Floor, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: love.component.FloorAttributePresenter
  })

  builder.mixin(love.class.MeetingMinutes, core.class.Class, view.mixin.ClassFilters, {
    filters: [
      'status',
      'owners',
      'members',
      {
        _class: love.class.MeetingMinutes,
        key: 'roomId',
        component: view.component.ObjectFilter,
        targetQuery: { type: { $nin: [RoomType.Reception, RoomType.Scheduled] } }
      },
      'private',
      'archived',
      'createdOn',
      'meetingEnd'
    ],
    ignoreKeys: ['description', 'summary', 'transcription', 'messages', 'attachments', 'recordings']
  })

  builder.mixin(love.class.Room, core.class.Class, view.mixin.ClassFilters, {
    filters: ['language'],
    ignoreKeys: ['floor', 'width', 'height', 'x', 'y', 'type', 'access']
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.MeetingMinutes,
      descriptor: view.viewlet.Table,
      config: [
        '',
        { key: 'status', presenter: love.component.MeetingMinutesStatusPresenter, label: love.string.Status },
        {
          key: '',
          label: activity.string.Messages,
          presenter: love.component.MeetingMinutesMessagesPresenter,
          displayProps: { key: 'messages', suffix: true }
        },
        {
          key: '',
          label: love.string.Transcription,
          presenter: love.component.MeetingMinutesTranscriptionPresenter,
          displayProps: { key: 'transcription', suffix: true }
        },
        { key: 'members', props: { noJoin: true } },
        { key: 'private', displayProps: { key: 'private', suffix: true } },
        'createdOn',
        'meetingEnd'
      ],
      configOptions: {
        hiddenKeys: ['description'],
        sortable: true
      },
      viewOptions: {
        groupBy: [],
        orderBy: [
          ['modifiedOn', SortingOrder.Descending],
          ['meetingStart', SortingOrder.Descending],
          ['meetingEnd', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: [hideArchivedOption]
      },
      options: {}
    },
    love.viewlet.TableMeetingMinutes
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.MeetingMinutes,
      descriptor: view.viewlet.Table,
      config: [
        '',
        { key: 'status', presenter: love.component.MeetingMinutesStatusPresenter, label: love.string.Status },
        {
          key: '',
          label: activity.string.Messages,
          presenter: love.component.MeetingMinutesMessagesPresenter,
          displayProps: { key: 'messages', suffix: true }
        },
        {
          key: '',
          label: love.string.Transcription,
          presenter: love.component.MeetingMinutesTranscriptionPresenter,
          displayProps: { key: 'transcription', suffix: true }
        },
        'createdOn',
        'meetingEnd'
      ],
      configOptions: {
        hiddenKeys: ['description'],
        sortable: true
      },
      viewOptions: {
        groupBy: [],
        orderBy: [
          ['modifiedOn', SortingOrder.Descending],
          ['meetingStart', SortingOrder.Descending],
          ['meetingEnd', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: [hideArchivedOption]
      },
      variant: 'embedded'
    },
    love.viewlet.TableMeetingMinutesEmbedded
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: love.string.Floor,
      icon: love.icon.Love,
      component: love.component.FloorView
    },
    love.viewlet.FloorDescriptor
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: love.string.MeetingMinutes,
      icon: view.icon.Table,
      component: love.component.MeetingMinutesTable
    },
    love.viewlet.MeetingMinutesDescriptor
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.Floor,
      descriptor: love.viewlet.FloorDescriptor,
      config: []
    },
    love.viewlet.Floor
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.Floor,
      descriptor: love.viewlet.MeetingMinutesDescriptor,
      config: []
    },
    love.viewlet.FloorMeetingMinutes
  )

  // ListMeetingMinutesDescriptor — used for Floor-switcher third viewlet
  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: love.string.MeetingMinutesList,
      icon: view.icon.List,
      component: love.component.FloorMeetingMinutesList
    },
    love.viewlet.ListMeetingMinutesDescriptor
  )

  // 3rd Floor-switcher viewlet: List of MeetingMinutes by rooms on the floor.
  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.Floor,
      descriptor: love.viewlet.ListMeetingMinutesDescriptor,
      config: []
    },
    love.viewlet.FloorMeetingMinutesListViewlet
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.MeetingMinutes,
      descriptor: view.viewlet.List,
      viewOptions: {
        groupBy: ['roomId', 'status', 'createdBy'],
        orderBy: [
          ['modifiedOn', SortingOrder.Descending],
          ['meetingStart', SortingOrder.Descending],
          ['meetingEnd', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: [hideArchivedOption, showColorsViewOption]
      },
      configOptions: {
        strict: true,
        hiddenKeys: ['description', 'summary', 'attachments', 'recordings']
      },
      config: [
        {
          key: '',
          label: love.string.MeetingMinutes,
          displayProps: { fixed: 'left', key: 'name' }
        },
        {
          key: 'status',
          presenter: love.component.MeetingMinutesStatusPresenter,
          label: love.string.Status,
          displayProps: { key: 'status' }
        },
        {
          key: '',
          label: activity.string.Messages,
          presenter: love.component.MeetingMinutesMessagesPresenter,
          displayProps: { key: 'messages', suffix: true }
        },
        {
          key: '',
          label: love.string.Transcription,
          presenter: love.component.MeetingMinutesTranscriptionPresenter,
          displayProps: { key: 'transcription', suffix: true }
        },
        { key: '', displayProps: { grow: true } },
        {
          key: 'members',
          props: { noJoin: true, kind: 'link', size: 'small' },
          displayProps: { key: 'members', compression: true }
        },
        {
          key: 'createdOn',
          displayProps: { key: 'createdOn', fixed: 'right', dividerBefore: true }
        },
        {
          key: 'meetingEnd',
          displayProps: { key: 'meetingEnd', fixed: 'right' }
        }
      ]
    },
    love.viewlet.ListMeetingMinutes
  )

  // TableRooms descriptor and viewlet
  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: love.string.RoomsTable,
      icon: view.icon.Table,
      component: love.component.RoomsView
    },
    love.viewlet.TableRoomsDescriptor
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.Room,
      descriptor: love.viewlet.TableRoomsDescriptor,
      viewOptions: {
        groupBy: [],
        orderBy: [
          ['name', SortingOrder.Ascending],
          ['modifiedOn', SortingOrder.Descending]
        ],
        other: []
      },
      configOptions: {
        hiddenKeys: ['description'],
        sortable: true
      },
      config: [{ key: '', presenter: love.component.RoomTablePresenter }, 'members']
    },
    love.viewlet.TableRooms
  )

  // ListRooms descriptor and viewlet
  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: love.string.RoomsList,
      icon: view.icon.List,
      component: love.component.RoomsView
    },
    love.viewlet.ListRoomsDescriptor
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: love.class.Room,
      descriptor: love.viewlet.ListRoomsDescriptor,
      viewOptions: {
        groupBy: ['floor'],
        orderBy: [
          ['name', SortingOrder.Ascending],
          ['modifiedOn', SortingOrder.Descending]
        ],
        other: []
      },
      configOptions: {
        strict: true,
        hiddenKeys: ['description']
      },
      config: [{ key: '', presenter: love.component.RoomListItem }, 'members']
    },
    love.viewlet.ListRooms
  )

  builder.createDoc<MessageNotificationType>(
    notification.class.MessageNotificationType,
    core.space.Model,
    {
      label: chunter.string.Chat,
      generated: false,
      hidden: false,
      messageClass: chunter.class.ChatMessage,
      objectClass: chunter.class.ChatMessage,
      attachedToClass: love.class.MeetingMinutes,
      match: {
        collection: 'messages'
      },
      defaultEnabled: false,
      group: love.ids.LoveNotificationGroup
    },
    love.ids.MeetingMinutesChatNotification
  )

  builder.createDoc<TxNotificationType>(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      label: love.string.Invite,
      generated: false,
      hidden: true,
      objectClass: love.class.UserMeetingInvite,
      txClasses: [],
      defaultEnabled: true,
      group: love.ids.LoveNotificationGroup,
      isMention: true
    },
    love.ids.InviteNotification
  )

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: notification.providers.InboxNotificationProvider,
    ignoredTypes: [],
    enabledTypes: [love.ids.MeetingMinutesChatNotification, love.ids.InviteNotification]
  })

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: notification.providers.PushNotificationProvider,
    ignoredTypes: [],
    enabledTypes: [love.ids.MeetingMinutesChatNotification]
  })

  builder.mixin(love.class.Room, core.class.Class, core.mixin.IndexConfiguration, {
    indexes: [],
    searchDisabled: true
  })

  builder.mixin(love.class.Office, core.class.Class, core.mixin.IndexConfiguration, {
    indexes: [],
    searchDisabled: true
  })

  builder.mixin(love.class.Floor, core.class.Class, core.mixin.IndexConfiguration, {
    indexes: [],
    searchDisabled: true
  })

  // ObjectEditorFooter for Room and Office to show meetings at the bottom
  builder.mixin(love.class.Room, core.class.Class, view.mixin.ObjectEditorFooter, {
    editor: love.component.RoomMeetingsFooter
  })

  builder.mixin(love.class.Office, core.class.Class, view.mixin.ObjectEditorFooter, {
    editor: love.component.RoomMeetingsFooter
  })

  builder.createDoc(core.class.FullTextSearchContext, core.space.Model, {
    toClass: love.class.MeetingMinutes,
    fullTextSummary: true,
    forceIndex: true
  })

  builder.createDoc(core.class.FullTextSearchContext, core.space.Model, {
    toClass: love.class.PermanentMeeting,
    fullTextSummary: true,
    forceIndex: true
  })

  builder.createDoc(
    presentation.class.ObjectSearchCategory,
    core.space.Model,
    {
      icon: love.icon.MeetingMinutes,
      label: love.string.SearchMeetingMinutes,
      title: love.string.MeetingMinutes,
      query: love.completion.MeetingMinutesQuery,
      context: ['search', 'mention', 'spotlight'],
      classToSearch: love.class.MeetingMinutes,
      priority: 600
    },
    love.completion.MeetingMinutesCategory
  )

  // Extensions
  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: contact.extension.EmployeePopupActions,
    component: love.component.InviteEmployeeButton
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: chunter.extensions.DirectHeaderExtension,
    component: love.component.InviteEmployeeButton
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: view.extensions.EditDocPreTitleExtension,
    component: love.component.MeetingMinutesBreadcrumb
  })

  createAttributePresenter(
    builder,
    view.component.DateTimePresenter,
    love.class.MeetingMinutes,
    'createdOn',
    'attribute'
  )
  createAttributePresenter(
    builder,
    view.component.DateTimePresenter,
    love.class.MeetingMinutes,
    'meetingEnd',
    'attribute'
  )

  // A permanent meeting's members are edited through its own editor: the shared one knows nothing
  // about `owners`, and removing an owner there would leave the meeting without a manager.
  createAttributePresenter(
    builder,
    love.component.PermanentMeetingMembersEditor,
    love.class.PermanentMeeting,
    'members',
    'array'
  )

  // The reminder lead time is stored in milliseconds, which is unreadable in the attribute panel:
  // the presenter reads it as "15 minutes", "2 hours" or "1 day".
  createAttributePresenter(
    builder,
    love.component.ReminderBeforePresenter,
    love.class.PermanentMeeting,
    'reminderBefore',
    'attribute'
  )
  createAttributePresenter(
    builder,
    love.component.ReminderBeforePresenter,
    love.class.PermanentMeeting,
    'duration',
    'attribute'
  )
  createAttributePresenter(
    builder,
    love.component.PermanentMeetingSchedulePresenter,
    love.class.PermanentMeeting,
    'event',
    'attribute'
  )
  createAttributePresenter(
    builder,
    love.component.RepeatEveryPresenter,
    love.class.PermanentMeeting,
    'repeatEvery',
    'attribute'
  )

  builder.createDoc(
    contact.class.SocialIdentityProvider,
    core.space.Model,
    {
      label: love.string.Office,
      icon: love.icon.Love,
      type: SocialIdType.LOVE
    },
    love.socialIdentityProvider.Love
  )
}
