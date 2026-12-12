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

import { LoveClient } from '../loveClient'
import { addStatusNotification } from '@hcengineering/ui'

jest.mock('@hcengineering/platform', () => ({
  ...jest.requireActual('@hcengineering/platform'),
  getMetadata: jest.fn(() => 'http://love')
}))
jest.mock('@hcengineering/analytics', () => ({ Analytics: { handleError: jest.fn() } }))
jest.mock('@hcengineering/ui', () => ({
  __esModule: true,
  default: { string: { WorkspaceLimitsExhausted: 'ui:string:WorkspaceLimitsExhausted' } },
  addStatusNotification: jest.fn()
}))
jest.mock('@hcengineering/contact', () => ({ getCurrentEmployee: jest.fn() }))
jest.mock('@hcengineering/contact-resources', () => ({ getPersonByPersonRef: jest.fn() }))
jest.mock('svelte/store', () => ({ get: jest.fn(() => undefined) }))
jest.mock('../stores', () => ({ selectedRoomPlace: {} }))
jest.mock('../utils', () => ({ getPlatformToken: jest.fn(() => 'token') }))
jest.mock('@hcengineering/presentation', () => ({
  getClient: () => ({ update: jest.fn(), findOne: jest.fn() }),
  onClient: jest.fn()
}))

function request (): { path: string, body: any } {
  const [url, init] = (fetch as unknown as jest.Mock).mock.calls[0]
  return { path: new URL(url).pathname, body: JSON.parse(init.body) }
}

describe('LoveClient.setMeetingAccess', () => {
  const client = new LoveClient()

  beforeEach(() => {
    jest.clearAllMocks()
    globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200 })) as any
  })

  it('sends only the field the user changed: the service merges it into the stored policy', async () => {
    await client.setMeetingAccess('meeting:1', { start: 'members' }, 'meeting')

    expect(request()).toEqual({
      path: '/meetingAccess',
      body: { eventId: 'meeting:1', kind: 'meeting', start: 'members' }
    })
  })

  it('keeps an explicit null lifetime: it means forever, not "leave as it is"', async () => {
    await client.setMeetingAccess('event:1', { afterTtl: null })

    // Default kind is the series: the popup's own default.
    expect(request()).toEqual({ path: '/meetingAccess', body: { eventId: 'event:1', kind: 'event', afterTtl: null } })
  })

  it('surfaces a refused change instead of swallowing it', async () => {
    globalThis.fetch = jest.fn(async () => ({ ok: false, status: 403, text: async () => 'forbidden' })) as any

    await expect(client.setMeetingAccess('event:1', { past: 'none' })).rejects.toMatchObject({ status: 403 })
    expect(addStatusNotification).not.toHaveBeenCalled()
  })
})
