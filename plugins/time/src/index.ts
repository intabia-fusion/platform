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

import type {
  TItemPresenter as ItemPresenter,
  TWorkSlot as WorkSlot,
  TToDo as ToDo,
  TProjectToDo as ProjectToDo,
  TTodoAutomationHelper as TodoAutomationHelper
} from './model'
import type { Asset, Plugin, Resource } from '@hcengineering/platform'
import { Class, type Client, CollectionSize, Doc, Hierarchy, Mixin, Ref, Space, Type } from '@hcengineering/core'
import { IntlString, plugin } from '@hcengineering/platform'

import type { AnyComponent } from '@hcengineering/platform/ui'

import type { Application } from '@hcengineering/workbench'
import type { TagCategory } from '@hcengineering/tags'
import type { Action, ActionCategory } from '@hcengineering/view'

import { TxNotificationType } from '@hcengineering/notification'

export * from './analytics'

/**
 * @public
 */
export const timeId = 'time' as Plugin

/**
 * @public
 */
export type { TWorkSlot as WorkSlot } from './model'

/**
 * @public
 */
export type { TToDo as ToDo } from './model'

/**
 * @public
 */
export interface Todoable {
  todos?: CollectionSize<ToDo>
}

/**
 * @public
 */
export enum ToDoPriority {
  High,
  Medium,
  Low,
  NoPriority,
  Urgent
}

/**
 * @public
 */
export type { TProjectToDo as ProjectToDo } from './model'

/**
 * @public
 */
export type { TItemPresenter as ItemPresenter } from './model'

/**
 * @public
 */
export type TodoDoneTester = (
  client: {
    findAll: Storage['findAll']
    hierarchy: Hierarchy
  },
  todo: ToDo
) => Promise<boolean>

/**
 * A helper class to control classic project todo automation.
 */
export type { TTodoAutomationHelper as TodoAutomationHelper } from './model'

