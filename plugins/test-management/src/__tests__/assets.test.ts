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

import { getMetadata, setMetadata } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import testManagement from '..'
import '../assets'

jest.mock('../../assets/icons.svg', () => 'test-management-icons.svg')

it('registers local icons and resolves shared icons through their original IDs', () => {
  expect(testManagement.icon.TestCase).toBe('testManagement:icon:TestCase')
  setMetadata(ui.icon.Document, 'ui-icons.svg#document')
  setMetadata(ui.icon.Hierarchy, 'ui-icons.svg#hierarchy')

  expect(getMetadata(testManagement.icon.TestCase)).toBe('ui-icons.svg#document')
  expect(getMetadata(testManagement.icon.TestManagementApplication)).toBe('ui-icons.svg#hierarchy')
  expect(getMetadata(testManagement.icon.StatusDraft)).toBe('test-management-icons.svg#status-draft')

  setMetadata(ui.icon.Document, 'new-ui-icons.svg#document')
  expect(getMetadata(testManagement.icon.TestCase)).toBe('new-ui-icons.svg#document')
})
