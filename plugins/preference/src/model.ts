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

import core, { type Doc, type Ref, type Space } from '@hcengineering/core'
import { type Builder, Prop, Type, TypeRef, TypeString } from '@hcengineering/model'
import preference, { DOMAIN_PREFERENCE } from './index'

export interface Preference extends Doc {}
@Type(preference.class.Preference, core.class.Doc, DOMAIN_PREFERENCE)
export class Preference {
  @Prop(TypeString(), core.string.AttachedTo)
  declare attachedTo: string
}

export interface SpacePreference extends Preference {}
@Type(preference.class.SpacePreference, preference.class.Preference)
export class SpacePreference extends Preference {
  @Prop(TypeRef(core.class.Space), core.string.Space)
  declare attachedTo: Ref<Space>
}

export function createModel (builder: Builder): void {
  builder.createModel(Preference, SpacePreference)

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_PREFERENCE,
    disabled: [{ modifiedOn: 1 }, { createdOn: 1 }, { attachedTo: 1 }, { createdOn: -1 }, { modifiedBy: 1 }]
  })
}
