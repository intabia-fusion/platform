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

import type {
  TTask as Task,
  TKanbanCard as KanbanCard,
  TTaskTypeDescriptor as TaskTypeDescriptor,
  TTaskTypeClass as TaskTypeClass,
  TProjectTypeClass as ProjectTypeClass,
  TProject as Project,
  TProjectType as ProjectType,
  TTaskType as TaskType,
  TProjectTypeDescriptor as ProjectTypeDescriptor
} from './model'

import { Attribute, Class, Doc, Mixin, type Rank, Ref, Space, Status, StatusCategory } from '@hcengineering/core'
import type { Asset, IntlString, Plugin, StatusCode } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent, ComponentExtensionId } from '@hcengineering/platform/ui'
import type { TagCategory } from '@hcengineering/tags'
import {
  Action,
  IconProps,
  ViewletDescriptor,
  type ActionCategory,
  type ViewAction,
  type Viewlet,
  type GetAllValuesFunc,
  type SortFunc
} from '@hcengineering/view'

export * from './transfer'
export * from './utils'
export * from './statusMerge'
export type { Rank } from '@hcengineering/rank'

/** @public */
export interface DocWithRank extends Doc {
  rank: Rank
}

export type { TProject as Project } from './model'

/**
 * @public
 */
export type { TTask as Task } from './model'

/**
 * @public
 */
export type { TKanbanCard as KanbanCard } from './model'

export interface ProjectStatus extends IconProps {
  _id: Ref<Status>
  // Absent: the status belongs to the project type but no task type uses it
  taskType?: Ref<TaskType>
  description?: string
}

/**
 * @public
 */
export type { TTaskTypeDescriptor as TaskTypeDescriptor } from './model'

/**
 * @public
 */
export interface TaskStatusFactory {
  category: Ref<StatusCategory>
  statuses: (string | [string, number, Ref<Status>?])[]
}

/**
 * @public
 */
export type { TTaskType as TaskType } from './model'

/**
 * @public
 *
 * A a mixin for Class bind to taskType.
 */
export type { TTaskTypeClass as TaskTypeClass } from './model'

/**
 * @public
 *
 * A a mixin for Class bind to taskType.
 */
export type { TProjectTypeClass as ProjectTypeClass } from './model'

/**
 * @public
 *
 * Define a user customized project type.
 */
export type { TProjectType as ProjectType } from './model'

/**
 * @public
 */
export type { TProjectTypeDescriptor as ProjectTypeDescriptor } from './model'

/**
 * @public
 */
export enum TaskOrdering {
  State = 'state',
  LastUpdated = 'modifiedOn',
  DueDate = 'dueDate',
  Manual = 'rank'
}

/**
 * @public
 */
export const taskId = 'task' as Plugin

/**
 * @public
 */
