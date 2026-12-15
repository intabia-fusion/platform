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
import {
  AccountRole,
  SocialIdType,
  type Data,
  type Version,
  type AccountUuid,
  type PersonId,
  type WorkspaceMode,
  type WorkspaceUuid
} from '@hcengineering/core'
import { AccountPostgresDbCollection, PostgresAccountDB, PostgresDbCollection } from '../collections/postgres/postgres'
import { type Sql } from 'postgres'
import { AccountEventType } from '../types'
import { isLicenseExpired } from '@hcengineering/server-token'

jest.mock('@hcengineering/server-token', () => ({
  ...jest.requireActual('@hcengineering/server-token'),
  isLicenseExpired: jest.fn(() => false)
}))

interface TestWorkspace {
  uuid: WorkspaceUuid
  mode: WorkspaceMode
  name: string
  createdOn: number
  processingAttempts?: number
  lastProcessingTime?: number
}

const ns = 'global_account'

describe('PostgresDbCollection', () => {
  let mockClient: any
  let collection: PostgresDbCollection<TestWorkspace, 'uuid'>

  beforeEach(() => {
    mockClient = {
      unsafe: jest.fn().mockResolvedValue([]) // Default to empty array result
    }

    collection = new PostgresDbCollection<TestWorkspace, 'uuid'>('workspace', mockClient as Sql, { idKey: 'uuid', ns })
  })

  describe('getTableName', () => {
    it('should return table name with default namespace', () => {
      expect(collection.getTableName()).toBe('global_account.workspace')
    })

    it('should return table name without namespace when ns is empty', () => {
      collection = new PostgresDbCollection<TestWorkspace, 'uuid'>('workspace', mockClient as Sql, {
        idKey: 'uuid',
        ns: ''
      })
      expect(collection.getTableName()).toBe('workspace')
    })

    it('should return table name with custom namespace when ns is provided', () => {
      collection = new PostgresDbCollection<TestWorkspace, 'uuid'>('workspace', mockClient as Sql, {
        idKey: 'uuid',
        ns: 'custom_account'
      })
      expect(collection.getTableName()).toBe('custom_account.workspace')
    })
  })

  describe('find', () => {
    it('should generate simple query', async () => {
      await collection.find({ mode: 'active' as const })

      expect(mockClient.unsafe).toHaveBeenCalledWith('SELECT * FROM global_account.workspace WHERE "mode" = $1', [
        'active'
      ])
    })

    it('should handle $in operator', async () => {
      await collection.find({
        mode: { $in: ['active' as const, 'creating' as const] }
      })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'SELECT * FROM global_account.workspace WHERE "mode" IN ($1, $2)',
        ['active', 'creating']
      )
    })

    it('should handle comparison operators', async () => {
      await collection.find({
        processingAttempts: { $lt: 3 },
        lastProcessingTime: { $gt: 1000 }
      })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'SELECT * FROM global_account.workspace WHERE "processing_attempts" < $1 AND "last_processing_time" > $2',
        [3, 1000]
      )
    })

    it('should apply sort', async () => {
      await collection.find({ mode: 'active' as const }, { lastProcessingTime: 'descending', name: 'ascending' })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'SELECT * FROM global_account.workspace WHERE "mode" = $1 ORDER BY "last_processing_time" DESC, "name" ASC',
        ['active']
      )
    })

    it('should apply limit', async () => {
      await collection.find({ mode: 'active' as const }, undefined, 10)

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'SELECT * FROM global_account.workspace WHERE "mode" = $1 LIMIT 10',
        ['active']
      )
    })

    it('should convert snake_case to camelCase in results', async () => {
      mockClient.unsafe.mockResolvedValue([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          processing_attempts: 1,
          last_processing_time: 1000
        }
      ])

      const result = await collection.find({})

      expect(result).toEqual([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          processingAttempts: 1,
          lastProcessingTime: 1000
        }
      ])
    })
  })

  describe('findOne', () => {
    it('should use find with limit 1', async () => {
      await collection.findOne({ uuid: 'ws1' as WorkspaceUuid })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'SELECT * FROM global_account.workspace WHERE "uuid" = $1 LIMIT 1',
        ['ws1']
      )
    })
  })

  describe('insertOne', () => {
    it('should generate insert query with returning', async () => {
      mockClient.unsafe.mockResolvedValue([{ uuid: 'ws1' }])

      const doc = {
        mode: 'pending-creation' as const,
        name: 'New Workspace'
      }

      await collection.insertOne(doc)

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'INSERT INTO global_account.workspace ("mode", "name") VALUES ($1, $2) RETURNING *',
        ['pending-creation', 'New Workspace']
      )
    })
  })

  describe('updateOne', () => {
    it('should handle simple field updates', async () => {
      await collection.update({ uuid: 'ws1' as WorkspaceUuid }, { mode: 'creating' as const })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'UPDATE global_account.workspace SET "mode" = $1 WHERE "uuid" = $2',
        ['creating', 'ws1']
      )
    })

    it('should handle increment operations', async () => {
      await collection.update({ uuid: 'ws1' as WorkspaceUuid }, { $inc: { processingAttempts: 1 } })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'UPDATE global_account.workspace SET "processing_attempts" = "processing_attempts" + $1 WHERE "uuid" = $2',
        [1, 'ws1']
      )
    })

    it('refuses a query whose values are all undefined', async () => {
      await expect(collection.update({ uuid: undefined }, { mode: 'creating' as const })).rejects.toThrow(
        'without a filter'
      )
      expect(mockClient.unsafe).not.toHaveBeenCalled()
    })
  })

  describe('deleteMany', () => {
    it('should generate delete query', async () => {
      await collection.deleteMany({ mode: 'deleted' as const })

      expect(mockClient.unsafe).toHaveBeenCalledWith('DELETE FROM global_account.workspace WHERE "mode" = $1', [
        'deleted'
      ])
    })

    it('refuses an empty query', async () => {
      await expect(collection.deleteMany({})).rejects.toThrow('without a filter')
      expect(mockClient.unsafe).not.toHaveBeenCalled()
    })
  })

  describe('timestamp field handling', () => {
    beforeEach(() => {
      // Create collection with timestamp fields specified
      collection = new PostgresDbCollection<TestWorkspace, 'uuid'>('workspace', mockClient as Sql, {
        idKey: 'uuid',
        ns,
        timestampFields: ['lastProcessingTime', 'createdOn']
      })
    })

    it('should convert string timestamps to numbers', async () => {
      // Mock database returning string timestamps
      mockClient.unsafe.mockResolvedValue([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          last_processing_time: '1234567890000',
          created_on: '1234567891000'
        }
      ])

      const result = await collection.find({})

      expect(result).toEqual([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          lastProcessingTime: 1234567890000,
          createdOn: 1234567891000
        }
      ])
      expect(typeof result[0].lastProcessingTime).toBe('number')
      expect(typeof result[0].createdOn).toBe('number')
    })

    it('should handle null timestamp values', async () => {
      mockClient.unsafe.mockResolvedValue([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          last_processing_time: null,
          created_on: null
        }
      ])

      const result = await collection.find({})

      expect(result).toEqual([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          lastProcessingTime: null,
          createdOn: null
        }
      ])
    })

    it('should handle invalid timestamp strings', async () => {
      mockClient.unsafe.mockResolvedValue([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          last_processing_time: 'invalid',
          created_on: ''
        }
      ])

      const result = await collection.find({})

      expect(result).toEqual([
        {
          uuid: 'ws1',
          mode: 'active',
          name: 'Test',
          lastProcessingTime: null,
          createdOn: null
        }
      ])
    })
  })
})

