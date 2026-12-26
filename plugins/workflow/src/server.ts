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

import type { Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { Mixin, Ref } from '@hcengineering/core'
import type { WorkflowValidator, ValidatorFunc, WorkflowPostFunction } from './index'

export const serverWorkflowId = 'server-workflow' as Plugin
export default plugin(serverWorkflowId, {
  trigger: {
    PostFunctionsTrigger: '' as Resource<unknown>,
    OnWorkflowDelete: '' as Resource<unknown>,
    OnTaskTypeDelete: '' as Resource<unknown>,
    OnStatusDelete: '' as Resource<unknown>,
    OnScreenDelete: '' as Resource<unknown>,
    OnAttributeDelete: '' as Resource<unknown>,
    OnTaskTypeUpdate: '' as Resource<unknown>
  },
  mixin: {
    ValidatorImpl: '' as Ref<Mixin<WorkflowValidator>>,
    PostFunctionImpl: '' as Ref<Mixin<WorkflowPostFunction>>
  },
  validatorExecutor: {
    FieldRequired: '' as Resource<ValidatorFunc>,
    SubtaskStatus: '' as Resource<ValidatorFunc>,
    ParentStatus: '' as Resource<ValidatorFunc>
  },
  postFunctionExecutor: {
    UpdateFieldValue: '' as Resource<unknown>,
    ClearFieldValue: '' as Resource<unknown>
  }
})
