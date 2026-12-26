//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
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

import calendar, {
  calendarId,
  calendarIntegrationKind,
  type AccessLevel,
  type RsvpStatus,
  type RsvpSummary,
  type RsvpMembers,
  type RecurringRule,
  type ScheduleAvailability,
  type Visibility
} from './index'
import contact, { type Contact, type Employee, type Person } from '@hcengineering/contact'
import core, {
  DateRangeMode,
  IndexKind,
  type Domain,
  type Doc,
  type AttachedDoc,
  type Class,
  type Markup,
  type Ref,
  type Space,
  type Timestamp,
  type PersonId,
  AccountRole
} from '@hcengineering/core'
import {
  ArrOf,
  Collection,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeBoolean,
  TypeDate,
  TypeMarkup,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX,
  type Builder,
  defineCollaborators
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import view from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import notification from '@hcengineering/notification'
import setting from '@hcengineering/setting'
import { type AnyComponent } from '@hcengineering/platform/ui'
import workbench, { WidgetType } from '@hcengineering/workbench'
import preference, { type Preference } from '@hcengineering/preference'

export const DOMAIN_CALENDAR = 'calendar' as Domain
export const DOMAIN_EVENT = 'event' as Domain
export const DOMAIN_BUSY = 'busy' as Domain

/**
 * @public
 */
export interface Calendar extends Doc {}
@Type(calendar.class.Calendar, core.class.Doc, DOMAIN_CALENDAR)
@UX(calendar.string.Calendar, calendar.icon.Calendar)
export abstract class Calendar {
  declare name: string
  declare hidden: boolean
  declare visibility: Visibility
  declare user: PersonId
  declare access: AccessLevel
}

/**
 * @public
 */
export interface ExternalCalendar extends Calendar {}
@Type(calendar.class.ExternalCalendar, calendar.class.Calendar)
@UX(calendar.string.Calendar, calendar.icon.Calendar)
export abstract class ExternalCalendar {
  declare default: boolean
  declare externalId: string
  declare externalUser: string
}

/**
 * @public
 */
export interface Event extends AttachedDoc {}
@Type(calendar.class.Event, core.class.AttachedDoc, DOMAIN_EVENT)
@UX(calendar.string.Event, calendar.icon.Calendar)
export abstract class Event {
  // PersonSpace of the owner; subclasses may live elsewhere (WorkSlot).
  declare space: Ref<Space>

  @Prop(TypeRef(calendar.class.Calendar), calendar.string.Calendar)
  declare calendar: Ref<Calendar>

  // Participant copies and a series master are all looked up by `eventId` on every event change.
  @Index(IndexKind.Indexed)
  declare eventId: string

  @Prop(TypeString(), calendar.string.Title)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeMarkup(), calendar.string.Description)
  @Index(IndexKind.FullText)
  declare description: Markup

  @Prop(TypeString(), calendar.string.Location, { icon: calendar.icon.Location })
  @Index(IndexKind.FullText)
  declare location?: string

  @Prop(TypeBoolean(), calendar.string.AllDay)
  @ReadOnly()
  declare allDay: boolean

  // Event scheduled date
  @Prop(TypeDate(DateRangeMode.DATETIME), calendar.string.Date)
  declare date: Timestamp

  // Event due date for long events.
  @Prop(TypeDate(DateRangeMode.DATETIME), calendar.string.DueTo)
  declare dueDate: Timestamp

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(ArrOf(TypeRef(contact.class.Contact)), calendar.string.Participants)
  declare participants: Ref<Contact>[]

  @Prop(ArrOf(TypeTimestamp()), calendar.string.Reminders)
  declare reminders?: number[]

  @Prop(ArrOf(TypeString()), calendar.string.ExternalParticipants)
  @Index(IndexKind.Indexed)
  declare externalParticipants?: string[]

  declare access: AccessLevel

  /** Participant's own answer, written only into their copy of the event (F1 §8). */
  // Lives on the participant's own copy; the master carries the summary instead, because copies
  // sit in their owners' spaces and no client can read them all.
  declare rsvp?: RsvpStatus

  /** Answers gathered on the master. Copies live in their owners' spaces, so only the server
   *  can see them all - the organiser reads this, never the copies themselves. */
  declare rsvpSummary?: RsvpSummary

  /** Who answered what, mirrored into every copy by the server: a participant cannot read the other
   *  copies, so the breakdown travels with their own one along with the tally above. */
  // The same tally with the names behind it, mirrored into every copy by the server trigger: a
  // participant opens their own copy, which cannot see the answers of the others on its own.
  declare rsvpMembers?: RsvpMembers

  declare visibility?: Visibility

  declare timeZone?: string

  @Index(IndexKind.Indexed)
  declare user: PersonId

  declare blockTime: boolean
}