export default plugin(timeId, {
  app: {
    Me: '' as Ref<Application>,
    Team: '' as Ref<Application>
  },
  action: {
    EditToDo: '' as Ref<Action<Doc, any>>,
    CreateToDo: '' as Ref<Action<Doc, any>>,
    DeleteToDo: '' as Ref<Action<Doc, any>>,
    CreateToDoGlobal: '' as Ref<Action<Doc, any>>
  },
  category: {
    Other: '' as Ref<TagCategory>,
    Time: '' as Ref<ActionCategory>
  },
  component: {
    Me: '' as AnyComponent,
    Team: '' as AnyComponent,
    EditToDo: '' as AnyComponent,
    PersonDayWidget: '' as AnyComponent,
    ToDoPresenter: '' as AnyComponent,
    IssuePresenter: '' as AnyComponent,
    DocumentPresenter: '' as AnyComponent,
    ApplicantPresenter: '' as AnyComponent,
    LeadPresenter: '' as AnyComponent,
    WorkSlotElement: '' as AnyComponent,
    EditWorkSlot: '' as AnyComponent,
    CreateToDoPopup: '' as AnyComponent,
    NotificationToDoPresenter: '' as AnyComponent,
    PriorityEditor: '' as AnyComponent
  },
  class: {
    WorkSlot: '' as Ref<Class<WorkSlot>>,
    ToDo: '' as Ref<Class<ToDo>>,
    ProjectToDo: '' as Ref<Class<ProjectToDo>>,
    TypeToDoPriority: '' as Ref<Class<Type<ToDoPriority>>>,
    TodoAutomationHelper: '' as Ref<Class<TodoAutomationHelper>>
  },
  mixin: {
    ItemPresenter: '' as Ref<Mixin<ItemPresenter>>
  },
  function: {
    SuggestCloseToDos: '' as Resource<(objectIds: Array<Ref<Doc>>) => Promise<void>>,
    ToDoTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>
  },
  ids: {
    NotAttached: '' as Ref<Doc>,
    TimeNotificationGroup: '' as Ref<Doc>,
    ToDoCreated: '' as Ref<TxNotificationType>,
    ToDoReassigned: '' as Ref<TxNotificationType>,
    IssueClosedToDo: '' as Ref<TxNotificationType>,
    PersonDayWidget: '' as Ref<Doc>
  },
  space: {
    ToDos: '' as Ref<Space>
  },
  icon: {
    Team: '' as Asset,
    Hashtag: '' as Asset,
    Inbox: '' as Asset,
    Calendar: '' as Asset,
    Flag: '' as Asset,
    FilledFlag: '' as Asset,
    Planned: '' as Asset,
    All: '' as Asset
  },
  string: {
    Planner: '' as IntlString,
    Calendar: '' as IntlString,
    Agenda: '' as IntlString,
    Me: '' as IntlString,
    Team: '' as IntlString,
    WeekCalendar: '' as IntlString,
    DayCalendar: '' as IntlString,
    CreatedToDo: '' as IntlString,
    AddToDo: '' as IntlString,
    NewToDoDetails: '' as IntlString,
    ToDo: '' as IntlString,
    NewToDo: '' as IntlString,
    UnassignToDo: '' as IntlString,
    UnassignToDoConfirm: '' as IntlString,
    ReassignToDo: '' as IntlString,
    ReassignToDoConfirm: '' as IntlString,
    PlannedTime: '' as IntlString,
    CloseToDoQuestion: '' as IntlString,
    CloseToDoQuestionMessage: '' as IntlString,
    ReassignedTo: '' as IntlString,
    ToDoReassigned: '' as IntlString,
    IssueClosedCloseToDo: '' as IntlString,
    Today: '' as IntlString,
    ToDoColon: '' as IntlString,
    Tomorrow: '' as IntlString,
    Yesterday: '' as IntlString,
    Completed: '' as IntlString,
    Now: '' as IntlString,
    Scheduled: '' as IntlString,
    Schedule: '' as IntlString,
    WithoutProject: '' as IntlString,
    TotalGroupTime: '' as IntlString,
    Tasks: '' as IntlString,
    WorkItem: '' as IntlString,
    WorkSlot: '' as IntlString,
    CreateToDo: '' as IntlString,
    Inbox: '' as IntlString,
    All: '' as IntlString,
    Done: '' as IntlString,
    ToDos: '' as IntlString,
    Unplanned: '' as IntlString,
    Planned: '' as IntlString,
    AddSlot: '' as IntlString,
    SetPriority: '' as IntlString,
    NoPriority: '' as IntlString,
    LowPriority: '' as IntlString,
    MediumPriority: '' as IntlString,
    HighPriority: '' as IntlString,
    UrgentPriority: '' as IntlString,
    Low: '' as IntlString,
    Medium: '' as IntlString,
    High: '' as IntlString,
    Urgent: '' as IntlString,
    AddTo: '' as IntlString,
    AddTitle: '' as IntlString,
    MyWork: '' as IntlString,
    WorkSchedule: '' as IntlString,
    SummaryDuration: '' as IntlString,
    TeamPlanner: '' as IntlString,
    Busy: '' as IntlString,
    Occupancy: '' as IntlString,
    ShowEvents: '' as IntlString,
    ShowActivity: '' as IntlString,
    Settings: '' as IntlString,
    MonthCalendar: '' as IntlString,
    YearCalendar: '' as IntlString,
    EditToDo: '' as IntlString,
    GotoTimePlaning: '' as IntlString,
    GotoTimeTeamPlaning: '' as IntlString,
    Priority: '' as IntlString,
    MarkedAsDone: '' as IntlString
  },
  emailTemplate: {
    ToDoCreatedText: '' as IntlString,
    ToDoCreatedHtml: '' as IntlString,
    ToDoCreatedSubject: '' as IntlString
  }
})
