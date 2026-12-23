import { getMetadata, getResource, type Resources } from '@hcengineering/platform'
import aiBot from '@hcengineering/ai-bot'
import calendar, { type Event, type ReccuringInstance } from '@hcengineering/calendar'
import {
  AccountRole,
  getCurrentAccount,
  hasAccountRole,
  type AccountUuid,
  type Client,
  type Doc,
  type Ref
} from '@hcengineering/core'
import { registerEventCardResolver, type EventCardWithEditor } from '@hcengineering/calendar-resources'
import { MeetingStatus, type MeetingEventLink, type MeetingMinutes, type PermanentMeeting } from '@hcengineering/love'
import love, { loveId } from '@hcengineering/love'
import { getClient } from '@hcengineering/presentation'
import { getCurrentResolvedLocation, showPopup } from '@hcengineering/ui'
import view from '@hcengineering/view'
import { getCurrentEmployee } from '@hcengineering/contact'
import { getPersonByPersonRef } from '@hcengineering/contact-resources'
import { findMeetingLink } from './meetingLink'
import { officeDocumentLocation } from './officeView'

import ControlExt from './components/meeting/ControlExt.svelte'
import InvitesExt from './components/meeting/invites/InvitesExt.svelte'
import EditMeetingData from './components/EditMeetingData.svelte'
import Main from './components/Main.svelte'
import MeetingData from './components/MeetingData.svelte'
import SelectScreenSourcePopup from './components/SelectScreenSourcePopup.svelte'
import Settings from './components/Settings.svelte'
import WorkbenchExtension from './components/WorkbenchExtension.svelte'
import LoveWidget from './components/LoveWidget.svelte'
import MeetingWidget from './components/meeting/widget/MeetingWidget.svelte'
import WidgetSwitcher from './components/meeting/widget/WidgetSwitcher.svelte'
import MeetingMinutesPresenter from './components/MeetingMinutesPresenter.svelte'
import MeetingMinutesSection from './components/MeetingMinutesSection.svelte'
import EditMeetingMinutes from './components/EditMeetingMinutes.svelte'
import EditMeeting from './components/EditMeeting.svelte'
import EditPermanentMeeting from './components/EditPermanentMeeting.svelte'
import PermanentMeetingScheduleEditor from './components/PermanentMeetingScheduleEditor.svelte'
import EditScheduledMeeting from './components/EditScheduledMeeting.svelte'
import MeetingMemberWindow from './components/MeetingMemberWindow.svelte'
import MeetingSessionsFooter from './components/MeetingSessionsFooter.svelte'
import MeetingAccessEditor from './components/MeetingAccessEditor.svelte'
import PermanentMeetingForm from './components/PermanentMeetingForm.svelte'
import PermanentMeetingPresenter from './components/PermanentMeetingPresenter.svelte'
import PermanentMeetingNextPresenter from './components/PermanentMeetingNextPresenter.svelte'
import PermanentMeetingSchedulePresenter from './components/PermanentMeetingSchedulePresenter.svelte'
import PermanentMeetingLastSessionPresenter from './components/PermanentMeetingLastSessionPresenter.svelte'
import EditRoom from './components/EditRoom.svelte'
import FloorAttributePresenter from './components/FloorAttributePresenter.svelte'
import FloorView from './components/FloorView.svelte'
import MeetingMinutesTable from './components/MeetingMinutesTable.svelte'
import FloorMeetingMinutesList from './components/FloorMeetingMinutesList.svelte'
import RoomAttributePresenter from './components/RoomAttributePresenter.svelte'
import MeetingMinutesMessagesPresenter from './components/MeetingMinutesMessagesPresenter.svelte'
import MeetingMinutesTranscriptionPresenter from './components/MeetingMinutesTranscriptionPresenter.svelte'
import RoomPresenter from './components/RoomPresenter.svelte'
import MeetingMinutesDocEditor from './components/MeetingMinutesDocEditor.svelte'
import MeetingMinutesStatusPresenter from './components/MeetingMinutesStatusPresenter.svelte'
import MeetingMinutesTranscriptionStatePresenter from './components/MeetingMinutesTranscriptionStatePresenter.svelte'
import MeetingSummaryEditor from './components/MeetingSummaryEditor.svelte'
import MeetingMinutesRecordingStatePresenter from './components/MeetingMinutesRecordingStatePresenter.svelte'
import RoomLanguageEditor from './components/RoomLanguageEditor.svelte'
import MediaPopupItemExt from './components/MediaPopupItemExt.svelte'
import SharingStateIndicator from './components/SharingStateIndicator.svelte'
import SpeakingWhileMutedIndicator from './components/meeting/SpeakingWhileMutedIndicator.svelte'
import MeetingScheduleData from './components/MeetingScheduleData.svelte'
import EditMeetingScheduleData from './components/EditMeetingScheduleData.svelte'
import InviteEmployeeButton from './components/meeting/invites/InviteEmployeeButton.svelte'
import MeetingEventBadge from './components/MeetingEventBadge.svelte'
import PendingRecordingPresenter from './components/PendingRecordingPresenter.svelte'
import GuestMeetingApp from './components/guest/GuestMeetingApp.svelte'
import RoomMeetingsFooter from './components/RoomMeetingsFooter.svelte'
import MeetingMinutesBreadcrumb from './components/MeetingMinutesBreadcrumb.svelte'
import MeetingMinutesView from './components/MeetingMinutesView.svelte'
import MeetingMinutesListItem from './components/MeetingMinutesListItem.svelte'
import RoomsView from './components/RoomsView.svelte'
import RoomTablePresenter from './components/RoomTablePresenter.svelte'
import RoomListItem from './components/RoomListItem.svelte'
import MeetingAccessAttributeEditor from './components/MeetingAccessAttributeEditor.svelte'
import PermanentMeetingMembersEditor from './components/PermanentMeetingMembersEditor.svelte'
import MeetingPrivateEditor from './components/MeetingPrivateEditor.svelte'
import RepeatEveryEditor from './components/RepeatEveryEditor.svelte'
import RepeatEveryPresenter from './components/RepeatEveryPresenter.svelte'
import ReminderBeforePresenter from './components/ReminderBeforePresenter.svelte'
import ReminderBeforeEditor from './components/ReminderBeforeEditor.svelte'

