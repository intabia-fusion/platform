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

import { type IntlString, translate } from '@hcengineering/platform'

export interface IntlTemplateParts {
  before: string
  after: string
  hasSlot: boolean
}

// Given an object instead of text, the formatter returns the phrase in parts with the object among them.
const valueSlot = {}

export async function translateIntlTemplate (
  template: IntlString,
  attrLabel?: IntlString,
  language?: string,
  count = 1
): Promise<IntlTemplateParts> {
  const attribute = attrLabel != null ? await translate(attrLabel, {}, language) : ''
  // translate is typed as a string, with an object among the params it returns the parts.
  const phrase: unknown = await translate(template, { count, attribute, value: valueSlot }, language)

  if (typeof phrase === 'string') {
    return { before: phrase.trim(), after: '', hasSlot: false }
  }

  // A phrase that is the value alone comes back as the object itself, not as an array.
  const parts: unknown[] = Array.isArray(phrase) ? phrase : [phrase]
  const index = parts.indexOf(valueSlot)

  return { before: text(parts.slice(0, index)), after: text(parts.slice(index + 1)), hasSlot: true }
}

function text (parts: unknown[]): string {
  return parts
    .filter((it) => typeof it === 'string')
    .join('')
    .trim()
}
