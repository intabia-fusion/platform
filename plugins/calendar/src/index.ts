// Copyright © 2022-2025 Hardcore Engineering Inc.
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

import type { Person } from '@hcengineering/contact'
import type { Class, Client, Doc, IntegrationKind, Mixin, Ref, SystemSpace, Timestamp } from '@hcengineering/core'
import { NotificationType, type NotificationGroup } from '@hcengineering/notification'
import type { Asset, IntlString, Metadata, Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import { Handler, IntegrationType } from '@hcengineering/setting'
import type { Widget } from '@hcengineering/workbench'
import type { Action, ActionCategory, ViewAction, Viewlet, ViewletDescriptor } from '@hcengineering/view'
import type { AnyComponent, ComponentExtensionId } from '@hcengineering/platform/ui'
import type {
  Calendar,
  ExternalCalendar,
  Event,
  PrimaryCalendar,
  ReccuringEvent,
  ReccuringInstance,
  BusySlot,
  Schedule,
  CalendarEventPresenter
} from './model'
export type {
  Calendar,
  ExternalCalendar,
  Event,
  PrimaryCalendar,
  ReccuringEvent,
  ReccuringInstance,
  BusySlot,
  Schedule,
  CalendarEventPresenter
} from './model'

/**
 * @public
 */
export type Visibility = 'public' | 'freeBusy' | 'private'

/**
 * @public
 * RFC5545
 */
export interface RecurringRule {
  freq: 'SECONDLY' | 'MINUTELY' | 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  endDate?: Timestamp
  count?: number
  interval?: number
  bySecond?: number[]
  byMinute?: number[]
  byHour?: number[]
  byDay?: string[]
  byMonthDay?: number[]
  byYearDay?: number[]
  byWeekNo?: number[]
  byMonth?: number[]
  bySetPos?: number[]
  wkst?: 'SU' | 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA'
}

/**
 * @public
 */
export type RsvpStatus = 'accepted' | 'declined' | 'tentative'

/**
 * @public
 */
export interface RsvpSummary {
  accepted: number
  declined: number
  tentative: number
}

/**
 * @public
 *
 * The answers themselves, as the people who gave them: `RsvpSummary` counts, this names. Kept on
 * the master and mirrored into every copy, because a copy cannot see its siblings.
 */
export interface RsvpMembers {
  accepted: Ref<Person>[]
  tentative: Ref<Person>[]
  declined: Ref<Person>[]
}

export enum AccessLevel {
  FreeBusyReader = 'freeBusyReader',
  Reader = 'reader',
  Writer = 'writer',
  Owner = 'owner'
}

export type ScheduleAvailability = Record<number, { start: number, end: number }[]>

/**
 * @public
 */
export const calendarIntegrationKind = 'google-calendar' as IntegrationKind

/**
 * @public
 */
export const caldavIntegrationKind = 'caldav' as IntegrationKind

/**
 * @public
 */
export const calendarId = 'calendar' as Plugin

/**
 * @public
 */
const calendarPlugin = plugin(calendarId, {
  viewlet: {
    Calendar: '' as Ref<ViewletDescriptor>,
    CalendarEvent: '' as Ref<Viewlet>
  },
  actionImpl: {
    SaveEventReminder: '' as ViewAction,
    DeleteRecEvent: '' as ViewAction
  },
  category: {
    Calendar: '' as Ref<ActionCategory>
  },
  action: {
    SaveEventReminder: '' as Ref<Action>,
    DeleteRecEvent: '' as Ref<Action>
  },
  class: {
    Calendar: '' as Ref<Class<Calendar>>,
    ExternalCalendar: '' as Ref<Class<ExternalCalendar>>,
    Event: '' as Ref<Class<Event>>,
    ReccuringEvent: '' as Ref<Class<ReccuringEvent>>,
    ReccuringInstance: '' as Ref<Class<ReccuringInstance>>,
    Schedule: '' as Ref<Class<Schedule>>,
    BusySlot: '' as Ref<Class<BusySlot>>,
    PrimaryCalendar: '' as Ref<Class<PrimaryCalendar>>
  },
  mixin: {
    CalendarEventPresenter: '' as Ref<Mixin<CalendarEventPresenter>>
  },
  icon: {
    Calendar: '' as Asset,
    CalendarView: '' as Asset,
    Location: '' as Asset,
    Reminder: '' as Asset,
    Notifications: '' as Asset,
    Watch: '' as Asset,
    Description: '' as Asset,
    Participants: '' as Asset,
    Repeat: '' as Asset,
    Globe: '' as Asset,
    Public: '' as Asset,
    Hidden: '' as Asset,
    Private: '' as Asset,
    Duration: '' as Asset,
    Timer: '' as Asset
  },
  image: {
    Permissions: '' as Asset
  },
  space: {
    Calendar: '' as Ref<SystemSpace>
  },
  app: {
    Calendar: '' as Ref<Doc>
  },
  component: {
    CreateEvent: '' as AnyComponent,
    EditEvent: '' as AnyComponent,
    CalendarView: '' as AnyComponent,
    PersonsPresenter: '' as AnyComponent,
    Events: '' as AnyComponent,
    DateTimePresenter: '' as AnyComponent,
    DocReminder: '' as AnyComponent,
    ConnectApp: '' as AnyComponent,
    ScheduleEditor: '' as AnyComponent,
    IntegrationState: '' as AnyComponent,
    IntegrationConnect: '' as AnyComponent,
    CreateCalendar: '' as AnyComponent,
    EventPresenter: '' as AnyComponent,
    CalendarIntegrationIcon: '' as AnyComponent,
    CalendarEventPresenter: '' as AnyComponent,
    IntegrationConfigure: '' as AnyComponent,
    CalendarWidget: '' as AnyComponent,
    CalendarSettings: '' as AnyComponent
  },
  string: {
    ReminderTime: '' as IntlString,
    NoReminders: '' as IntlString,
    When: '' as IntlString,
    Where: '' as IntlString,
    About: '' as IntlString,
    Remember: '' as IntlString,
    AddReminder: '' as IntlString,
    Title: '' as IntlString,
    Calendar: '' as IntlString,
    Description: '' as IntlString,
    Date: '' as IntlString,
    DueTo: '' as IntlString,
    Calendars: '' as IntlString,
    CreateCalendar: '' as IntlString,
    Location: '' as IntlString,
    Participants: '' as IntlString,
    NoParticipants: '' as IntlString,
    PersonsLabel: '' as IntlString,
    EventNumber: '' as IntlString,
    Reminders: '' as IntlString,
    Today: '' as IntlString,
    Visibility: '' as IntlString,
    Public: '' as IntlString,
    FreeBusy: '' as IntlString,
    Busy: '' as IntlString,
    Private: '' as IntlString,
    NotAllPermissions: '' as IntlString,
    Value: '' as IntlString,
    Schedule: '' as IntlString,
    ScheduleNew: '' as IntlString,
    ScheduleDeleteConfirm: '' as IntlString,
    ScheduleShareLink: '' as IntlString,
    ScheduleSharedLinkMessage: '' as IntlString,
    CopyLink: '' as IntlString,
    ScheduleAvailability: '' as IntlString,
    ScheduleAddPeriod: '' as IntlString,
    ScheduleRemovePeriod: '' as IntlString,
    ScheduleTitlePlaceholder: '' as IntlString,
    ScheduleUnavailable: '' as IntlString,
    MeetingDuration: '' as IntlString,
    MeetingInterval: '' as IntlString,
    Day: '' as IntlString,
    Week: '' as IntlString,
    Month: '' as IntlString,
    CalDavAccess: '' as IntlString,
    CalDavAccessPrompt: '' as IntlString,
    CalDavAccessEnable: '' as IntlString,
    CalDavAccessServer: '' as IntlString,
    CalDavAccessAccount: '' as IntlString,
    CalDavAccessPassword: '' as IntlString,
    CalDavAccessPasswordWarning: '' as IntlString,
    MeetingScheduledNotification: '' as IntlString,
    MeetingRescheduledNotification: '' as IntlString,
    MeetingCanceledNotification: '' as IntlString,
    SynchronizedCalendars: '' as IntlString,
    Account: '' as IntlString,
    NoCalendars: '' as IntlString,
    PersonalCalendar: '' as IntlString,
    Going: '' as IntlString,
    NotGoing: '' as IntlString,
    Maybe: '' as IntlString,
    WillYouAttend: '' as IntlString,
    RsvpAccepted: '' as IntlString,
    RsvpDeclined: '' as IntlString,
    RsvpTentative: '' as IntlString,
    RsvpPending: '' as IntlString,
    // The same states with a count in them, for the line of answers on a card.
    RsvpAcceptedCount: '' as IntlString,
    RsvpTentativeCount: '' as IntlString,
    RsvpDeclinedCount: '' as IntlString,
    RsvpPendingCount: '' as IntlString,
    // Lead-time units are read by the calendar UI and by the reminder presenter of the meetings UI.
    DueMinutes: '' as IntlString,
    DueHours: '' as IntlString,
    DueDays: '' as IntlString,
    Event: '' as IntlString,
    Events: '' as IntlString,
    NoEvents: '' as IntlString,
    Reminder: '' as IntlString,
    RemindMeAt: '' as IntlString,
    CreateReminder: '' as IntlString,
    ModeDay: '' as IntlString,
    ModeWeek: '' as IntlString,
    ModeMonth: '' as IntlString,
    ModeYear: '' as IntlString,
    TableView: '' as IntlString,
    AllDay: '' as IntlString,
    AndMore: '' as IntlString,
    CreateEvent: '' as IntlString,
    EventFor: '' as IntlString,
    ReccuringEvent: '' as IntlString,
    HideDetails: '' as IntlString,
    ExternalParticipants: '' as IntlString,
    RedirectGoogle: '' as IntlString,
    Connect: '' as IntlString,
    ConnectCalendar: '' as IntlString,
    EditRecEvent: '' as IntlString,
    RemoveRecEvent: '' as IntlString,
    ThisEvent: '' as IntlString,
    ThisAndNext: '' as IntlString,
    AllEvents: '' as IntlString,
    EventTitlePlaceholder: '' as IntlString,
    TimeZone: '' as IntlString,
    Repeat: '' as IntlString,
    DoNotRepeat: '' as IntlString,
    Every: '' as IntlString,
    On: '' as IntlString,
    OnUntil: '' as IntlString,
    Starts: '' as IntlString,
    Ends: '' as IntlString,
    Never: '' as IntlString,
    After: '' as IntlString,
    Year: '' as IntlString,
    MondayShort: '' as IntlString,
    TuesdayShort: '' as IntlString,
    WednesdayShort: '' as IntlString,
    ThursdayShort: '' as IntlString,
    FridayShort: '' as IntlString,
    SaturdayShort: '' as IntlString,
    SundayShort: '' as IntlString,
    Times: '' as IntlString,
    AddParticipants: '' as IntlString,
    Sync: '' as IntlString,
    Hidden: '' as IntlString,
    SeeAllNumberParticipants: '' as IntlString,
    SeeAllNumberReminders: '' as IntlString,
    DefaultVisibility: '' as IntlString,
    GooglePrivacy: '' as IntlString,
    PrimaryCalendar: '' as IntlString,
    Each: '' as IntlString,
    OnThe: '' as IntlString,
    First: '' as IntlString,
    Second: '' as IntlString,
    Third: '' as IntlString,
    Fourth: '' as IntlString,
    Fifth: '' as IntlString,
    NextToLast: '' as IntlString,
    Last: '' as IntlString,
    Weekday: '' as IntlString,
    WeekendDay: '' as IntlString,
    // Only the ids the calendar UI does not own: `mergeIds` overwrites what the base plugin
    // already has, and a repeated key throws at load, taking the whole model bundle with it.
    ApplicationLabelCalendar: '' as IntlString,
    Shift: '' as IntlString,
    State: '' as IntlString,
    CreatedReminder: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString,
    IntegrationDescr: '' as IntlString
  },
  handler: {
    DisconnectHandler: '' as Handler,
    DisconnectAllHandler: '' as Handler
  },
  integrationType: {
    Calendar: '' as Ref<IntegrationType>
  },
  metadata: {
    CalendarServiceURL: '' as Metadata<string>,
    PublicScheduleURL: '' as Metadata<string>,
    CalDavServerURL: '' as Metadata<string>
  },
  extensions: {
    EditEventExtensions: '' as ComponentExtensionId,
    EditScheduleExtensions: '' as ComponentExtensionId,
    // Rendered inside the event card of every calendar view (day, month, planner), so another
    // plugin can mark an event without calendar knowing about it.
    EventCardExtensions: '' as ComponentExtensionId
  },
  ids: {
    ReminderNotification: '' as Ref<NotificationType>,
    NoAttached: '' as Ref<Event>,
    CalendarNotificationGroup: '' as Ref<NotificationGroup>,
    CalendarWidget: '' as Ref<Widget>,
    Settings: '' as Ref<Doc>
  },
  function: {
    ConfigureCalDavAccess: '' as Resource<() => Promise<void>>,
    EventTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>
  }
})

export default calendarPlugin
export * from './utils'
