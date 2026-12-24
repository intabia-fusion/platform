//
// Copyright © 2023 Hardcore Engineering Inc.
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

import type { IntlString, Resource } from '@hcengineering/platform'
import {
  type AttachedDoc,
  type Timestamp,
  DOMAIN_MODEL,
  DateRangeMode,
  IndexKind,
  type Class,
  type Doc,
  type Domain,
  type Markup,
  type Obj,
  type Ref,
  type Space,
  type Type as CoreType
} from '@hcengineering/core'
import type { Event, Visibility } from '@hcengineering/calendar'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { TodoDoneTester } from './index'
import activity from '@hcengineering/activity'
import calendarPlugin from '@hcengineering/calendar'
import contactPlugin, { type Employee, type Person } from '@hcengineering/contact'
import {
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  TypeDate,
  TypeRef,
  TypeString,
  UX,
  type Builder,
  TypeMarkup,
  TypeRank
} from '@hcengineering/model'
import core from '@hcengineering/core'
import { defineCollaborators } from '@hcengineering/model'
import view, { type Action } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import workbench from '@hcengineering/workbench'
import { WidgetType } from '@hcengineering/workbench/model'
import notification, { type NotificationGroup, type TxNotificationType } from '@hcengineering/notification'
import tags from '@hcengineering/tags'
import { timeId, type ToDo, type ToDoPriority } from '@hcengineering/time'

import type { Rank } from '@hcengineering/task'
import task from '@hcengineering/task'
import time from './index'

export { timeId } from '@hcengineering/time'
export { default } from './index'

export const DOMAIN_TIME = 'time' as Domain

export function TypeToDoPriority (): CoreType<ToDoPriority> {
  return { _class: time.class.TypeToDoPriority, label: time.string.Priority }
}

export interface TItemPresenter extends Class<Doc> {}
@Mixin(time.mixin.ItemPresenter, core.class.Class)
export abstract class TItemPresenter {
  declare presenter: AnyComponent
}

export interface TWorkSlot extends Event {}
@Type(time.class.WorkSlot, calendarPlugin.class.Event)
@UX(time.string.WorkSlot)
export abstract class TWorkSlot {
  declare attachedTo: Ref<ToDo>

  declare attachedToClass: Ref<Class<ToDo>>
}

export interface TTypeToDoPriority extends Obj {
  label: IntlString
}
@Type(time.class.TypeToDoPriority, core.class.Type, DOMAIN_MODEL)
export abstract class TTypeToDoPriority {}

export interface TToDo extends AttachedDoc {}
@Type(time.class.ToDo, core.class.AttachedDoc, DOMAIN_TIME)
@UX(time.string.ToDo, time.icon.Planned)
export abstract class TToDo {
  @Prop(TypeDate(DateRangeMode.DATE), task.string.DueDate)
  declare dueDate?: Timestamp | null

  @Prop(TypeToDoPriority(), time.string.Priority)
  @Index(IndexKind.Indexed)
  declare priority: ToDoPriority

  // Always a tracker project in practice - typing it so keeps the filter from
  // offering every space in the workspace.
  @Prop(TypeRef(task.class.Project), core.string.Space)
  declare attachedSpace?: Ref<Space>

  @Prop(TypeString(), calendarPlugin.string.Title)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeMarkup(), calendarPlugin.string.Description)
  @Index(IndexKind.FullText)
  declare description: Markup

  @Prop(TypeRef(contactPlugin.mixin.Employee), contactPlugin.string.Employee)
  @Index(IndexKind.Indexed)
  declare user: Ref<Employee>

  // Set when the task went to somebody else; the todo itself is left for its owner to deal with.
  @Prop(TypeRef(contactPlugin.class.Person), time.string.ReassignedTo)
  @Hidden()
  declare reassignedTo?: Ref<Person> | null

  @Prop(Collection(time.class.WorkSlot, time.string.WorkSlot), time.string.WorkSlot)
  declare workslots: number

  @Prop(Collection(tags.class.TagReference, tags.string.TagLabel), tags.string.Tags)
  declare labels?: number

  @Prop(TypeRank(), core.string.Rank)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare rank: Rank

  declare attachedTo: Ref<Doc>

  declare attachedToClass: Ref<Class<Doc>>

  declare visibility: Visibility

  declare doneOn: Timestamp | null
}

