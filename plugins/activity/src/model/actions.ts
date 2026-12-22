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

import type { Builder } from '@hcengineering/model'
import view, { createAction } from '@hcengineering/view/model'

import activity from '../index'

export function buildActions (builder: Builder): void {
  createAction(
    builder,
    {
      action: activity.actionImpl.AddReaction,
      label: activity.string.AddReaction,
      icon: activity.icon.Emoji,
      input: 'focus',
      category: activity.category.Activity,
      target: activity.class.ActivityMessage,
      inline: true,
      context: {
        mode: 'context',
        group: 'create',
        order: 10
      }
    },
    activity.ids.AddReactionAction
  )

  createAction(
    builder,
    {
      action: activity.actionImpl.SaveForLater,
      label: activity.string.SaveForLater,
      icon: activity.icon.Bookmark,
      input: 'focus',
      inline: true,
      category: activity.category.Activity,
      target: activity.class.ActivityMessage,
      visibilityTester: activity.function.CanSaveForLater,
      context: {
        mode: 'context',
        group: 'associate',
        order: 10
      }
    },
    activity.ids.SaveForLaterAction
  )

  createAction(
    builder,
    {
      action: activity.actionImpl.RemoveFromSaved,
      label: activity.string.RemoveFromLater,
      icon: activity.icon.BookmarkFilled,
      input: 'focus',
      inline: true,
      actionProps: {
        iconProps: {
          fill: 'var(--global-accent-TextColor)'
        }
      },
      category: activity.category.Activity,
      target: activity.class.ActivityMessage,
      visibilityTester: activity.function.CanRemoveFromSaved,
      context: {
        mode: 'context',
        group: 'associate',
        order: 10
      }
    },
    activity.ids.RemoveFromLaterAction
  )

  createAction(
    builder,
    {
      action: activity.actionImpl.PinMessage,
      label: view.string.Pin,
      icon: view.icon.Pin,
      input: 'focus',
      inline: false,
      category: activity.category.Activity,
      target: activity.class.ActivityMessage,
      visibilityTester: activity.function.CanPinMessage,
      context: {
        mode: 'context',
        group: 'associate',
        order: 20
      }
    },
    activity.ids.PinMessageAction
  )

  createAction(
    builder,
    {
      action: activity.actionImpl.UnpinMessage,
      label: view.string.Unpin,
      icon: view.icon.Pin,
      input: 'focus',
      inline: false,
      actionProps: {
        iconProps: {
          fill: 'var(--global-accent-TextColor)'
        }
      },
      category: activity.category.Activity,
      target: activity.class.ActivityMessage,
      visibilityTester: activity.function.CanUnpinMessage,
      context: {
        mode: 'context',
        group: 'associate',
        order: 20
      }
    },
    activity.ids.UnpinMessageAction
  )
}
