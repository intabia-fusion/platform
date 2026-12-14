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

import { getAccountDB } from '@hcengineering/account'
import { devTool, runToolCommand } from '..'
import { getWorkspace } from '../utils'

jest.mock('commander', () => process.getBuiltinModule('module').createRequire(__filename)('commander'))
jest.mock('@hcengineering/account', () => ({
  __esModule: true,
  ...jest.requireActual('@hcengineering/account'),
  getAccountDB: jest.fn()
}))
jest.mock('../utils', () => ({ ...jest.requireActual('../utils'), getWorkspace: jest.fn() }))

describe('tool failures', () => {
  let originalEnv: NodeJS.ProcessEnv

  beforeEach(() => {
    originalEnv = { ...process.env }
    process.env.SERVER_SECRET = 'secret'
    process.env.ACCOUNTS_URL = 'http://localhost'
    process.env.ACCOUNT_DB_URL = 'postgres://test'
    process.env.TRANSACTOR_URL = 'ws://localhost'
  })

  afterEach(() => {
    process.env = originalEnv
  })

  it('propagates a missing workspace and closes the account database', async () => {
    const close = jest.fn()
    jest.mocked(getAccountDB).mockResolvedValue([{} as any, close])
    jest.mocked(getWorkspace).mockResolvedValue(null)

    await expect(runToolCommand(['assign-workspace', 'user@example.com', 'missing'])).rejects.toThrow(
      'Workspace missing not found'
    )
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('rejects a failed apply-indexes command from the CLI entry point', async () => {
    const originalArgv = process.argv
    try {
      process.argv = ['node', 'tool', 'apply-indexes', '/nonexistent/fusio776-test-indexes.yaml']
      await expect(
        devTool(() => ({ dbUrl: 'postgres://test', txes: [], version: {} as any, migrateOperations: [] }))
      ).rejects.toThrow('file not found')
    } finally {
      process.argv = originalArgv
    }
  })
})
