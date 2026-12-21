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

import { evaluateWebhookRule } from '@hcengineering/setting'
import { webhookRuleTemplates } from '../webhookRuleTemplates'

describe('built-in webhook rules', () => {
  test.each(webhookRuleTemplates)('$id renders each supported action from its sample', ({ rules, sample }) => {
    for (const rule of rules) {
      for (const fields of Object.values(rule.fields)) {
        const { items } = evaluateWebhookRule({ ...rule, fields }, sample)
        expect(items).toHaveLength(1)
        for (const value of Object.values(items[0])) {
          expect(value.trim()).not.toBe('')
          expect(value).not.toContain('{{')
        }
      }
    }
  })
})
