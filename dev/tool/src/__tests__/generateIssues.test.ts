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

import { TxOperations } from '@hcengineering/core'
import tracker from '@hcengineering/tracker'
import task from '@hcengineering/task'
import { generateIssues } from '../gendata'

jest.mock('@hcengineering/core', () => {
  const actual = jest.requireActual('@hcengineering/core')
  return new Proxy(actual, {
    get: (target, key) => (key === 'TxOperations' ? mockTxOperations : Reflect.get(target, key))
  })
})
const mockTxOperations = jest.fn()
jest.mock('@hcengineering/server-pipeline', () => ({ createServerPipeline: () => async () => ({ close: jest.fn() }) }))
jest.mock('@hcengineering/server-storage', () => ({
  storageConfigFromEnv: jest.fn(),
  buildStorageFromConfig: () => ({ close: jest.fn() })
}))
jest.mock('@hcengineering/server-core', () => ({
  ...jest.requireActual('@hcengineering/server-core'),
  wrapPipeline: jest.fn()
}))

test('reserves sequence for each batch and rejects a failed commit', async () => {
  const commit = jest.fn().mockResolvedValueOnce({ result: true }).mockResolvedValueOnce({ result: false })
  const addCollection = jest.fn()
  const updateDoc = jest
    .fn()
    .mockResolvedValueOnce({ object: { sequence: 12 } })
    .mockResolvedValueOnce({ object: { sequence: 13 } })
  const project = { _id: 'p', type: 'type', defaultIssueStatus: 'status', identifier: 'P', sequence: 10 }
  const ops = {
    findOne: jest.fn(async (cls) =>
      cls === tracker.class.Project ? project : cls === task.class.TaskType ? { _id: 'kind', statuses: [] } : undefined
    ),
    findAll: jest.fn(async () => []),
    updateDoc,
    update: jest.fn(),
    apply: jest.fn(() => ({ addCollection, commit }))
  }
  jest.mocked(TxOperations).mockImplementation(() => ops as any)
  const ctx = { info: jest.fn(), warn: jest.fn() } as any
  await expect(generateIssues(ctx, 'postgres://test', [], { uuid: 'ws' } as any, 3, 2)).rejects.toThrow(
    'Failed to create issues for P at 2'
  )
  expect(updateDoc).toHaveBeenCalledTimes(2)
  expect(addCollection.mock.calls.map((call) => call[5].number)).toEqual([11, 12, 13])
  expect(ops.update).not.toHaveBeenCalled()
})
