//
// Copyright © 2022 Hardcore Engineering Inc.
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

import {
  type AttachedDoc,
  type Doc,
  type SpaceType,
  type SpaceTypeDescriptor,
  type TypedSpace,
  DOMAIN_MODEL,
  IndexKind,
  type Class,
  type Domain,
  type Ref,
  type Status,
  type StatusCategory,
  type Timestamp
} from '@hcengineering/core'
import { type Asset, type Resource, getEmbeddedLabel, type IntlString } from '@hcengineering/platform'
import type { IconProps } from '@hcengineering/view'
import type { Person } from '@hcengineering/contact'
import contact from '@hcengineering/contact'
import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeBoolean,
  TypeDate,
  TypeRank,
  TypeRecord,
  TypeRef,
  TypeString,
  UX,
  type Builder
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import chunter from '@hcengineering/chunter'
import core from '@hcengineering/core'
import { createPublicLinkAction } from '@hcengineering/guest/model'
import view from '@hcengineering/view'
import {
  classPresenter,
  createAction,
  createAttributePresenter,
  template,
  actionTemplates as viewTemplates
} from '@hcengineering/view/model'
import setting from '@hcengineering/setting'
import tags from '@hcengineering/tags'
import {
  type Project,
  type ProjectStatus,
  type ProjectType,
  type ProjectTypeDescriptor,
  type Rank,
  type Task,
  type TaskType,
  type TaskTypeDescriptor
} from './index'
import { PaletteColorIndexes, type AnyComponent } from '@hcengineering/platform/ui'

import task from './index'
import type { StatusRenameOperation } from './statusMerge'

export { createProjectType, taskId } from '@hcengineering/task'
export { default } from './index'

export const DOMAIN_TASK = 'task' as Domain

/**
 * @public
 */
export interface TTask extends AttachedDoc {}
@Type(task.class.Task, core.class.AttachedDoc, DOMAIN_TASK)
@UX(task.string.Task, task.icon.Task, task.string.Task)
export abstract class TTask {
  @Prop(TypeRef(core.class.Status), task.string.TaskState, { _id: task.attribute.State })
  @Index(IndexKind.Indexed)
  declare status: Ref<Status>

  @Prop(TypeRef(task.class.TaskType), task.string.TaskType)
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare kind: Ref<TaskType>

  @Prop(TypeString(), task.string.TaskNumber)
  @Index(IndexKind.FullText)
  @Hidden()
  declare number: number

  @Prop(TypeRef(contact.mixin.Employee), task.string.TaskAssignee)
  declare assignee: Ref<Person> | null

  @Prop(TypeDate(), task.string.DueDate, { editor: task.component.DueDateEditor })
  declare dueDate: Timestamp | null

  @Prop(TypeRank(), task.string.Rank)
  @Index(IndexKind.IndexedDsc)
  @Hidden()
  declare rank: Rank

  @Prop(Collection(tags.class.TagReference, task.string.TaskLabels), task.string.TaskLabels)
  declare labels?: number

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(TypeBoolean(), getEmbeddedLabel('isDone'))
  @Hidden()
  declare isDone?: boolean

  @Prop(TypeString(), task.string.Identifier)
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare identifier: string

  declare collaborators?: number
}

export interface TKanbanCard extends Class<Doc> {}
@Mixin(task.mixin.KanbanCard, core.class.Class)
export abstract class TKanbanCard {
  declare card: AnyComponent
}

export interface TTaskTypeDescriptor extends Doc {}
@Type(task.class.TaskTypeDescriptor, core.class.Doc, DOMAIN_MODEL)
export abstract class TTaskTypeDescriptor {
  // If specified, will allow to be created by users, system type overwize

  declare name: IntlString

  declare description: IntlString

  declare icon: Asset

  declare baseClass: Ref<Class<Task>>

  // If specified, will allow to be created by users, system type overwise
  declare allowCreate: boolean

  declare statusCategoriesFunc?: Resource<(project: ProjectType) => Ref<StatusCategory>[]>

  declare defaultStatusesFunc?: Resource<(project: ProjectType) => Ref<Status>[]>

  declare openTasks?: Resource<(value: TaskType) => Promise<void>>
}

export interface TTaskTypeClass extends Class<TaskType> {}
@Mixin(task.mixin.TaskTypeClass, core.class.Class)
export abstract class TTaskTypeClass {
  declare taskType: Ref<TaskType>

