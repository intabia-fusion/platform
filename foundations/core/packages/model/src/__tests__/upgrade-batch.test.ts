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
import { tryUpgrade, type MigrationUpgradeClient } from '../migration'

describe('repeatable create upgrades', () => {
  it('batches successful states and retries a failed step', async () => {
    const txes: Tx[] = []
    const client = {
      tx: async (tx: Tx) => {
        txes.push(tx)
        return { success: true }
      },
      getHierarchy: () => ({ isDerived: () => false, findDomain: () => 'migration' })
    } as unknown as MigrationUpgradeClient
    let fail = true
    const first = jest.fn(async () => {})
    const second = jest.fn(async () => {
      if (fail) throw new Error('failed')
    })
    const third = jest.fn(async () => {})
    const migrations = [
      { state: 'first', repeatableOnCreate: true, func: first },
      { state: 'second', repeatableOnCreate: true, func: second },
      { state: 'third', repeatableOnCreate: true, func: third }
    ]
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(tryUpgrade('create', new Map(), async () => client, 'test', migrations)).rejects.toThrow('failed')
      const batch = txes[0] as TxApplyIf
      expect((batch as any).attributes.state).toBe('first')
      fail = false
      txes.length = 0
      await tryUpgrade('create', new Map([['test', new Set(['first'])]]), async () => client, 'test', migrations)
      expect(first).toHaveBeenCalledTimes(1)
      expect(second).toHaveBeenCalledTimes(2)
      expect(third).toHaveBeenCalledTimes(1)
      expect((txes[0] as TxApplyIf).txes.map((tx: any) => tx.attributes.state)).toEqual(['second', 'third'])
    } finally {
      error.mockRestore()
    }
  })

  it('does not report a failed state batch as committed', async () => {
    const client = {
      tx: async () => ({ success: false }),
      getHierarchy: () => ({ isDerived: () => false, findDomain: () => 'migration' })
    } as unknown as MigrationUpgradeClient
    const step = async (): Promise<void> => {}
    await expect(
      tryUpgrade('create', new Map(), async () => client, 'test', [
        { state: 'first', repeatableOnCreate: true, func: step },
        { state: 'second', repeatableOnCreate: true, func: step }
      ])
    ).rejects.toThrow('Failed to commit migration states')
  })

  it.each(['create', 'upgrade'] as const)('checkpoints non-repeatable steps immediately in %s mode', async (mode) => {
    const events: string[] = []
    const client = {
      tx: async (tx: any) => {
        events.push(
          tx._class === core.class.TxApplyIf
            ? tx.txes.map((it: any) => it.attributes.state).join(',')
            : tx.attributes.state
        )
        return { success: true }
      },
      getHierarchy: () => ({ isDerived: () => false, findDomain: () => 'migration' })
    } as unknown as MigrationUpgradeClient
    await tryUpgrade(mode, new Map(), async () => client, 'test', [
      {
        state: 'first',
        repeatableOnCreate: true,
        func: async () => {
          events.push('run first')
        }
      },
      {
        state: 'second',
        repeatableOnCreate: true,
        func: async () => {
          events.push('run second')
        }
      },
      {
        state: 'third',
        func: async () => {
          events.push('run third')
        }
      }
    ])
    expect(events).toEqual(
      mode === 'create'
        ? ['run first', 'run second', 'first,second', 'run third', 'third']
        : ['run first', 'first', 'run second', 'second', 'run third', 'third']
    )
  })
})
