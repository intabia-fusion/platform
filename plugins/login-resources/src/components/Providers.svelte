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
  import { concatLink } from '@hcengineering/core'
  import platform, { getMetadata } from '@hcengineering/platform'
  import type { ProviderInfo } from '@hcengineering/account-client'
  import type { AnySvelteComponent } from '@hcengineering/ui'
  import { getCurrentLocation } from '@hcengineering/ui'

  import Label from './internal/Label.svelte'
  import { Analytics } from '@hcengineering/analytics'
  import { onMount } from 'svelte'
  import login from '../plugin'
  import { getProviders } from '../utils'
  import Github from './icons/Github.svelte'
  import Google from './icons/Google.svelte'
  import OpenId from './icons/OpenId.svelte'
  import VkId from './icons/VkId.svelte'
  import YandexId from './icons/YandexId.svelte'

  export let disabled = false

  interface Provider {
    name: string
    component: AnySvelteComponent
    displayName?: string
  }

  const providerMap: Record<string, AnySvelteComponent | undefined> = {
    google: Google,
    github: Github,
    openid: OpenId,
    vk: VkId,
    yandex: YandexId
  }

  let enabledProviders: Provider[] = []

  onMount(() => {
    if (getMetadata(platform.metadata.DevModel) !== true) {
      void getProviders().then((res: ProviderInfo[]) => {
        enabledProviders = res.flatMap((provider) => {
          const component = providerMap[provider.name]
          return component === undefined ? [] : [{ ...provider, component }]
        })
      })
    } else {
      enabledProviders = [
        {
          name: 'openid',
          component: OpenId,
          displayName: 'OpenID'
        },
        {
          name: 'github',
          component: Github,
          displayName: 'GitHub'
        }
      ]
    }
  })

  const location = getCurrentLocation()

  function getLink (provider: Provider): string {
    const inviteId = location.query?.inviteId
    const autoJoin = location.query?.autoJoin !== undefined
    const navigateUrl = location.query?.navigateUrl
    const accountsUrl = getMetadata(login.metadata.AccountsUrl) ?? ''
    const supportsReturnContext = provider.name === 'vk' || provider.name === 'yandex'
    const query = new URLSearchParams()
    if (supportsReturnContext) {
      query.set('entry', location.path[1] ?? 'login')
    }
    if (inviteId != null) {
      query.set('inviteId', inviteId)
      if (autoJoin) {
        query.set('autoJoin', '')
        if (supportsReturnContext) {
          const firstName = location.query?.firstName
          const lastName = location.query?.lastName
          if (firstName != null) query.set('firstName', firstName)
          if (lastName != null) query.set('lastName', lastName)
        }
      }
    }
    if (navigateUrl != null && (inviteId != null || supportsReturnContext)) {
      query.set('navigateUrl', navigateUrl)
    }

    return concatLink(accountsUrl, `/auth/${provider.name}${query.size > 0 ? '?' + query.toString() : ''}`)
  }

  function handleProviderClick (provider: Provider): void {
    const currentPath = location.path[1]
    const isSignUp = currentPath === 'signup'
    const isJoin = currentPath === 'join'
    const eventPrefix = isSignUp || isJoin ? 'signup' : 'login'
    const eventName: string = `${eventPrefix}.${provider.name}.started`

    Analytics.handleEvent(eventName)
  }
</script>

{#if enabledProviders.length > 0}
  <div class="container">
    <span class="provider-caption"><Label label={login.string.SignInVia} /></span>
    <div class="provider-buttons">
      {#each enabledProviders as provider}
        <a
          class="provider-icon"
          class:vk-button={provider.name === 'vk'}
          class:yandex-button={provider.name === 'yandex'}
          href={disabled ? undefined : getLink(provider)}
          aria-disabled={disabled}
          tabindex={disabled ? -1 : undefined}
          title={provider.displayName ?? provider.name}
          on:click={(event) => {
            if (disabled) event.preventDefault()
            else handleProviderClick(provider)
          }}
        >
          <span class="provider-art" aria-hidden="true"><svelte:component this={provider.component} /></span>
          <Label
            className="visually-hidden"
            label={login.string.ContinueWith}
            params={{ provider: provider.displayName ?? provider.name }}
          />
        </a>
      {/each}
    </div>
  </div>
{/if}

<style lang="scss">
  .container {
    padding-top: 1rem;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    column-gap: 0.25rem;
    row-gap: 0.125rem;
  }

  .provider-caption {
    margin-inline-end: 0.25rem;
  }

  .provider-buttons {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    min-width: 0;
    gap: 0.125rem 0.25rem;
  }

  .provider-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border-radius: 8px;
    color: var(--login-content-color, var(--theme-content-color));
    text-decoration: none;

    &:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }

    &:hover {
      background: var(--theme-button-hovered);
    }

    &[aria-disabled='true'] {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  .vk-button {
    box-sizing: border-box;
    width: 64px;
    border: 1px solid rgba(0, 0, 0, 0.12);
    background: #fff;

    &:hover {
      background: #f5f5f7;
    }
  }

  .yandex-button {
    border-radius: 12px;

    &:hover {
      background: transparent;
    }

    .provider-art {
      width: 100%;
      height: 100%;
    }
  }

  .provider-art {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
  }

  .provider-icon :global(.visually-hidden) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
