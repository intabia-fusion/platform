//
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

import core, {
  AccountRole,
  type AttachedDoc,
  type Ref,
  type Status,
  type Domain,
  type Class,
  DOMAIN_MODEL,
  type AnyAttribute,
  type Doc,
  type Mixin
} from '@hcengineering/core'
import {
  type Builder,
  Type,
  Prop,
  TypeString,
  TypeRef,
  TypeAny,
  Mixin as TypeMixin,
  TypeRecord,
  Collection,
  ArrOf,
  TypeBoolean
} from '@hcengineering/model'
import task, { type TaskType, type ProjectType, type Rank, type Task, type Project } from '@hcengineering/task'
import {
  type WorkflowValidatorConfig,
  type ValidatorFunc,
  type WorkflowRequestConfig,
  type WorkflowPostFunctionConfig
} from './schema'
import { type Asset, type IntlString, type Resource } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'

import presentation from '@hcengineering/view/presentation'
import setting from '@hcengineering/setting'
import { defineValidators } from './model-data/validators'
import { defineRequests } from './model-data/requests'
import { definePostFunctions } from './model-data/postFunctions'
import { defineValueFunctions } from './model-data/functions'

import workflow from './plugin'

export const DOMAIN_WORKFLOW = 'workflow' as Domain

export interface WorkflowRule extends Doc {}
@Type(workflow.class.WorkflowRule, core.class.Doc, DOMAIN_MODEL)
export class WorkflowRule {
  declare label: IntlString
  declare description: IntlString
  declare icon: Asset
  declare group?: string
  declare order: number

  declare editor: AnyComponent
  declare presenter: AnyComponent
}

export interface WorkflowValidator extends WorkflowRule {}
@Type(workflow.class.WorkflowValidator, workflow.class.WorkflowRule)
export class WorkflowValidator extends WorkflowRule {}

export interface ValidatorImpl extends WorkflowValidator {}
@TypeMixin(workflow.mixin.ValidatorImpl, workflow.class.WorkflowValidator)
export class ValidatorImpl extends WorkflowValidator {
  declare executor: Resource<ValidatorFunc>
}

export interface WorkflowRequest extends WorkflowRule {}
@Type(workflow.class.WorkflowRequest, workflow.class.WorkflowRule)
export class WorkflowRequest extends WorkflowRule {}

export interface WorkflowPostFunction extends WorkflowRule {}
@Type(workflow.class.WorkflowPostFunction, workflow.class.WorkflowRule)
export class WorkflowPostFunction extends WorkflowRule {}

export interface ScreenField extends AttachedDoc<ScreenTab, 'fields'> {}
@Type(workflow.class.ScreenField, core.class.AttachedDoc, DOMAIN_WORKFLOW)
export class ScreenField {
  declare attachedTo: Ref<ScreenTab>
  declare attachedToClass: Ref<Class<ScreenTab>>
  declare collection: 'fields'

  @Prop(TypeRef(core.class.Mixin), core.string.Class)
  declare mixin?: Ref<Class<Mixin<Doc>>>

  @Prop(TypeRef(core.class.Attribute), workflow.string.Attribute)
  declare attribute: Ref<AnyAttribute>

  @Prop(TypeString(), workflow.string.FieldKey)
  declare fieldKey: string

  @Prop(TypeBoolean(), workflow.string.Required)
  declare required: boolean

  @Prop(TypeString(), task.string.Rank)
  declare rank: Rank
}

export interface ScreenTab extends AttachedDoc<Screen, 'tabs'> {}
@Type(workflow.class.ScreenTab, core.class.AttachedDoc, DOMAIN_WORKFLOW)
export class ScreenTab {
  declare attachedTo: Ref<Screen>
  declare attachedToClass: Ref<Class<Screen>>
  declare collection: 'tabs'

  @Prop(TypeString(), workflow.string.Name)
  declare name: string

  @Prop(TypeString(), task.string.Rank)
  declare rank: Rank

  @Prop(Collection(workflow.class.ScreenField), workflow.string.ScreenField)
  declare fields?: number
}

export interface Screen extends Doc {}
@Type(workflow.class.Screen, core.class.Doc, DOMAIN_WORKFLOW)
export class Screen {
  @Prop(TypeString(), workflow.string.Name)
  declare name: string

  @Prop(TypeString(), workflow.string.Description)
  declare description?: string

  @Prop(TypeRef(task.class.ProjectType), task.string.ProjectType)
  declare projectType: Ref<ProjectType>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare targetClass: Ref<Class<Task>>

