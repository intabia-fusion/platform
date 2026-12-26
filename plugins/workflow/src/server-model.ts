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

import core, { type Mixin as CoreMixin, type Ref } from '@hcengineering/core'
import { type Builder, Mixin } from '@hcengineering/model'
import task from '@hcengineering/task'
import serverCore from '@hcengineering/core/server-model'
import workflow, { type ValidatorFunc, type WorkflowValidator, type WorkflowPostFunction } from './index'
import { WorkflowValidator as TWorkflowValidator, WorkflowPostFunction as TWorkflowPostFunction } from './model'
import type { Resource } from '@hcengineering/platform'
import serverWorkflow from './server'

export { serverWorkflowId } from './server'

export interface TValidatorImpl extends WorkflowValidator {
  serverExecutor: Resource<ValidatorFunc>
}

export interface TPostFunctionImpl extends WorkflowPostFunction {
  serverExecutor: Resource<unknown>
}

const validatorImpl = serverWorkflow.mixin.ValidatorImpl as Ref<CoreMixin<TValidatorImpl>>
const postFunctionImpl = serverWorkflow.mixin.PostFunctionImpl as Ref<CoreMixin<TPostFunctionImpl>>

@Mixin(validatorImpl, workflow.class.WorkflowValidator)
export class TValidatorImpl extends TWorkflowValidator {
  declare serverExecutor: Resource<ValidatorFunc>
}

@Mixin(postFunctionImpl, workflow.class.WorkflowPostFunction)
export class TPostFunctionImpl extends TWorkflowPostFunction {
  declare serverExecutor: Resource<unknown>
}

export function createModel (builder: Builder): void {
  builder.createModel(TValidatorImpl, TPostFunctionImpl)

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.PostFunctionsTrigger,
    isAsync: true,
    txMatch: {
      objectClass: task.class.Task
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.OnWorkflowDelete,
    isAsync: false,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: workflow.class.Workflow
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.OnTaskTypeDelete,
    isAsync: false,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: task.class.TaskType
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.OnStatusDelete,
    isAsync: false,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: core.class.Status
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.OnScreenDelete,
    isAsync: false,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: workflow.class.Screen
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.OnAttributeDelete,
    isAsync: false,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: core.class.Attribute
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverWorkflow.trigger.OnTaskTypeUpdate,
    isAsync: false,
    txMatch: {
      _class: core.class.TxUpdateDoc,
      objectClass: task.class.TaskType
    }
  })

  builder.mixin(workflow.validator.FieldRequired, workflow.class.WorkflowValidator, validatorImpl, {
    serverExecutor: serverWorkflow.validatorExecutor.FieldRequired
  })

  builder.mixin(workflow.validator.SubtaskStatus, workflow.class.WorkflowValidator, validatorImpl, {
    serverExecutor: serverWorkflow.validatorExecutor.SubtaskStatus
  })

  builder.mixin(workflow.validator.ParentStatus, workflow.class.WorkflowValidator, validatorImpl, {
    serverExecutor: serverWorkflow.validatorExecutor.ParentStatus
  })

  builder.mixin(workflow.postFunction.UpdateFieldValue, workflow.class.WorkflowPostFunction, postFunctionImpl, {
    serverExecutor: serverWorkflow.postFunctionExecutor.UpdateFieldValue
  })

  builder.mixin(workflow.postFunction.ClearFieldValue, workflow.class.WorkflowPostFunction, postFunctionImpl, {
    serverExecutor: serverWorkflow.postFunctionExecutor.ClearFieldValue
  })
}
