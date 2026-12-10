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
  import login from '@hcengineering/login'
  import platform, { PlatformError, Severity, Status } from '@hcengineering/platform'
  import setting from '@hcengineering/setting'
  import ui, { Breadcrumb, Button, Component, Header, Label, Status as StatusControl } from '@hcengineering/ui'
  import { onMount } from 'svelte'

  import { getAccountClient } from '../utils'

  let state: PasswordState | undefined
  let loading = false
  let error: Status | undefined
  let saved: 'created' | 'reset' | undefined
  let flow = 0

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

  function onSaved (): void {
    if (state === undefined) return
    saved = state.hasPassword ? 'reset' : 'created'
    state = { ...state, hasPassword: true }
    flow++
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
      {#if saved !== undefined}
        <div role="status">
          <Label label={saved === 'created' ? login.string.PasswordCreated : login.string.PasswordResetDone} />
        </div>
      {/if}
      {#key flow}
        <Component
          is={login.component.PasswordOtp}
          props={{ mode: 'settings', email: state.email, hasPassword: state.hasPassword, onSaved }}
        />
      {/key}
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
</style>
