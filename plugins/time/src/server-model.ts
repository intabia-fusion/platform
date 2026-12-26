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

import { Mixin, type Builder } from '@hcengineering/model'

import core, { type Class, type Ref } from '@hcengineering/core'
import type { Task } from '@hcengineering/task'
import { type Resource } from '@hcengineering/platform'
import serverActivity from '@hcengineering/activity/server'
import serverCore from '@hcengineering/core/server-model'
import serverTime, { type ToDoFactory } from './server'
import time from './index'
import notification, { type NotificationType } from '@hcengineering/notification'
import serverNotification, { type TypeMatch } from '@hcengineering/notification/server'

export interface TToDoFactory extends ToDoFactory {}
@Mixin(serverTime.mixin.ToDoFactory, core.class.Class)
export class TToDoFactory {
  declare factory: Resource<unknown>
}

export function createModel (builder: Builder, issueClass: Ref<Class<Task>>): void {
  builder.createModel(TToDoFactory)

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverTime.trigger.OnTask,
    isAsync: true
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverTime.trigger.OnToDoUpdate,
    txMatch: {
      _class: core.class.TxUpdateDoc,
      objectClass: time.class.ToDo
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverTime.trigger.OnWorkSlotCreate,
    txMatch: {
      _class: core.class.TxCreateDoc,
      objectClass: time.class.WorkSlot
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverTime.trigger.OnWorkSlotUpdate,
    txMatch: {
      _class: core.class.TxUpdateDoc,
      objectClass: time.class.WorkSlot
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverTime.trigger.OnWorkSlotRemove,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: time.class.WorkSlot
    }
  })

  builder.mixin(issueClass, core.class.Class, serverTime.mixin.ToDoFactory, {
    factory: serverTime.function.IssueToDoFactory
  })

  builder.mixin(time.class.ToDo, core.class.Class, serverActivity.mixin.NoPreview, {})

  builder.mixin(time.class.ToDo, core.class.Class, serverCore.mixin.SearchPresenter, {
    title: [['title']],
    contentField: 'description'
  })

  builder.mixin<NotificationType, TypeMatch>(
    time.ids.ToDoCreated,
    notification.class.NotificationType,
    serverNotification.mixin.TypeMatch,
    {
      create: serverTime.function.TodoCreateNotification
    }
  )

  builder.mixin<NotificationType, TypeMatch>(
    time.ids.ToDoReassigned,
    notification.class.NotificationType,
    serverNotification.mixin.TypeMatch,
    {
      match: serverTime.function.TodoReassignedMatch,
      create: serverTime.function.TodoReassignedNotification
    }
  )

  builder.mixin<NotificationType, TypeMatch>(
    time.ids.IssueClosedToDo,
    notification.class.NotificationType,
    serverNotification.mixin.TypeMatch,
    {
      match: serverTime.function.IssueClosedToDoMatch,
      create: serverTime.function.IssueClosedToDoNotification
    }
  )
}

export * from './server'
