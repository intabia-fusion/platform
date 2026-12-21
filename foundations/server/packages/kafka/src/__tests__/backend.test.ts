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

import { createPlatformQueue } from '..'

const config: any = { postfix: '', brokers: ['localhost:9092'], clientId: 'test', region: '' }

describe('queue backend', () => {
  it('uses platformatic by default', () => {
    const previous = process.env.QUEUE_BACKEND
    delete process.env.QUEUE_BACKEND
    const log = jest.spyOn(console, 'info').mockImplementation(() => {})
    try {
      const queue = createPlatformQueue(config, undefined)
      expect(queue.getClientId()).toBe('test')
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: 'Using queue (platformatic)' }))
    } finally {
      log.mockRestore()
      if (previous === undefined) delete process.env.QUEUE_BACKEND
      else process.env.QUEUE_BACKEND = previous
    }
  })
})
