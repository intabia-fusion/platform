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

import core, { DOMAIN_MODEL, type Domain, type Doc, IndexKind } from '@hcengineering/core'
import { type Builder, Index, Type } from '@hcengineering/model'
import type { Resource } from '@hcengineering/platform'
import preference from '@hcengineering/preference'
import support, { supportId } from './index'
import type { SupportWidgetFactory } from './types'

export { supportId }
export { support as default }

export const DOMAIN_SUPPORT = 'support' as Domain

/** @public */
export interface SupportConversation extends Doc {}

@Type(support.class.SupportConversation, preference.class.Preference)
export abstract class SupportConversation {
  @Index(IndexKind.Indexed)
  declare conversationId: string

  declare hasUnreadMessages: boolean
}

/** @public */
export interface SupportSystem extends Doc {}

@Type(support.class.SupportSystem, core.class.Doc, DOMAIN_MODEL)
export abstract class SupportSystem {
  declare name: string
  declare factory: Resource<SupportWidgetFactory>
}

export function createModel (builder: Builder): void {
  builder.createModel(SupportConversation, SupportSystem)
}
