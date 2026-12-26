//
// Copyright © 2023 Hardcore Engineering Inc.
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

import core, { type Class, type Doc } from '@hcengineering/core'
import document from './index'
import serverCore, { type ObjectDDParticipant } from '@hcengineering/core/server-model'
import serverDocument from './server'
import serverActivity from '@hcengineering/activity/server'
import serverView, { type ServerLinkIdProvider } from '@hcengineering/view/server'

export { serverDocumentId } from './server'

export function createModel (builder: Builder): void {
  builder.mixin(document.class.Document, core.class.Class, serverActivity.mixin.IconPresenter, {
    presenter: serverActivity.function.FieldsIconPresenter,
    triggerFields: ['icon', 'color']
  })

  builder.mixin(document.class.Document, core.class.Class, serverActivity.mixin.UrlPresenter, {
    presenter: serverDocument.function.DocumentUrlPresenter
  })

  builder.mixin<Class<Doc>, ServerLinkIdProvider>(
    document.class.Document,
    core.class.Class,
    serverView.mixin.ServerLinkIdProvider,
    {
      encode: serverDocument.function.DocumentLinkIdProvider
    }
  )

  builder.mixin(document.class.Document, core.class.Class, serverCore.mixin.SearchPresenter, {
    iconConfig: {
      component: document.component.DocumentSearchIcon,
      fields: [['icon'], ['color']]
    },
    title: [['title']],
    contentField: 'content'
  })

  builder.mixin<Class<Doc>, ObjectDDParticipant>(
    document.class.Document,
    core.class.Class,
    serverCore.mixin.ObjectDDParticipant,
    {
      collectDocs: serverDocument.function.FindChildDocuments
    }
  )
}
