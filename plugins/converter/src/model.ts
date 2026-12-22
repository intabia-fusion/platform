//
// Copyright © 2026 Hardcore Engineering Inc.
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

import core, { type Class, type Doc } from '@hcengineering/core'
import { type Builder, Mixin } from '@hcengineering/model'
import type { Resource } from '@hcengineering/platform'
import converter, { converterId } from './plugin'
import type { ValueFormatter } from './types'

export { converterId }

/**
 * Mixin for classes that provide a custom value formatter for markdown/export
 */
export interface MarkdownValueFormatter extends Class<Doc> {}

@Mixin(converter.mixin.MarkdownValueFormatter, core.class.Class)
export abstract class MarkdownValueFormatter {
  declare formatter: Resource<ValueFormatter>
}

export function createModel (builder: Builder): void {
  builder.createModel(MarkdownValueFormatter)
}
