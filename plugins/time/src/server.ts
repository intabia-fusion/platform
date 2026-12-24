//
// Copyright © 2023 Hardcore Engineering Inc.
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

import { plugin, type Plugin, type Resource } from '@hcengineering/platform'
import type { Class, Mixin, Ref } from '@hcengineering/core'
import type { Task } from '@hcengineering/task'

export interface ToDoFactory extends Class<Task> {
  factory: Resource<unknown>
}

export const serverTimeId = 'server-time' as Plugin

export default plugin(serverTimeId, {
  mixin: {
    ToDoFactory: '' as Ref<Mixin<ToDoFactory>>
  },
  function: {
    IssueToDoFactory: '' as Resource<unknown>,
    TodoCreateNotification: '' as Resource<unknown>,
    TodoReassignedNotification: '' as Resource<unknown>,
    TodoReassignedMatch: '' as Resource<unknown>,
    IssueClosedToDoNotification: '' as Resource<unknown>,
    IssueClosedToDoMatch: '' as Resource<unknown>
  },
  trigger: {
    OnTask: '' as Resource<unknown>,
    OnToDoUpdate: '' as Resource<unknown>,
    OnWorkSlotCreate: '' as Resource<unknown>,
    OnWorkSlotUpdate: '' as Resource<unknown>,
    OnWorkSlotRemove: '' as Resource<unknown>
  }
})
