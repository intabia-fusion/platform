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

import { Class, Domain, Ref, type AttachedDoc, type Doc } from '@hcengineering/core'
import { Asset, IntlString, plugin, Plugin } from '@hcengineering/platform'
import type { DocReaction, PersonRating } from './model'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { Action, ViewAction } from '@hcengineering/view'

// [date, created, updated, deleted, messages, todos, hours]
export type DateCUD = [/* date */ number, /* created */ number, /* updated */ number, /* deleted */ number]

// Automatically calculated document rating.
export interface DocRating extends AttachedDoc {
  // A current document rating
  rating: number

  updates: number // Total number of document updates
  messages: number // Total number of child messages updates.
  children: number // A child updates.

  stars: number // A number of stars earned
  reactions: number // A number of reactions earned
}

export enum ReactionKind {
  Emoji = 0, // Just an emoji reaction, ❤️, 📌, 😊, 😕, 😠, 🤔
  Star = 1, // A paid ⭐ 🌟, or paid negative star  ✭ ✭, value = 1 => star visible for anyone and used for starred, value = 0, visible for anyone, but not shown in starred.
  RateValue = 3 // A rating value from 0 to 10.
}

export type { DocReaction, PersonRating } from './model'

/**
 * @public
 */
export const ratingId = 'rating' as Plugin

export const DOMAIN_RATING_REACTION = 'rating_reaction' as Domain

export const DOMAIN_PERSON_RATING = 'rating_person' as Domain

/**
 * @public
 */
const ratingPlugin = plugin(ratingId, {
  action: {
    AddReaction: '' as Ref<Action<Doc, any>>,
    ToggleStar: '' as Ref<Action<Doc, any>>
  },
  actionImpl: {
    AddReaction: '' as ViewAction,
    ToggleStar: '' as ViewAction
  },
  class: {
    DocRating: '' as Ref<Class<DocRating>>,
    PersonRating: '' as Ref<Class<PersonRating>>,
    DocReaction: '' as Ref<Class<DocReaction>>
  },
  icon: {
    Rating: '' as Asset,
    StarYellow: '' as Asset
  },
  string: {
    Rating: '' as IntlString,
    RatingWidget: '' as IntlString,
    Level: '' as IntlString,
    MonthOps: '' as IntlString,
    MonthNoOps: '' as IntlString,
    // Shown when the Rating widget has no items to display (empty state)
    RatingWidgetEmpty: '' as IntlString,
    AddStar: '' as IntlString,
    AddStarAria: '' as IntlString,
    RemoveStar: '' as IntlString,
    AddReaction: '' as IntlString,
    Reactions: '' as IntlString
  },
  component: {
    RatingEditor: '' as AnyComponent,
    RatingRing: '' as AnyComponent,
    RatingWidget: '' as AnyComponent,
    DocReactionPresenter: '' as AnyComponent,
    RatingActivities: '' as AnyComponent
  },
  ids: {
    RatingWidget: '' as any
  }
})

export default ratingPlugin

export * from './utils'
