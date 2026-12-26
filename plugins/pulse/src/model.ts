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

import core, {
  DOMAIN_TRANSIENT,
  type AccountUuid,
  type Class,
  type Doc,
  type PersonId,
  type Ref,
  type Timestamp,
  type WorkspaceUuid
} from '@hcengineering/core'
import type { Person, PersonSpace } from '@hcengineering/contact'
import { Type, type Builder } from '@hcengineering/model'
import type { IntlString } from '@hcengineering/platform'
import pulse, { pulseId } from './plugin'

export { pulseId }

/** @public */
export interface DocumentPresence extends Doc {}
/** @public */
export interface TypingIndicator extends Doc {}
/** @public */
export interface WorkspacesNotification extends Doc<PersonSpace> {}

@Type(pulse.class.DocumentPresence, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class DocumentPresence {
  declare objectId: Ref<Doc>
  declare objectClass: Ref<Class<Doc>>
  declare person: Ref<Person>
  declare lastActive: Timestamp
}

@Type(pulse.class.TypingIndicator, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class TypingIndicator {
  declare objectId: string
  declare socialId: PersonId
  declare status?: IntlString
}

@Type(pulse.class.WorkspacesNotification, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class WorkspacesNotification {
  declare space: Ref<PersonSpace>
  declare account: AccountUuid;
  [workspace: WorkspaceUuid]: boolean
}

export function createModel (builder: Builder): void {
  builder.createModel(DocumentPresence, TypingIndicator, WorkspacesNotification)

  builder.mixin(pulse.class.DocumentPresence, core.class.Class, core.mixin.TransientTTL, {
    ttl: 10
  })

  builder.mixin(pulse.class.TypingIndicator, core.class.Class, core.mixin.TransientTTL, {
    ttl: 3
  })

  builder.mixin(pulse.class.WorkspacesNotification, core.class.Class, core.mixin.TransientTTL, {
    ttl: 300
  })
}
