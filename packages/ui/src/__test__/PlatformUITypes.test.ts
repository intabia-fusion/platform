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

import { expect, it } from 'vitest'
import { PaletteColorIndexes as PlatformPalette } from '@hcengineering/platform/ui'
import type { LabelAndProps as PlatformLabelAndProps } from '@hcengineering/platform/ui'
import { PaletteColorIndexes } from '../colors'
import type { LabelAndProps } from '../types'

it('re-exports palette and tooltip types', () => {
  expect(PaletteColorIndexes).toBe(PlatformPalette)
  expect(PaletteColorIndexes.Porpoise).toBe(23)
  const ui: LabelAndProps = { direction: 'bottom-end', element: document.body }
  const platform: PlatformLabelAndProps = ui
  const roundTrip: LabelAndProps = platform
  expect(roundTrip.element).toBe(document.body)
})
