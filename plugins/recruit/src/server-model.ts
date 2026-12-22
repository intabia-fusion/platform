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

import contact from '@hcengineering/contact'
import core, { type Class, type Doc } from '@hcengineering/core'
import recruit from './index'
import notification, { type NotificationType } from '@hcengineering/notification'
import serverCore from '@hcengineering/core/server-model'
import serverNotification, { type TypeMatch } from '@hcengineering/notification/server'
import serverRecruit from './server'
import serverView, { type ServerLinkIdProvider } from '@hcengineering/view/server'
import serverContact from '@hcengineering/contact/server'
import serverActivity from '@hcengineering/activity/server'

export { serverRecruitId } from './server'

export function createModel (builder: Builder): void {
  builder.mixin(recruit.class.Applicant, core.class.Class, serverActivity.mixin.UrlPresenter, {
    presenter: serverRecruit.function.ApplicationUrlPresenter
  })

  builder.mixin(recruit.class.Applicant, core.class.Class, serverActivity.mixin.IdentifierPresenter, {
    presenter: serverRecruit.function.ApplicationIdentifierPresenter,
    triggerFields: ['number']
  })

  builder.mixin(recruit.class.Applicant, core.class.Class, serverActivity.mixin.TitlePresenter, {
    presenter: serverRecruit.function.ApplicationTitlePresenter,
    triggerFields: ['attachedTo']
  })

  builder.mixin(recruit.class.Review, core.class.Class, serverActivity.mixin.TitlePresenter, {
    presenter: serverRecruit.function.ReviewTitlePresenter,
    triggerFields: ['title']
  })

  builder.mixin(recruit.class.Review, core.class.Class, serverActivity.mixin.IdentifierPresenter, {
    presenter: serverRecruit.function.ReviewIdentifierPresenter,
    triggerFields: ['number']
  })

  builder.mixin(recruit.class.Vacancy, core.class.Class, serverActivity.mixin.UrlPresenter, {
    presenter: serverRecruit.function.VacancyUrlPresenter
  })

  builder.mixin(recruit.class.Vacancy, core.class.Class, serverActivity.mixin.IdentifierPresenter, {
    presenter: serverRecruit.function.VacancyIdentifierPresenter,
    triggerFields: ['number']
  })

  builder.mixin<Class<Doc>, ServerLinkIdProvider>(
    recruit.class.Applicant,
    core.class.Class,
    serverView.mixin.ServerLinkIdProvider,
    {
      encode: serverRecruit.function.LinkIdProvider
    }
  )

  builder.mixin<Class<Doc>, ServerLinkIdProvider>(
    recruit.class.Opinion,
    core.class.Class,
    serverView.mixin.ServerLinkIdProvider,
    {
      encode: serverRecruit.function.LinkIdProvider
    }
  )

  builder.mixin<Class<Doc>, ServerLinkIdProvider>(
    recruit.class.Review,
    core.class.Class,
    serverView.mixin.ServerLinkIdProvider,
    {
      encode: serverRecruit.function.LinkIdProvider
    }
  )

  builder.mixin<Class<Doc>, ServerLinkIdProvider>(
    recruit.class.Vacancy,
    core.class.Class,
    serverView.mixin.ServerLinkIdProvider,
    {
      encode: serverRecruit.function.LinkIdProvider
    }
  )

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverRecruit.trigger.OnRecruitUpdate,
    txMatch: {
      objectClass: recruit.class.Vacancy
    }
  })

  builder.mixin(recruit.class.Vacancy, core.class.Class, serverCore.mixin.SearchPresenter, {
    searchIcon: recruit.icon.Vacancy,
    title: [['name']],
    contentField: 'fullDescription'
  })

  builder.mixin(recruit.class.Applicant, core.class.Class, serverCore.mixin.SearchPresenter, {
    iconConfig: {
      component: contact.component.AvatarRef,
      fields: [['attachedTo']]
    },
    shortTitle: [['identifier']],
    title: {
      component: recruit.component.ApplicantNamePresenter, // Will present on UI.
      fields: [
        ['parent', 'name'],
        ['space', 'name']
      ],
      template: [
        ['func', serverContact.function.ContactNameProvider, 'true'],
        ['space', 'name']
      ],
      extraFields: [
        [
          ['func', serverContact.function.ContactNameProvider, 'false'],
          ['space', 'name']
        ]
      ]
    }
  })

  builder.mixin<NotificationType, TypeMatch>(
    recruit.ids.AssigneeNotification,
    notification.class.MessageNotificationType,
    serverNotification.mixin.TypeMatch,
    {
      match: serverNotification.function.IsUserFieldValueTypeMatch
    }
  )
}
