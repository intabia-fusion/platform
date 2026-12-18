/* eslint-disable import/first */
//
// Copyright © 2025 Hardcore Engineering Inc.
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

// Query translation bugs checked against a real Postgres (testcontainers).

jest.mock('../version', () => ({
  waitForSchemaVersion: jest.fn().mockResolvedValue(undefined),
  EXPECTED_SCHEMA_VERSION: 10
}))

import core, {
  type AccountUuid,
  type Class,
  ClassifierKind,
  type Client,
  createClient,
  type Doc,
  type Domain,
  DOMAIN_SPACE,
  Hierarchy,
  MeasureMetricsContext,
  ModelDb,
  type Ref,
  type Space,
  SortingOrder,
  TxFactory,
  TxOperations,
  type WorkspaceUuid
} from '@hcengineering/core'
import { type IntlString } from '@hcengineering/platform'
import { type DbAdapter, wrapAdapterToClient } from '@hcengineering/server-core'
import {
  createPostgresAdapter,
  createPostgresTxAdapter,
  getDBClient,
  shutdownPostgres,
  type PostgresClientReference
} from '..'
import { createAttribute, createClass, genMinModel } from './minmodel'
import { createTaskModel, type Task, taskPlugin } from './tasks'
import { withDatabase } from './utils'
import { postgresUrl } from '@hcengineering/test-containers'
import { createDBClient } from '@hcengineering/postgres-base'

interface Tagged extends Doc {
  tags: string[]
  links?: Array<{ _id: string }>
  info?: { note: string }
}

const taggedClass = 'bugs:class:Tagged' as Ref<Class<Tagged>>
const spaceLikeClass = 'bugs:class:SpaceLike' as Ref<Class<Space>>

const txes = genMinModel()
createTaskModel(txes)
txes.push(
  createClass(taggedClass, {
    kind: ClassifierKind.CLASS,
    label: 'Tagged' as IntlString,
    domain: 'test-task' as Domain
  }),
  createAttribute({
    attributeOf: taggedClass,
    name: 'tags',
    type: { _class: core.class.ArrOf, label: 'tags' as IntlString, type: core.class.TypeString } as any
  }),
  createAttribute({
    attributeOf: taggedClass,
    name: 'links',
    type: { _class: core.class.ArrOf, label: 'links' as IntlString, type: core.class.TypeString } as any
  }),
  createClass(spaceLikeClass, {
    kind: ClassifierKind.CLASS,
    label: 'SpaceLike' as IntlString,
    extends: core.class.Space,
    domain: DOMAIN_SPACE
  }),
  createAttribute({
    attributeOf: spaceLikeClass,
    name: 'members',
    type: { _class: core.class.ArrOf, label: 'members' as IntlString, type: core.class.TypeString } as any
  })
)

jest.setTimeout(120000)

