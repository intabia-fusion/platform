//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2022, 2023 Hardcore Engineering Inc.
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

import { plugin, type Metadata, type Plugin, type Resource } from '@hcengineering/platform'
import type { Mixin, Ref } from '@hcengineering/core'
import type { NotificationType } from './index'

export const serverNotificationId = 'server-notification' as Plugin

export interface TypeMatch<Match = unknown, Create = unknown, IntlProvider = unknown> extends NotificationType {
  match?: Resource<Match>
  create?: Resource<Create>
  intlProvider?: Resource<IntlProvider>
}

/**
 * @public
 */
export default plugin(serverNotificationId, {
  metadata: {
    MailUrl: '' as Metadata<string>,
    MailAuthToken: '' as Metadata<string>,
    WebPushUrl: '' as Metadata<string>,
    InboxOnlyNotifications: '' as Metadata<boolean>
  },
  mixin: {
    TypeMatch: '' as Ref<Mixin<TypeMatch>>
  },
  trigger: {
    OnAttributeCreate: '' as Resource<unknown>,
    OnAttributeUpdate: '' as Resource<unknown>,
    OnDocRemove: '' as Resource<unknown>,
    OnDocCreated: '' as Resource<unknown>,
    OnDocSpaceChanged: '' as Resource<unknown>,
    OnSpaceAccessChanged: '' as Resource<unknown>,
    OnSpaceArchived: '' as Resource<unknown>,
    OnDocClassChanged: '' as Resource<unknown>,
    OnEmployeeDeactivate: '' as Resource<unknown>
  },
  function: {
    IsUserFieldValueTypeMatch: '' as Resource<unknown>,
    MeAddedInCollaboratorsNotificationTypeMatch: '' as Resource<unknown>,
    MeRemovedFromCollaboratorsNotificationTypeMatch: '' as Resource<unknown>
  }
})
