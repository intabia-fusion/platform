//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import type { Metadata } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import ui, { uiId } from '@hcengineering/platform/ui'
import { type AnyComponent } from './types'

export { uiId }

export const uis = {
  ...ui,
  ...plugin(uiId, {
    metadata: {
      DefaultApplication: '' as Metadata<AnyComponent>,
      Routes: '' as Metadata<Map<string, AnyComponent>>,
      Languages: '' as Metadata<string[]>,
      PlatformTitle: '' as Metadata<string>,
      SearchPopup: '' as Metadata<AnyComponent>,
      // Presence: no input for this long makes the person "away"; a hidden window does the same after this long.
      IdleAfterMs: '' as Metadata<number>,
      HiddenAfterMs: '' as Metadata<number>
    }
  })
}

export default uis
