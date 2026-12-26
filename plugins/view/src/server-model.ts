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

import core, { type Class, type Doc, type Mixin as CoreMixin, type Ref } from '@hcengineering/core'
import { type Builder, Mixin } from '@hcengineering/model'
import { type Resource } from '@hcengineering/platform'
import serverCore from '@hcengineering/core/server-model'
import serverView from './server'

export { serverViewId } from './server'

export interface ServerLinkIdProvider extends Class<Doc> {}

const serverLinkIdProviderMixin = serverView.mixin.ServerLinkIdProvider as Ref<CoreMixin<ServerLinkIdProvider>>

@Mixin(serverLinkIdProviderMixin, core.class.Class)
export class ServerLinkIdProvider {
  declare encode: Resource<unknown>
}

export function createModel (builder: Builder): void {
  builder.createModel(ServerLinkIdProvider)

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverView.trigger.OnCustomAttributeRemove,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: core.class.Attribute
    }
  })
}
