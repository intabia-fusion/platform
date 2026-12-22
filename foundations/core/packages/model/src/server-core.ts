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

import { Mixin, Model, type Builder } from './dsl'
import { TClass, TDoc } from './core'
import type { Resource } from '@hcengineering/platform'

import core, { DOMAIN_MODEL } from '@hcengineering/core'
import type {
  FieldTemplateComponent,
  ObjectDDParticipant,
  ObjectDDParticipantFunc,
  SearchPresenter,
  Trigger
} from '@hcengineering/core/server-model'
import serverCore from '@hcengineering/core/server-model'
import serverCollaboration from '@hcengineering/core/collaboration-server'

export { serverCoreId } from '@hcengineering/core/server-model'

@Model(serverCore.class.Trigger, core.class.Doc, DOMAIN_MODEL)
export class TTrigger extends TDoc implements Trigger {
  trigger!: Resource<unknown>
}

@Model(serverCore.mixin.ObjectDDParticipant, core.class.Class)
export class TObjectDDParticipant extends TClass implements ObjectDDParticipant {
  collectDocs!: Resource<ObjectDDParticipantFunc>
}

@Mixin(serverCore.mixin.SearchPresenter, core.class.Class)
export class TSearchPresenter extends TClass implements SearchPresenter {
  title!: FieldTemplateComponent
}

export function createModel (builder: Builder): void {
  builder.createModel(TTrigger, TObjectDDParticipant, TSearchPresenter)
}

export function createCollaborationModel (builder: Builder): void {
  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverCollaboration.trigger.OnDelete,
    txMatch: {
      _class: core.class.TxRemoveDoc
    }
  })
}
