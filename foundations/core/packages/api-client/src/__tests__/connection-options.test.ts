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
import { ClientConnectEvent } from '@hcengineering/core'
import { connect } from '../client'
import { getResource } from '@hcengineering/platform'

jest.mock('../config', () => ({ loadServerConfig: jest.fn(async () => ({ ACCOUNTS_URL: 'http://account' })) }))
jest.mock('../utils', () => ({
  getWorkspaceToken: jest.fn(async () => ({
    endpoint: 'ws://server',
    token: 'token',
    info: { workspace: 'ws', account: 'account', role: 'owner' }
  }))
}))
jest.mock('@hcengineering/account-client', () => ({
  getClient: jest.fn(() => ({ getSocialIds: async () => [{ _id: 'email:user' }] }))
}))
jest.mock('@hcengineering/platform', () => ({
  ...jest.requireActual('@hcengineering/platform'),
  addLocation: jest.fn(),
  getResource: jest.fn()
}))
jest.mock('../markup', () => ({ createMarkupOperations: jest.fn() }))

test('forwards client connection events to the caller', async () => {
  const onConnect = jest.fn(async () => {})
  const factory = jest.fn(async (_token, _endpoint, options) => {
    await options.onConnect(ClientConnectEvent.Refresh, 'last-tx', {})
    return {}
  })
  jest.mocked(getResource).mockResolvedValue(factory as any)
  await connect('http://server', { email: 'user', password: 'pass', workspace: 'ws', onConnect })
  expect(onConnect).toHaveBeenCalledWith(ClientConnectEvent.Refresh, 'last-tx', {})
})
