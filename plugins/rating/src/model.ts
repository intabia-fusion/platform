// Copyright © 2025 Hardcore Engineering Inc.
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

import activity from '@hcengineering/activity'
import core, {
  type AccountUuid,
  type AttachedDoc,
  type Blob,
  type Doc,
  type PersonId,
  type Ref
} from '@hcengineering/core'
import { type Builder, Type } from '@hcengineering/model'
import presentation from '@hcengineering/view/presentation'
import rating, { DOMAIN_PERSON_RATING, DOMAIN_RATING_REACTION, type DateCUD, type ReactionKind } from './index'
import view from '@hcengineering/view'
import workbench, { WidgetType } from '@hcengineering/workbench'
import { createActions } from './actions'

export { ratingId } from './index'

export interface DocReaction extends AttachedDoc {
  // A reaction type identifier
  reactionType: ReactionKind
  value: number // +1, -1, 0..10 etc.

  emoji?: string
  image?: Ref<Blob>
}

@Type(rating.class.DocReaction, core.class.Doc, DOMAIN_RATING_REACTION)
export abstract class DocReaction {}

export interface PersonRating extends Doc {
  accountId: AccountUuid

  // A current person rating
  rating: number // Could be re calculated from values.

  // Document authoring statistics
  months: DateCUD[] // Hold per month authoring stats

  // create/update/delete Hold per domain authoring stats
  stats: Record<string, [number, number, number]>

  socialIds: Record<PersonId, number>

  // A special stats, stars on account and stars on documents, commentas authored by person
  starsEarned: number // All author document stars.
  reactionsEarned: number // All author document reactions

  stars: number // Stars spend
  reactions: number // Reactions created

  rageOperations?: number
}

@Type(rating.class.PersonRating, core.class.Doc, DOMAIN_PERSON_RATING)
export abstract class PersonRating {}

export function createModel (builder: Builder): void {
  builder.createModel(
    // TDocRating,
    PersonRating,
    DocReaction
  )

  createActions(builder)

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: view.extensions.EditDocTitleExtension,
    component: rating.component.RatingEditor
  })
  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: rating.string.RatingWidget,
      type: WidgetType.Fixed,
      icon: rating.icon.Rating,
      component: rating.component.RatingWidget
    },
    rating.ids.RatingWidget
  )
  builder.mixin(rating.class.DocReaction, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: rating.component.DocReactionPresenter
  })
  builder.mixin(rating.class.DocReaction, core.class.Class, activity.mixin.IgnoreActivity, {})
}
