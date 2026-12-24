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

import { type Builder } from '@hcengineering/model'

import calendar from './index'
import core, { type Class, type Doc } from '@hcengineering/core'
import serverActivity from '@hcengineering/activity/server'
import serverCalendar from './server'
import serverCore, { type ObjectDDParticipant } from '@hcengineering/core/server-model'
import contact from '@hcengineering/contact'

export { serverCalendarId } from './server'

export function createModel (builder: Builder): void {
  builder.mixin(calendar.class.Event, core.class.Class, serverActivity.mixin.UrlPresenter, {
    presenter: serverCalendar.function.ReminderUrlPresenter
  })

  builder.mixin(calendar.class.Event, core.class.Class, serverActivity.mixin.IdentifierPresenter, {
    presenter: serverCalendar.function.ReminderIdentifierPresenter,
    triggerFields: ['attachedTo']
  })

  builder.mixin(calendar.class.Event, core.class.Class, serverActivity.mixin.TitlePresenter, {
    presenter: serverCalendar.function.ReminderTitlePresenter,
    triggerFields: ['attachedTo', 'title']
  })

  builder.mixin(calendar.class.Event, core.class.Class, serverActivity.mixin.NoPreview, {})

  builder.mixin(calendar.class.Event, core.class.Class, serverCore.mixin.SearchPresenter, {
    title: [['title']],
    contentField: 'description'
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverCalendar.trigger.OnEmployee,
    txMatch: {
      _class: core.class.TxMixin,
      mixin: contact.mixin.Employee
    }
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverCalendar.trigger.OnEvent,
    txMatch: {
      objectClass: calendar.class.Event
    }
  })

  builder.mixin<Class<Doc>, ObjectDDParticipant>(
    core.class.Doc,
    core.class.Class,
    serverCore.mixin.ObjectDDParticipant,
    {
      collectDocs: serverCalendar.function.FindReminders
    }
  )
}