// Wires the meeting reminders: the client is the only thing that can deliver them, there is no
// scheduler for calendar events on the server.
import './meetingReminders'

import {
  copyGuestLink,
  createMeeting,
  createMeetingSchedule,
  showRoomSettings,
  navigateToOfficeDoc,
  startTranscription,
  stopTranscription,
  getMeetingMinutesTitle,
  getRoomTitle,
  queryMeetingMinutes,
  getUserMeetingInviteTitle,
  toggleRoomPrivacy
} from './utils'
import { canLeaveMeeting, isPermanentMeetingCreator } from './permissions'
import { toggleMicState, toggleCamState } from '@hcengineering/media-resources'

function canShowRoomSettings (): boolean | undefined {
  if (!hasAccountRole(getCurrentAccount(), AccountRole.User)) {
    return undefined
  }
  // For now settings is available only when AI bot is enabled
  const url = getMetadata(aiBot.metadata.EndpointURL) ?? ''
  return url !== ''
}

function canCopyGuestLink (meeting: MeetingMinutes | MeetingMinutes[] | undefined): boolean {
  const meetings = Array.isArray(meeting) ? meeting : [meeting]
  return (
    meetings.length > 0 &&
    hasAccountRole(getCurrentAccount(), AccountRole.User) &&
    meetings.every((it) => it !== undefined && it.status !== MeetingStatus.Finished)
  )
}

async function isRoomOwner (mm?: MeetingMinutes): Promise<boolean> {
  if (mm === undefined) return false
  const me = getCurrentEmployee()
  const currentPerson = await getPersonByPersonRef(me)
  const myAccount = currentPerson?.personUuid as AccountUuid | undefined
  return myAccount !== undefined ? (mm.owners?.includes(myAccount) ?? false) : false
}

async function canCloseRoom (mm?: MeetingMinutes): Promise<boolean> {
  if (mm === undefined || mm.private) return false
  return await isRoomOwner(mm)
}

async function canOpenRoom (mm?: MeetingMinutes): Promise<boolean> {
  if (mm?.private !== true) return false
  return await isRoomOwner(mm)
}

// An owner cannot walk out: the server puts an owner straight back, so the action would lie -
// a meeting is closed by handing ownership over.
async function canLeavePermanentMeeting (object?: Doc): Promise<boolean> {
  const meeting = object as PermanentMeeting | undefined
  return meeting !== undefined && canLeaveMeeting(meeting, getCurrentAccount())
}

async function leavePermanentMeeting (object: Doc): Promise<void> {
  const meeting = object as PermanentMeeting
  const me = getCurrentAccount().uuid
  await getClient().update(meeting, { $pull: { members: me } })
}

/** Only the creator removes a meeting; everyone else can only walk out. */
async function canDeletePermanentMeeting (object?: Doc): Promise<boolean> {
  const meeting = object as PermanentMeeting | undefined
  return meeting !== undefined && isPermanentMeetingCreator(meeting, getCurrentAccount())
}

/** A meeting's settings are the creator's: an invited person gets the read-only window, so the
 * menu of a card somebody else owns offers nothing to change. */