const task = plugin(taskId, {
  category: {
    Task: '' as Ref<ActionCategory>,
    TaskTag: '' as Ref<TagCategory>
  },
  actionImpl: {
    EditStatuses: '' as ViewAction,
    SelectStatus: '' as ViewAction
  },
  function: {
    GetAllStates: '' as GetAllValuesFunc,
    GetAllTaskTypes: '' as GetAllValuesFunc,
    StatusSort: '' as SortFunc
  },
  app: {
    Tasks: '' as Ref<Doc>
  },
  action: {
    Move: '' as Ref<Action>,
    EditStatuses: '' as Ref<Action>,
    ArchiveState: '' as Ref<Action>,
    PublicLink: '' as Ref<Action<Doc, any>>
  },
  mixin: {
    KanbanCard: '' as Ref<Mixin<KanbanCard>>,
    TaskTypeClass: '' as Ref<Mixin<TaskTypeClass>>,
    ProjectTypeClass: '' as Ref<Mixin<ProjectTypeClass>>
  },
  attribute: {
    State: '' as Ref<Attribute<Status>>
  },
  string: {
    StartDate: '' as IntlString,
    DueDate: '' as IntlString,
    TaskState: '' as IntlString,
    TaskStateTitle: '' as IntlString,
    TaskStateDone: '' as IntlString,
    TaskNumber: '' as IntlString,
    Todo: '' as IntlString,
    TaskDone: '' as IntlString,
    TaskDueTo: '' as IntlString,
    TaskParent: '' as IntlString,
    IssueName: '' as IntlString,
    TaskComments: '' as IntlString,
    TaskLabels: '' as IntlString,
    Rank: '' as IntlString,
    EditStates: '' as IntlString,
    MarkAsDone: '' as IntlString,
    MarkAsUndone: '' as IntlString,
    Kanban: '' as IntlString,
    ApplicationLabelTask: '' as IntlString,
    AssignedToMe: '' as IntlString,
    Dashboard: '' as IntlString,
    ProjectTypes: '' as IntlString,
    TaskType: '' as IntlString,
    ProjectType: '' as IntlString,
    Identifier: '' as IntlString,
    TaskTypesDiagram: '' as IntlString,
    Statuses: '' as IntlString,
    Description: '' as IntlString,
    DescriptionPlaceholder: '' as IntlString,
    ShortDescription: '' as IntlString,
    ProjectName: '' as IntlString,
    ProjectNamePlaceholder: '' as IntlString,
    TaskCreateLabel: '' as IntlString,
    TaskAssignee: '' as IntlString,
    TaskNamePlaceholder: '' as IntlString,
    States: '' as IntlString,
    DoneStates: '' as IntlString,
    TodoDescriptionPlaceholder: '' as IntlString,
    Todos: '' as IntlString,
    TodoName: '' as IntlString,
    TaskProject: '' as IntlString,
    SelectProject: '' as IntlString,
    TaskTypeName: '' as IntlString,
    RootTaskType: '' as IntlString,
    TaskTypeNameAlreadyExists: '' as IntlString,
    TaskTypeNameEmpty: '' as IntlString,
    TaskTypeStatusOrderWarning: '' as IntlString,
    AlignTaskTypeStatusOrder: '' as IntlString,
    StatusNotInTaskType: '' as IntlString,
    AssignThisTask: '' as IntlString,
    TaskUnAssign: '' as IntlString,
    More: '' as IntlString,
    UploadDropFilesHere: '' as IntlString,
    NoTaskForObject: '' as IntlString,
    Delete: '' as IntlString,
    TodoState: '' as IntlString,
    DoneState: '' as IntlString,
    UndoneState: '' as IntlString,
    TodoDueDate: '' as IntlString,
    TodoDescription: '' as IntlString,
    TodoEdit: '' as IntlString,
    TodoSave: '' as IntlString,
    TodoCreate: '' as IntlString,
    ActiveStates: '' as IntlString,
    DoneStatesWon: '' as IntlString,
    DoneStatesLost: '' as IntlString,
    AllStates: '' as IntlString,
    NoDoneState: '' as IntlString,
    ManageStatusesWithin: '' as IntlString,
    StatusDeleteConfirm: '' as IntlString,
    StatusDelete: '' as IntlString,
    CantStatusDelete: '' as IntlString,
    CantStatusDeleteError: '' as IntlString,
    RootTaskTooltip: '' as IntlString,
    NoSubtaskTypesHint: '' as IntlString,
    NoSubtaskTypesShort: '' as IntlString,
    NoTaskTypesHint: '' as IntlString,
    NoTaskTypesAskOwner: '' as IntlString,
    NoTaskTypesShort: '' as IntlString,
    GoToSettings: '' as IntlString,
    SelfRefLegend: '' as IntlString,
    MergeArrows: '' as IntlString,
    GroupAny: '' as IntlString,
    Tasks: '' as IntlString,
    Task: '' as IntlString,
    SubTask: '' as IntlString,
    TaskAndSubTask: '' as IntlString,
    TaskAndSubTaskDescription: '' as IntlString,
    AllTime: '' as IntlString,
    StatusName: '' as IntlString,
    StatusPopupTitle: '' as IntlString,
    StatusCreateTitle: '' as IntlString,
    NameAlreadyExists: '' as IntlString,
    StatusChange: '' as IntlString,
    TaskCreated: '' as IntlString,
    CreateProjectType: '' as IntlString,
    ClassicProject: '' as IntlString,
    LastSave: '' as IntlString,
    Published: '' as IntlString,
    CountTasks: '' as IntlString,
    CountProjects: '' as IntlString,
    ProjectTypeTitle: '' as IntlString,
    ProcessStates: '' as IntlString,
    ShowParentTasks: '' as IntlString,
    Type: '' as IntlString,
    Group: '' as IntlString,
    Color: '' as IntlString,

    RenameStatus: '' as IntlString,
    UpdateTasksStatusRequest: '' as IntlString,
    TaskTypes: '' as IntlString,
    Collections: '' as IntlString,

    AllowRootTask: '' as IntlString,
    AllowRootTaskTooltip: '' as IntlString,
    AllowedParentTaskTypes: '' as IntlString,
    StatusNameCategoryConflict: '' as IntlString,
    StatusNameAlreadyExists: '' as IntlString,
    StatusesDuplicatesHeader: '' as IntlString,
    StatusesCategoryConflictHint: '' as IntlString,
    StatusOpen: '' as IntlString,
    StatusSaveFailed: '' as IntlString,
    AddStatusExisting: '' as IntlString,
    AddExistingStatusTitle: '' as IntlString,
    AddExistingStatusEmpty: '' as IntlString,
    AddExistingStatusConfirm: '' as IntlString,
    MergeStatuses: '' as IntlString,
    MergePickInto: '' as IntlString,
    MergePickKeep: '' as IntlString,
    MergeConfirmTitle: '' as IntlString,
    MergeConfirmKept: '' as IntlString,
    MergeConfirmRemoved: '' as IntlString,
    MergeConfirmTasks: '' as IntlString,
    MergeConfirmCategoryChange: '' as IntlString,
    MergeConfirmWorkflows: '' as IntlString,
    MergeConfirmTaskTypes: '' as IntlString,
    MergeConfirmNote: '' as IntlString,
    MergeConflictSelf: '' as IntlString,
    MergeConflictClash: '' as IntlString,
    MergeConflictTask: '' as IntlString,
    ForceStatusTransfer: '' as IntlString,
    ForceStatusTransferHint: '' as IntlString,
    MergeStatusesRowAction: '' as IntlString,
    MergeStatusesSameTaskType: '' as IntlString,
    StatusesColumnWorkflows: '' as IntlString,
    MergeStatusesFailed: '' as IntlString,
    MergeStatusesOpenWorkflow: '' as IntlString,
    StatusesColumnStatus: '' as IntlString,
    StatusNameExistsMerge: '' as IntlString,
    StatusReuseHint: '' as IntlString,
    StatusUsageNone: '' as IntlString,
    StatusOrphansTitle: '' as IntlString,
    StatusOrphanAdd: '' as IntlString,
    StatusDuplicatesOtherCategories: '' as IntlString,
    StatusDeleteInUse: '' as IntlString,
    StatusDeleteInUseProjects: '' as IntlString,
    StatusChangeRefused: '' as IntlString,
    StatusDeleteTransferTo: '' as IntlString,
    StatusDeleteUnused: '' as IntlString,
    MergeStatusesTitle: '' as IntlString,
    StatusCategory: '' as IntlString,
    StatusesCountPartial: '' as IntlString,
    HierarchyRelations: '' as IntlString,
    HierarchyWarningNoParentAndNoRoot: '' as IntlString,
    HierarchyWarningShort: '' as IntlString,
    SameTypeNesting: '' as IntlString,
    SelectAll: '' as IntlString,
    HierarchyParentsOf: '' as IntlString,
    HierarchyAddParent: '' as IntlString,
    HierarchyAddChild: '' as IntlString,
    HierarchyRemoveChild: '' as IntlString,
    HierarchyRemoveChildConfirm: '' as IntlString,
    HierarchyShowSchema: '' as IntlString,
    HierarchyHelpWhat: '' as IntlString,
    HierarchyHelpRoot: '' as IntlString,
    HierarchyHelpParents: '' as IntlString,
    HierarchyHelpExample: '' as IntlString,
    AllowAnyParent: '' as IntlString,
    AllowAnyParentSubtask: '' as IntlString,
    AllowAnyParentTooltip: '' as IntlString,
    TaskTypeHierarchyTitle: '' as IntlString,
    ShowDetails: '' as IntlString,
    HideDetails: '' as IntlString,

    Import: '' as IntlString,
    Export: '' as IntlString,
    ExportToFile: '' as IntlString,
    DeselectAll: '' as IntlString,
    ExportTaskType: '' as IntlString,
    ExportMode: '' as IntlString,
    ExportSingleTaskType: '' as IntlString,
    ExportSingleTaskTypeDescription: '' as IntlString,
    ExportHierarchy: '' as IntlString,
    ExportHierarchyDescription: '' as IntlString,
    NoConnectedTaskTypes: '' as IntlString,
    IncludeStatuses: '' as IntlString,
    IncludeAttributes: '' as IntlString,
    TargetTaskTypeBadge: '' as IntlString,
    ParentOf: '' as IntlString,
    ChildOf: '' as IntlString,
    ParentOfRelation: '' as IntlString,
    ChildOfRelation: '' as IntlString,
    UniversalChildRelation: '' as IntlString,
    SelectedCount: '' as IntlString,
    ExportTaskTypeDialogTitle: '' as IntlString,
    ImportTaskType: '' as IntlString,
    ImportTaskTypesDialogTitle: '' as IntlString,
    StepSelectSource: '' as IntlString,
    StepSelectTaskTypes: '' as IntlString,
    SelectTaskTypeFile: '' as IntlString,
    InvalidTaskTypeFile: '' as IntlString,
    InvalidFileType: '' as IntlString,
    TaskTypeAlreadyExists: '' as IntlString,
    ExportedTaskType: '' as IntlString,
    ImportedTaskType: '' as IntlString,
    ConnectedTaskTypes: '' as IntlString,
    Selected: '' as IntlString,
    CopyToClipboard: '' as IntlString,
    PasteFromClipboard: '' as IntlString,
    CopiedToClipboard: '' as IntlString,
    InvalidFormat: '' as IntlString,
    ClipboardEmpty: '' as IntlString,
    ClipboardReadError: '' as IntlString,
    ImportFromFile: '' as IntlString,
    ImportFromClipboard: '' as IntlString,
    FileReadError: '' as IntlString,
    IncompatibleAttributesWarning: '' as IntlString,
    PasteJsonPlaceholder: '' as IntlString,
    OrUploadFile: '' as IntlString,
    ManageProjects: '' as IntlString,
    StateBacklog: '' as IntlString,
    StateActive: '' as IntlString,
    StateUnstarted: '' as IntlString
  },
  status: {
    StatusExistsInOtherCategory: '' as StatusCode<{ name: string }>,
    StatusesChangedConcurrently: '' as StatusCode,
    AssigneeRequired: '' as IntlString,
    ClipboardCopyError: '' as IntlString,
    ExportTaskTypeError: '' as IntlString,
    ImportTaskTypeError: '' as IntlString,
    InvalidTaskTypeFile: '' as IntlString,
    InvalidFileType: '' as IntlString,
    InvalidFormat: '' as IntlString,
    ClipboardEmpty: '' as IntlString,
    ClipboardReadError: '' as IntlString,
    StatusRequestFailed: '' as IntlString
  },
  class: {
    ProjectTypeDescriptor: '' as Ref<Class<ProjectTypeDescriptor>>,
    ProjectType: '' as Ref<Class<ProjectType>>,
    Project: '' as Ref<Class<Project>>,
    TaskTypeDescriptor: '' as Ref<Class<TaskTypeDescriptor>>,
    TaskType: '' as Ref<Class<TaskType>>,
    Task: '' as Ref<Class<Task>>
  },
  viewlet: {
    Kanban: '' as Ref<ViewletDescriptor>,
    Dashboard: '' as Ref<ViewletDescriptor>,
    StatusTable: '' as Ref<ViewletDescriptor>,
    TableIssue: '' as Ref<Viewlet>,
    KanbanIssue: '' as Ref<Viewlet>
  },
  icon: {
    Task: '' as Asset,
    Kanban: '' as Asset,
    TodoCheck: '' as Asset,
    TodoUnCheck: '' as Asset,
    ManageTemplates: '' as Asset,
    TaskState: '' as Asset,
    Dashboard: '' as Asset,
    TypeHierarchy: '' as Asset,
    Export: '' as Asset,
    Import: '' as Asset
  },
  global: {
    // Global task root, if not attached to some other object.
    Task: '' as Ref<Task>
  },
  space: {
    Sequence: '' as Ref<Space>,
    Statuses: '' as Ref<Space>,
    TasksPublic: '' as Ref<Space>
  },
  statusCategory: {
    UnStarted: '' as Ref<StatusCategory>,
    // For classic project type
    ToDo: '' as Ref<StatusCategory>,
    Active: '' as Ref<StatusCategory>,
    Won: '' as Ref<StatusCategory>,
    Lost: '' as Ref<StatusCategory>
  },
  component: {
    ProjectTypeSelector: '' as AnyComponent,
    CreateStatePopup: '' as AnyComponent,
    TaskKindSelector: '' as AnyComponent,
    StatusFilter: '' as AnyComponent,
    TodoStatePresenter: '' as AnyComponent,
    AssignedTasks: '' as AnyComponent,
    DueDateEditor: '' as AnyComponent,
    CreateProjectType: '' as AnyComponent,
    ProjectTypeGeneralSectionEditor: '' as AnyComponent,
    ProjectTypeTasksTypeSectionEditor: '' as AnyComponent,
    ProjectTypeStatusesSectionEditor: '' as AnyComponent,
    ProjectTypeAutomationsSectionEditor: '' as AnyComponent,
    TaskTypeEditor: '' as AnyComponent,
    TaskTypeFilter: '' as AnyComponent,
    ProjectView: '' as AnyComponent,
    EditIssue: '' as AnyComponent,
    TaskPresenter: '' as AnyComponent,
    KanbanTemplatePresenter: '' as AnyComponent,
    KanbanCard: '' as AnyComponent,
    StatePresenter: '' as AnyComponent,
    StateEditor: '' as AnyComponent,
    KanbanView: '' as AnyComponent,
    StatusTableView: '' as AnyComponent,
    TaskHeader: '' as AnyComponent,
    Dashboard: '' as AnyComponent,
    StateRefPresenter: '' as AnyComponent,
    StatusSelector: '' as AnyComponent,
    TemplatesIcon: '' as AnyComponent,
    TypesView: '' as AnyComponent,
    StateIconPresenter: '' as AnyComponent,
    TaskTypePresenter: '' as AnyComponent,
    TaskTypeListPresenter: '' as AnyComponent,
    ProjectTypePresenter: '' as AnyComponent,
    TaskTypeClassPresenter: '' as AnyComponent,
    ProjectTypeClassPresenter: '' as AnyComponent
  },
  ids: {
    ManageProjects: '' as Ref<Doc>
  },
  extensions: {
    ProjectEditorExtension: '' as ComponentExtensionId
  }
})

export default task
