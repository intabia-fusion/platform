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

import type { Mixin, Ref, Tx } from '@hcengineering/core'
import type { Resource } from '@hcengineering/platform'
import type { TriggerControl, TriggerFunc } from '@hcengineering/server-core'
import type { Task } from '@hcengineering/task'
import type {
  WorkflowValidator,
  ValidatorFunc,
  WorkflowPostFunction,
  WorkflowTransition
} from '@hcengineering/workflow'
import workflowServer from '@hcengineering/workflow/server'

export interface ValidatorImpl extends WorkflowValidator {
  serverExecutor: Resource<ValidatorFunc>
}

export type PostFunctionFunc = (
  control: TriggerControl,
  task: Task,
  transition: WorkflowTransition,
  props: Record<string, any>,
  txes: Tx[]
) => Promise<Tx[]>

export interface PostFunctionImpl extends WorkflowPostFunction {
  serverExecutor: Resource<PostFunctionFunc>
}

const serverWorkflow = workflowServer as Omit<typeof workflowServer, 'trigger' | 'mixin' | 'postFunctionExecutor'> & {
  trigger: Record<keyof typeof workflowServer.trigger, Resource<TriggerFunc>>
  mixin: { ValidatorImpl: Ref<Mixin<ValidatorImpl>>, PostFunctionImpl: Ref<Mixin<PostFunctionImpl>> }
  postFunctionExecutor: Record<keyof typeof workflowServer.postFunctionExecutor, Resource<PostFunctionFunc>>
}

export default serverWorkflow
