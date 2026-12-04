<!--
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
-->
<script lang="ts">
  import {
    Form,
    LoginAppBase,
    confirmEmailOtp,
    doLogin,
    loginRes,
    requestEmailOtp
  } from '@hcengineering/login-resources'
  import { OK, Severity, Status, getMetadata, setMetadata, translate } from '@hcengineering/platform'
  import presentation, { decodeTokenPayload, isAdminUser, isBillingAdminUser } from '@hcengineering/presentation'
  import { Loading, location, themeStore } from '@hcengineering/ui'
  import { onMount } from 'svelte'

  import adminRes from '../plugin'
  import { getAccountClient, hasAdminSession } from '../utils'
  import AdminPanel from './AdminPanel.svelte'
  import AdminSessionGate from './AdminSessionGate.svelte'

  // Fresh page load has no token metadata: restore session from auth cookie,
  // else render the login form in place (successful login populates the token).
  let token: string | undefined = getMetadata(presentation.metadata.Token) || undefined
  let restoring: boolean = token == null

  onMount(async () => {
    if (token == null) {
      try {
        const info = await getAccountClient(null).getAdminLoginInfo()
        if (info != null && 'token' in info && info.token != null) {
          setMetadata(presentation.metadata.Token, info.token)
          token = info.token
        }
      } catch (err: any) {
        // not logged in - fall through to login form
      }
    }
    restoring = false
  })

  $: void translate(adminRes.string.AdminPanelTitle, {}, $themeStore.language).then((title) => {
    document.title = title
  })

  $: if ($location !== undefined && !restoring) {
    token = getMetadata(presentation.metadata.Token) || undefined
  }

  // Logged in but neither full admin nor read-only billing admin. This is also what an
  // impersonation session looks like on the way back, so try the auth cookie before bailing out.
  $: notAdmin = !restoring && token != null && !isAdminUser() && !isBillingAdminUser()
  $: if (notAdmin) {
    void restoreFromCookie()
  }

  let cookieRestoreTried = false
  async function restoreFromCookie (): Promise<void> {
    if (cookieRestoreTried) {
      setMetadata(presentation.metadata.Token, '')
      token = undefined
      return
    }
    cookieRestoreTried = true
    try {
      const info = await getAccountClient(null).getAdminLoginInfo()
      if (info != null && 'token' in info && info.token != null) {
        setMetadata(presentation.metadata.Token, info.token)
        token = info.token
        return
      }
    } catch (err: any) {
      // fall through to the login form
    }
    setMetadata(presentation.metadata.Token, '')
    token = undefined
  }

  // Second factor: every admin RPC refuses a token without a fresh `mfaAt`.
  let sessionTick = 0
  $: hasSession = sessionTick >= 0 && token != null && hasAdminSession()
  $: expiredAdminLogin = token != null && !hasSession && decodeTokenPayload(token).extra?.adminSession === 'true'

  let method: 'password' | 'otp' = 'password'
  let codeSent = false
  let status: Status = OK
  const form = { email: '', password: '', code: '' }

  const passwordFields = [
    {
      id: 'email',
      name: 'email',
      i18n: loginRes.string.Email,
      inputmode: 'email' as const,
      testId: 'admin-login-email'
    },
    {
      id: 'current-password',
      name: 'password',
      i18n: loginRes.string.Password,
      password: true,
      testId: 'admin-login-password'
    }
  ]
  const emailFields = [
    {
      id: 'email',
      name: 'email',
      i18n: loginRes.string.Email,
      inputmode: 'email' as const,
      testId: 'admin-login-email'
    }
  ]
  const codeFields = [{ id: 'otp-code', name: 'code', i18n: adminRes.string.OtpCode, testId: 'admin-login-code' }]

  const switchToPassword = {
    i18n: loginRes.string.LoginWithPassword,
    func: () => {
      method = 'password'
      codeSent = false
      status = OK
    }
  }
  const resendCode = {
    i18n: adminRes.string.SendCode,
    func: () => {
      void sendCode()
    }
  }
  const switchToCode = {
    i18n: loginRes.string.LoginWithCode,
    func: () => {
      method = 'otp'
      codeSent = false
      status = OK
    }
  }

  async function completeLogin (newToken: string): Promise<void> {
    await getAccountClient(newToken).setCookie()
    setMetadata(presentation.metadata.Token, newToken)
    token = newToken
    cookieRestoreTried = false
  }

  async function accept (newToken: string | undefined): Promise<void> {
    const extra = newToken == null ? undefined : decodeTokenPayload(newToken).extra
    if (newToken == null || (extra?.admin !== 'true' && extra?.billingAdmin !== 'true')) {
      status = new Status(Severity.ERROR, adminRes.string.ActionFailed, {})
      return
    }
    await completeLogin(newToken)
  }

  async function passwordLogin (): Promise<void> {
    const [next, info] = await doLogin(form.email.trim(), form.password)
    status = next
    if (info != null) await accept(info.token)
  }

  async function sendCode (): Promise<void> {
    const [next, info] = await requestEmailOtp(form.email.trim())
    status = next
    if (info?.sent === true) codeSent = true
  }

  async function confirmCode (): Promise<void> {
    const [next, info] = await confirmEmailOtp(form.email.trim(), form.code.trim())
    status = next
    if (info != null) await accept(info.token)
  }
</script>

{#if restoring}
  <Loading />
{:else if token == null || expiredAdminLogin}
  <LoginAppBase>
    <svelte:fragment slot="form-content">
      {#if method === 'password'}
        <Form
          caption={loginRes.string.LogIn}
          {status}
          fields={passwordFields}
          object={form}
          action={{ i18n: loginRes.string.LogIn, func: passwordLogin }}
          bottomActions={[switchToCode]}
          ignoreInitialValidation
          testId="admin-login-submit"
        />
      {:else if !codeSent}
        <Form
          caption={loginRes.string.LogIn}
          {status}
          fields={emailFields}
          object={form}
          action={{ i18n: loginRes.string.GetCode, func: sendCode }}
          bottomActions={[switchToPassword]}
          ignoreInitialValidation
          testId="admin-login-send-code"
        />
      {:else}
        <Form
          caption={loginRes.string.LogIn}
          hint={adminRes.string.OtpSent}
          {status}
          fields={codeFields}
          object={form}
          action={{ i18n: adminRes.string.Confirm, func: confirmCode }}
          bottomActions={[resendCode, switchToPassword]}
          ignoreInitialValidation
          testId="admin-login-confirm-code"
        />
      {/if}
    </svelte:fragment>
  </LoginAppBase>
{:else if notAdmin}
  <Loading />
{:else if !hasSession}
  <AdminSessionGate
    on:opened={() => {
      token = getMetadata(presentation.metadata.Token) || undefined
      sessionTick++
    }}
  />
{:else}
  <AdminPanel />
{/if}
