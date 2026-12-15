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

  export let disabled = false

  interface Provider {
    name: string
    component?: AnySvelteComponent
    displayName?: string
  }

  const providerMap: Record<string, AnySvelteComponent> = {
    google: Google,
    github: Github,
    openid: OpenId
  }

  const providerMarks: Record<string, string> = { vk: 'VK', yandex: 'Я' }

  let enabledProviders: Provider[] = []

  onMount(() => {
    if (getMetadata(platform.metadata.DevModel) !== true) {
      void getProviders().then((res: ProviderInfo[]) => {
        enabledProviders = res
          .map((provider) => {
            const component = providerMap[provider.name]
            return {
              ...provider,
              component
            }
          })
          .filter((provider) => provider.component != null || providerMarks[provider.name] != null)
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
    const query = new URLSearchParams()
    if (providerMarks[provider.name] != null) {
      query.set('entry', location.path[1] ?? 'login')
    }
    if (inviteId != null) {
      query.set('inviteId', inviteId)
      if (autoJoin) {
        query.set('autoJoin', '')
        if (providerMarks[provider.name] != null) {
          const firstName = location.query?.firstName
          const lastName = location.query?.lastName
          if (firstName != null) query.set('firstName', firstName)
          if (lastName != null) query.set('lastName', lastName)
        }
      }
    }
    if (navigateUrl != null && (inviteId != null || providerMarks[provider.name] != null)) {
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
    {#each enabledProviders as provider}
      <a
        class="provider-icon"
        href={disabled ? undefined : getLink(provider)}
        aria-disabled={disabled}
        tabindex={disabled ? -1 : undefined}
        title={provider.displayName ?? provider.name}
        on:click={(event) => {
          if (disabled) event.preventDefault()
          else handleProviderClick(provider)
        }}
      >
        {#if provider.component != null}
          <span class="provider-art" aria-hidden="true"><svelte:component this={provider.component} /></span>
        {:else}
          <span class="provider-art provider-mark" class:vk={provider.name === 'vk'} aria-hidden="true">
            {providerMarks[provider.name]}
          </span>
        {/if}
        <Label
          className="visually-hidden"
          label={login.string.ContinueWith}
          params={{ provider: provider.displayName ?? provider.name }}
        />
      </a>
    {/each}
  </div>
{/if}

<style lang="scss">
  .container {
    padding-top: 1rem;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    row-gap: 0.125rem;
  }

  .provider-caption {
    margin-inline-end: 0.25rem;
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

    &:hover,
    &:focus-visible {
      background: var(--theme-button-hovered);
    }

    &[aria-disabled='true'] {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  .provider-art {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
  }

  .provider-mark {
    border-radius: 0.375rem;
    background: #e52d23;
    color: #fff;
    font-size: 1.25rem;
    font-weight: 700;

    &.vk {
      background: #0077ff;
      font-size: 0.875rem;
    }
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