describe('postgres query bugs (real database)', () => {
  let baseDbUri: string
  let clientRef: PostgresClientReference
  let client: Client
  let operations: TxOperations
  let serverStorage: DbAdapter | undefined
  let dbUri: string
  let dbUuid: WorkspaceUuid
  let hierarchy: Hierarchy
  let model: ModelDb
  const mctx = new MeasureMetricsContext('bugs', {})

  beforeAll(async () => {
    baseDbUri = await postgresUrl()
    expect(baseDbUri).not.toMatch(/:(5432|5433)\b/)
    clientRef = getDBClient(baseDbUri)
  })

  afterAll(async () => {
    clientRef.close()
    await shutdownPostgres()
  })

  beforeEach(async () => {
    dbUuid = crypto.randomUUID() as WorkspaceUuid
    dbUri = withDatabase(baseDbUri, dbUuid)
    const pg = await clientRef.getClient()
    await pg`CREATE DATABASE ${pg(dbUuid)}`

    hierarchy = new Hierarchy()
    model = new ModelDb(hierarchy)
    for (const t of txes) hierarchy.tx(t)
    for (const t of txes) await model.tx(t)

    const mctx = new MeasureMetricsContext('', {})
    const wsInfo = { uuid: dbUuid, url: dbUri }
    const txStorage = await createPostgresTxAdapter(mctx, hierarchy, dbUri, wsInfo, model)
    await txStorage.init?.(mctx, {})
    for (const t of txes) await txStorage.tx(mctx, t)
    await txStorage.close()

    const ctx = new MeasureMetricsContext('client', {})
    serverStorage = await createPostgresAdapter(ctx, hierarchy, dbUri, wsInfo, model)
    await serverStorage.init?.(ctx, {})
    client = await createClient(async () => wrapAdapterToClient(ctx, serverStorage as DbAdapter, txes))
    operations = new TxOperations(client, core.account.System)
  })

  afterEach(async () => {
    await serverStorage?.close()
  })

  const sp = '' as Ref<Space>

  it('queries scalar booleans with multiple boolean values', async () => {
    const connection = createDBClient(await clientRef.getClient())
    const rows = await connection.execute('SELECT $1::boolean[] AS flags, $2::boolean AS flag', [[true, false], true])
    expect(rows[0]).toMatchObject({ flags: [true, false], flag: true })
    for (const isPrivate of [true, false]) {
      await operations.createDoc(spaceLikeClass, core.space.Space, {
        name: `boolean-${isPrivate}`,
        description: '',
        private: isPrivate,
        members: [],
        archived: false
      })
    }
    const docs = await client.findAll<Space>(spaceLikeClass, { private: { $in: [true, false] } })
    expect(docs.map((doc) => doc.private)).toEqual(expect.arrayContaining([false, true]))
    expect(docs).toHaveLength(2)
  })

  it('passes no rows through an empty $in on text', async () => {
    const domain = 'test-task' as Domain
    await operations.createDoc(
      taskPlugin.class.Task,
      sp,
      { name: 'NULL', description: '', rate: 1 },
      'NULL' as Ref<Task>
    )
    if (serverStorage === undefined) throw new Error('test adapter unavailable')
    await expect(serverStorage.rawFindAll(domain, { _id: { $in: [] } })).resolves.toEqual([])
  })

  it('passes no rows through an empty $in on bigint', async () => {
    if (serverStorage === undefined) throw new Error('test adapter unavailable')
    await expect(serverStorage.rawFindAll('test-task' as Domain, { modifiedOn: { $in: [] } })).resolves.toEqual([])
  })

  it('loads associations with one reserved connection', async () => {
    const association = await operations.findOne(core.class.Association, {})
    if (association === undefined) throw new Error('test fixture unavailable')
    const first = await operations.createDoc(taskPlugin.class.Task, sp, { name: 'first', description: '', rate: 1 })
    const second = await operations.createDoc(taskPlugin.class.Task, sp, { name: 'second', description: '', rate: 2 })
    await operations.createDoc(core.class.Relation, sp, { docA: first, docB: second, association: association._id })
    const url = new URL(dbUri)
    url.searchParams.set('application_name', 'association-test')
    const isolatedUri = url.toString()
    const previousOptions = process.env.POSTGRES_OPTIONS
    process.env.POSTGRES_OPTIONS = JSON.stringify({ max: 1, min: 0 })
    const ctx = new MeasureMetricsContext('association-pool', {})
    let isolated: DbAdapter | undefined
    let ref: PostgresClientReference | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let release: (() => void) | undefined
    try {
      isolated = await createPostgresAdapter(ctx, hierarchy, isolatedUri, { uuid: dbUuid, url: isolatedUri }, model)
      await isolated.init?.(ctx, {})
      ref = getDBClient(isolatedUri)
      ctx.id = 'association-reservation'
      release = isolated.reserveContext?.(ctx.id)
      if (release === undefined) throw new Error('context reservation unavailable')
      const options = {
        unsecured: true as const,
        associations: [[association._id, 1]] as [[typeof association._id, 1]]
      }
      const pending = isolated.findAll(ctx as any, taskPlugin.class.Task, { _id: first }, options)
      const result = await Promise.race([
        pending,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error('association lookup timed out'))
          }, 2000)
        })
      ])
      expect(result[0].$associations?.[association._id + '_b']?.[0]?._id).toBe(second)
    } finally {
      if (previousOptions === undefined) delete process.env.POSTGRES_OPTIONS
      else process.env.POSTGRES_OPTIONS = previousOptions
      clearTimeout(timer)
      release?.()
      if (ref !== undefined) {
        const sql = await ref.getClient()
        await sql.end({ timeout: 0 })
        ref.close()
      }
      await isolated?.close()
    }
  })

  describe('#94 sorting rules for native columns', () => {
    it('orders bigint and boolean columns with scalar and $in cases', async () => {
      for (const [name, isPrivate] of [
        ['a', false],
        ['b', true],
        ['c', false]
      ] as const) {
        await operations.createDoc(spaceLikeClass, core.space.Space, {
          name,
          description: '',
          private: isPrivate,
          members: [],
          archived: false
        })
      }
      const ref = getDBClient(dbUri)
      const pg = await ref.getClient()
      await pg`UPDATE space SET "createdOn" = 1 WHERE data->>'name' = 'b'`
      ref.close()
      const docs = await client.findAll<Space>(spaceLikeClass, {})
      const b = docs.find((doc) => doc.name === 'b') as Space
      const sortCases = [
        { key: 'createdOn', cases: [{ query: b.createdOn, index: 0 }] },
        { key: 'createdOn', cases: [{ query: { $in: [b.createdOn] }, index: 0 }] },
        { key: 'private', cases: [{ query: true, index: 0 }] },
        { key: 'private', cases: [{ query: { $in: [true] }, index: 0 }] }
      ]
      for (const { key, cases } of sortCases) {
        const result = await client.findAll<Space>(
          spaceLikeClass,
          {},
          {
            sort: { [key]: { order: SortingOrder.Ascending, cases } } as any
          }
        )
        expect(result[0]._id).toBe(b._id)
      }
    })
  })

  describe('#35 quote in jsonb literal', () => {
    it('$all by jsonb path with a quote in the value', async () => {
      await operations.createDoc(taggedClass, sp, { tags: ["it's", 'b'] })
      await operations.createDoc(taggedClass, sp, { tags: ['a'] })
      const r = await client.findAll<Tagged>(taggedClass, { tags: { $all: ["it's"] } })
      expect(r.length).toEqual(1)
    })

    it('SQL text in $all value stays a value', async () => {
      await operations.createDoc(taggedClass, sp, { tags: ['a'] })
      const r = await client.findAll<Tagged>(taggedClass, { tags: { $all: ["x']'::jsonb OR true OR '[]"] } })
      expect(r.length).toEqual(0)
    })

    it('object condition without operators with a quote in the value', async () => {
      await operations.createDoc(taggedClass, sp, { tags: [], info: { note: "it's" } })
      await operations.createDoc(taggedClass, sp, { tags: [], info: { note: 'other' } })
      const r = await client.findAll<Tagged>(taggedClass, { info: { note: "it's" } } as any)
      expect(r.length).toEqual(1)
    })
  })

  describe('#36 scalar against a number array', () => {
    it('{arr: 2} finds docs whose number array contains 2', async () => {
      await operations.createDoc(taskPlugin.class.Task, sp, { name: 'a', description: '', arr: [1, 2, 3] })
      await operations.createDoc(taskPlugin.class.Task, sp, { name: 'b', description: '', arr: [4] })
      const r = await client.findAll<Task>(taskPlugin.class.Task, { arr: 2 } as any)
      expect(r.map((it) => it.name)).toEqual(['a'])
    })
  })

  describe('#38 $nin on an array column', () => {
    it('{members: {$nin: [acc]}} does not fail and excludes spaces with acc', async () => {
      const a = 'a1' as AccountUuid
      const b = 'b1' as AccountUuid
      await operations.createDoc(spaceLikeClass, core.space.Space, {
        name: 'with-a',
        description: '',
        private: false,
        members: [a, b],
        archived: false
      })
      await operations.createDoc(spaceLikeClass, core.space.Space, {
        name: 'only-b',
        description: '',
        private: false,
        members: [b],
        archived: false
      })
      const r = await client.findAll<Space>(spaceLikeClass, { members: { $nin: [a] } })
      expect(r.map((it) => it.name)).toEqual(['only-b'])
    })
  })

  describe('FUSIO-1552 value of another type for a real column', () => {
    // Mismatched values are compared as text; a range across types and an object without
    // operators match nothing.
    it('answers instead of failing for every column type', async () => {
      await operations.createDoc(spaceLikeClass, core.space.Space, {
        name: 'a',
        description: '',
        private: false,
        members: ['m1' as AccountUuid],
        archived: false
      })
      await operations.createDoc(spaceLikeClass, core.space.Space, {
        name: 'b',
        description: '',
        private: true,
        members: ['m2' as AccountUuid],
        archived: false
      })
      const cases: Array<[string, any, string[]]> = [
        ['text = number', { space: 0 }, []],
        ['text = boolean', { space: true }, []],
        ['text = object', { space: { name: 'x', values: [] } }, []],
        ['_id = number', { _id: 0 }, []],
        ['text $in numbers', { space: { $in: [0, 1] } }, []],
        ['text $in mixed', { space: { $in: [1, core.space.Space] } }, ['a', 'b']],
        ['text $nin number', { space: { $nin: [0] } }, ['a', 'b']],
        ['text $ne number', { space: { $ne: 0 } }, ['a', 'b']],
        ['bool = string', { private: 'yes' }, []],
        ['bool $in mixed', { private: { $in: ['x', true] } }, ['b']],
        ['bool = object', { private: { name: 'x' } }, []],
        ['bigint = string', { modifiedOn: 'abc' }, []],
        ['bigint $in strings', { modifiedOn: { $in: ['abc'] } }, []],
        ['bigint $in mixed', { modifiedOn: { $in: [1, 'abc'] } }, []],
        ['bigint $ne string', { modifiedOn: { $ne: 'abc' } }, ['a', 'b']],
        ['bigint = object', { modifiedOn: { name: 'x' } }, []],
        ['text[] contains number', { members: 5 }, []],
        ['text[] $in numbers', { members: { $in: [5] } }, []],
        ['text[] $all numbers', { members: { $all: [5] } }, []],
        ['text[] = object', { members: { name: 'x' } }, []],
        ['text[] contains string', { members: 'm1' }, ['a']],
        ['text = array (repeated URL param)', { space: ['x', 'y'] }, []],
        ['bigint $gte NaN (bad date filter)', { modifiedOn: { $gte: NaN } }, []],
        ['bigint = array', { modifiedOn: [1, 2] }, []],
        ['jsonb $gte NaN', { name: { $gte: NaN } }, []],
        ['bigint $gt number', { modifiedOn: { $gt: 5 } }, ['a', 'b']],
        ['bigint $gt numeric string', { modifiedOn: { $gt: '5' } }, []],
        ['text $gt number', { space: { $gt: 5 } }, []],
        ['text $ne object', { space: { $ne: { a: 1 } } }, ['a', 'b']],
        ['text $in objects', { space: { $in: [{ a: 1 }] } }, []],
        ['bigint $ne object', { modifiedOn: { $ne: { a: 1 } } }, ['a', 'b']]
      ]
      const actual: Array<[string, string[] | string]> = []
      for (const [label, query] of cases) {
        try {
          const r = await client.findAll<Space>(spaceLikeClass, query)
          actual.push([label, r.map((it) => it.name).sort()])
        } catch (err: any) {
          actual.push([label, String(err?.message ?? err)])
        }
      }
      expect(actual).toEqual(cases.map(([label, , expected]) => [label, expected]))
    })
  })

  describe('#38 $nin on a jsonb array', () => {
    it('{tags: {$nin: [x]}} excludes docs with x', async () => {
      await operations.createDoc(taggedClass, sp, { tags: ['a', 'b'] })
      await operations.createDoc(taggedClass, sp, { tags: ['c'] })
      const r = await client.findAll<Tagged>(taggedClass, { tags: { $nin: ['a'] } })
      expect(r.map((it) => it.tags)).toEqual([['c']])
    })
  })

  describe('#32 process() merges updates', () => {
    it('does not mutate the first transaction of the caller', async () => {
      const id = await operations.createDoc(taskPlugin.class.Task, sp, { name: 'a', description: '', rate: 1 })
      const factory = new TxFactory(core.account.System)
      const tx1 = factory.createTxUpdateDoc(taskPlugin.class.Task, sp, id, { name: 'b' })
      const tx2 = factory.createTxUpdateDoc(taskPlugin.class.Task, sp, id, { description: 'd' })
      await (serverStorage as DbAdapter).tx(mctx, tx1, tx2)
      expect(tx1.operations).toEqual({ name: 'b' })
      const doc = await client.findOne<Task>(taskPlugin.class.Task, { _id: id })
      expect([doc?.name, doc?.description]).toEqual(['b', 'd'])
    })
  })

  describe('#30 dotted path through an array of objects', () => {
    it("{'links._id': id} finds docs whose links array holds the object", async () => {
      await operations.createDoc(taggedClass, sp, { tags: [], links: [{ _id: 'x' }, { _id: 'y' }] })
      await operations.createDoc(taggedClass, sp, { tags: [], links: [{ _id: 'z' }] })
      const r = await client.findAll<Tagged>(taggedClass, { 'links._id': 'x' } as any)
      expect(r.length).toEqual(1)
    })
  })

  describe('#47 update with an undefined value', () => {
    it('removes the key from the stored document', async () => {
      const id = await operations.createDoc(taggedClass, sp, { tags: ['a'], info: { note: 'n' } })
      await operations.updateDoc(taggedClass, sp, id, { tags: undefined } as any)
      const doc = await client.findOne<Tagged>(taggedClass, { _id: id })
      expect(doc?.tags).toBeUndefined()
      expect(doc?.info).toEqual({ note: 'n' })
    })
  })

  describe('#23 findOne by _id right after createDoc', () => {
    it('returns the document with its _id', async () => {
      const id = await operations.createDoc(taskPlugin.class.Task, sp, { name: 'a', description: '', rate: 1 })
      const byId = await client.findOne<Task>(taskPlugin.class.Task, { _id: id })
      const byName = await client.findOne<Task>(taskPlugin.class.Task, { name: 'a' })
      expect(byId?._id).toEqual(id)
      expect(byName?._id).toEqual(id)
      const all = await client.findAll<Task>(taskPlugin.class.Task, { _id: id })
      expect(all.map((it) => it._id)).toEqual([id])
      await operations.updateDoc(taskPlugin.class.Task, sp, id, { name: 'b' })
      expect((await client.findOne<Task>(taskPlugin.class.Task, { _id: id }))?._id).toEqual(id)
    })
  })

  describe('#61 operations.doneOn on tx', () => {
    it("{objectId, 'operations.doneOn': {$exists: true}} finds only updates that set doneOn", async () => {
      const txStorage = await createPostgresTxAdapter(mctx, hierarchy, dbUri, { uuid: dbUuid, url: dbUri }, model)
      try {
        const factory = new TxFactory(core.account.System)
        const todo = 'todo1' as Ref<Task>
        const done = factory.createTxUpdateDoc(taskPlugin.class.Task, sp, todo, { doneOn: 1 } as any)
        const title = factory.createTxUpdateDoc(taskPlugin.class.Task, sp, todo, { name: 'x' })
        const other = factory.createTxUpdateDoc(taskPlugin.class.Task, sp, 'todo2' as Ref<Task>, { doneOn: 2 } as any)
        await txStorage.tx(mctx, done, title, other)
        const r = await txStorage.findAll(mctx, core.class.TxUpdateDoc, {
          objectId: todo,
          'operations.doneOn': { $exists: true }
        } as any)
        expect(r.map((it) => it._id)).toEqual([done._id])
        const none = await txStorage.findAll(mctx, core.class.TxUpdateDoc, {
          objectId: 'todo3' as Ref<Doc>,
          'operations.doneOn': { $exists: true }
        } as any)
        expect(none.length).toEqual(0)
      } finally {
        await txStorage.close()
      }
    })
  })

  describe('#33 failed bulk update', () => {
    it('rejects tx and leaves the document untouched', async () => {
      const id = await operations.createDoc(taskPlugin.class.Task, sp, { name: 'a', description: '', rate: 1 })
      const bad = new TxFactory(core.account.System).createTxUpdateDoc(taskPlugin.class.Task, sp, id, { name: 'b' })
      bad.modifiedOn = 'not-a-number' as any
      await expect(serverStorage?.tx(mctx, bad)).rejects.toThrow()
      expect((await client.findOne<Task>(taskPlugin.class.Task, { _id: id }))?.name).toEqual('a')
    })
  })
})
