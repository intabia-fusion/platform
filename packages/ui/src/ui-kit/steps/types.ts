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

import type { IntlString } from '@hcengineering/platform'

export interface StepsItem<Id extends string = string> {
  id: Id
  label: IntlString
  labelParams?: Record<string, any>
  /** A previous step is marked complete by default; false keeps its marker unchecked. */
  completed?: boolean
}

/** Progress of a multi-step flow: the steps before the current one are done, the ones after it are ahead. */
export interface StepsProps<Id extends string = string> {
  items: ReadonlyArray<StepsItem<Id>>
  /** The current step; without it no step is current or done. */
  selected?: Id
  onSelect?: (index: number) => void
  disabled?: boolean
  disableAhead?: boolean
  'aria-label'?: string
}