export interface TProjectToDo extends ToDo {}
@Type(time.class.ProjectToDo, time.class.ToDo)
@UX(time.string.ToDo, time.icon.Planned)
export abstract class TProjectToDo {
  declare attachedSpace: Ref<Space>
}

export interface TTodoAutomationHelper extends Doc {}
@Type(time.class.TodoAutomationHelper, core.class.Doc, DOMAIN_MODEL)
@UX(time.string.ToDo, time.icon.Planned)
export abstract class TTodoAutomationHelper {
  declare onDoneTester: Resource<TodoDoneTester>
}

export function createModel (
  builder: Builder,
  dependencies: {
    issue: Ref<Class<Doc>>
    document: Ref<Class<Doc>>
    lead: Ref<Class<Doc>>
    applicant: Ref<Class<Doc>>
    newRelatedIssue: Ref<Action>
  }
): void {
  builder.createModel(TWorkSlot, TItemPresenter, TToDo, TProjectToDo, TTypeToDoPriority, TTodoAutomationHelper)

  builder.mixin(time.class.ToDo, core.class.Class, activity.mixin.IgnoreActivity, {})
  builder.mixin(time.class.ProjectToDo, core.class.Class, activity.mixin.IgnoreActivity, {})

  builder.mixin(time.class.TypeToDoPriority, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: time.component.PriorityEditor
  })

  builder.mixin(time.class.WorkSlot, core.class.Class, calendarPlugin.mixin.CalendarEventPresenter, {
    presenter: time.component.WorkSlotElement
  })

  builder.mixin(dependencies.issue, core.class.Class, time.mixin.ItemPresenter, {
    presenter: time.component.IssuePresenter
  })

  builder.mixin(dependencies.document, core.class.Class, time.mixin.ItemPresenter, {
    presenter: time.component.DocumentPresenter
  })

  builder.mixin(dependencies.lead, core.class.Class, time.mixin.ItemPresenter, {
    presenter: time.component.LeadPresenter
  })

  builder.mixin(dependencies.applicant, core.class.Class, time.mixin.ItemPresenter, {
    presenter: time.component.ApplicantPresenter
  })

  builder.mixin(time.class.WorkSlot, core.class.Class, view.mixin.ObjectEditor, {
    editor: time.component.EditWorkSlot
  })

  builder.mixin(time.class.ToDo, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: time.function.ToDoTitleProvider
  })

  builder.mixin(time.class.ToDo, core.class.Class, view.mixin.ObjectPanel, {
    component: time.component.EditToDo
  })

  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: time.string.Planner,
      icon: calendarPlugin.icon.Calendar,
      alias: timeId,
      hidden: false,
      position: 'top',
      hasNavigator: true,
      component: time.component.Me,
      order: 300
    },
    time.app.Me
  )

  // Opened from a Team calendar cell: shows that person's day in the sidebar.
  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: time.string.Team,
      type: WidgetType.Flexible,
      icon: time.icon.Team,
      component: time.component.PersonDayWidget
    },
    time.ids.PersonDayWidget
  )

  // Team views filter by project and person, nothing else is meaningful there.
  builder.mixin(time.class.ToDo, core.class.Class, view.mixin.ClassFilters, {
    filters: ['attachedSpace', 'user'],
    strict: true
  })

  builder.mixin(time.class.ToDo, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, dependencies.newRelatedIssue, view.action.Delete]
  })

  createAction(
    builder,
    {
      action: view.actionImpl.Delete,
      actionProps: {
        skipCheck: true
      },
      label: view.string.Delete,
      icon: view.icon.Delete,
      keyBinding: ['Meta + Backspace'],
      category: view.category.General,
      input: 'any',
      override: [view.action.Delete],
      target: time.class.ToDo,
      context: { mode: ['context', 'browser'], group: 'remove' }
    },
    time.action.DeleteToDo
  )

  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: time.string.Planner, visible: true },
    time.category.Time
  )
  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: time.component.CreateToDoPopup,
        element: 'top',
        fillProps: {
          _object: 'object'
        }
      },
      label: time.string.CreateToDo,
      icon: time.icon.Calendar,
      input: 'none',
      category: time.category.Time,
      target: core.class.Doc,
      context: {
        mode: [],
        group: 'associate'
      },
      override: [time.action.CreateToDoGlobal]
    },
    time.action.CreateToDo
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: time.component.CreateToDoPopup,
        element: 'top',
        fillProps: {
          _object: 'object'
        }
      },
      label: time.string.CreateToDo,
      icon: time.icon.Calendar,
      input: 'none',
      category: time.category.Time,
      target: core.class.Doc,
      context: {
        mode: [],
        group: 'create'
      }
    },
    time.action.CreateToDoGlobal
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPanel,
      actionProps: {
        component: time.component.EditToDo,
        element: 'content'
      },
      label: time.string.EditToDo,
      icon: view.icon.Edit,
      input: 'focus',
      category: time.category.Time,
      target: time.class.ToDo,
      context: {
        mode: ['context', 'browser'],
        group: 'edit'
      }
    },
    time.action.EditToDo
  )

  createAction(builder, {
    action: workbench.actionImpl.Navigate,
    actionProps: {
      mode: 'app',
      application: 'time'
    },
    label: time.string.GotoTimePlaning,
    icon: view.icon.ArrowRight,
    input: 'none',
    category: view.category.Navigation,
    target: core.class.Doc,
    context: {
      mode: ['workbench', 'browser', 'editor', 'panel', 'popup']
    }
  })
  createAction(builder, {
    action: workbench.actionImpl.Navigate,
    actionProps: {
      mode: 'app',
      application: 'team'
    },
    label: time.string.GotoTimeTeamPlaning,
    icon: view.icon.ArrowRight,
    input: 'none',
    category: view.category.Navigation,
    target: core.class.Doc,
    context: {
      mode: ['workbench', 'browser', 'editor', 'panel', 'popup']
    }
  })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: time.string.ToDos,
      icon: time.icon.Team,
      objectClass: time.class.ToDo
    },
    time.ids.TimeNotificationGroup
  )

  builder.createDoc<TxNotificationType>(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      hidden: false,
      generated: false,
      notifyAuthor: true,
      label: time.string.NewToDo,
      group: time.ids.TimeNotificationGroup as Ref<NotificationGroup>,
      txClasses: [core.class.TxCreateDoc],
      objectClass: time.class.ProjectToDo,
      isMention: true,
      defaultEnabled: false,
      attachToParent: true,
      templates: {
        text: time.emailTemplate.ToDoCreatedText,
        html: time.emailTemplate.ToDoCreatedHtml,
        subject: time.emailTemplate.ToDoCreatedSubject
      }
    },
    time.ids.ToDoCreated
  )

  builder.createDoc<TxNotificationType>(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      hidden: false,
      generated: false,
      notifyAuthor: false,
      label: time.string.ToDoReassigned,
      group: time.ids.TimeNotificationGroup as Ref<NotificationGroup>,
      txClasses: [core.class.TxUpdateDoc],
      objectClass: time.class.ProjectToDo,
      field: 'reassignedTo',
      isMention: true,
      defaultEnabled: false,
      attachToParent: true
    },
    time.ids.ToDoReassigned
  )

  builder.createDoc<TxNotificationType>(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      hidden: false,
      generated: false,
      notifyAuthor: false,
      label: time.string.IssueClosedCloseToDo,
      group: time.ids.TimeNotificationGroup as Ref<NotificationGroup>,
      txClasses: [core.class.TxUpdateDoc],
      objectClass: dependencies.issue,
      field: 'status',
      defaultEnabled: false
    },
    time.ids.IssueClosedToDo
  )

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: notification.providers.InboxNotificationProvider,
    ignoredTypes: [],
    enabledTypes: [time.ids.ToDoCreated, time.ids.ToDoReassigned, time.ids.IssueClosedToDo]
  })

  defineCollaborators(builder, time.class.ToDo, { fields: ['user'] })

  builder.mixin(time.class.ToDo, core.class.Class, notification.mixin.NotificationObjectPresenter, {
    presenter: time.component.NotificationToDoPresenter
  })

  builder.mixin(time.class.ProjectToDo, core.class.Class, view.mixin.ObjectPanel, {
    component: view.component.AttachedDocPanel
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_TIME,
    disabled: [
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { attachedToClass: 1 },
      { createdOn: -1 },
      { modifiedOn: 1 }
    ]
  })
}