async function canEditPermanentMeeting (object?: Doc): Promise<boolean> {
  const meeting = object as PermanentMeeting | undefined
  const loc = getCurrentResolvedLocation()
  if (loc.path[2] === loveId && loc.path[3] === 'meetings' && loc.path[4] === meeting?._id) return false
  return meeting !== undefined && isPermanentMeetingCreator(meeting, getCurrentAccount())
}

async function editPermanentMeetingSettings (object: Doc): Promise<void> {
  if (await canEditPermanentMeeting(object)) {
    showPopup(PermanentMeetingForm, { object, scheduleOnly: true })
  }
}

/**
 * A meeting card deletes the meeting, which has one scope: any answer but "all" to the
 * calendar's question leaves a series-less meeting, so the scope comes from the occurrence.
 */
async function deleteMeetingSeries (object: Doc | Doc[]): Promise<void> {
  const client = getClient()
  const targets: Doc[] = []
  for (const doc of Array.isArray(object) ? object : [object]) {
    const occurrence = doc as ReccuringInstance
    if (occurrence.recurringEventId === undefined) {
      // A card without a series (a meeting kept out of the calendar, a one-off) is its own document.
      targets.push(doc)
      continue
    }
    // The copies of one series share its `eventId`: the space is what tells the card of this person
    // apart from the same series in the calendar of somebody else.
    const series = await client.findOne(calendar.class.ReccuringEvent, {
      space: occurrence.space,
      eventId: occurrence.recurringEventId
    })
    targets.push(series ?? doc)
  }
  // The shared delete keeps the confirmation and the ownership check every other delete has.
  const remove = await getResource(view.actionImpl.Delete)
  await remove(targets.length === 1 ? targets[0] : targets)
}

/**
 * A series carries the id of the meeting it belongs to; a plain calendar event has none and keeps
 * the calendar editor, so the action is offered to members of a meeting only.
 */
async function canEditMeetingSettings (object?: Doc): Promise<boolean> {
  const link = object as MeetingEventLink | undefined
  if (link?.permanentMeeting === undefined) return false
  const meeting = await getClient().findOne(love.class.PermanentMeeting, { _id: link.permanentMeeting })
  return meeting !== undefined && isPermanentMeetingCreator(meeting, getCurrentAccount())
}

async function editMeetingSettings (object: Doc): Promise<void> {
  const link = object as MeetingEventLink
  if (link.permanentMeeting === undefined) return
  const meeting = await getClient().findOne(love.class.PermanentMeeting, { _id: link.permanentMeeting })
  if (meeting === undefined) return
  await navigateToOfficeDoc(meeting)
}

/**
 * A meeting series is only a projection: the meeting is a document of its own, and its own
 * window - not the calendar editor - opens on a click. A plain event keeps quick-edit.
 */
async function resolveMeetingCard (client: Client, event: Doc): Promise<Doc | EventCardWithEditor | undefined> {
  // An occurrence is a projection of the series: only the series carries the fields the window
  // edits. `recurringEventId` names it on an expanded occurrence, `eventId` on a stored one.
  const instance = event as { recurringEventId?: Ref<Doc>, eventId?: string }
  const seriesId = (instance.recurringEventId ?? (instance.eventId as Ref<Doc> | undefined) ?? event._id) as Ref<Event>
  const series =
    seriesId === event._id ? event : ((await client.findOne(calendar.class.Event, { _id: seriesId })) ?? event)
  // The mixin is read on the series: an occurrence opened from the calendar may arrive without it,
  // and a missing back-reference would send an invitee into the organiser's window.
  const link =
    (series === event ? undefined : await findMeetingLink(client, series)) ?? (await findMeetingLink(client, event))
  // The link is a mixin written after the meeting itself, so a tile drawn a moment earlier may
  // miss it. The meeting names its series on its own, and that answer cannot be late.
  const meeting =
    link?.permanentMeeting !== undefined
      ? await client.findOne(love.class.PermanentMeeting, { _id: link.permanentMeeting })
      : ((await client.findOne(love.class.PermanentMeeting, { event: seriesId })) ??
        (seriesId === event._id
          ? undefined
          : await client.findOne(love.class.PermanentMeeting, { event: event._id as Ref<Event> })))
  if (link === undefined && meeting === undefined) return undefined
  const configure =
    meeting !== undefined ? mayConfigure(meeting) : await mayConfigureMeeting(client, link as MeetingEventLink)
  if (configure && meeting !== undefined) return meeting
  return {
    object: series,
    editor: configure ? EditMeeting : MeetingMemberWindow
  }
}

/**
 * A meeting is configured by its organiser, the owners of the meeting - the rule the members
 * editor uses. A workspace-owner role is not an organiser of someone else's meeting.
 */
