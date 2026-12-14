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

import { createWorkspace } from '../ws-operations'
import { updateModel, initializeWorkspace } from '@hcengineering/server-tool'

jest.mock('@hcengineering/server-tool', () => ({
  ...jest.requireActual('@hcengineering/server-tool'),
  prepareTools: () => ({ dbUrl: 'test' }),
  initModel: jest.fn(),
  updateModel: jest.fn(),
  initializeWorkspace: jest.fn()
}))
jest.mock('@hcengineering/server-storage', () => ({
  ...jest.requireActual('@hcengineering/server-storage'),
  storageConfigFromEnv: () => ({}),
  buildStorageFromConfig: () => ({ close: jest.fn() })
}))
jest.mock('@hcengineering/server-pipeline', () => ({
  ...jest.requireActual('@hcengineering/server-pipeline'),
  getServerPipeline: async () => ({ close: jest.fn(), context: {} }),
  getTxAdapterFactory: () => async () => ({})
}))
jest.mock('@hcengineering/server-core', () => ({
  ...jest.requireActual('@hcengineering/server-core'),
  wrapPipeline: () => ({})
}))

it('sends each rounded progress value once across create stages', async () => {
  const ctx: any = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), end: jest.fn(), getParams: () => ({}) }
  ctx.newChild = () => ctx
  ctx.with = async (_name: string, _params: any, action: any) => await action(ctx)
  ;(updateModel as jest.Mock).mockImplementation(async (...args) => {
    for (const value of [0, 1, 5, 100]) await args[6](value)
  })
  ;(initializeWorkspace as jest.Mock).mockImplementation(async (...args) => {
    for (const value of [0, 0.1, 100]) await args[7](value)
  })
  const events: Array<[string, number]> = []
  const version = { major: 1, minor: 0, patch: 0 }
  await createWorkspace(
    ctx,
    version,
    null,
    { uuid: 'w', createdBy: 'creator' } as any,
    [],
    [],
    { getPersonInfo: async () => ({ socialIds: ['id'] }) } as any,
    { getQueue: () => ({}) } as any,
    async (event, _version, value) => {
      events.push([event, value])
    }
  )
  expect(events).toEqual([
    ['create-started', 10],
    ['progress', 11],
    ['progress', 20],
    ['progress', 80],
    ['progress', 100],
    ['create-done', 100]
  ])
})
