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
import {
  generateUuid,
  MeasureMetricsContext,
  newMetrics,
  SocialIdType,
  type AccountUuid,
  type PersonId
} from '@hcengineering/core'
import platform, { addStringsLoader, setMetadata } from '@hcengineering/platform'
import { DummyQueue } from '@hcengineering/server-core'
import { decodeToken, generateToken } from '@hcengineering/server-token'

import { getPasswordState, requestPasswordOtp, savePasswordWithOtp, verifyPasswordOtp } from '../operations'
import { accountId, accountPlugin } from '../plugin'
import type { AccountDB, OTP, OtpIssue, OtpPurpose, SocialId, Workspace } from '../types'
import { hashWithSalt, resolvePasswordAging, verifyPassword } from '../utils'

describe('password OTP', () => {
  const account = generateUuid() as AccountUuid
  const email = 'password-otp@example.com'
  const recipient: SocialId = {
    _id: generateUuid() as PersonId,
    personUuid: account,
    type: SocialIdType.EMAIL,
    value: email,
    key: `email:${email}`,
    verifiedOn: 1
  }
  const session = generateToken(account)
  const ctx = new MeasureMetricsContext('password-otp-test', {}, {}, newMetrics())
  const rows = new Map<OtpPurpose, OTP>()
  let hash: Buffer | null
  let salt: Buffer | null

  const send = jest.fn()
  const findPerson = jest.fn(async () => ({ firstName: 'OTP', lastName: 'Test' }))
  const setPasswordWithGrant = jest.fn(
    async (_account, _socialId, _email, grant: string, nextHash: Buffer, nextSalt: Buffer) => {
      if (rows.get('password-grant')?.code !== grant) return false
      rows.delete('password-grant')
      hash = nextHash
      salt = nextSalt
      return true
    }
  )
  const db = {
    account: {
      findOne: async () => ({ uuid: account, hash, salt }),
      update: jest.fn()
    },
    socialId: {
      find: async () => [recipient],
      findOne: async () => recipient,
      update: jest.fn()
    },
    person: { findOne: findPerson },
    otp: {
      find: async ({ purpose }: { purpose: OtpPurpose }) => (rows.has(purpose) ? [rows.get(purpose)] : []),
      findOne: async () => null,
      deleteMany: jest.fn()
    },
    withOtpIssue: async (_id: string, purpose: OtpPurpose, fn: (issue: OtpIssue) => Promise<unknown>) =>
      await fn({
        socialId: recipient,
        newest: rows.get(purpose),
        replace: async (value) => {
          rows.set(purpose, { ...value, attempts: 0 })
        }
      }),
    verifyPasswordOtp: async (
      recipient: SocialId,
      code: string,
      grant: Pick<OTP, 'code' | 'createdOn' | 'expiresOn'>
    ) => {
      const row = rows.get('password')
      if (row?.code !== code || row.expiresOn <= Date.now()) return false
      rows.delete('password')
      rows.set('password-grant', { ...grant, socialId: recipient._id, purpose: 'password-grant', attempts: 0 })
      return true
    },
    resetEmailOtpMisses: jest.fn(),
    setPasswordWithGrant
  } as unknown as AccountDB

  beforeAll(() => {
    addStringsLoader(accountId, async () => ({
      string: {
        PasswordOtpSubject: 'Password code for {app}',
        PasswordOtpText: '{code}',
        PasswordOtpHTML: '<p>{code}</p>'
      }
    }))
  })

  beforeEach(() => {
    rows.clear()
    jest.clearAllMocks()
    hash = null
    salt = null
    setMetadata(accountPlugin.metadata.ProductName, 'Fusion')
    const producer = new DummyQueue().getProducer(ctx, 'password-otp-test')
    producer.send = send
    setMetadata(accountPlugin.metadata.MailQueue, producer)
  })

  async function sendCode (currentSession: string, address?: string): Promise<string> {
    await requestPasswordOtp(ctx, db, null, currentSession, { email: address })
    const mail = send.mock.calls[0][2][0].data
    expect(mail.to).toBe(email)
    expect(mail.subject).toBe('Password code for Fusion')
    expect(mail.html).toBe(`<p>${mail.text}</p>`)
    expect(mail.text).toMatch(/^\d{6}$/)
    expect(rows.get('password')?.code).toBe(mail.text)
    return mail.text as string
  }

  it('rejects a stale authenticated recipient without sending or consuming a code', async () => {
    await expect(
      requestPasswordOtp(ctx, db, null, session, { expectedEmail: 'old@example.com' })
    ).rejects.toMatchObject({ status: { code: platform.status.Conflict } })
    expect(send).not.toHaveBeenCalled()
    const code = await sendCode(session)
    await expect(
      verifyPasswordOtp(ctx, db, null, session, { code, expectedEmail: 'old@example.com' })
    ).rejects.toMatchObject({ status: { code: platform.status.Conflict } })
    expect(rows.get('password')?.code).toBe(code)
  })

  it('binds authenticated requests to the displayed address and keeps recovery separate', async () => {
    await expect(requestPasswordOtp(ctx, db, null, session, { email, expectedEmail: email })).rejects.toMatchObject({
      status: { code: platform.status.BadRequest }
    })
    await requestPasswordOtp(ctx, db, null, session, { expectedEmail: email })
    expect(send.mock.calls[0][2][0].data.to).toBe(email)
    const code = rows.get('password')?.code as string
    await expect(verifyPasswordOtp(ctx, db, null, session, { code, expectedEmail: email })).resolves.toEqual(
      expect.any(String)
    )
  })

  it('creates a password with one use of the OTP and one use of the grant', async () => {
    expect(await getPasswordState(ctx, db, null, session)).toEqual({ hasPassword: false, email })
    const code = await sendCode(session)
    await expect(
      verifyPasswordOtp(ctx, db, null, session, { code: code === '000000' ? '000001' : '000000' })
    ).rejects.toMatchObject({ status: { code: platform.status.InvalidOtp } })
    const grant = await verifyPasswordOtp(ctx, db, null, session, { code })
    expect(() => decodeToken(grant)).toThrow()
    await expect(verifyPasswordOtp(ctx, db, null, session, { code })).rejects.toMatchObject({
      status: { code: platform.status.InvalidOtp }
    })

    const results = await Promise.allSettled([
      savePasswordWithOtp(ctx, db, null, session, { grant, password: 'First!Password12' }),
      savePasswordWithOtp(ctx, db, null, session, { grant, password: 'Second!Password12' })
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(await getPasswordState(ctx, db, null, session)).toMatchObject({ hasPassword: true })
  })

  it('rejects a weak password without consuming the verified grant', async () => {
    const code = await sendCode(session)
    const grant = await verifyPasswordOtp(ctx, db, null, session, { code })
    setMetadata(accountPlugin.metadata.PasswordStrictness, 'normal')
    try {
      await expect(savePasswordWithOtp(ctx, db, null, session, { grant, password: 'pebble' })).rejects.toMatchObject({
        status: { code: platform.status.PasswordPolicyViolation }
      })
      expect(setPasswordWithGrant).not.toHaveBeenCalled()

      await expect(
        savePasswordWithOtp(ctx, db, null, session, { grant, password: 'First!Password12' })
      ).resolves.toMatchObject({ account })
    } finally {
      setMetadata(accountPlugin.metadata.PasswordStrictness, 'none')
    }
  })

  it('recovers a password from the sign-in flow', async () => {
    salt = Buffer.alloc(32)
    hash = hashWithSalt('Old!Password12', salt)
    const code = await sendCode('', email)
    const grant = await verifyPasswordOtp(ctx, db, null, '', { email, code })
    await expect(savePasswordWithOtp(ctx, db, null, '', { grant, password: 'New!Password12' })).resolves.toMatchObject({
      account
    })
  })

  it('applies a two-day grace period when Postgres returns the rule as a string', async () => {
    const day = 24 * 60 * 60 * 1000
    const event = { time: Date.now() - 4 * day }
    const ageDb = { accountEvent: { find: async () => [event] } } as unknown as AccountDB
    const workspace = { passwordAgingRule: '1' } as unknown as Workspace

    await expect(resolvePasswordAging(ageDb, workspace, account, { authMethod: 'password' })).resolves.toBe('expired')
    event.time = Date.now() - 2 * day
    await expect(resolvePasswordAging(ageDb, workspace, account, { authMethod: 'password' })).resolves.toBe('warn')
  })

  it('rejects expired password codes', async () => {
    const code = await sendCode(session)
    const row = rows.get('password')
    if (row === undefined) throw new Error('Expected a code')
    row.expiresOn = Date.now() - 1
    await expect(verifyPasswordOtp(ctx, db, null, session, { code })).rejects.toMatchObject({
      status: { code: platform.status.InvalidOtp }
    })
  })

  it('keeps the new password when automatic sign-in fails after saving', async () => {
    const code = await sendCode('', email)
    const grant = await verifyPasswordOtp(ctx, db, null, '', { email, code })
    findPerson.mockRejectedValueOnce(new Error('Cannot read person'))
    const password = 'New!Password12'

    await expect(savePasswordWithOtp(ctx, db, null, '', { grant, password })).resolves.toBeNull()
    expect(verifyPassword(password, hash, salt)).toBe(true)
    expect(rows.has('password-grant')).toBe(false)
  })

  it('saves in settings without signing in again', async () => {
    const code = await sendCode(session)
    const grant = await verifyPasswordOtp(ctx, db, null, session, { code })
    const password = 'New!Password12'

    await expect(savePasswordWithOtp(ctx, db, null, session, { grant, password, signIn: false })).resolves.toBeNull()
    expect(verifyPassword(password, hash, salt)).toBe(true)
    expect(findPerson).not.toHaveBeenCalled()
  })
})