function mayConfigure (meeting: PermanentMeeting | undefined): boolean {
  // A series without a meeting document has no owners to read: the calendar rights decide.
  if (meeting === undefined) return true
  // `createdBy` is a PersonId: the creator check has to compare it with `primarySocialId`.
  const account = getCurrentAccount()
  return isPermanentMeetingCreator(meeting, { uuid: account.uuid, primarySocialId: account.primarySocialId })
}

async function mayConfigureMeeting (client: Client, link: MeetingEventLink): Promise<boolean> {
  if (link.permanentMeeting === undefined) return true
  return mayConfigure(await client.findOne(love.class.PermanentMeeting, { _id: link.permanentMeeting }))
}

// The calendar asks before it opens an event: a series answers with the meeting itself.
// Registered on import, not in the factory: a hot reload re-runs modules, not factories.
registerEventCardResolver(resolveMeetingCard)

export { setCustomCreateScreenTracks } from './utils'

export default async (): Promise<Resources> => ({
  component: {
    Main,
    ControlExt,
    InvitesExt,
    Settings,
    WorkbenchExtension,
    SelectScreenSourcePopup,
    MeetingData,
    EditMeetingData,
    LoveWidget,
    MeetingWidget,
    WidgetSwitcher,
    MeetingMinutesPresenter,
    MeetingMinutesSection,
    EditMeetingMinutes,
    EditPermanentMeeting,
    PermanentMeetingScheduleEditor,
    EditScheduledMeeting,
    MeetingSessionsFooter,
    MeetingAccessEditor,
    PermanentMeetingPresenter,
    PermanentMeetingNextPresenter,
    PermanentMeetingSchedulePresenter,
    PermanentMeetingLastSessionPresenter,
    EditRoom,
    FloorAttributePresenter,
    FloorView,
    MeetingMinutesTable,
    FloorMeetingMinutesList,
    RoomAttributePresenter,
    MeetingMinutesMessagesPresenter,
    MeetingMinutesTranscriptionPresenter,
    RoomPresenter,
    MeetingMinutesDocEditor,
    MeetingMinutesStatusPresenter,
    MeetingMinutesTranscriptionStatePresenter,
    MeetingSummaryEditor,
    MeetingMinutesRecordingStatePresenter,
    RoomLanguageEditor,
    MediaPopupItemExt,
    SharingStateIndicator,
    SpeakingWhileMutedIndicator,
    MeetingScheduleData,
    EditMeetingScheduleData,
    InviteEmployeeButton,
    MeetingEventBadge,
    PendingRecordingPresenter,
    GuestMeetingApp,
    RoomMeetingsFooter,
    MeetingMinutesBreadcrumb,
    MeetingMinutesView,
    MeetingMinutesListItem,
    RoomsView,
    RoomTablePresenter,
    RoomListItem,
    MeetingAccessAttributeEditor,
    PermanentMeetingMembersEditor,
    MeetingPrivateEditor,
    RepeatEveryEditor,
    RepeatEveryPresenter,
    ReminderBeforePresenter,
    ReminderBeforeEditor
  },
  function: {
    OfficeDocumentLinkMatch: (doc: Doc) => doc._class === love.class.Room || doc._class === love.class.PermanentMeeting,
    OfficeDocumentLinkEncode: (doc: Doc) =>
      officeDocumentLocation(
        getCurrentResolvedLocation(),
        doc._class === love.class.Room ? 'rooms' : 'meetings',
        doc._id
      ),
    CreateMeeting: createMeeting,
    CreateMeetingSchedule: createMeetingSchedule,
    CanShowRoomSettings: canShowRoomSettings,
    CanCopyGuestLink: canCopyGuestLink,
    CanCloseRoom: canCloseRoom,
    CanOpenRoom: canOpenRoom,
    CanLeavePermanentMeeting: canLeavePermanentMeeting,
    CanDeletePermanentMeeting: canDeletePermanentMeeting,
    CanEditPermanentMeeting: canEditPermanentMeeting,
    CanEditMeetingSettings: canEditMeetingSettings,
    MeetingMinutesTitleProvider: getMeetingMinutesTitle,
    RoomTitleProvider: getRoomTitle,
    UserMeetingInviteTitleProvider: getUserMeetingInviteTitle
  },
  actionImpl: {
    ToggleMic: toggleMicState,
    ToggleVideo: toggleCamState,
    StartTranscribing: startTranscription,
    StopTranscribing: stopTranscription,
    ShowRoomSettings: showRoomSettings,
    CopyGuestLink: copyGuestLink,
    ToggleRoomPrivacy: toggleRoomPrivacy,
    LeavePermanentMeeting: leavePermanentMeeting,
    EditPermanentMeetingSettings: editPermanentMeetingSettings,
    EditMeetingSettings: editMeetingSettings,
    DeleteMeetingSeries: deleteMeetingSeries
  },
  completion: {
    MeetingMinutesQuery: queryMeetingMinutes
  }
})