export interface PrimaryCalendar extends Preference {}
@Type(calendar.class.PrimaryCalendar, preference.class.Preference)
export abstract class PrimaryCalendar {
  declare attachedTo: Ref<Calendar>
}

/**
 * @public
 */
export interface ReccuringEvent extends Event {}
@Type(calendar.class.ReccuringEvent, calendar.class.Event)
@UX(calendar.string.ReccuringEvent, calendar.icon.Calendar)
export abstract class ReccuringEvent {
  declare timeZone: string
  declare rules: RecurringRule[]
  declare exdate: Timestamp[]
  declare rdate: Timestamp[]
  declare originalStartTime: Timestamp
}

/**
 * @public
 * use for an instance of a recurring event
 */
export interface ReccuringInstance extends ReccuringEvent {}
@Type(calendar.class.ReccuringInstance, calendar.class.Event)
@UX(calendar.string.Event, calendar.icon.Calendar)
export abstract class ReccuringInstance {
  declare recurringEventId: string
  declare isCancelled?: boolean
  declare virtual?: boolean
}

/**
 * @public
 *
 * Free/busy interval without event content. Lives in the shared space so anyone
 * planning a meeting can read it.
 */
export interface BusySlot extends Doc {}
@Type(calendar.class.BusySlot, core.class.Doc, DOMAIN_BUSY)
export abstract class BusySlot {
  @Index(IndexKind.Indexed)
  declare person: Ref<Person>

  // Source event, key for upsert and removal.
  @Index(IndexKind.Indexed)
  declare eventId: string

  declare date: Timestamp
  declare dueDate: Timestamp
  declare allDay: boolean
  // Title of a `public` event, empty for everything else - the only detail a non-participant may see.
  declare title?: string
  declare timeZone?: string
  // Recurrence rules, occurrences are not materialized.
  // Unset on a plain slot: the client tells recurring from plain by `rules: { $exists: ... }`.
  declare rules?: RecurringRule[]
  declare exdate?: Timestamp[]
  declare rdate?: Timestamp[]
}

/**
 * @public
 */
export interface Schedule extends Doc {}
@Type(calendar.class.Schedule, core.class.Doc, DOMAIN_CALENDAR)
@UX(calendar.string.Schedule, calendar.icon.Calendar)
export abstract class Schedule {
  declare calendar?: Ref<Calendar>
  declare owner: Ref<Employee>
  declare title: string
  declare description?: string
  declare meetingDuration: number
  declare meetingInterval: number
  declare availability: ScheduleAvailability
  declare timeZone: string
}

/**
 * @public
 */
export interface CalendarEventPresenter extends Class<Event> {}
@Mixin(calendar.mixin.CalendarEventPresenter, core.class.Class)
export abstract class CalendarEventPresenter {
  declare presenter: AnyComponent
}

