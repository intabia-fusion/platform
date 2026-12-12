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

import { getPlatformQueue } from '@hcengineering/kafka'
import { getQueue } from '../queue'

jest.mock('@hcengineering/kafka', () => ({ getPlatformQueue: jest.fn(() => ({})) }))
jest.mock('../utils', () => ({ SERVICE_NAME: 'process-service' }))
jest.mock('../config', () => ({ __esModule: true, default: { QueueRegion: 'region' } }))

it('reuses the queue for the consumer and timer messages', () => {
  const consumerQueue = getQueue()
  for (let i = 0; i < 100; i++) expect(getQueue()).toBe(consumerQueue)
  expect(getPlatformQueue).toHaveBeenCalledTimes(1)
  expect(getPlatformQueue).toHaveBeenCalledWith('process-service', 'region')
})
