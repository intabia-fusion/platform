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
  cleanEmail,
  checkInvite,
  confirmProviderEmailOtp,
  getEmailSocialId,
  getWorkspaceInvite,
  hasVerifiedEmail,
  requestEmailOtp,
  type AccountDB
} from '@hcengineering/account'
import { concatLink, getBranding, SocialIdType, type PersonUuid, type SocialKey } from '@hcengineering/core'
import type { Context } from 'koa'
import { createHash, randomBytes } from 'node:crypto'

import type { AuthProvider } from '.'
import { handleProviderAuth, getHost, providerCookiePath, type AuthState } from './utils'

const ttl = 10 * 60 * 1000
const vkOrigin = 'https://id.vk.ru'
const fallback: PendingAuth = { entry: 'login', verifier: '', createdOn: 0 }

interface Profile {
  id: string
  email?: string
  first: string
  last: string
}

interface PendingAuth extends AuthState {
  verifier: string
  entry: string
  createdOn: number
  firstName?: string
  lastName?: string
}

interface PendingLink {
  auth: PendingAuth
  profile: Profile
  email: string
  invite: boolean
  linkedPerson?: PersonUuid
}

function stringValue (value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function identifier (value: unknown): string {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : stringValue(value)
  if (!/^\d+$/.test(id)) throw new Error('Invalid provider user ID')
  return id
}

async function providerJson (url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error('Provider request failed')
  const data = await response.json()
  if (data == null || typeof data !== 'object' || Array.isArray(data) || 'error' in data) {
    throw new Error('Invalid provider response')
  }
  return data
}

function postForm (url: string, params: URLSearchParams | Record<string, string>): Promise<Record<string, unknown>> {
  return providerJson(url, { method: 'POST', body: new URLSearchParams(params) })
}

function callbackParams (query: Record<string, unknown>, provider: string): Record<string, unknown> {
  const payload = stringValue(query.payload)
  if (provider === 'vk' && payload !== '') {
    try {
      const data = JSON.parse(payload)
      if (data != null && typeof data === 'object' && !Array.isArray(data)) return data
    } catch {
      return {}
    }
  }
  return query
}

async function getProfile (
  name: string,
  params: URLSearchParams,
  callback: Record<string, unknown>,
  clientSecret: string
): Promise<Profile> {
  if (name === 'vk') {
    const device = stringValue(callback.device_id)
    if (device === '') throw new Error('Missing VK device ID')
    params.set('device_id', device)
    params.set('state', stringValue(callback.state))
    const token = await postForm(vkOrigin + '/oauth2/auth', params)
    const accessToken = stringValue(token.access_token)
    if (accessToken === '' || (token.state !== undefined && token.state !== callback.state)) {
      throw new Error('Invalid VK token response')
    }
    const { user } = await postForm(vkOrigin + '/oauth2/user_info', {
      client_id: params.get('client_id') ?? '',
      access_token: accessToken
    })
    if (user == null || typeof user !== 'object') throw new Error('Invalid VK profile')
    const profile = user as Record<string, unknown>
    const id = identifier(profile.user_id)
    if (token.user_id !== undefined && identifier(token.user_id) !== id) throw new Error('Wrong VK user ID')
    return {
      id,
      email: stringValue(profile.email).slice(0, 320),
      first: stringValue(profile.first_name).slice(0, 128),
      last: stringValue(profile.last_name).slice(0, 128)
    }
  }

  params.set('client_secret', clientSecret)
  const token = await postForm('https://oauth.yandex.ru/token', params)
  const accessToken = stringValue(token.access_token)
  if (accessToken === '') throw new Error('Invalid Yandex token response')
  const profile = await providerJson('https://login.yandex.ru/info?format=json', {
    headers: { Authorization: 'OAuth ' + accessToken }
  })
  if (profile.client_id !== params.get('client_id')) throw new Error('Wrong Yandex app ID')
  return {
    id: identifier(profile.id),
    email: stringValue(profile.default_email).slice(0, 320),
    first: stringValue(profile.first_name).slice(0, 128),
    last: stringValue(profile.last_name).slice(0, 128)
  }
}

function registerOAuth (
  config: { name: 'vk' | 'yandex', displayName: string, authorize: string, scope: string, type: SocialIdType },
  clientId: string,
  clientSecret = ''
): AuthProvider {
  return (log, _passport, router, accountsUrl, dbPromise, frontUrl, brandings, signUpDisabled) => {
    if (clientId === '' || (config.name === 'yandex' && clientSecret === '')) return

    const { name, type, scope, displayName } = config
    const basePath = '/auth/' + name
    const callbackPath = basePath + '/callback'
    const redirectUri = concatLink(accountsUrl, callbackPath)
    const cookieOptions = {
      signed: true,
      httpOnly: true,
      sameSite: 'lax' as 'lax' | 'none',
      secure: new URL(accountsUrl).protocol === 'https:',
      path: providerCookiePath(accountsUrl)
    }

    const linkCookieOptions = {
      ...cookieOptions,
      sameSite: cookieOptions.secure ? ('none' as const) : cookieOptions.sameSite
    }

    function readCookie<T> (ctx: Context, key: string, nonce: string): T | undefined {
      if (!/^[a-f0-9]{64}$/.test(nonce)) return
      setCookieTransport(ctx)
      const value = ctx.cookies.get(key + nonce, cookieOptions)
      if (value !== undefined) {
        try {
          return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
        } catch {}
      }
    }

    function setCookieTransport (ctx: Context): void {
      // TLS can terminate at the ingress. ACCOUNTS_URL is the browser-facing URL.
      ;(ctx.cookies as typeof ctx.cookies & { secure: boolean }).secure = cookieOptions.secure
    }

    function writeCookie (ctx: Context, key: string, nonce: string, data: object, options = cookieOptions): void {
      setCookieTransport(ctx)
      const value = Buffer.from(JSON.stringify(data)).toString('base64url')
      ctx.cookies.set(key + nonce, value, { ...options, maxAge: ttl })
    }

    const authCookie = 'oauth-start-' + name + '-'
    const linkCookie = 'oauth-link-' + name + '-'

    function redirectToForm (ctx: Context, auth: PendingAuth, error?: string): void {
      const url = new URL(concatLink(getBranding(brandings, auth.branding)?.front ?? frontUrl, '/login/' + auth.entry))
      if (auth.inviteId != null) url.searchParams.set('inviteId', auth.inviteId)
      if (auth.autoJoin === true) {
        url.searchParams.set('autoJoin', '')
        if (auth.firstName !== undefined) url.searchParams.set('firstName', auth.firstName)
        if (auth.lastName !== undefined) url.searchParams.set('lastName', auth.lastName)
      }
      if (auth.navigateUrl != null) url.searchParams.set('navigateUrl', auth.navigateUrl)
      if (error !== undefined) url.searchParams.set('providerError', error)
      ctx.redirect(url.toString())
    }

    function redirectToLink (ctx: Context, auth: PendingAuth, stage: string): void {
      const url = new URL(concatLink(getBranding(brandings, auth.branding)?.front ?? frontUrl, '/login/auth'))
      url.searchParams.set('providerLink', auth.consentState ?? '')
      url.searchParams.set('provider', name)
      url.searchParams.set('stage', stage)
      ctx.redirect(url.toString())
    }

    async function finish (
      ctx: Context,
      db: AccountDB,
      auth: PendingAuth,
      profile: Profile,
      verifiedEmail?: string
    ): Promise<void> {
      // Only the email independently verified by the platform can match an account or an invite.
      const socialKey: SocialKey = { type, value: profile.id }
      const target = await handleProviderAuth(
        log,
        db,
        brandings,
        frontUrl,
        name,
        encodeURIComponent(
          JSON.stringify({
            branding: auth.branding,
            inviteId: auth.inviteId,
            autoJoin: auth.autoJoin,
            navigateUrl: auth.navigateUrl
          })
        ),
        {},
        verifiedEmail,
        profile.first,
        profile.last,
        socialKey,
        signUpDisabled,
        ctx,
        cookieOptions.path
      )
      if (target === '') redirectToForm(ctx, auth, 'failed')
      else ctx.redirect(target)
    }

    router.get(basePath, (ctx) => {
      const nonce = randomBytes(32).toString('hex')
      const host = getHost(ctx.request.headers)
      const entry = stringValue(ctx.query.entry)
      const inviteId = stringValue(ctx.query.inviteId).slice(0, 512)
      const navigateUrl = stringValue(ctx.query.navigateUrl).slice(0, 512)
      const autoJoin = ctx.query.autoJoin !== undefined
      const auth: PendingAuth = {
        consentState: nonce,
        createdOn: Date.now(),
        verifier: randomBytes(32).toString('base64url'),
        entry:
          autoJoin && inviteId !== '' ? 'join' : ['signup', 'login-password', 'join'].includes(entry) ? entry : 'login',
        branding: host === undefined ? undefined : brandings[host]?.key,
        inviteId: inviteId === '' ? undefined : inviteId,
        autoJoin,
        firstName: autoJoin && typeof ctx.query.firstName === 'string' ? ctx.query.firstName.slice(0, 128) : undefined,
        lastName: autoJoin && typeof ctx.query.lastName === 'string' ? ctx.query.lastName.slice(0, 128) : undefined,
        navigateUrl: navigateUrl === '' ? undefined : navigateUrl
      }
      writeCookie(ctx, authCookie, nonce, auth)
      const url = new URL(config.authorize)
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        scope,
        state: nonce,
        code_challenge: createHash('sha256').update(auth.verifier).digest('base64url'),
        code_challenge_method: 'S256'
      }).toString()
      ctx.redirect(url.toString())
    })

    router.get(callbackPath, async (ctx) => {
      const callback = callbackParams(ctx.query, name)
      const nonce = stringValue(callback.state)
      const auth = readCookie<PendingAuth>(ctx, authCookie, nonce)
      if (auth?.consentState !== nonce || Date.now() - auth.createdOn >= ttl) {
        redirectToForm(ctx, fallback, 'failed')
        return
      }
      ctx.cookies.set(authCookie + nonce, null, cookieOptions)
      if (callback.error === 'access_denied' || callback.type === 'cancel') {
        redirectToForm(ctx, auth, 'cancelled')
        return
      }

      try {
        const code = stringValue(callback.code)
        if (code === '') throw new Error('Missing authorization code')
        const profile = await getProfile(
          name,
          new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: clientId,
            redirect_uri: redirectUri,
            code,
            code_verifier: auth.verifier
          }),
          callback,
          clientSecret
        )
        const db = await dbPromise
        const linked = await db.socialId.findOne({ type, value: profile.id })
        const invite =
          auth.inviteId != null && auth.autoJoin !== true ? await getWorkspaceInvite(db, auth.inviteId) : null
        if (invite != null) await checkInvite(log, invite)
        const inviteEmail = cleanEmail(invite?.email ?? '')
        if (linked != null && (inviteEmail === '' || (await hasVerifiedEmail(db, linked.personUuid, inviteEmail)))) {
          await finish(ctx, db, auth, profile)
          return
        }

        const email = inviteEmail !== '' ? inviteEmail : cleanEmail(profile.email ?? '')
        const emailIdentity = email === '' ? null : await getEmailSocialId(db, email)
        if (linked != null && emailIdentity != null && linked.personUuid !== emailIdentity.personUuid) {
          redirectToForm(ctx, auth, 'failed')
          return
        }
        if (inviteEmail !== '' || emailIdentity != null) {
          const pending: PendingLink = {
            auth,
            profile: { ...profile, email: undefined },
            email,
            invite: inviteEmail !== '',
            linkedPerson: linked?.personUuid
          }
          writeCookie(ctx, linkCookie, nonce, pending, linkCookieOptions)
          redirectToLink(ctx, auth, 'start')
        } else {
          await finish(ctx, db, auth, profile)
        }
      } catch {
        log.info('OAuth provider callback failed', { provider: name })
        redirectToForm(ctx, auth, 'failed')
      }
    })

    router.post(basePath + '/link', async (ctx) => {
      const body = ctx.request.body as Record<string, unknown> | undefined
      const nonce = stringValue(body?.nonce)
      const pending = readCookie<PendingLink>(ctx, linkCookie, nonce)
      if (pending?.auth.consentState !== nonce || Date.now() - pending.auth.createdOn >= ttl) {
        redirectToForm(ctx, fallback, 'failed')
        return
      }

      const { auth, profile, email } = pending
      const branding = getBranding(brandings, auth.branding)
      // The form can post from another site. Only the frontend selected at OAuth start can submit it.
      if (ctx.get('origin') !== new URL(branding?.front ?? frontUrl).origin) {
        ctx.throw(403)
      }
      const code = stringValue(body?.code)
      try {
        const db = await dbPromise
        if (pending.linkedPerson !== undefined) {
          const linked = await db.socialId.findOne({ type, value: profile.id })
          const emailIdentity = await getEmailSocialId(db, email)
          if (
            linked?.personUuid !== pending.linkedPerson ||
            (emailIdentity !== null && emailIdentity.personUuid !== pending.linkedPerson)
          ) {
            ctx.cookies.set(linkCookie + nonce, null, linkCookieOptions)
            redirectToForm(ctx, auth, 'failed')
            return
          }
        }
        if (body?.action === 'send') {
          const allowSignUp = pending.invite || (signUpDisabled !== true && auth.autoJoin !== true)
          await requestEmailOtp(log, db, branding ?? null, '', { email }, allowSignUp)
          redirectToLink(ctx, auth, 'code')
          return
        }

        await confirmProviderEmailOtp(db, email, code)
        ctx.cookies.set(linkCookie + nonce, null, linkCookieOptions)
        await finish(ctx, db, auth, profile, email)
      } catch {
        redirectToLink(ctx, auth, body?.action === 'send' ? 'sendFailed' : 'invalid')
      }
    })

    return { name, displayName }
  }
}

export const registerVk: AuthProvider = (...args) =>
  registerOAuth(
    {
      name: 'vk',
      displayName: 'VK ID',
      authorize: vkOrigin + '/authorize',
      scope: 'vkid.personal_info email',
      type: SocialIdType.VK
    },
    process.env.VK_CLIENT_ID?.trim() ?? ''
  )(...args)

export const registerYandex: AuthProvider = (...args) =>
  registerOAuth(
    {
      name: 'yandex',
      displayName: 'Яндекс ID',
      authorize: 'https://oauth.yandex.ru/authorize',
      scope: 'login:info login:email',
      type: SocialIdType.YANDEX
    },
    process.env.YANDEX_CLIENT_ID?.trim() ?? '',
    process.env.YANDEX_CLIENT_SECRET ?? ''
  )(...args)
