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

import core from '@hcengineering/core'
import { type Builder } from '@hcengineering/model'
import contact from '@hcengineering/contact'
import presentation from '@hcengineering/view/presentation'

import achievement from './index'

export { default } from './index'
export { achievementId } from './index'

export function createModel (builder: Builder): void {
  builder.createDoc(
    presentation.class.ComponentPointExtension,
    core.space.Model,
    {
      extension: contact.extension.PersonAchievementsPresenter,
      component: achievement.component.PersonAchievementsPresenter,
      props: {}
    },
    achievement.extensions.PersonAchievementsPresenter
  )
}
