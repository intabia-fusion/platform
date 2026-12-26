//
// Copyright © 2025 Hardcore Engineering Inc.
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
  type Role as BaseRole,
  type CollectionSize,
  type TypedSpace,
  DOMAIN_MODEL,
  DOMAIN_SPACE,
  IndexKind,
  type AttachedDoc,
  type Class,
  type Doc,
  type MarkupBlobRef,
  type Mixin as MixinType,
  type Rank,
  type Ref
} from '@hcengineering/core'
import { type Resource, getEmbeddedLabel, type Asset, type IntlString } from '@hcengineering/platform'
import preference, { type Preference } from '@hcengineering/preference'
import type { AnyComponent } from '@hcengineering/platform/ui'
import card, {
  type CardNavigation,
  type CanCreateCardResource,
  type ExportFunc,
  DOMAIN_CARD,
  type Card,
  type CardSpace,
  type CardSection,
  type MasterTag,
  type MasterTagEditorSection as MasterTagEditorSectionData,
  type Role,
  type Tag
} from './index'

import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeBoolean,
  TypeCollaborativeDoc,
  TypeNumber,
  TypeRank,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'

import view from '@hcengineering/view'

export { cardId, default } from './index'

export interface TMasterTag extends Class<Card> {}
@Type(card.class.MasterTag, core.class.Class)
export abstract class TMasterTag {
  @Prop(TypeBoolean(), card.string.SingleColumn)
  declare singleColumn?: boolean

  @Prop(TypeBoolean(), card.string.BaseType)
  declare baseType?: boolean

  declare background?: number

  declare removed?: boolean

  declare roles?: CollectionSize<Role>
}

export interface TTag extends MasterTag, MixinType<Card> {}
@Type(card.class.Tag, core.class.Mixin)
export abstract class TTag {}

export interface TCardSpace extends TypedSpace {}
@Type(card.class.CardSpace, core.class.TypedSpace, DOMAIN_SPACE)
@UX(core.string.Space)
export abstract class TCardSpace {
  @Prop(ArrOf(TypeRef(card.class.MasterTag)), card.string.MasterTags)
  declare types: Ref<MasterTag>[]
}

export interface MasterTagEditorSection extends MasterTagEditorSectionData {}
@Type(card.class.MasterTagEditorSection, core.class.Doc, DOMAIN_MODEL)
export abstract class MasterTagEditorSection {}

export interface TCardSection extends Doc {}
@Type(card.class.CardSection, core.class.Doc, DOMAIN_MODEL)
export abstract class TCardSection {
  declare label: IntlString

  declare component: AnyComponent

  declare order: number

  declare navigation: CardNavigation[]

  declare checkVisibility?: Resource<(doc: Card) => Promise<boolean>>
}

export interface TCardViewDefaults extends MasterTag {}
@Mixin(card.mixin.CardViewDefaults, card.class.MasterTag)
export abstract class TCardViewDefaults {
  declare defaultSection: Ref<CardSection>
}

export interface TRole extends BaseRole {}
@Type(card.class.Role, core.class.Role, DOMAIN_MODEL)
export abstract class TRole {
  declare types: Ref<MasterTag | Tag>[]
}

export interface TFavoriteCard extends Preference {}
@Type(card.class.FavoriteCard, preference.class.Preference)
export abstract class TFavoriteCard {
  declare attachedTo: Ref<Card>

  declare application: string
}

export interface TFavoriteType extends Preference {}
@Type(card.class.FavoriteType, preference.class.Preference)
export abstract class TFavoriteType {
  declare attachedTo: Ref<MasterTag>
}

export interface TPermissionObjectClass extends Doc {}
@Type(card.class.PermissionObjectClass, core.class.Doc, DOMAIN_MODEL)
export abstract class TPermissionObjectClass {
  declare objectClass: Ref<Class<Doc>>
}

export interface TCreateCardExtension extends MasterTag {}
@Mixin(card.mixin.CreateCardExtension, card.class.MasterTag)
export abstract class TCreateCardExtension {
  declare component?: AnyComponent

  declare canCreate?: CanCreateCardResource

  declare disableTitle?: boolean

  declare hideSpace?: boolean
}

export interface TExportExtension extends Doc {}
@Type(card.class.ExportExtension, core.class.Doc, DOMAIN_MODEL)
export abstract class TExportExtension {
  declare func: Resource<ExportFunc>
}

export interface TDuplicateSetting extends Class<MasterTag> {}
@Mixin(card.mixin.DuplicateSetting, card.class.MasterTag)
export abstract class TDuplicateSetting {
  declare excludedRelations?: string[] // ${associationId}_${a|b}

  declare excludedProperties?: string[]

  declare excludeMixins?: Ref<MixinType<Doc>>[]
}

export function createCardClass (dependencies: {
  attachmentClass: Ref<Class<AttachedDoc>>
  attachmentsLabel: IntlString
  filesLabel: IntlString
  todoClass: Ref<Class<AttachedDoc>>
  chatMessageClass: Ref<Class<AttachedDoc>>
  commentLabel: IntlString
  commentsLabel: IntlString
}): abstract new () => Card {
  interface TCard extends Card {}
  @Type(card.class.Card, core.class.Doc, DOMAIN_CARD)
  @UX(card.string.Card, card.icon.Card, undefined, undefined, undefined, card.string.Cards, 'title')
  abstract class TCard {
    @Prop(TypeRef(card.class.CardSpace), core.string.Space)
    @Index(IndexKind.Indexed)
    @ReadOnly()
    declare space: Ref<CardSpace>

    @Prop(TypeRef(card.class.MasterTag), card.string.MasterTag)
    declare _class: Ref<MasterTag>

    @Prop(TypeString(), view.string.Title)
    @Index(IndexKind.FullText)
    declare title: string

    @Prop(TypeCollaborativeDoc(), core.string.Description)
    declare content: MarkupBlobRef

    @Prop(TypeRef(card.class.Card), card.string.Parent)
    declare parent?: Ref<Card> | null

    @Prop(Collection(dependencies.attachmentClass), dependencies.attachmentsLabel, {
      shortLabel: dependencies.filesLabel
    })
    declare attachments?: number

    @Prop(TypeRank(), core.string.Rank)
    @Hidden()
    declare rank: Rank

    @Prop(Collection(dependencies.todoClass), getEmbeddedLabel('Action Items'))
    declare todos?: number

    @Prop(TypeString(), view.string.Icon)
    @Hidden()
    declare icon?: Asset

    @Prop(TypeNumber(), view.string.Color)
    @Hidden()
    declare color?: number

    @Hidden()
    declare readonly?: boolean

    @Hidden()
    @ReadOnly()
    declare peerId?: string

    @Prop(Collection(dependencies.chatMessageClass, dependencies.commentLabel), dependencies.commentsLabel)
    declare comments?: number
  }

  return TCard
}
