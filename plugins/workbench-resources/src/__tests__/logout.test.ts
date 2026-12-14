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

import { clearPresentationCookies } from '@hcengineering/presentation'
import { logOut } from '../utils'

jest.mock('@hcengineering/ui', () => ({ setMetadataLocalStorage: jest.fn(), location: {} }))
jest.mock('svelte/store', () => ({ writable: jest.fn(() => ({})), derived: jest.fn(() => ({})) }))
jest.mock('@hcengineering/account-client', () => ({ getClient: () => ({ deleteCookie: jest.fn() }) }))
jest.mock('@hcengineering/presentation', () => ({
  __esModule: true,
  default: { metadata: { Token: 'token', WorkspaceUuid: 'workspace', WorkspaceDataId: 'data' } },
  clearPresentationCookies: jest.fn(),
  closeClient: jest.fn()
}))

test('clears presentation cookies on logout', async () => {
  await logOut()
  expect(clearPresentationCookies).toHaveBeenCalledTimes(1)
})
