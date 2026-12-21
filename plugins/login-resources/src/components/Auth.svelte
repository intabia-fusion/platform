<!--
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
-->
<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { getCurrentLocation, Loading, navigate, TimeLeft } from '@hcengineering/ui'
  import Label from './internal/Label.svelte'
  import { logIn } from '@hcengineering/workbench'
  import { trackOAuthCompletion } from '@hcengineering/analytics-providers'
  import type { LoginInfoRequest, LoginInfoByToken } from '@hcengineering/account-client'
  import type { Status } from '@hcengineering/platform'
  import platform, { getMetadata, OK, PlatformError, unknownError } from '@hcengineering/platform'
  import { concatLink } from '@hcengineering/core'

  import type { Field } from '../types'
  import {
    afterConfirm,
    getLoginInfoFromQuery,
    getAutoJoinInfo,
    goTo,
    isWorkspaceLoginInfo,
    navigateToWorkspace,
    isLoginInfoRequest
  } from '../utils'
  import Form from './Form.svelte'
  import login from '../plugin'
  import type { IntlString } from '@hcengineering/platform'

  let request: LoginInfoRequest | undefined
  let providerConsent: string | undefined
  let providerLink: { nonce: string, provider: string, stage: string } | undefined
  let linkForm: HTMLFormElement
  let linkAction: string
  let linkData = { code: '' }
  const linkFields: Field[] = [
    { id: 'provider_code', name: 'code', i18n: login.string.EnterCode, inputmode: 'tel', maxLength: 6 }
  ]
  const accountsUrl = getMetadata(login.metadata.AccountsUrl) ?? ''
  let linkCode = false
  let linkMessage: IntlString
  $: linkCode = providerLink?.stage === 'code' || providerLink?.stage === 'invalid'
  $: linkMessage =
    providerLink?.stage === 'invalid'
      ? login.string.OAuthLinkInvalid
      : providerLink?.stage === 'sendFailed'
        ? login.string.OAuthFailed
        : linkCode
          ? login.string.OAuthLinkCode
          : login.string.OAuthLinkPrompt
  async function submitProviderLink (action: 'send' | 'confirm'): Promise<void> {
    linkAction = action
    await tick()
    linkForm.submit()
  }

  let fields: Field[]
  let status: Status = OK
  $: fields =
    request != null
      ? [
          { id: 'first_name', name: 'firstName', i18n: login.string.FirstName },
          { id: 'last_name', name: 'lastName', i18n: login.string.LastName, optional: true }
        ]
      : []
  const formData = {
    firstName: '' as string,
    lastName: '' as string
  }

  onMount(async () => {
    const location = getCurrentLocation()
    const nonce = location.query?.providerLink
    const provider = location.query?.provider
    const stage = location.query?.stage
    if (typeof nonce === 'string' && /^[a-f0-9]{64}$/.test(nonce) && (provider === 'vk' || provider === 'yandex')) {
      providerLink = { nonce, provider, stage: stage ?? 'start' }
      return
    }
    const consent = location.query?.providerConsent
    if (typeof consent === 'string' && consent !== '') {
      providerConsent = consent
      delete location.query?.providerConsent
      navigate(location, true)
      return
    }
    const autoJoinInfo = getAutoJoinInfo()
    let result: LoginInfoByToken | null = null

    try {
      result = await getLoginInfoFromQuery()
    } catch (err: any) {
      if (
        err instanceof PlatformError &&
        [platform.status.TokenExpired, platform.status.TokenNotActive].includes(err.status.code)
      ) {
        status = err.status
        return
      }
    }

    if (
      autoJoinInfo != null &&
      (result == null ||
        isLoginInfoRequest(result) ||
        result.onboarding == null ||
        result.onboarding.stage === 'complete')
    ) {
      goTo('autoJoin')
      return
    }

    trackOAuthCompletion(result)
    await handleLoginInfo(result)
  })

  async function handleLoginInfo (result: LoginInfoByToken): Promise<void> {
    if (result == null) {
      goTo('login', true)
    } else if (isLoginInfoRequest(result)) {
      request = result
    } else {
      await logIn(result)

      if (result.onboarding != null && result.onboarding.stage !== 'complete') {
        const location = getCurrentLocation()
        if (location.query?.inviteId != null) {
          delete location.query.token
          delete location.query.autoJoin
          location.path[1] = 'join'
          location.path.length = 2
          navigate(location, true)
        } else {
          goTo('onboarding', true)
        }
        return
      }

      if (isWorkspaceLoginInfo(result)) {
        navigateToWorkspace(result.workspaceUrl, result, getCurrentLocation().query?.navigateUrl, true)
        return
      }

      await afterConfirm(true, getCurrentLocation().query?.navigateUrl ?? undefined)
    }
  }

  const action = {
    i18n: login.string.Proceed,
    func: async () => {
      try {
        const result = await getLoginInfoFromQuery(formData)
        await handleLoginInfo(result)
      } catch (err: any) {
        if (err instanceof PlatformError) {
          status = err.status
        } else {
          status = unknownError(err)
        }
      }
    }
  }

  const providerConsentAction = {
    i18n: login.string.Proceed,
    func: async () => {
      const accountsUrl = getMetadata(login.metadata.AccountsUrl) ?? ''
      window.location.assign(
        concatLink(
          accountsUrl,
          `/auth/consent?nonce=${encodeURIComponent(providerConsent ?? '')}&agreedPersonalData=true&agreedRules=true`
        )
      )
    }
  }

  let timer: TimeLeft | undefined
</script>

{#if providerLink !== undefined}
  <form
    bind:this={linkForm}
    method="post"
    action={concatLink(accountsUrl, `/auth/${providerLink.provider}/link`)}
    hidden
  >
    <input type="hidden" name="nonce" value={providerLink.nonce} />
    <input type="hidden" name="action" value={linkAction} />
    <input type="hidden" name="code" value={linkCode ? linkData.code : ''} />
  </form>
  <div role="status"><Label label={linkMessage} wrap /></div>
  <Form
    caption={login.string.OAuthLinkTitle}
    {status}
    fields={linkCode ? linkFields : []}
    bind:object={linkData}
    action={{
      i18n: linkCode ? login.string.ConfirmCode : login.string.GetCode,
      func: async () => {
        await submitProviderLink(linkCode ? 'confirm' : 'send')
      }
    }}
    secondaryButtonLabel={linkCode ? login.string.ResendCode : undefined}
    secondaryButtonAction={() => {
      void submitProviderLink('send')
    }}
  />
{:else if providerConsent !== undefined}
  <Form caption={login.string.SignUp} {status} fields={[]} object={{}} action={providerConsentAction} consentRequired />
{:else if status?.code === platform.status.TokenExpired}
  <span class="text ml-8">
    <Label label={login.string.AccessExpired} />
  </span>
{:else if status?.code === platform.status.TokenNotActive}
  <span class="text ml-8">
    <Label label={login.string.AccessNotActive} />
    <TimeLeft
      bind:this={timer}
      time={status.params.notBefore * 1000}
      showHours={true}
      on:timeout={() => {
        console.log('reload due to token inactive')
        window.location.reload()
      }}
    />
  </span>
{:else if request != null}
  <Form caption={login.string.WhatIsYourName} {status} {fields} object={formData} {action} ignoreInitialValidation />
{:else}
  <Loading />
{/if}

<style>
  .text {
    color: var(--login-caption-color, var(--theme-caption-color));
  }
</style>
