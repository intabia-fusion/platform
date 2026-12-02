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

import { addStringsLoader, type IntlString } from '@hcengineering/platform'

import { translateIntlTemplate } from '../intlTemplate'

const strings: Record<string, string> = {
  Estimation: 'Estimation',
  EstimationSet: 'Estimation set to {value}',
  EstimationUnset: 'Estimation unset',
  ParentSet: 'Parent set to {value}',
  AttributeValue: '{attribute}: {value}',
  AddedLabel: '{count, plural, =1 {Added label} other {Added labels}}: {value}',
  ValueFirst: '{value} is the new estimation',
  ValueOnly: '{value}',
  Removed: 'Removed: {value}'
}

const id = (name: string): IntlString => `tpl:string:${name}` as IntlString

describe('intl template', () => {
  beforeAll(() => {
    addStringsLoader('tpl' as any, async () => ({ string: strings }))
  })

  it('puts the slot where the value param stands', async () => {
    expect(await translateIntlTemplate(id('EstimationSet'), undefined, 'en')).toEqual({
      before: 'Estimation set to',
      after: '',
      hasSlot: true
    })
    expect(await translateIntlTemplate(id('ValueFirst'), undefined, 'en')).toEqual({
      before: '',
      after: 'is the new estimation',
      hasSlot: true
    })
  })

  it('takes a phrase that is the value alone', async () => {
    expect(await translateIntlTemplate(id('ValueOnly'), undefined, 'en')).toEqual({
      before: '',
      after: '',
      hasSlot: true
    })
  })

  it('has no slot when the phrase does not mention the value', async () => {
    expect(await translateIntlTemplate(id('EstimationUnset'), undefined, 'en')).toEqual({
      before: 'Estimation unset',
      after: '',
      hasSlot: false
    })
  })

  it('translates the attribute label and blanks the params not given', async () => {
    expect(await translateIntlTemplate(id('AttributeValue'), id('Estimation'), 'en')).toEqual({
      before: 'Estimation:',
      after: '',
      hasSlot: true
    })
    expect(await translateIntlTemplate(id('ParentSet'), undefined, 'en')).toEqual({
      before: 'Parent set to',
      after: '',
      hasSlot: true
    })
  })

  it('picks the wording by the number of values', async () => {
    expect(await translateIntlTemplate(id('AddedLabel'), undefined, 'en')).toEqual({
      before: 'Added label:',
      after: '',
      hasSlot: true
    })
    expect(await translateIntlTemplate(id('AddedLabel'), undefined, 'en', 3)).toEqual({
      before: 'Added labels:',
      after: '',
      hasSlot: true
    })
  })

  it('keeps the colon next to the phrase', async () => {
    expect(await translateIntlTemplate(id('Removed'), undefined, 'en')).toEqual({
      before: 'Removed:',
      after: '',
      hasSlot: true
    })
  })
})
