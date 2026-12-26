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

import core, { type Class, type Doc, type Domain, type IndexingConfiguration, type Ref } from '@hcengineering/core'
import { Type, type Builder } from '@hcengineering/model'
import type { Location } from '@hcengineering/platform/ui'
import view, { type Action } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import guest, { type Restrictions } from './index'

export const GUEST_DOMAIN = 'guest' as Domain

export interface PublicLink extends Doc {
  attachedTo: Ref<Doc>
  // Unset on links created before it was recorded.
  attachedToClass?: Ref<Class<Doc>>
  url: string
  location: Location
  restrictions: Restrictions
  revokable: boolean
}

@Type(guest.class.PublicLink, core.class.Doc, GUEST_DOMAIN)
export abstract class PublicLink {}

export function createModel (builder: Builder): void {
  builder.createModel(PublicLink)
  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: GUEST_DOMAIN,
    disabled: [
      { createdOn: -1 },
      { space: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { attachedToClass: 1 },
      { createdOn: -1 }
    ]
  })
  builder.mixin<Class<PublicLink>, IndexingConfiguration<PublicLink>>(
    guest.class.PublicLink,
    core.class.Class,
    core.mixin.IndexConfiguration,
    { searchDisabled: true, indexes: [] }
  )
}

export function createPublicLinkAction (builder: Builder, _class: Ref<Class<Doc>>, _id: Ref<Action<Doc, any>>): void {
  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: guest.component.CreatePublicLink,
        element: 'top',
        fillProps: {
          _objects: 'value'
        }
      },
      label: guest.string.PublicLink,
      icon: guest.icon.Link,
      input: 'focus',
      category: guest.category.Guest,
      target: _class,
      context: {
        mode: ['context', 'browser'],
        group: 'tools'
      }
    },
    _id
  )
}
