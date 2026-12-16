<!--
// Copyright © 2020, 2021 Anticrm Platform Contributors.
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
  import type { PasswordState } from '@hcengineering/account-client'
  import { setIsPasswordAgain } from '@hcengineering/billing'
  import login from '@hcengineering/login'
  import platform, { PlatformError, Severity, Status } from '@hcengineering/platform'
  import setting from '@hcengineering/setting'
  import ui, { Breadcrumb, Button, Header, Icon, Label, showPopup, Status as StatusControl } from '@hcengineering/ui'
  import { onMount } from 'svelte'

  import { getAccountClient } from '../utils'

  let state: PasswordState | undefined
  let loading = false
  let error: Status | undefined
  let showResetConfirmation = false

  onMount(() => {
    void load()
  })

  async function load (): Promise<void> {
    if (loading) return
    loading = true
    try {
      state = await getAccountClient().getPasswordState()
      error = undefined
    } catch (err) {
      error =
        err instanceof PlatformError ? err.status : new Status(Severity.ERROR, platform.status.InternalServerError, {})
    } finally {
      loading = false
    }
  }

  function openPasswordDialog (): void {
    if (state?.email === undefined) return
    const { email, hasPassword } = state
    showResetConfirmation = false
    showPopup(login.component.PasswordOtp, { mode: 'settings', email, hasPassword }, undefined, (result) => {
      void load()
      if (result !== true) return
      setIsPasswordAgain(false)
      showResetConfirmation = hasPassword
      state = { email, hasPassword: true }
    })
  }
</script>

<div class="hulyComponent">
  <Header adaptive="disabled">
    <Breadcrumb icon={setting.icon.Password} label={login.string.Password} size="large" isCurrent />
  </Header>
  <div class="password-section">
    {#if state === undefined && error === undefined}
      <Label label={ui.string.Loading} />
    {:else if state === undefined}
      {#if error !== undefined}<StatusControl status={error} />{/if}
      <div><Button label={ui.string.Retry} {loading} on:click={load} /></div>
    {:else}
      {#if showResetConfirmation}
        <div role="status">
          <Label label={login.string.PasswordResetDone} />
        </div>
      {/if}
      <div class="password-card">
        <div class="password-card-summary">
          <span class="password-card-icon" aria-hidden="true">
            <Icon icon={ui.icon.Key} size="medium" />
          </span>
          <div class="password-card-text">
            <h2><Label label={state.hasPassword ? login.string.PasswordSet : login.string.NoPassword} /></h2>
            {#if state.email === undefined}
              <p><Label label={login.string.ConfirmEmailForPassword} /></p>
            {/if}
          </div>
        </div>
        {#if state.email !== undefined}
          <Button
            kind="primary"
            label={state.hasPassword ? login.string.ResetPassword : login.string.CreatePassword}
            on:click={openPasswordDialog}
          />
        {/if}
      </div>
    {/if}
  </div>
</div>

<style lang="scss">
  .password-section {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-4);
    width: 100%;
    max-width: 34rem;
    padding: var(--spacing-5);
    overflow: auto;
  }

  .password-card {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-3);
    padding: var(--spacing-3);
    color: var(--global-primary-TextColor);
    background-color: var(--theme-button-default);
    border: 1px solid var(--theme-divider-color);
    border-radius: var(--medium-BorderRadius);
  }

  .password-card-summary {
    display: flex;
    flex: 1 1 13rem;
    align-items: center;
    gap: var(--spacing-2);
    min-width: 0;
  }

  .password-card-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 2rem;
    height: 2rem;
    color: var(--button-selected-IconColor);
    background-color: var(--button-selected-BackgroundColor);
    border-radius: var(--medium-BorderRadius);
  }

  .password-card-text {
    h2 {
      font-size: 0.9375rem;
      font-weight: 600;
    }

    p {
      margin: var(--spacing-0_5) 0 0;
      color: var(--global-secondary-TextColor);
    }
  }
</style>
