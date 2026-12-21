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
  checkInvite,
  confirmProviderEmailOtp,
  getEmailSocialId,
  getWorkspaceInvite,
  hasVerifiedEmail,
  joinWithProvider,
  loginOrSignUpWithProvider
} from '@hcengineering/account'
import Koa from 'koa'
import Router from 'koa-router'
import { createHash } from 'node:crypto'
import { type AddressInfo } from 'node:net'

import { registerProviders } from '..'

jest.mock('@hcengineering/account', () => ({
  ...jest.requireActual('@hcengineering/account'),
  checkInvite: jest.fn(),
  getWorkspaceInvite: jest.fn(),
  hasVerifiedEmail: jest.fn(),
  joinWithProvider: jest.fn(),
  cleanEmail: (email: string) => email.toLowerCase().trim(),
  confirmProviderEmailOtp: jest.fn(),
  getEmailSocialId: jest.fn(),
  loginOrSignUpWithProvider: jest.fn(),
  recordAccountAccess: jest.fn()
}))

describe('VK ID and Yandex ID', () => {
  const localFetch = global.fetch.bind(global)
  const env = process.env
  const loggedIn = jest.mocked(loginOrSignUpWithProvider)
  const findEmail = jest.mocked(getEmailSocialId)
  const verifyEmail = jest.mocked(confirmProviderEmailOtp)

  async function withServer (
    test: (base: string, otp: { code: string | null }) => Promise<void>,
    linkedId: object | null = null
  ): Promise<void> {
    const app = new Koa()
    app.use(async (ctx, next) => {
      if (ctx.method === 'POST') {
        const chunks = []
        for await (const chunk of ctx.req) chunks.push(chunk)
        Object.assign(ctx.request, { body: Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString())) })
      }
      await next()
    })
    const router = new Router()
    const otp = { code: null as string | null, createdOn: 0, expiresOn: 0, attempts: 0, misses: 0, missedOn: 0 }
    const db = {
      socialId: {
        findOne: async (key: { type: string, value: string }) =>
          key.type === 'email' ? await findEmail(db as any, key.value) : linkedId
      },
      account: { findOne: jest.fn().mockResolvedValue(null) },
      withEmailOtp: async (_email: string, update: (state: typeof otp) => Promise<unknown>) => await update(otp)
    }
    registerProviders(
      { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as any,
      app,
      router,
      Promise.resolve(db as any),
      'test-secret',
      'https://front.example',
      {}
    )
    app.use(router.routes())
    const server = app.listen(0, '127.0.0.1')
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve)
        server.once('error', reject)
      })
      await test(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, otp)
    } finally {
      if (server.listening) {
        await new Promise<void>((resolve) => {
          server.close(() => {
            resolve()
          })
        })
      }
    }
  }

  function cookies (response: Response): string {
    return response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(';')[0])
      .join('; ')
  }

  beforeEach(() => {
    process.env = {
      ...env,
      ACCOUNTS_URL: 'http://localhost',
      VK_CLIENT_ID: 'vk-test',
      YANDEX_CLIENT_ID: 'yandex-test',
      YANDEX_CLIENT_SECRET: 'yandex-secret'
    }
    loggedIn.mockReset().mockResolvedValue({ account: 'account', token: 'platform-token' } as any)
    findEmail.mockReset().mockResolvedValue(null)
    verifyEmail.mockReset().mockResolvedValue(undefined)
    jest.mocked(getWorkspaceInvite).mockReset().mockResolvedValue(null)
    jest.mocked(hasVerifiedEmail).mockReset().mockResolvedValue(false)
    jest.mocked(joinWithProvider).mockReset()
  })

  afterEach(() => {
    process.env = env
    jest.restoreAllMocks()
  })

  it('only advertises providers with complete settings', async () => {
    delete process.env.YANDEX_CLIENT_SECRET
    await withServer(async (base) => {
      const result = await (await localFetch(base + '/providers')).json()
      expect(result).toContainEqual({ name: 'vk', displayName: 'VK ID' })
      expect(result.map((provider: { name: string }) => provider.name)).not.toContain('yandex')
    })
  })

  it('secures OAuth cookies when TLS is terminated upstream', async () => {
    process.env.ACCOUNTS_URL = 'https://front.example/_account'
    await withServer(async (base) => {
      const result = await localFetch(base + '/auth/vk', { redirect: 'manual' })
      expect(result.status).toBe(302)
      expect(result.headers.getSetCookie()).toEqual(
        expect.arrayContaining([expect.stringMatching(/path=\/_account\/auth;.*samesite=lax;.*secure/i)])
      )
    })
  })

  it.each(['vk', 'yandex'])('exchanges the code for %s on the server', async (provider) => {
    const vk = provider === 'vk'
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'provider-token', ...(vk ? { user_id: 123 } : {}) }))
      .mockResolvedValueOnce(
        Response.json(
          vk
            ? { user: { user_id: '123', email: 'user@example.com' } }
            : { id: '123', client_id: 'yandex-test', default_email: 'user@example.com' }
        )
      )

    await withServer(async (base) => {
      const start = await localFetch(`${base}/auth/${provider}?entry=signup`, { redirect: 'manual' })
      const authorize = new URL(start.headers.get('location') ?? '')
      const state = authorize.searchParams.get('state')
      const data = vk
        ? new URLSearchParams({ payload: JSON.stringify({ state, code: 'code', device_id: 'device' }) })
        : new URLSearchParams({ state: state ?? '', code: 'code' })
      const response = await localFetch(`${base}/auth/${provider}/callback?${data.toString()}`, {
        headers: { cookie: cookies(start) },
        redirect: 'manual'
      })

      expect(response.headers.get('location')).toContain('platform-token')
      expect(response.headers.get('location')).not.toContain('provider-token')
      const form = fetch.mock.calls[0][1]?.body as URLSearchParams
      expect(form.get('redirect_uri')).toBe(`http://localhost/auth/${provider}/callback`)
      expect(
        createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url')
      ).toBe(authorize.searchParams.get('code_challenge'))
      expect(form.get(vk ? 'device_id' : 'client_secret')).toBe(vk ? 'device' : 'yandex-secret')
      expect(loggedIn).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        null,
        undefined,
        '',
        '',
        { type: provider, value: '123' },
        true,
        false
      )
    })
  })

  it.each([false, true])(
    'preserves the original task URL in a regular OAuth success redirect (encoded: %s)',
    async (encoded) => {
      const target = JSON.stringify({ path: ['workbench', 'team', 'tracker', 'TASK-1'], query: { q: 'a%26b' } })
      const navigateUrl = encoded ? encodeURIComponent(target) : target
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(Response.json({ access_token: 'provider-token' }))
        .mockResolvedValueOnce(Response.json({ id: '123', client_id: 'yandex-test' }))
      await withServer(async (base) => {
        const query = new URLSearchParams({ navigateUrl })
        const start = await localFetch(`${base}/auth/yandex?${query.toString()}`, { redirect: 'manual' })
        const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
        const response = await localFetch(`${base}/auth/yandex/callback?code=code&state=${state}`, {
          headers: { cookie: cookies(start) },
          redirect: 'manual'
        })
        const returned = new URL(response.headers.get('location') ?? '')
        expect(returned.pathname).toBe('/login/auth')
        expect(new URLSearchParams(decodeURIComponent(returned.search.slice(1))).get('navigateUrl')).toBe(target)
      })
    }
  )

  it('issues an email code for an existing contact without an account and checks ownership', async () => {
    findEmail.mockResolvedValue({ personUuid: 'existing-contact' } as any)
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'provider-token' }))
      .mockResolvedValueOnce(Response.json({ id: '123', client_id: 'yandex-test', default_email: 'user@example.com' }))
    await withServer(async (base, otp) => {
      const start = await localFetch(base + '/auth/yandex', { redirect: 'manual' })
      const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
      const callback = await localFetch(`${base}/auth/yandex/callback?code=code&state=${state}`, {
        headers: { cookie: cookies(start) },
        redirect: 'manual'
      })
      expect(loggedIn).not.toHaveBeenCalled()
      expect(callback.headers.get('location')).toContain('providerLink=' + state)
      const sent = await localFetch(base + '/auth/yandex/link', {
        method: 'POST',
        body: new URLSearchParams({ nonce: state, action: 'send' }),
        headers: { cookie: cookies(callback), origin: 'https://front.example' },
        redirect: 'manual'
      })
      expect(otp.code).toMatch(/^\d{6}$/)
      expect(sent.headers.get('location')).toContain('stage=code')
      const submit = async (): Promise<Response> =>
        await localFetch(base + '/auth/yandex/link', {
          method: 'POST',
          body: new URLSearchParams({ nonce: state, action: 'confirm', code: '123456' }),
          headers: { cookie: cookies(callback), origin: 'https://front.example' },
          redirect: 'manual'
        })
      const wrongOrigin = await localFetch(base + '/auth/yandex/link', {
        method: 'POST',
        body: new URLSearchParams({ nonce: state, action: 'confirm', code: '123456' }),
        headers: { cookie: cookies(callback), origin: 'https://other.example' },
        redirect: 'manual'
      })
      expect(wrongOrigin.status).toBe(403)
      expect(verifyEmail).not.toHaveBeenCalled()

      verifyEmail.mockRejectedValueOnce(new Error('Invalid email code'))
      const rejected = await submit()
      expect(rejected.headers.get('location')).toContain('stage=invalid')
      expect(loggedIn).not.toHaveBeenCalled()

      const result = await submit()
      expect(verifyEmail).toHaveBeenCalledWith(expect.anything(), 'user@example.com', '123456')
      expect(result.headers.get('location')).toContain('platform-token')
      expect(loggedIn.mock.calls[0][3]).toBe('user@example.com')
    })
  })

  it('returns cancellation to the originating form without calling the provider', async () => {
    const fetch = jest.spyOn(global, 'fetch')
    await withServer(async (base) => {
      const start = await localFetch(base + '/auth/yandex?entry=signup', { redirect: 'manual' })
      const state = new URL(start.headers.get('location') ?? '').searchParams.get('state')
      const callback = base + '/auth/yandex/callback?error=access_denied&state=' + state
      const forged = await localFetch(callback, { redirect: 'manual' })
      expect(forged.headers.get('location')).toBe('https://front.example/login/login?providerError=failed')
      const response = await localFetch(callback, { headers: { cookie: cookies(start) }, redirect: 'manual' })
      expect(response.headers.get('location')).toBe('https://front.example/login/signup?providerError=cancelled')
      expect(fetch).not.toHaveBeenCalled()
    })
  })
  it('lets an already linked user confirm the address of a named invitation', async () => {
    jest.mocked(getWorkspaceInvite).mockResolvedValue({ id: 'invite', email: 'recipient@example.com' } as any)
    jest.mocked(checkInvite).mockResolvedValue('workspace' as any)
    jest.mocked(hasVerifiedEmail).mockResolvedValue(false)
    jest.mocked(joinWithProvider).mockResolvedValueOnce({ account: 'linked-account', token: 'linked-token' } as any)
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'provider-token' }))
      .mockResolvedValueOnce(Response.json({ id: '123', client_id: 'yandex-test' }))
    await withServer(
      async (base) => {
        const start = await localFetch(base + '/auth/yandex?entry=join&inviteId=invite', { redirect: 'manual' })
        const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
        const callback = await localFetch(`${base}/auth/yandex/callback?code=code&state=${state}`, {
          headers: { cookie: cookies(start) },
          redirect: 'manual'
        })
        expect(callback.headers.get('location')).toContain('providerLink=' + state)
        expect(joinWithProvider).not.toHaveBeenCalled()
        const linked = await localFetch(base + '/auth/yandex/link', {
          method: 'POST',
          headers: { cookie: cookies(callback), origin: 'https://front.example' },
          body: new URLSearchParams({ nonce: state, action: 'confirm', code: '123456' }),
          redirect: 'manual'
        })
        expect(linked.headers.get('location')).toContain('linked-token')
        expect(verifyEmail).toHaveBeenCalledWith(expect.anything(), 'recipient@example.com', '123456')
        expect(joinWithProvider).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          null,
          'recipient@example.com',
          '',
          '',
          'invite',
          { type: 'yandex', value: '123' },
          true,
          false
        )
      },
      { personUuid: 'linked-account' }
    )
  })

  it('returns to an automatic invitation with the recipient names after OAuth cancellation', async () => {
    await withServer(async (base) => {
      const start = await localFetch(
        base + '/auth/yandex?entry=join&inviteId=invite&autoJoin&firstName=Anna&lastName=Smith',
        { redirect: 'manual' }
      )
      const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? ''
      const response = await localFetch(`${base}/auth/yandex/callback?error=access_denied&state=${state}`, {
        headers: { cookie: cookies(start) },
        redirect: 'manual'
      })
      const returned = new URL(response.headers.get('location') ?? '')
      expect(returned.pathname).toBe('/login/join')
      expect(returned.searchParams.get('inviteId')).toBe('invite')
      expect(returned.searchParams.has('autoJoin')).toBe(true)
      expect(returned.searchParams.get('firstName')).toBe('Anna')
      expect(returned.searchParams.get('lastName')).toBe('Smith')
    })
  })
})
