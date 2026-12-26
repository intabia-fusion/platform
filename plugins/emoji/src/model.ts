//
// Copyright © 2024-2025 Hardcore Engineering Inc.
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

import core, { AccountRole, type Blob, type Doc, type Domain, type Ref } from '@hcengineering/core'
import { Type, Prop, ReadOnly, TypeRef, TypeString, type Builder } from '@hcengineering/model'
import print from '@hcengineering/print'
import setting from '@hcengineering/setting'
import view, { type Action } from '@hcengineering/view'
import presentation from '@hcengineering/view/presentation'
import workbench from '@hcengineering/workbench'
import emojiPlugin, { emojiId } from './plugin'

export { emojiId }
export default emojiPlugin

export const DOMAIN_EMOJI = 'emoji' as Domain

/** @public */
export interface CustomEmoji extends Doc {}

@Type(emojiPlugin.class.CustomEmoji, core.class.Doc, DOMAIN_EMOJI)
export abstract class CustomEmoji {
  @Prop(TypeString(), emojiPlugin.string.Shortcode)
  @ReadOnly()
  declare shortcode: string

  @Prop(TypeRef(core.class.Blob), emojiPlugin.string.Image)
  @ReadOnly()
  declare image: Ref<Blob>
}

export function createModel (builder: Builder, newRelatedIssue: Ref<Action<Doc, any>>): void {
  builder.createModel(CustomEmoji)

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_EMOJI,
    disabled: [{ space: 1 }, { modifiedOn: 1 }, { modifiedBy: 1 }, { createdBy: 1 }, { createdOn: -1 }]
  })

  builder.createDoc(setting.class.WorkspaceSettingCategory, core.space.Model, {
    name: 'emojis',
    label: emojiPlugin.string.CustomEmojis,
    icon: emojiPlugin.icon.Emoji,
    component: emojiPlugin.component.SettingsEmojiTable,
    group: 'settings-editor',
    role: AccountRole.User,
    order: 5000
  })

  builder.mixin(emojiPlugin.class.CustomEmoji, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, view.action.OpenInNewTab, print.action.Print, newRelatedIssue]
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: workbench.extensions.WorkbenchExtensions,
    component: emojiPlugin.component.WorkbenchExtension
  })
}