describe('AccountPostgresDbCollection', () => {
  let mockClient: any
  let collection: AccountPostgresDbCollection

  beforeEach(() => {
    mockClient = {
      unsafe: jest.fn().mockResolvedValue([])
    }

    collection = new AccountPostgresDbCollection(mockClient as Sql, ns)
  })

  describe('getTableName', () => {
    it('should return correct table name', () => {
      expect(collection.getTableName()).toBe('global_account.account')
    })
  })

  describe('getPasswordsTableName', () => {
    it('should return correct passwords table name', () => {
      expect(collection.getPasswordsTableName()).toBe('global_account.account_passwords')
    })
  })

  describe('find', () => {
    it('should join with passwords table', async () => {
      const mockResult = [
        {
          uuid: 'acc1' as AccountUuid,
          timezone: 'UTC',
          locale: 'en',
          hash: null,
          salt: null
        }
      ]
      mockClient.unsafe.mockResolvedValue(mockResult)

      const result = await collection.find({ uuid: 'acc1' as AccountUuid })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        `SELECT * FROM (
      SELECT
        a.uuid,
        a.timezone,
        a.locale,
        a.automatic,
        a.max_workspaces,
        a.failed_login_attempts,
        a.delete_on,
        a.blocked_on,
        a.consent_accepted_on,
        a.onboarding,
        p.hash,
        p.salt
      FROM global_account.account as a
        LEFT JOIN global_account.account_passwords as p ON p.account_uuid = a.uuid
    ) WHERE "uuid" = $1`,
        ['acc1']
      )
      // Every timestamp column is normalised, so an absent delete_on comes back as null.
      expect(result).toEqual(
        mockResult.map((r) => ({ ...r, deleteOn: null, blockedOn: null, consentAcceptedOn: null }))
      )
    })

    it('selects every column it promises to convert', async () => {
      // The clause lists columns by name: one left out is read as undefined everywhere, which is
      // how blocked_on once slipped past the login guard.
      mockClient.unsafe.mockResolvedValue([])
      await collection.find({ uuid: 'acc1' as AccountUuid })

      const sql: string = mockClient.unsafe.mock.calls[0][0]
      for (const field of collection.timestampFields) {
        const column = String(field)
          .replace(/([A-Z])/g, '_$1')
          .toLowerCase()
        expect(sql).toContain(`a.${column}`)
      }
    })

    it('should convert buffer fields from database', async () => {
      const mockResult = [
        {
          uuid: 'acc1' as AccountUuid,
          timezone: 'UTC',
          locale: 'en',
          hash: { 0: 1, 1: 2, 3: 3 }, // Simulating buffer data from DB
          salt: { 0: 4, 1: 5, 2: 6 }
        }
      ]
      mockClient.unsafe.mockResolvedValue(mockResult)

      const result = await collection.find({ uuid: 'acc1' as AccountUuid })

      expect(result[0].hash).toBeInstanceOf(Buffer)
      expect(result[0].salt).toBeInstanceOf(Buffer)
      expect(Buffer.from(result[0].hash as any).toString('hex')).toBe(Buffer.from([1, 2, 3]).toString('hex'))
      expect(Buffer.from(result[0].salt as any).toString('hex')).toBe(Buffer.from([4, 5, 6]).toString('hex'))
    })

    it('should throw error if querying by password fields', async () => {
      await expect(collection.find({ hash: Buffer.from([]) })).rejects.toThrow(
        'Passwords are not allowed in find query conditions'
      )
      await expect(collection.find({ salt: Buffer.from([]) })).rejects.toThrow(
        'Passwords are not allowed in find query conditions'
      )
    })
  })

  describe('insertOne', () => {
    it('should prevent inserting password fields', async () => {
      const doc = {
        uuid: 'acc1' as AccountUuid,
        hash: Buffer.from([]),
        salt: Buffer.from([])
      }

      await expect(collection.insertOne(doc)).rejects.toThrow('Passwords are not allowed in insert query')
    })

    it('should allow inserting non-password fields', async () => {
      const doc = {
        uuid: 'acc1' as AccountUuid,
        timezone: 'UTC',
        locale: 'en'
      }
      mockClient.unsafe.mockResolvedValue([{ uuid: 'acc1' }])

      await collection.insertOne(doc)

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'INSERT INTO global_account.account ("uuid", "timezone", "locale") VALUES ($1, $2, $3) RETURNING *',
        ['acc1', 'UTC', 'en']
      )
    })
  })

  describe('updateOne', () => {
    it('should prevent updating with password fields in query', async () => {
      await expect(collection.update({ hash: Buffer.from([]) }, { timezone: 'UTC' })).rejects.toThrow(
        'Passwords are not allowed in update query'
      )
    })

    it('should prevent updating password fields', async () => {
      await expect(
        collection.update({ uuid: 'acc1' as AccountUuid }, { hash: Buffer.from([]), salt: Buffer.from([]) })
      ).rejects.toThrow('Passwords are not allowed in update query')
    })

    it('should allow updating non-password fields', async () => {
      await collection.update({ uuid: 'acc1' as AccountUuid }, { timezone: 'UTC', locale: 'en' })

      expect(mockClient.unsafe).toHaveBeenCalledWith(
        'UPDATE global_account.account SET "timezone" = $1, "locale" = $2 WHERE "uuid" = $3',
        ['UTC', 'en', 'acc1']
      )
    })
  })

  describe('deleteMany', () => {
    it('should prevent deleting by password fields', async () => {
      await expect(collection.deleteMany({ hash: Buffer.from([]) })).rejects.toThrow(
        'Passwords are not allowed in delete query'
      )
    })

    it('should allow deleting by non-password fields', async () => {
      await collection.deleteMany({ uuid: 'acc1' as AccountUuid })

      expect(mockClient.unsafe).toHaveBeenCalledWith('DELETE FROM global_account.account WHERE "uuid" = $1', ['acc1'])
    })
  })
})