export function createModel (builder: Builder): void {
  builder.createModel(
    Calendar,
    ExternalCalendar,
    ReccuringEvent,
    ReccuringInstance,
    Event,
    Schedule,
    BusySlot,
    CalendarEventPresenter,
    PrimaryCalendar
  )

  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: calendar.string.Calendar,
      type: WidgetType.Fixed,
      icon: calendar.icon.Calendar,
      component: calendar.component.CalendarWidget
    },
    calendar.ids.CalendarWidget
  )

  builder.mixin(calendar.class.Event, core.class.Class, calendar.mixin.CalendarEventPresenter, {
    presenter: calendar.component.CalendarEventPresenter
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: calendar.class.Event,
      descriptor: calendar.viewlet.Calendar,
      // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
      config: [''],
      configOptions: {
        hiddenKeys: ['title', 'date']
      }
    },
    calendar.viewlet.CalendarEvent
  )

  builder.createDoc(
    setting.class.IntegrationType,
    core.space.Model,
    {
      label: calendar.string.Calendar,
      description: calendar.string.IntegrationDescr,
      icon: calendar.component.CalendarIntegrationIcon,
      allowMultiple: true,
      createComponent: calendar.component.IntegrationConnect,
      onDisconnect: calendar.handler.DisconnectHandler,
      onDisconnectAll: calendar.handler.DisconnectAllHandler,
      reconnectComponent: calendar.component.IntegrationConnect,
      configureComponent: calendar.component.IntegrationConfigure,
      stateComponent: calendar.component.IntegrationState,
      kind: calendarIntegrationKind
    },
    calendar.integrationType.Calendar
  )

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: calendar.string.Calendar,
      icon: calendar.icon.Calendar
    },
    calendar.ids.CalendarNotificationGroup
  )

  defineCollaborators(builder, calendar.class.Event, { fields: ['participants'] })

  // TODO: FIXME LATER - not working
  // builder.createDoc<TxNotificationType>(
  //   notification.class.TxNotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     generated: false,
  //     label: calendar.string.Reminder,
  //     group: calendar.ids.CalendarNotificationGroup,
  //     txClasses: [],
  //     objectClass: calendar.class.Event,
  //     notifyAuthor: true,
  //     templates: {
  //       textTemplate: 'Reminder: {doc}',
  //       htmlTemplate: 'Reminder: {doc}',
  //       subjectTemplate: 'Reminder: {doc}'
  //     },
  //     defaultEnabled: true
  //   },
  //   calendar.ids.ReminderNotification
  // )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: calendar.string.Calendar,
      icon: calendar.icon.CalendarView,
      component: calendar.component.CalendarView
    },
    calendar.viewlet.Calendar
  )

  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: calendar.string.Calendar, visible: true },
    calendar.category.Calendar
  )

  createAction(
    builder,
    {
      action: calendar.actionImpl.DeleteRecEvent,
      override: [view.action.Delete],
      label: view.string.Delete,
      icon: view.icon.Delete,
      keyBinding: ['Meta + Backspace'],
      category: view.category.General,
      input: 'any',
      target: calendar.class.ReccuringInstance,
      context: { mode: ['context', 'browser'], group: 'remove' }
    },
    calendar.action.DeleteRecEvent
  )

  builder.mixin(calendar.class.Event, core.class.Class, view.mixin.ObjectEditor, {
    editor: calendar.component.EditEvent
  })

  builder.mixin(calendar.class.Event, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: calendar.component.EventPresenter
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_BUSY,
    indexes: [{ keys: { person: 1, dueDate: 1 } }],
    disabled: [{ modifiedOn: 1 }, { modifiedBy: 1 }, { createdBy: 1 }, { createdOn: -1 }, { space: 1 }]
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_EVENT,
    // Declared here because `recurringEventId` is not a model attribute: the field is written by the
    // calendar and read raw by the love service and the trigger.
    indexes: [{ keys: { recurringEventId: 1 } }]
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_CALENDAR,
    disabled: [
      { attachedToClass: 1 },
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { createdOn: -1 },
      { state: 1 }
    ]
  })

  builder.mixin(calendar.class.Event, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: calendar.function.EventTitleProvider
  })

  builder.createDoc(
    setting.class.SettingsCategory,
    core.space.Model,
    {
      name: calendarId,
      label: calendar.string.Calendar,
      icon: calendar.icon.Calendar,
      component: calendar.component.CalendarSettings,
      group: 'settings-account',
      role: AccountRole.User,
      order: 1600
    },
    calendar.ids.Settings
  )
}
