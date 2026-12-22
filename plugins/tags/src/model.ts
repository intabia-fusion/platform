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
import core, { type AttachedDoc, type Class, type Doc, type Domain, IndexKind, type Ref } from '@hcengineering/core'
import { ArrOf, type Builder, Index, Type, Prop, TypeNumber, TypeRef, TypeString, UX } from '@hcengineering/model'
import view from '@hcengineering/view'
import { createAttributeApplier } from '@hcengineering/view/model'
import { type Asset } from '@hcengineering/platform'
import tags, { type ExpertKnowledge, type InitialKnowledge, type MeaningfullKnowledge } from './index'

export const DOMAIN_TAGS = 'tags' as Domain

/** @public */
export interface TagElement extends Doc {}
@Type(tags.class.TagElement, core.class.Doc, DOMAIN_TAGS)
@UX(tags.string.TagElementLabel)
export class TagElement {
  @Prop(TypeString(), tags.string.TitleLabel)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeRef(core.class.Class), tags.string.TargetClassLabel)
  declare targetClass: Ref<Class<Doc>>

  @Prop(TypeString(), tags.string.DescriptionLabel)
  @Index(IndexKind.FullText)
  declare description: string

  @Prop(TypeString(), tags.string.ColorLabel)
  declare color: number

  @Prop(TypeRef(tags.class.TagCategory), tags.string.CategoryLabel)
  declare category: Ref<TagCategory>

  @Prop(TypeNumber(), tags.string.TagReference)
  declare refCount?: number
}

/** @public */
export interface TagReference extends AttachedDoc {}
@Type(tags.class.TagReference, core.class.AttachedDoc, DOMAIN_TAGS)
@UX(tags.string.TagReferenceLabel, undefined, undefined, undefined, undefined, undefined, 'title')
export class TagReference {
  @Prop(TypeString(), tags.string.TitleLabel)
  @Index(IndexKind.FullText)
  declare title: string // Copy of title for full text search, updated with trigger.

  @Prop(TypeRef(tags.class.TagElement), tags.string.TagLabel)
  @Index(IndexKind.Indexed)
  declare tag: Ref<TagElement>

  @Prop(TypeString(), tags.string.ColorLabel)
  declare color: number // Copy of color from tagElement. Updated with trigger.

  // If set in [8-10] it is speciality, [5-7] - meaningfull, [1-4] - initial
  @Prop(TypeNumber(), tags.string.Weight)
  declare weight?: InitialKnowledge | MeaningfullKnowledge | ExpertKnowledge
}

/**
 * Defined set of skills per category.
 *
 * Will be used as skill category templates or category detection
 * @public
 */
export interface TagCategory extends Doc {}
@Type(tags.class.TagCategory, core.class.Doc, DOMAIN_TAGS)
@UX(tags.string.TargetCategoryLabel)
export class TagCategory {
  @Prop(TypeString(), tags.string.AssetLabel)
  declare icon: Asset

  @Prop(TypeString(), tags.string.CategoryLabel)
  declare label: string

  @Prop(TypeString(), tags.string.CategoryTargetClass)
  declare targetClass: Ref<Class<Doc>>

  // A list of possible variants.
  @Prop(ArrOf(TypeRef(core.class.TypeString)), tags.string.CategoryTagsLabel)
  declare tags: string[]

  // If defined, will be used for unidentified tags
  @Prop(TypeString(), tags.string.DefaultLabel)
  declare default: boolean
}

export function createModel (builder: Builder): void {
  builder.createModel(TagElement, TagReference, TagCategory)

  builder.mixin(tags.class.TagElement, core.class.Class, view.mixin.ObjectFactory, {
    create: tags.function.CreateTagElement
  })

  builder.mixin(tags.class.TagReference, core.class.Class, view.mixin.CollectionEditor, {
    editor: tags.component.Tags,
    inlineEditor: tags.component.TagsAttributeEditor
  })

  builder.mixin(tags.class.TagReference, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: tags.component.TagReferencePresenter
  })
  builder.mixin(tags.class.TagReference, core.class.Class, view.mixin.ActivityAttributePresenter, {
    presenter: tags.component.TagReferenceActivityPresenter
  })
  builder.mixin(tags.class.TagElement, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: tags.component.TagElementPresenter
  })
  builder.mixin(tags.class.TagElement, core.class.Class, view.mixin.AttributePresenter, {
    presenter: tags.component.TagElementPresenter
  })
  builder.mixin(tags.class.TagElement, core.class.Class, view.mixin.ActivityAttributePresenter, {
    presenter: tags.component.TagElementActivityPresenter
  })

  builder.mixin(tags.class.TagReference, core.class.Class, view.mixin.AttributeFilter, {
    component: tags.component.TagsFilter
  })

  builder.mixin(tags.class.TagElement, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open]
  })

  builder.mixin(tags.class.TagReference, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: tags.component.TagsFilterPresenter
  })

  createAttributeApplier(builder, core.class.Doc, 'labels', tags.function.LabelsApplier)

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterIsEither,
      selectedLabel: view.string.FilterIsEitherPlural,
      result: tags.function.FilterTagsInResult
    },
    tags.filter.FilterTagsIn
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterIsNot,
      result: tags.function.FilterTagsNinResult
    },
    tags.filter.FilterTagsNin
  )
  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_TAGS,
    disabled: [
      { _class: 1 },
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { createdOn: 1 },
      { space: 1 },
      { attachedToClass: 1 },
      { createdOn: -1 }
    ]
  })
}