describe('PostgresAccountDB', () => {
  let mockClient: any
  let accountDb: PostgresAccountDB
  let spyTag: jest.Mock
  let spyValue: any = []

  beforeEach(() => {
    jest.mocked(isLicenseExpired).mockReturnValue(false)
    // Create a spy that returns a Promise
    spyTag = jest.fn().mockImplementation(() => Promise.resolve(spyValue))

    // Create base function that's also a tag function
    const mock: any = Object.assign(spyTag, {
      unsafe: jest.fn().mockResolvedValue([]),
      begin: jest.fn().mockImplementation((callback) => callback(mock))
    })

    mockClient = mock
    accountDb = new PostgresAccountDB(mockClient)
  })

  afterEach(() => {
    spyValue = []
  })

  it('inserts the account row without a seat guard of its own', async () => {
    const insert = jest.spyOn(accountDb.account, 'insertOne').mockResolvedValue('account' as any)
    await expect(accountDb.insertLicensedAccount({ uuid: 'account' as AccountUuid })).resolves.toBeUndefined()
    expect(insert).toHaveBeenCalledTimes(1)
  })

  it('rejects inactive human creation after license expiry but permits technical accounts', async () => {
    jest.mocked(isLicenseExpired).mockReturnValue(true)
    const insert = jest.spyOn(accountDb.account, 'insertOne').mockResolvedValue('account' as any)
    const account = { uuid: 'account' as AccountUuid, blockedOn: Date.now() }
    await expect(accountDb.insertLicensedAccount(account)).rejects.toThrow()
    expect(insert).not.toHaveBeenCalled()
    await expect(accountDb.insertLicensedAccount(account, true)).resolves.toBeUndefined()
    expect(insert).toHaveBeenCalledTimes(1)
  })

  it('rejects inactive email account creation after license expiry', async () => {
    jest.mocked(isLicenseExpired).mockReturnValue(true)
    const insertPerson = jest.spyOn(accountDb.person, 'insertOne')
    await expect(
      accountDb.createEmailAccount({
        email: 'blocked@example.com',
        firstName: 'A',
        lastName: 'B',
        confirmed: false,
        automatic: false,
        consentAccepted: false,
        blocked: true
      })
    ).rejects.toThrow()
    expect(insertPerson).not.toHaveBeenCalled()
  })

  it('allows unblocking when the active account limit is full', async () => {
    jest.spyOn(accountDb.account, 'findOne').mockResolvedValue({ uuid: 'account' as AccountUuid, blockedOn: 1 })
    jest.spyOn(accountDb.account, 'update').mockResolvedValue(undefined as any)
    await expect(accountDb.setLicensedAccountBlocked('account' as AccountUuid, false)).resolves.toBeUndefined()
    expect(mockClient.unsafe).toHaveBeenCalledWith(
      'SELECT uuid FROM global_account.account WHERE uuid = $1 FOR UPDATE',
      ['account']
    )
  })

  describe('createEmailAccount', () => {
    const data = {
      email: 'a@example.com',
      firstName: 'A',
      lastName: 'B',
      confirmed: true,
      automatic: false,
      consentAccepted: false,
      blocked: false
    }

    function mockWrites (existing: any = null): void {
      jest.spyOn(accountDb.socialId, 'findOne').mockResolvedValue(existing)
      jest.spyOn(accountDb.account, 'findOne').mockResolvedValue(null)
      jest.spyOn(accountDb.person, 'insertOne').mockResolvedValue('person-id' as any)
      jest.spyOn(accountDb.person, 'update').mockResolvedValue(undefined as any)
      jest.spyOn(accountDb.socialId, 'insertOne').mockResolvedValue('social-id' as any)
      jest.spyOn(accountDb.socialId, 'update').mockResolvedValue(undefined as any)
      jest.spyOn(accountDb.account, 'insertOne').mockResolvedValue('person-id' as any)
      jest.spyOn(accountDb.accountEvent, 'insertOne').mockResolvedValue(undefined as any)
      jest.spyOn(accountDb.userProfile, 'insertOne').mockResolvedValue(undefined as any)
    }

    test('creates the person, identities and event in one transaction', async () => {
      mockWrites()
      await expect(accountDb.createEmailAccount(data)).resolves.toEqual({ account: 'person-id', socialId: 'social-id' })
      expect(mockClient.begin).toHaveBeenCalledTimes(1)
      expect(jest.spyOn(accountDb.person, 'insertOne')).toHaveBeenCalledWith(
        { firstName: 'A', lastName: 'B' },
        mockClient
      )
      expect(jest.spyOn(accountDb.socialId, 'insertOne')).toHaveBeenCalledWith(
        {
          type: SocialIdType.EMAIL,
          value: data.email,
          personUuid: 'person-id',
          verifiedOn: expect.any(Number)
        },
        mockClient
      )
      expect(jest.spyOn(accountDb.socialId, 'insertOne')).toHaveBeenCalledWith(
        {
          type: SocialIdType.HULY,
          value: 'person-id',
          personUuid: 'person-id',
          verifiedOn: expect.any(Number)
        },
        mockClient
      )
      expect(jest.spyOn(accountDb.account, 'insertOne')).toHaveBeenCalledWith(
        { uuid: 'person-id', automatic: false },
        mockClient
      )
      expect(jest.spyOn(accountDb.accountEvent, 'insertOne')).toHaveBeenCalledWith(
        {
          accountUuid: 'person-id',
          eventType: AccountEventType.ACCOUNT_CREATED,
          time: expect.any(Number)
        },
        mockClient
      )
    })

    test('reuses an existing identity without an account', async () => {
      mockWrites({ _id: 'existing-social', personUuid: 'person-id' })
      await expect(accountDb.createEmailAccount(data)).resolves.toEqual({
        account: 'person-id',
        socialId: 'existing-social'
      })
      expect(jest.spyOn(accountDb.person, 'insertOne')).not.toHaveBeenCalled()
      expect(jest.spyOn(accountDb.socialId, 'update')).toHaveBeenCalledWith(
        { _id: 'existing-social' },
        { verifiedOn: expect.any(Number) },
        mockClient
      )
      expect(jest.spyOn(accountDb.person, 'update')).toHaveBeenCalledWith(
        { uuid: 'person-id' },
        { firstName: 'A', lastName: 'B' },
        mockClient
      )
    })

    test('preserves an already confirmed identity', async () => {
      mockWrites({ _id: 'existing-social', personUuid: 'person-id', verifiedOn: 123 })
      await accountDb.createEmailAccount(data)
      expect(jest.spyOn(accountDb.socialId, 'update')).not.toHaveBeenCalled()
    })

    test('rejects an existing account before creating anything', async () => {
      mockWrites({ _id: 'existing-social', personUuid: 'person-id' })
      ;(accountDb.account.findOne as jest.Mock).mockResolvedValue({ uuid: 'person-id' })
      await expect(accountDb.createEmailAccount(data)).rejects.toThrow('platform:status:AccountAlreadyExists')
      expect(jest.spyOn(accountDb.person, 'update')).not.toHaveBeenCalled()
      expect(jest.spyOn(accountDb.account, 'insertOne')).not.toHaveBeenCalled()
    })
  })

  describe('init', () => {
    it('fails promptly on a permanent error for any migration', async () => {
      jest.useFakeTimers()
      const error = Object.assign(new Error('duplicate'), { code: '23505' })
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockClient.begin.mockRejectedValue(error)
      try {
        const migration = accountDb.migrate('another_migration', 'UPDATE test SET value = 1')
        const result = migration.catch((err) => err)
        await jest.advanceTimersByTimeAsync(5000)
        expect(mockClient.begin).toHaveBeenCalledTimes(1)
        expect(await result).toBe(error)
      } finally {
        jest.useRealTimers()
        jest.restoreAllMocks()
      }
    })

    it.each(['55P03', '40001', 'CONNECTION_CLOSED'])('retries %s and completes', async (code) => {
      jest.useFakeTimers()
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockClient.begin.mockRejectedValueOnce(Object.assign(new Error('temporary'), { code }))
      spyValue = { count: 1 }
      try {
        const migration = accountDb.migrate('another_migration', 'CREATE TABLE test')
        await jest.advanceTimersByTimeAsync(5000)
        await expect(migration).resolves.toBeUndefined()
        expect(mockClient.begin).toHaveBeenCalledTimes(2)
      } finally {
        jest.useRealTimers()
        jest.restoreAllMocks()
      }
    })

    it('observes a migration completed by another opener after a lock conflict', async () => {
      jest.useFakeTimers()
      mockClient.begin.mockRejectedValueOnce(Object.assign(new Error('locked'), { code: '55P03' }))
      spyTag.mockImplementation((query) => {
        if (Array.isArray(query) && query.join('').includes('SELECT identifier, applied_at')) {
          return Promise.resolve([{ applied_at: new Date(), ddl: 'CREATE TABLE test' }])
        }
        return Promise.resolve([])
      })
      try {
        const migration = accountDb.migrate('another_migration', 'CREATE TABLE test')
        await jest.advanceTimersByTimeAsync(5000)
        await expect(migration).resolves.toBeUndefined()
        expect(mockClient.begin).toHaveBeenCalledTimes(2)
        expect(mockClient.unsafe).not.toHaveBeenCalled()
      } finally {
        jest.useRealTimers()
      }
    })

    it('should apply migrations in transaction', async () => {
      spyValue = {
        count: 1
      }
      await accountDb.migrate('test_migration', 'CREATE TABLE test')

      expect(mockClient.begin).toHaveBeenCalled()
      expect(mockClient).toHaveBeenCalledWith(
        'global_account' // Verify schema name
      )
      expect(mockClient.mock.calls[1][0].map((s: string) => s.replace(/\s+/g, ' ')).join('')).toBe(
        ' SELECT applied_at, ddl FROM ._account_applied_migrations WHERE identifier =  AND applied_at IS NOT NULL '
      )
      expect(mockClient.mock.calls[5][0].map((s: string) => s.replace(/\s+/g, ' ')).join('')).toBe(
        ' INSERT INTO ._account_applied_migrations (identifier, ddl, last_processed_at) VALUES (, , NOW()) ON CONFLICT (identifier) DO NOTHING '
      )
      expect(mockClient).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        'test_migration',
        'CREATE TABLE test'
      )
      expect(mockClient.unsafe).toHaveBeenCalledWith('CREATE TABLE test')
    })
  })

  describe('bumpOtpAttempts', () => {
    const otpRow = (attempts: number, code = '123456'): any => ({
      social_id: '42',
      purpose: 'operation',
      code,
      expires_on: '1786004113426',
      created_on: '1786004053426',
      attempts
    })
    const sqlOf = (call: number): string => mockClient.unsafe.mock.calls[call][0].replace(/\s+/g, ' ')
    it('counts guesses on unexpired operation codes and maps the rows', async () => {
      mockClient.unsafe.mockResolvedValueOnce([otpRow(3)])
      const res = await accountDb.bumpOtpAttempts('42' as PersonId)

      expect(mockClient.unsafe).toHaveBeenCalledTimes(1)
      const [, values] = mockClient.unsafe.mock.calls[0]
      expect(sqlOf(0)).toBe(
        'UPDATE global_account.otp SET attempts = attempts + 1 WHERE social_id = $1 AND purpose = $2 AND expires_on > $3 RETURNING *'
      )
      expect(values.slice(0, 2)).toEqual(['42', 'operation'])
      expect(values[2]).toBeGreaterThan(0)
      expect(res).toEqual([
        {
          socialId: '42',
          purpose: 'operation',
          code: '123456',
          expiresOn: 1786004113426,
          createdOn: 1786004053426,
          attempts: 3
        }
      ])
    })
  })

  describe('withOtpIssue', () => {
    it('fails when the social id is gone, and writes nothing', async () => {
      mockClient.unsafe.mockResolvedValueOnce([])

      await expect(accountDb.withOtpIssue('42' as PersonId, 'login', async () => 'never')).rejects.toThrow(
        'Social id 42 not found'
      )

      expect(mockClient.unsafe).toHaveBeenCalledTimes(1)
    })
  })

  describe('payment charge deduplication', () => {
    it.each([
      [
        'recurrent success and confirmation',
        [
          { provider: 'tbank', operation: 'charge_recurrent', status: 'success', payment_id: 'p1', amount: 100 },
          { provider: 'tbank', operation: 'webhook', status: 'CONFIRMED', payment_id: 'p1', amount: 200 }
        ],
        1,
        100
      ],
      [
        'duplicate webhook',
        [
          { provider: 'tbank', operation: 'webhook', status: 'CONFIRMED', payment_id: 'p1', amount: 100 },
          { provider: 'tbank', operation: 'webhook', status: 'CONFIRMED', payment_id: 'p1', amount: 100 }
        ],
        1,
        100
      ],
      [
        'same payment id from different providers',
        [
          { provider: 'tbank', operation: 'webhook', status: 'CONFIRMED', payment_id: 'p1', amount: 100 },
          { provider: 'stripe', operation: 'webhook', status: 'CONFIRMED', payment_id: 'p1', amount: 200 }
        ],
        2,
        300
      ],
      [
        'payments without ids',
        [
          { provider: 'tbank', operation: 'webhook', status: 'CONFIRMED', payment_id: null, amount: 100 },
          { provider: 'tbank', operation: 'webhook', status: 'CONFIRMED', payment_id: null, amount: 200 }
        ],
        2,
        300
      ]
    ])('counts %s in daily and monthly stats', async (_name, rows, charges, amount) => {
      mockClient.unsafe.mockResolvedValue(
        rows.map((row) => ({
          ...row,
          workspace_uuid: 'ws1',
          created_on: Date.UTC(2026, 10, 1)
        }))
      )

      const daily = await accountDb.getPaymentOperationStats(0, Date.UTC(2027, 0, 1))
      expect(daily.totalCharges).toBe(charges)
      expect(daily.totalAmount).toBe(amount)
      expect(daily.workspaces).toEqual([{ workspaceUuid: 'ws1', charges, amount, errors: 0 }])
      const monthly = await accountDb.getPaymentMonthlyStats(0, Date.UTC(2027, 0, 1))
      expect(monthly).toEqual([{ month: '2026-11', charges, amount, errors: 0, cancels: 0, refunds: 0 }])
    })
  })

  it('requests payment rows in chronological order before choosing the charged month', async () => {
    const october = Date.UTC(2026, 9, 31, 23, 59)
    const november = Date.UTC(2026, 10, 1)
    mockClient.unsafe.mockResolvedValue([
      {
        provider: 'tbank',
        operation: 'charge_recurrent',
        status: 'success',
        payment_id: 'month-boundary',
        amount: 100,
        created_on: october
      },
      {
        provider: 'tbank',
        operation: 'webhook',
        status: 'CONFIRMED',
        payment_id: 'month-boundary',
        amount: 200,
        created_on: november
      }
    ])

    const daily = await accountDb.getPaymentOperationStats(october, november + 1000)
    expect(daily.totalCharges).toBe(1)
    expect(daily.totalAmount).toBe(100)
    expect(await accountDb.getPaymentMonthlyStats(october, november + 1000)).toEqual([
      { month: '2026-10', charges: 1, amount: 100, errors: 0, cancels: 0, refunds: 0 },
      { month: '2026-11', charges: 0, amount: 0, errors: 0, cancels: 0, refunds: 0 }
    ])
    for (const [sql] of mockClient.unsafe.mock.calls) {
      expect(sql).toContain('ORDER BY created_on ASC, id ASC')
    }
  })

  it('loads one provider payment with stable paging and bound identifiers', async () => {
    await accountDb.getPaymentOperations({
      provider: 'tbank',
      paymentId: "payment'identifier",
      to: 100,
      limit: 25,
      offset: 25
    })

    const [sql, args] = mockClient.unsafe.mock.calls[0]
    expect(sql).toContain('created_on < $1 AND provider = $2 AND payment_id = $3')
    expect(sql).toContain('ORDER BY created_on DESC, id DESC LIMIT $4 OFFSET $5')
    expect(sql).not.toContain("payment'identifier")
    expect(args).toEqual([100, 'tbank', "payment'identifier", 25, 25])
  })

  // unsafe() bypasses the collection mapping, so these must route through convertToObj
  describe('raw query timestamp conversion', () => {
    it('listAdminActions returns createdOn as a number and strips the window count', async () => {
      mockClient.unsafe.mockResolvedValue([
        { id: 'a1', actor: 'admin', action: 'delete_person', created_on: '1786004113426', total: '7' }
      ])

      const res = await accountDb.listAdminActions({ limit: 10 })

      expect(res.total).toBe(7)
      expect(res.actions[0].createdOn).toBe(1786004113426)
      expect((res.actions[0] as any).total).toBeUndefined()
    })

    it('getPaymentOperations returns createdOn as a number', async () => {
      mockClient.unsafe.mockResolvedValue([{ id: 'op1', provider: 'tbank', created_on: '1786004113426' }])

      const res = await accountDb.getPaymentOperations({})

      expect(res[0].createdOn).toBe(1786004113426)
    })

    it('listAdminActions clamps negative paging', async () => {
      mockClient.unsafe.mockResolvedValue([])

      await accountDb.listAdminActions({ limit: -5, skip: -10 })

      const args = mockClient.unsafe.mock.calls[0][1]
      expect(args).toEqual([1, 0])
    })
  })

  describe('workspace operations', () => {
    const accountId = 'acc1' as AccountUuid
    const workspaceId = 'ws1' as WorkspaceUuid
    const role = AccountRole.Owner

    describe('workspace member operations', () => {
      it('should assign workspace member', async () => {
        await accountDb.assignWorkspace(accountId, workspaceId, role)

        expect(mockClient).toHaveBeenCalledWith('global_account.workspace_members')
        expect(mockClient).toHaveBeenCalledWith(
          [
            'INSERT INTO ',
            ' (workspace_uuid, account_uuid, role) VALUES (',
            ', ',
            ', ',
            ') ON CONFLICT (workspace_uuid, account_uuid) DO NOTHING'
          ],
          expect.anything(),
          workspaceId,
          accountId,
          role
        )
      })

      it('should unassign workspace member', async () => {
        await accountDb.unassignWorkspace(accountId, workspaceId)

        expect(mockClient).toHaveBeenCalledWith('global_account.workspace_members')
        expect(mockClient).toHaveBeenCalledWith(
          ['DELETE FROM ', ' WHERE workspace_uuid = ', ' AND account_uuid = ', ''],
          expect.anything(),
          workspaceId,
          accountId
        )
      })

      it('should update workspace role', async () => {
        await accountDb.updateWorkspaceRole(accountId, workspaceId, role)

        expect(mockClient).toHaveBeenCalledWith('global_account.workspace_members')
        expect(mockClient).toHaveBeenCalledWith(
          ['UPDATE ', ' SET role = ', ' WHERE workspace_uuid = ', ' AND account_uuid = ', ''],
          expect.anything(),
          role,
          workspaceId,
          accountId
        )
      })

      it('should get workspace role', async () => {
        mockClient.unsafe.mockResolvedValue([{ role }])

        await accountDb.getWorkspaceRole(accountId, workspaceId)

        expect(mockClient).toHaveBeenCalledWith('global_account.workspace_members')
        expect(mockClient).toHaveBeenCalledWith(
          ['SELECT role FROM ', ' WHERE workspace_uuid = ', ' AND account_uuid = ', ''],
          expect.anything(),
          workspaceId,
          accountId
        )
      })

      it('should get workspace members', async () => {
        spyValue = [
          { account_uuid: 'acc1', role: AccountRole.Owner },
          { account_uuid: 'acc2', role: AccountRole.Maintainer }
        ]
        mockClient.unsafe.mockResolvedValue(spyValue)

        const result = await accountDb.getWorkspaceMembers(workspaceId)

        expect(mockClient.unsafe).toHaveBeenCalledWith(expect.stringContaining('seat_order'), [workspaceId])

        expect(result).toEqual([
          { person: 'acc1', role: AccountRole.Owner },
          { person: 'acc2', role: AccountRole.Maintainer }
        ])
      })
    })

    describe('getAccountWorkspaces', () => {
      it('should return workspaces with status and converted keys', async () => {
        const mockWorkspaces = [
          {
            uuid: workspaceId,
            name: 'Test',
            url: 'test',
            allowReadOnlyGuest: false,
            password_aging_rule: null,
            created_on: '1234567890000',
            status: {
              mode: 'active',
              version_major: 1,
              version_minor: 0,
              version_patch: 0,
              is_disabled: false,
              last_processing_time: '1234567890000'
            }
          }
        ]
        mockClient.unsafe.mockResolvedValue(mockWorkspaces)

        const res = await accountDb.getAccountWorkspaces(accountId)

        expect(mockClient.unsafe).toHaveBeenCalledWith(expect.any(String), [accountId])
        expect(res[0]).toEqual({
          uuid: workspaceId,
          name: 'Test',
          url: 'test',
          allowReadOnlyGuest: false,
          passwordAgingRule: null,
          createdOn: 1234567890000,
          status: {
            mode: 'active',
            versionMajor: 1,
            versionMinor: 0,
            versionPatch: 0,
            isDisabled: false,
            lastProcessingTime: 1234567890000,
            lastVisit: null
          }
        })
      })
    })

    describe('getPendingWorkspace', () => {
      const version: Data<Version> = { major: 1, minor: 0, patch: 0 }
      const processingTimeoutMs = 5000
      const wsLivenessMs = 300000 // 5 minutes
      const NOW = 1234567890000 // Fixed timestamp

      beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(NOW)
      })

      afterEach(() => {
        jest.restoreAllMocks()
      })

      it('should get pending creation workspace', async () => {
        await accountDb.getPendingWorkspace('', version, 'create', processingTimeoutMs)

        expect(mockClient.unsafe.mock.calls[0][0].replace(/\s+/g, ' ')).toEqual(
          `SELECT
              w.uuid,
              w.name,
              w.url,
              w.data_id,
              w.branding,
              w.location,
              w.region,
              w.created_by,
              w.created_on,
              w.billing_account,
              w.language,
              json_build_object(
                'mode', s.mode,
                'processing_progress', s.processing_progress,
                'version_major', s.version_major,
                'version_minor', s.version_minor,
                'version_patch', s.version_patch,
                'last_processing_time', s.last_processing_time,
                'last_visit', s.last_visit,
                'is_disabled', s.is_disabled,
                'processing_attempts', s.processing_attempts,
                'processing_message', s.processing_message,
                'backup_info', s.backup_info,
                'usage_info', s.usage_info,
                'delete_on', s.delete_on
              ) status
               FROM global_account.workspace as w
               INNER JOIN global_account.workspace_status as s ON s.workspace_uuid = w.uuid
               WHERE s.mode IN ('pending-creation', 'creating')
               AND s.mode <> 'manual-creation'
               AND (s.processing_attempts IS NULL OR s.processing_attempts <= 3)
               AND (s.last_processing_time IS NULL OR s.last_processing_time < $1)
               AND (NOT (s.mode IN ('archiving-pending-backup', 'archiving-backup', 'archiving-pending-clean', 'archiving-clean') OR s.mode IN ('migration-backup', 'migration-pending-backup', 'migration-clean', 'migration-pending-clean') OR s.mode IN ('pending-restore', 'restoring') OR s.mode IN ('pending-deletion', 'deleting')) OR s.backup_lease_until IS NULL OR s.backup_lease_until < $2)
               AND (w.region IS NULL OR w.region = '')
               ORDER BY s.last_visit DESC
               LIMIT 1`.replace(/\s+/g, ' ')
        )
        expect(mockClient.unsafe.mock.calls[0][1]).toEqual([NOW - processingTimeoutMs, NOW])
      })

      it('should get workspace pending upgrade', async () => {
        await accountDb.getPendingWorkspace('', version, 'upgrade', processingTimeoutMs, wsLivenessMs)

        expect(
          mockClient.unsafe.mock.calls[0][0].replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')')
        ).toEqual(
          `SELECT
              w.uuid,
              w.name,
              w.url,
              w.data_id,
              w.branding,
              w.location,
              w.region,
              w.created_by,
              w.created_on,
              w.billing_account,
              w.language,
              json_build_object(
                'mode', s.mode,
                'processing_progress', s.processing_progress,
                'version_major', s.version_major,
                'version_minor', s.version_minor,
                'version_patch', s.version_patch,
                'last_processing_time', s.last_processing_time,
                'last_visit', s.last_visit,
                'is_disabled', s.is_disabled,
                'processing_attempts', s.processing_attempts,
                'processing_message', s.processing_message,
                'backup_info', s.backup_info,
                'usage_info', s.usage_info,
                'delete_on', s.delete_on
              ) status
               FROM global_account.workspace as w
               INNER JOIN global_account.workspace_status as s ON s.workspace_uuid = w.uuid
               WHERE (
                  (
                      (s.is_disabled = FALSE OR s.is_disabled IS NULL)
                      AND (s.mode = 'active' OR s.mode IS NULL)
                      AND (
                          s.version_major < $1
                          OR (s.version_major = $1 AND s.version_minor < $2)
                          OR (s.version_major = $1 AND s.version_minor = $2 AND s.version_patch < $3)
                      )
                      AND s.last_visit > $4
                  )
                  OR
                  (
                      (s.is_disabled = FALSE OR s.is_disabled IS NULL)
                      AND s.mode = 'upgrading'
                  )
               )
               AND s.mode <> 'manual-creation'
               AND (s.processing_attempts IS NULL OR s.processing_attempts <= 3)
               AND (s.last_processing_time IS NULL OR s.last_processing_time < $5)
               AND (NOT (s.mode IN ('archiving-pending-backup', 'archiving-backup', 'archiving-pending-clean', 'archiving-clean') OR s.mode IN ('migration-backup', 'migration-pending-backup', 'migration-clean', 'migration-pending-clean') OR s.mode IN ('pending-restore', 'restoring') OR s.mode IN ('pending-deletion', 'deleting')) OR s.backup_lease_until IS NULL OR s.backup_lease_until < $6)
               AND (w.region IS NULL OR w.region = '')
               ORDER BY s.last_visit DESC
               LIMIT 1`
            .replace(/\s+/g, ' ')
            .replace(/\(\s/g, '(')
            .replace(/\s\)/g, ')')
        )
        expect(mockClient.unsafe.mock.calls[0][1]).toEqual([
          version.major,
          version.minor,
          version.patch,
          NOW - wsLivenessMs,
          NOW - processingTimeoutMs,
          NOW
        ])
      })

      it('should get workspace for all operations', async () => {
        await accountDb.getPendingWorkspace('', version, 'all', processingTimeoutMs, wsLivenessMs)

        expect(
          mockClient.unsafe.mock.calls[0][0].replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')')
        ).toEqual(
          `SELECT
              w.uuid,
              w.name,
              w.url,
              w.data_id,
              w.branding,
              w.location,
              w.region,
              w.created_by,
              w.created_on,
              w.billing_account,
              w.language,
              json_build_object(
                'mode', s.mode,
                'processing_progress', s.processing_progress,
                'version_major', s.version_major,
                'version_minor', s.version_minor,
                'version_patch', s.version_patch,
                'last_processing_time', s.last_processing_time,
                'last_visit', s.last_visit,
                'is_disabled', s.is_disabled,
                'processing_attempts', s.processing_attempts,
                'processing_message', s.processing_message,
                'backup_info', s.backup_info,
                'usage_info', s.usage_info,
                'delete_on', s.delete_on
              ) status
               FROM global_account.workspace as w
               INNER JOIN global_account.workspace_status as s ON s.workspace_uuid = w.uuid
               WHERE (
                  s.mode IN ('pending-creation', 'creating')
                  OR
                  (
                    (
                      (s.is_disabled = FALSE OR s.is_disabled IS NULL)
                      AND (s.mode = 'active' OR s.mode IS NULL)
                      AND (
                        s.version_major < $1
                        OR (s.version_major = $1 AND s.version_minor < $2)
                        OR (s.version_major = $1 AND s.version_minor = $2 AND s.version_patch < $3)
                      )
                      AND s.last_visit > $4
                    )
                    OR
                    (
                      (s.is_disabled = FALSE OR s.is_disabled IS NULL)
                      AND s.mode = 'upgrading'
                    )
                  )
               )
               AND s.mode <> 'manual-creation'
               AND (s.processing_attempts IS NULL OR s.processing_attempts <= 3)
               AND (s.last_processing_time IS NULL OR s.last_processing_time < $5)
               AND (NOT (s.mode IN ('archiving-pending-backup', 'archiving-backup', 'archiving-pending-clean', 'archiving-clean') OR s.mode IN ('migration-backup', 'migration-pending-backup', 'migration-clean', 'migration-pending-clean') OR s.mode IN ('pending-restore', 'restoring') OR s.mode IN ('pending-deletion', 'deleting')) OR s.backup_lease_until IS NULL OR s.backup_lease_until < $6)
               AND (w.region IS NULL OR w.region = '')
               ORDER BY s.last_visit DESC
               LIMIT 1`
            .replace(/\s+/g, ' ')
            .replace(/\(\s/g, '(')
            .replace(/\s\)/g, ')')
        )
        expect(mockClient.unsafe.mock.calls[0][1]).toEqual([
          version.major,
          version.minor,
          version.patch,
          NOW - wsLivenessMs,
          NOW - processingTimeoutMs,
          NOW
        ])
      })

      it('should get workspace for all+backup operations', async () => {
        await accountDb.getPendingWorkspace('', version, 'all+backup', processingTimeoutMs, wsLivenessMs)

        expect(
          mockClient.unsafe.mock.calls[0][0].replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')')
        ).toEqual(
          `SELECT
              w.uuid,
              w.name,
              w.url,
              w.data_id,
              w.branding,
              w.location,
              w.region,
              w.created_by,
              w.created_on,
              w.billing_account,
              w.language,
              json_build_object(
                'mode', s.mode,
                'processing_progress', s.processing_progress,
                'version_major', s.version_major,
                'version_minor', s.version_minor,
                'version_patch', s.version_patch,
                'last_processing_time', s.last_processing_time,
                'last_visit', s.last_visit,
                'is_disabled', s.is_disabled,
                'processing_attempts', s.processing_attempts,
                'processing_message', s.processing_message,
                'backup_info', s.backup_info,
                'usage_info', s.usage_info,
                'delete_on', s.delete_on
              ) status
               FROM global_account.workspace as w
               INNER JOIN global_account.workspace_status as s ON s.workspace_uuid = w.uuid
               WHERE (
                 s.mode IN ('pending-creation', 'creating')
                 OR
                  (
                    (
                      (s.is_disabled = FALSE OR s.is_disabled IS NULL)
                      AND (s.mode = 'active' OR s.mode IS NULL)
                      AND (
                        s.version_major < $1
                        OR (s.version_major = $1 AND s.version_minor < $2)
                        OR (s.version_major = $1 AND s.version_minor = $2 AND s.version_patch < $3)
                      )
                      AND s.last_visit > $4
                    )
                    OR
                    (
                      (s.is_disabled = FALSE OR s.is_disabled IS NULL)
                      AND s.mode = 'upgrading'
                    )
                  )
                 OR
                 s.mode IN (
                   'migration-backup',
                   'migration-pending-backup',
                   'migration-clean',
                   'migration-pending-clean'
                 )
                 OR
                 s.mode IN (
                   'archiving-pending-backup',
                   'archiving-backup',
                   'archiving-pending-clean',
                   'archiving-clean'
                 )
                 OR
                 s.mode IN ('pending-restore', 'restoring')
                 OR
                 s.mode IN ('pending-deletion', 'deleting')
               )
               AND s.mode <> 'manual-creation'
               AND (s.processing_attempts IS NULL OR s.processing_attempts <= 3)
               AND (s.last_processing_time IS NULL OR s.last_processing_time < $5)
               AND (NOT (s.mode IN ('archiving-pending-backup', 'archiving-backup', 'archiving-pending-clean', 'archiving-clean') OR s.mode IN ('migration-backup', 'migration-pending-backup', 'migration-clean', 'migration-pending-clean') OR s.mode IN ('pending-restore', 'restoring') OR s.mode IN ('pending-deletion', 'deleting')) OR s.backup_lease_until IS NULL OR s.backup_lease_until < $6)
               AND (w.region IS NULL OR w.region = '')
               ORDER BY s.last_visit DESC
               LIMIT 1`
            .replace(/\s+/g, ' ')
            .replace(/\(\s/g, '(')
            .replace(/\s\)/g, ')')
        )
        expect(mockClient.unsafe.mock.calls[0][1]).toEqual([
          version.major,
          version.minor,
          version.patch,
          NOW - wsLivenessMs,
          NOW - processingTimeoutMs,
          NOW
        ])
      })

      it('should filter by region when specified', async () => {
        const region = 'us-east-1'
        await accountDb.getPendingWorkspace(region, version, 'create', processingTimeoutMs)

        expect(
          mockClient.unsafe.mock.calls[0][0].replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')')
        ).toEqual(
          `SELECT
              w.uuid,
              w.name,
              w.url,
              w.data_id,
              w.branding,
              w.location,
              w.region,
              w.created_by,
              w.created_on,
              w.billing_account,
              w.language,
              json_build_object(
                'mode', s.mode,
                'processing_progress', s.processing_progress,
                'version_major', s.version_major,
                'version_minor', s.version_minor,
                'version_patch', s.version_patch,
                'last_processing_time', s.last_processing_time,
                'last_visit', s.last_visit,
                'is_disabled', s.is_disabled,
                'processing_attempts', s.processing_attempts,
                'processing_message', s.processing_message,
                'backup_info', s.backup_info,
                'usage_info', s.usage_info,
                'delete_on', s.delete_on
              ) status
               FROM global_account.workspace as w
               INNER JOIN global_account.workspace_status as s ON s.workspace_uuid = w.uuid
               WHERE s.mode IN ('pending-creation', 'creating')
               AND s.mode <> 'manual-creation'
               AND (s.processing_attempts IS NULL OR s.processing_attempts <= 3)
               AND (s.last_processing_time IS NULL OR s.last_processing_time < $1)
               AND (NOT (s.mode IN ('archiving-pending-backup', 'archiving-backup', 'archiving-pending-clean', 'archiving-clean') OR s.mode IN ('migration-backup', 'migration-pending-backup', 'migration-clean', 'migration-pending-clean') OR s.mode IN ('pending-restore', 'restoring') OR s.mode IN ('pending-deletion', 'deleting')) OR s.backup_lease_until IS NULL OR s.backup_lease_until < $2)
               AND region = $3
               ORDER BY s.last_visit DESC
               LIMIT 1`
            .replace(/\s+/g, ' ')
            .replace(/\(\s/g, '(')
            .replace(/\s\)/g, ')')
        )
        expect(mockClient.unsafe.mock.calls[0][1]).toEqual([NOW - processingTimeoutMs, NOW, region])
      })

      // Should also verify update after fetch
      it('should update processing attempts and time after fetch', async () => {
        const wsUuid = 'ws1'
        mockClient.unsafe.mockResolvedValueOnce([{ uuid: wsUuid }])

        await accountDb.getPendingWorkspace('', version, 'create', processingTimeoutMs)

        expect(
          mockClient.unsafe.mock.calls[1][0].replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')')
        ).toEqual(
          `UPDATE global_account.workspace_status
           SET processing_attempts = processing_attempts + 1, "last_processing_time" = $1
           WHERE workspace_uuid = $2`
            .replace(/\s+/g, ' ')
            .replace(/\(\s/g, '(')
            .replace(/\s\)/g, ')')
        )
        expect(mockClient.unsafe.mock.calls[1][1]).toEqual([NOW, wsUuid])
      })

      it('should handle null result', async () => {
        mockClient.unsafe.mockResolvedValueOnce([])

        const result = await accountDb.getPendingWorkspace('', version, 'create', processingTimeoutMs)

        expect(result).toBeUndefined()
      })
    })
  })

  describe('workspace purchase operations', () => {
    // A concurrent webhook retry hits the (payment_id, provider) unique index; the insert must
    // yield the existing row's id instead of throwing.
    describe('createPurchase', () => {
      const purchase: any = {
        workspaceUuid: 'ws-1',
        accountUuid: 'acc-1',
        sku: 'ai-tokens',
        status: 'active',
        paymentId: 'pay-1',
        provider: 'tbank'
      }

      it('returns the inserted id', async () => {
        mockClient.unsafe.mockResolvedValueOnce([{ id: 'new-id' }])
        expect(await accountDb.createPurchase(purchase)).toBe('new-id')
        expect(mockClient.unsafe).toHaveBeenCalledWith(
          expect.stringContaining('ON CONFLICT (payment_id, provider) WHERE payment_id IS NOT NULL DO NOTHING'),
          expect.any(Array)
        )
      })

      it('falls back to the existing row when the insert conflicts', async () => {
        mockClient.unsafe.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'existing-id' }])
        expect(await accountDb.createPurchase(purchase)).toBe('existing-id')
        expect(mockClient.unsafe).toHaveBeenLastCalledWith(expect.stringContaining('SELECT id FROM'), [
          'pay-1',
          'tbank'
        ])
      })

      it('throws when neither insert nor lookup yields a row', async () => {
        mockClient.unsafe.mockResolvedValue([])
        await expect(accountDb.createPurchase(purchase)).rejects.toThrow('failed to create purchase')
      })
    })

    // updatePurchaseStatus must not null out activated_on when called without activatedOn
    // (e.g. a plain status flip) - regression guard for the COALESCE fix.
    describe('updatePurchaseStatus', () => {
      it('uses COALESCE so a missing activatedOn keeps the existing column value', async () => {
        await accountDb.updatePurchaseStatus('purchase-1', 'active')

        expect(mockClient.unsafe).toHaveBeenCalledWith(
          expect.stringContaining('activated_on = COALESCE($3, activated_on)'),
          ['purchase-1', 'active', null]
        )
      })

      it('passes the given activatedOn through as $3', async () => {
        await accountDb.updatePurchaseStatus('purchase-1', 'consumed', 12345)

        expect(mockClient.unsafe).toHaveBeenCalledWith(expect.stringContaining('COALESCE($3, activated_on)'), [
          'purchase-1',
          'consumed',
          12345
        ])
      })
    })
  })

  describe('password operations', () => {
    const accountId = 'acc1' as AccountUuid
    const hash: any = {
      buffer: Buffer.from('hash')
    }
    const salt: any = {
      buffer: Buffer.from('salt')
    }

    it('should set password', async () => {
      await accountDb.setPassword(accountId, hash, salt)

      expect(mockClient).toHaveBeenCalledWith('global_account.account_passwords')
      expect(mockClient).toHaveBeenCalledWith(
        [
          'INSERT INTO ',
          ' (account_uuid, hash, salt) VALUES (',
          ', ',
          '::bytea, ',
          '::bytea) ON CONFLICT (account_uuid) DO UPDATE SET hash = EXCLUDED.hash, salt = EXCLUDED.salt;'
        ],
        expect.anything(),
        accountId,
        hash.buffer,
        salt.buffer
      )
    })

    it('should reset password', async () => {
      await accountDb.resetPassword(accountId)

      expect(mockClient).toHaveBeenCalledWith('global_account.account_passwords')
      expect(mockClient).toHaveBeenCalledWith(
        ['DELETE FROM ', ' WHERE account_uuid = ', ''],
        expect.anything(),
        accountId
      )
    })
  })
})
