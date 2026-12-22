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

import core from '@hcengineering/core'
import { type MigrationUpgradeClient } from '@hcengineering/model'
import chunter from '@hcengineering/chunter'
import { chunterOperation } from '../migration'
import notification from '@hcengineering/notification'

describe('chunter create upgrades', () => {
  it.each([0, 1, 2])('retries failed transaction %i without duplicates', async (failedTransaction) => {
    const docs: any[] = []
    let transaction = 0
    let fail = true
    const client = {
      findAll: async () => [],
      findOne: async (_class: string, query: any) =>
        docs.find((doc) => doc._class === _class && Object.entries(query).every(([key, value]) => doc[key] === value)),
      getHierarchy: () => ({ isDerived: () => false, findDomain: () => 'test' }),
      tx: async (tx: any) => {
        const txes = tx._class === core.class.TxApplyIf ? tx.txes : [tx]
        if (fail && transaction++ === failedTransaction) {
          if (tx._class === core.class.TxApplyIf) return { success: false }
          throw new Error('transaction failed')
        }
        for (const item of txes) {
          docs.push({ _id: item.objectId, _class: item.objectClass, ...item.attributes })
        }
        return { success: true }
      }
    } as unknown as MigrationUpgradeClient
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(chunterOperation.upgrade(new Map(), async () => client, 'create')).rejects.toThrow()
      expect(
        docs.filter(
          (doc) => doc._class === core.class.MigrationState && doc.state === 'default-channels-read-states-v1'
        )
      ).toHaveLength(0)
      fail = false
      const states = docs.filter((doc) => doc._class === core.class.MigrationState).map((doc) => doc.state)
      await chunterOperation.upgrade(new Map([['chunter', new Set(states)]]), async () => client, 'create')
      expect(docs.filter((doc) => doc._class === chunter.class.Channel)).toHaveLength(2)
      expect(docs.filter((doc) => doc._class === notification.class.ReadState)).toHaveLength(2)
      expect(docs.filter((doc) => doc._class === core.class.MigrationState)).toHaveLength(2)
    } finally {
      error.mockRestore()
      warn.mockRestore()
    }
  })
})
