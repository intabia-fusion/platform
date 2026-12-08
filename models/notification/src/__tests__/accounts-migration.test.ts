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
import { Hierarchy, type Domain } from '@hcengineering/core'
import type { MigrationClient } from '@hcengineering/model'
import { migrateAccounts, migrateCollaborators } from '../migration'

jest.mock('../migrations/migrateNotificationsToEmbedded', () => ({}))
jest.mock('../migrations/contextPreviews', () => ({}))
jest.mock('../migrations/previewSnapshots', () => ({}))
jest.mock('../index', () => ({
  DOMAIN_DOC_NOTIFY: 'doc_notify',
  DOMAIN_USER_NOTIFY: 'user_notify',
  DOMAIN_READ_STATE: 'read_state'
}))
jest.mock('@hcengineering/model-activity', () => ({ DOMAIN_ACTIVITY: 'activity' }))
jest.mock('@hcengineering/model-core', () => ({
  DOMAIN_SPACE: 'space',
  getSocialKeyByOldAccount: async () => ({}),
  getUniqueAccountsFromOldAccounts: async (_client: MigrationClient, ids: string[]) => ids
}))

function migrationClient (overrides: Partial<MigrationClient>): MigrationClient {
  const client: MigrationClient = {
    hierarchy: new Hierarchy(),
    logger: { log: jest.fn(), error: jest.fn() },
    migrateState: new Map(),
    find: jest.fn(),
    groupBy: jest.fn(),
    traverse: jest.fn(),
    update: jest.fn(),
    bulk: jest.fn(),
    move: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
    fullReindex: jest.fn(),
    reindex: jest.fn(),
    get model (): never {
      throw new Error('Unexpected access to model')
    },
    get storageAdapter (): never {
      throw new Error('Unexpected access to storageAdapter')
    },
    get accountClient (): never {
      throw new Error('Unexpected access to accountClient')
    },
    get wsIds (): never {
      throw new Error('Unexpected access to wsIds')
    },
    get ctx (): never {
      throw new Error('Unexpected access to ctx')
    }
  }
  return Object.assign(client, overrides)
}

test('migrates account fields and stored collaborators without the legacy mixin in the model', async () => {
  const legacy = {
    _id: 'doc',
    _class: 'class',
    space: 'space',
    'notification:mixin:Collaborators': { collaborators: ['user'] }
  }
  const traverse = jest.fn().mockImplementation(async (domain: string) => {
    let sent = false
    return {
      next: async () => {
        if (sent) return null
        sent = true
        return domain === 'test' ? [legacy] : []
      },
      close: async () => {}
    }
  })
  const groupBy = jest.fn().mockImplementation(async () => new Map())
  const bulk = jest.fn().mockImplementation(async () => {})
  const create = jest.fn().mockImplementation(async () => {})
  const hierarchy = new Hierarchy()
  jest.spyOn(hierarchy, 'domains').mockReturnValue(['test' as Domain])
  const client = migrationClient({ hierarchy, traverse, groupBy, bulk, create })

  await migrateAccounts(client)

  expect(groupBy).toHaveBeenCalledTimes(2)
  expect(traverse).toHaveBeenCalledTimes(3)
  expect(bulk).toHaveBeenCalledWith('test', expect.any(Array))
  expect(create).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ collaborator: 'user' })])
})

test.each([migrateAccounts, migrateCollaborators])(
  'retries collaborator migration after a partial create without losing or duplicating data',
  async (migrate) => {
    const legacy: {
      _id: string
      _class: string
      space: string
      'notification:mixin:Collaborators'?: { collaborators: string[] }
    } = { _id: 'doc', _class: 'class', space: 'space', 'notification:mixin:Collaborators': { collaborators: ['user'] } }
    const saved = new Map<string, object>()
    let fail = true
    const hierarchy = new Hierarchy()
    jest.spyOn(hierarchy, 'domains').mockReturnValue(['test' as Domain])
    const client = migrationClient({
      hierarchy,
      find: jest.fn().mockImplementation(async () => [{ state: 'accounts-to-social-ids-v2' }]),
      traverse: jest.fn().mockImplementation(async (domain: string) => {
        let sent = false
        return {
          next: async () => {
            if (sent) return null
            sent = true
            return domain === 'test' && legacy['notification:mixin:Collaborators'] !== undefined ? [legacy] : []
          },
          close: async () => {}
        }
      }),
      groupBy: jest.fn().mockImplementation(async () => new Map()),
      create: jest.fn().mockImplementation(async (_domain: string, docs: Array<{ _id: string }>) => {
        for (const doc of docs) saved.set(doc._id, doc)
        if (fail) {
          fail = false
          throw new Error('partial create')
        }
      }),
      bulk: jest.fn().mockImplementation(async () => {
        delete legacy['notification:mixin:Collaborators']
      })
    })

    await expect(migrate(client)).rejects.toThrow('partial create')
    expect(legacy['notification:mixin:Collaborators']).toBeDefined()
    await migrate(client)
    expect(legacy['notification:mixin:Collaborators']).toBeUndefined()
    expect(saved.size).toBe(1)
  }
)

test('does not migrate collaborators before account migration succeeds', async () => {
  const traverse = jest.fn()
  const client = migrationClient({ find: jest.fn().mockImplementation(async () => []), traverse })
  await expect(migrateCollaborators(client)).rejects.toThrow('Accounts migration must complete')
  expect(traverse).not.toHaveBeenCalled()
})