  declare projectType: Ref<ProjectType>
}

export interface TProjectTypeClass extends Class<ProjectType> {}
@Mixin(task.mixin.ProjectTypeClass, core.class.Class)
export abstract class TProjectTypeClass {
  declare projectType: Ref<ProjectType>
}

export interface TProject extends TypedSpace {}
@Type(task.class.Project, core.class.TypedSpace)
export abstract class TProject {
  @Prop(TypeRef(task.class.ProjectType), task.string.ProjectType)
  declare type: Ref<ProjectType>
}

export interface TProjectType extends SpaceType {}
@Type(task.class.ProjectType, core.class.SpaceType)
export abstract class TProjectType {
  @Prop(TypeRef(task.class.ProjectTypeDescriptor), getEmbeddedLabel('Descriptor'))
  declare descriptor: Ref<ProjectTypeDescriptor>

  @Prop(TypeString(), task.string.Description)
  @Index(IndexKind.FullText)
  declare description: string

  @Prop(ArrOf(TypeRef(task.class.TaskType)), getEmbeddedLabel('Tasks'))
  declare tasks: Ref<TaskType>[]

  // Color and extra options per project type.
  // All statuses per project has same color.
  @Prop(ArrOf(TypeRecord()), getEmbeddedLabel('Project statuses'))
  declare statuses: ProjectStatus[]

  // Order of statuses inside a category; absent: the merged task type order
  @Prop(ArrOf(TypeRef(core.class.Status)), getEmbeddedLabel('Status order'))
  declare statusOrder?: Ref<Status>[]

  @Hidden()
  @Prop(ArrOf(TypeRecord()), getEmbeddedLabel('Status renames'))
  declare statusRenames?: StatusRenameOperation[]

  // A mixin for project
  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Target Class'))
  declare targetClass: Ref<Class<Project>>

  // disable automation workflow
  @Prop(TypeBoolean(), getEmbeddedLabel('Classic'))
  declare classic: boolean
}

export interface TTaskType extends Doc, IconProps {}
@Type(task.class.TaskType, core.class.Doc, DOMAIN_MODEL)
export abstract class TTaskType {
  @Prop(TypeString(), getEmbeddedLabel('Name'))
  declare name: string

  @Prop(TypeRef(task.class.TaskTypeDescriptor), getEmbeddedLabel('Descriptor'))
  declare descriptor: Ref<TaskTypeDescriptor>

  @Prop(TypeRef(task.class.ProjectType), getEmbeddedLabel('Task class'))
  declare parent: Ref<ProjectType> // Base class for task

  // Specify if task can be used as root (e.g. without parents).
  @Prop(TypeBoolean(), task.string.AllowRootTask)
  declare isRootTaskType?: boolean

  // Specify if task is allowed to be a subtask of any task type in the project.
  @Prop(TypeBoolean(), task.string.AllowAnyParent)
  declare allowAnyParent?: boolean

  // Specify which task types this task is allowed to be used as subtask of.
  @Prop(ArrOf(TypeRef(task.class.TaskType)), task.string.AllowedParentTaskTypes)
  declare allowedAsChildOf?: Ref<TaskType>[]

  // Show parent tasks block in task editor
  @Prop(TypeBoolean(), task.string.ShowParentTasks)
  declare showParentTasks?: boolean

  // Base class for task
  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Task class'))
  declare ofClass: Ref<Class<Task>> // Base class for task

  // Class or Mixin mixin to hold all user defined attributes.
  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Task target class'))
  declare targetClass: Ref<Class<Task>> // Class to hold all user defined attributes.

  // Allowed statuses and ordering
  @Prop(ArrOf(TypeRef(core.class.Status)), getEmbeddedLabel('Task statuses'))
  declare statuses: Ref<Status>[]

  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Task status class'))
  declare statusClass: Ref<Class<Status>>

  @Prop(TypeRef(core.class.StatusCategory), getEmbeddedLabel('Task status categories'))
  declare statusCategories: Ref<StatusCategory>[]
}

export interface TProjectTypeDescriptor extends SpaceTypeDescriptor {}
@Type(task.class.ProjectTypeDescriptor, core.class.SpaceTypeDescriptor, DOMAIN_MODEL)
export abstract class TProjectTypeDescriptor {
  // if undefined we allow all possible

