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

import preference from '@hcengineering/preference'
import { Builder } from '@hcengineering/model'
import plugin from '../index'
import { DesktopNotificationPreference } from '../model'

it('registers the model class with its original parent and id', () => {
  const builder = new Builder()
  builder.createModel(DesktopNotificationPreference)
  const tx = builder.getTxes()[0] as any
  expect(tx.objectId).toBe(plugin.class.DesktopNotificationPreference)
  expect(tx.attributes.extends).toBe(preference.class.Preference)
})
