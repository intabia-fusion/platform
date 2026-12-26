//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import attachment from './index'
import core from '@hcengineering/core'
import serverAttachment from './server'
import serverCore from '@hcengineering/core/server-model'

export { serverAttachmentId } from './server'

export function createModel (builder: Builder): void {
  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverAttachment.trigger.OnAttachmentDelete,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: attachment.class.Attachment
    }
  })

  builder.mixin(attachment.class.Attachment, core.class.Class, serverCore.mixin.SearchPresenter, {
    title: [['name']],
    contentField: 'name',
    highlightableField: 'name',
    facets: serverAttachment.function.AttachmentSearchFacets
  })
}