  @Prop(Collection(workflow.class.ScreenTab), workflow.string.ScreenTab)
  declare tabs?: number
}

export interface Workflow extends Doc {}
@Type(workflow.class.Workflow, core.class.Doc, DOMAIN_WORKFLOW)
export class Workflow {
  @Prop(TypeRef(task.class.ProjectType), task.string.ProjectType)
  declare projectType: Ref<ProjectType>

  @Prop(TypeRef(task.class.TaskType), task.string.TaskType)
  declare taskType: Ref<TaskType>

  @Prop(TypeString(), workflow.string.Name)
  declare name: string

  @Prop(Collection(workflow.class.WorkflowTransition), workflow.string.WorkflowTransition)
  declare transitions?: number

  @Prop(ArrOf(TypeRef(core.class.Status)), workflow.string.InitialStatuses)
  declare initialStatuses?: Ref<Status>[]
}

export interface WorkflowTransition extends AttachedDoc<Workflow, 'transitions'> {}
@Type(workflow.class.WorkflowTransition, core.class.AttachedDoc, DOMAIN_WORKFLOW)
export class WorkflowTransition {
  declare attachedTo: Ref<Workflow>
  declare attachedToClass: Ref<Class<Workflow>>
  declare collection: 'transitions'

  @Prop(TypeString(), workflow.string.Name)
  declare name: string

  @Prop(ArrOf(TypeRef(core.class.Status)), workflow.string.From)
  declare from: Ref<Status>[] | null

  @Prop(TypeRef(core.class.Status), workflow.string.To)
  declare to: Ref<Status>

  @Prop(TypeString(), task.string.Rank)
  declare rank: Rank

  @Prop(ArrOf(TypeRecord()), workflow.string.Validators)
  declare validators?: WorkflowValidatorConfig[]

  @Prop(ArrOf(TypeRecord()), workflow.string.Requests)
  declare requests?: WorkflowRequestConfig[]

  @Prop(ArrOf(TypeRecord()), workflow.string.PostFunctions)
  declare postFunctions?: WorkflowPostFunctionConfig[]
}

export interface ProjectWorkflow extends Project {}
@TypeMixin(workflow.mixin.ProjectWorkflow, task.class.Project)
export class ProjectWorkflow {
  @Prop(TypeRecord(), workflow.string.WorkflowMapping)
  declare workflows?: Record<Ref<TaskType>, Ref<Workflow>>
}

export interface WorkflowValueFunction extends Doc {}
@Type(workflow.class.WorkflowValueFunction, core.class.Doc, DOMAIN_WORKFLOW)
export class WorkflowValueFunction {
  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare of: Ref<Class<Doc>>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare to?: Ref<Class<Doc>>

  @Prop(TypeString(), workflow.string.Category)
  declare category: string

  @Prop(TypeRecord(), core.string.Object)
  declare label: IntlString

  @Prop(TypeString(), workflow.string.Type)
  declare type: 'convert' | 'transform'

  @Prop(TypeAny('', workflow.string.Editor), workflow.string.Editor)
  declare editor?: AnyComponent

  @Prop(TypeAny('', workflow.string.PropsLabelPresenter), workflow.string.PropsLabelPresenter)
  declare propsLabelPresenter?: Resource<(props: Record<string, any>) => IntlString>
}

export function createModel (builder: Builder): void {
  builder.createModel(
    Workflow,
    WorkflowTransition,
    ProjectWorkflow,
    WorkflowRule,
    WorkflowValidator,
    ValidatorImpl,
    WorkflowRequest,
    WorkflowPostFunction,
    WorkflowValueFunction,
    ScreenField,
    ScreenTab,
    Screen
  )
  defineValidators(builder)
  defineRequests(builder)
  definePostFunctions(builder)
  defineValueFunctions(builder)

  builder.mixin(workflow.class.Workflow, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Maintainer,
    updateAccessLevel: AccountRole.Maintainer,
    removeAccessLevel: AccountRole.Maintainer
  })

  builder.mixin(workflow.class.WorkflowTransition, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Maintainer,
    updateAccessLevel: AccountRole.Maintainer,
    removeAccessLevel: AccountRole.Maintainer
  })

  builder.createDoc(setting.class.AttributeUsageProvider, core.space.Model, {
    component: workflow.component.AttributeUsages
  })

  builder.createDoc(
    presentation.class.PresentationMiddlewareFactory,
    core.space.Model,
    {
      createPresentationMiddleware: workflow.function.CreateMiddleware
    },
    workflow.pipeline.WorkflowMiddleware
  )
}