  declare allowedClassic?: boolean

  // if undefined we allow all possible
  declare allowedTaskTypeDescriptors?: Ref<TaskTypeDescriptor>[]

  declare defaultTaskType?: { descriptor: Ref<TaskTypeDescriptor>, name: string }

  declare baseClass: Ref<Class<Project>>

  declare editor?: AnyComponent
}

/**
 * @public
 */
export const actionTemplates = template({
  editStatus: {
    label: task.string.EditStates,
    icon: view.icon.Statuses,
    action: task.actionImpl.EditStatuses,
    input: 'focus',
    category: task.category.Task
  }
})

export function createModel (
  builder: Builder,
  workflow: {
    string: { Screens: IntlString, Workflows: IntlString }
    component: {
      ProjectTypeScreensSectionEditor: AnyComponent
      ProjectTypeWorkflowsSectionEditor: AnyComponent
      WorkflowEditor: AnyComponent
      ScreenEditor: AnyComponent
    }
  }
): void {
  builder.createModel(
    TKanbanCard,
    TTask,
    TProject,
    TProjectType,
    TTaskType,
    TProjectTypeDescriptor,
    TTaskTypeDescriptor,
    TTaskTypeClass,
    TProjectTypeClass
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: task.string.States,
      icon: task.icon.ManageTemplates,
      component: task.component.StatusTableView
    },
    task.viewlet.StatusTable
  )

  builder.mixin(task.class.Task, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.ObjectPresenter
  })

  builder.mixin(task.class.Task, core.class.Class, view.mixin.AttributePresenter, {
    presenter: task.component.TaskPresenter
  })

  createAttributePresenter(builder, task.component.TaskPresenter, task.class.Task, 'attachedTo', 'attribute')

  builder.mixin(task.class.ProjectType, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: task.component.KanbanTemplatePresenter
  })

  builder.mixin(task.class.Task, core.class.Class, view.mixin.ObjectEditorHeader, {
    editor: task.component.TaskHeader
  })

  builder.mixin(task.class.ProjectType, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open]
  })

  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: task.string.Task, visible: true },
    task.category.Task
  )

  createAction(
    builder,
    {
      ...actionTemplates.editStatus,
      target: task.class.Project,
      query: {
        archived: false
      },
      context: {
        mode: ['context', 'browser'],
        group: 'edit'
      }
    },
    task.action.EditStatuses
  )

  builder.mixin(core.class.Status, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: task.component.StateEditor
  })

  builder.mixin(core.class.Status, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: task.component.StatePresenter
  })

  builder.mixin(core.class.Status, core.class.Class, view.mixin.AttributePresenter, {
    presenter: task.component.StateRefPresenter
  })

  builder.mixin(core.class.Status, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Delete]
  })

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: task.string.Kanban,
      icon: task.icon.Kanban,
      component: task.component.KanbanView
    },
    task.viewlet.Kanban
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: task.string.Dashboard,
      icon: task.icon.Dashboard,
      component: task.component.Dashboard
    },
    task.viewlet.Dashboard
  )

  builder.mixin(task.class.TaskType, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: task.component.TaskTypePresenter
  })

  builder.mixin(task.class.TaskType, core.class.Class, view.mixin.AttributeFilter, {
    component: task.component.TaskTypeFilter
  })

  builder.mixin(task.class.ProjectType, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: task.component.ProjectTypePresenter
  })

  classPresenter(builder, task.class.TaskType, task.component.TaskTypePresenter, task.component.TaskTypePresenter)

  createAction(
    builder,
    {
      ...viewTemplates.move,
      target: task.class.Task,
      context: {
        mode: ['context', 'browser'],
        group: 'tools'
      }
    },
    task.action.Move
  )

  builder.createDoc(
    core.class.StatusCategory,
    core.space.Model,
    {
      ofAttribute: task.attribute.State,
      label: task.string.StateBacklog,
      icon: task.icon.TaskState,
      color: PaletteColorIndexes.Cloud,
      defaultStatusName: 'Backlog',
      order: 0
    },
    task.statusCategory.UnStarted
  )

  builder.createDoc(
    core.class.StatusCategory,
    core.space.Model,
    {
      ofAttribute: task.attribute.State,
      label: task.string.StateUnstarted,
      icon: task.icon.TaskState,
      color: PaletteColorIndexes.Porpoise,
      defaultStatusName: 'Todo',
      order: 1
    },
    task.statusCategory.ToDo
  )

  builder.createDoc(
    core.class.StatusCategory,
    core.space.Model,
    {
      ofAttribute: task.attribute.State,
      label: task.string.StateActive,
      icon: task.icon.TaskState,
      color: PaletteColorIndexes.Cerulean,
      defaultStatusName: 'New state',
      order: 2
    },
    task.statusCategory.Active
  )

  builder.createDoc(
    core.class.StatusCategory,
    core.space.Model,
    {
      ofAttribute: task.attribute.State,
      label: task.string.DoneStatesWon,
      icon: task.icon.TaskState,
      color: PaletteColorIndexes.Grass,
      defaultStatusName: 'Won',
      order: 3
    },
    task.statusCategory.Won
  )

  builder.createDoc(
    core.class.StatusCategory,
    core.space.Model,
    {
      ofAttribute: task.attribute.State,
      label: task.string.DoneStatesLost,
      icon: task.icon.TaskState,
      color: PaletteColorIndexes.Coin,
      defaultStatusName: 'Lost',
      order: 4
    },
    task.statusCategory.Lost
  )

  builder.mixin(core.class.Status, core.class.Class, view.mixin.SortFuncs, {
    func: task.function.StatusSort
  })

  builder.mixin(core.class.Status, core.class.Class, view.mixin.AttributeFilter, {
    component: task.component.StatusFilter
  })

  builder.mixin(core.class.Status, core.class.Class, view.mixin.AllValuesFunc, {
    func: task.function.GetAllStates
  })

  // The live values keep sorting by `kind` up to date when task types change.
  builder.mixin(task.class.TaskType, core.class.Class, view.mixin.AllValuesFunc, {
    func: task.function.GetAllTaskTypes,
    preferLiveValues: true
  })

  builder.mixin(task.mixin.TaskTypeClass, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: task.component.TaskTypeClassPresenter
  })
  builder.mixin(task.mixin.ProjectTypeClass, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: task.component.ProjectTypeClassPresenter
  })

  builder.mixin(task.class.Task, core.class.Class, setting.mixin.Editable, {
    value: true
  })

  builder.mixin(task.class.Project, core.class.Class, setting.mixin.Editable, {
    value: true
  })

  builder.mixin(task.class.ProjectTypeDescriptor, core.class.Class, setting.mixin.SpaceTypeCreator, {
    extraComponent: task.component.CreateProjectType
  })

  builder.mixin(task.class.ProjectType, core.class.Class, setting.mixin.SpaceTypeEditor, {
    sections: [
      {
        id: 'general',
        label: setting.string.General,
        component: task.component.ProjectTypeGeneralSectionEditor,
        withoutContainer: true
      },
      {
        id: 'properties',
        label: setting.string.Properties,
        component: setting.component.SpaceTypePropertiesSectionEditor,
        withoutContainer: true
      },
      {
        id: 'roles',
        label: setting.string.Roles,
        component: setting.component.SpaceTypeRolesSectionEditor
      },
      {
        id: 'taskTypes',
        label: setting.string.TaskTypes,
        component: task.component.ProjectTypeTasksTypeSectionEditor
      },
      {
        id: 'statuses',
        label: task.string.Statuses,
        component: task.component.ProjectTypeStatusesSectionEditor
      },
      {
        id: 'screens',
        label: workflow.string.Screens,
        component: workflow.component.ProjectTypeScreensSectionEditor
      },
      {
        id: 'workflows',
        label: workflow.string.Workflows,
        component: workflow.component.ProjectTypeWorkflowsSectionEditor
      }
    ],
    subEditors: {
      taskTypes: task.component.TaskTypeEditor,
      roles: setting.component.RoleEditor,
      workflows: workflow.component.WorkflowEditor,
      screens: workflow.component.ScreenEditor
    }
  })

  createPublicLinkAction(builder, task.class.Task, task.action.PublicLink)

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_TASK,
    disabled: [
      { modifiedBy: 1 },
      { attachedToClass: 1 },
      { component: 1 },
      { milestone: 1 },
      { relations: 1 },
      { priority: 1 }
    ]
  })
}
