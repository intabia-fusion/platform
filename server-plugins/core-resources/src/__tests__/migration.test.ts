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

import core, { type Tx, type TxApplyIf } from '@hcengineering/core'
import { type MigrationUpgradeClient } from '@hcengineering/model'

import { coreOperation } from '../migration'

describe('core migration', () => {
  it('creates the default spaces in one apply transaction', async () => {
    const txes: Tx[] = []
    const hierarchy = {
      isDerived: () => false,
      findDomain: () => 'space'
    }
    const client = {
      tx: async (tx: Tx) => {
        txes.push(tx)
        return { success: true }
      },
      findAll: async () => [],
      findOne: async () => undefined,
      getHierarchy: () => hierarchy,
      getModel: () => ({}),
      close: async () => {},
      spaceCache: new Map()
    } as unknown as MigrationUpgradeClient

    // create-defaults-v2 is already applied, so only the default-space state runs.
    await coreOperation.upgrade(new Map([['core', new Set(['create-defaults-v2'])]]), async () => client, 'create')

    const apply = txes.find((it) => it._class === core.class.TxApplyIf) as TxApplyIf | undefined
    expect(apply).toBeDefined()
    expect(apply?.txes).toHaveLength(5)
    expect(apply?.txes.every((it) => it._class === core.class.TxCreateDoc)).toBe(true)
  })

  it('does not checkpoint a failed default spaces transaction', async () => {
    const txes: Tx[] = []
    const client = {
      tx: async (tx: Tx) => {
        txes.push(tx)
        return { success: false }
      },
      findOne: async () => undefined,
      getHierarchy: () => ({ isDerived: () => false, findDomain: () => 'space' })
    } as unknown as MigrationUpgradeClient
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(
        coreOperation.upgrade(new Map([['core', new Set(['create-defaults-v2'])]]), async () => client, 'create')
      ).rejects.toThrow('Failed to create default spaces')
      expect(txes).toHaveLength(1)
      expect((txes[0] as TxApplyIf).txes).toHaveLength(5)
    } finally {
      error.mockRestore()
      warn.mockRestore()
    }
  })
})
