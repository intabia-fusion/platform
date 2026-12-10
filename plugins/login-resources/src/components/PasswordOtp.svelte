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
  import { MAX_EMAIL_LENGTH, type AccountClient, type LoginInfo } from '@hcengineering/account-client'
  import type { PasswordValidationError } from '@hcengineering/login'
  import platform, { getMetadata, getResource, PlatformError, Severity, Status } from '@hcengineering/platform'
  import presentation, { MessageBox } from '@hcengineering/presentation'
  import ui, { Button, Icon, Label, showPopup, Status as StatusControl, StatusLabel } from '@hcengineering/ui'
  import { CodeInput } from '@hcengineering/ui/kit'
  import { onMount } from 'svelte'

  import { signUpAction } from '../actions'
  import login from '../plugin'
  import { loginThemeName } from '../theme'
  import BottomAction from './BottomAction.svelte'
  import FormButton from './internal/FormButton.svelte'
  import { doLoginNavigate, getAccountClient, goTo } from '../utils'
  import { mapEmailFormatStatus, mapPasswordPolicyStatus } from '../validations'

  export let mode: 'settings' | 'recovery' | 'expired'
  export let email: string | undefined = undefined
  export let hasPassword = true
  export let navigateUrl: string | undefined = undefined
  export let onSaved: () => void = () => {}

  const signUpDisabled = getMetadata(login.metadata.DisableSignUp) === true

  let address = ''
  let code = ''
  let password = ''
  let repeated = ''
  let passwordChecked = false
  let repeatChecked = false
  let grant: string | undefined
  let sent = false
  let saved = false
  let busy = false
  let loading = mode === 'expired'
  let retryOn = 0
  let now = Date.now()
  let error: Status | undefined
  let validation: PasswordValidationError | undefined
  let validationPending = true
  let validationRequest = 0

  $: title = mode === 'expired' ? login.string.UpdatePassword : login.string.PasswordRecovery
  $: action = hasPassword ? login.string.ResetPassword : login.string.CreatePassword
  $: if (grant !== undefined) void validate(password)
  $: policyMessage = validationPending ? undefined : validation
  $: showPolicyError = passwordChecked && password.trim() !== '' && policyMessage !== undefined
  $: showMismatch = repeatChecked && repeated !== '' && repeated !== password

  onMount(() => {
    if (mode === 'expired') void loadAddress()
    const timer = setInterval(() => {
      now = Date.now()
    }, 1000)
    return () => {
      clearInterval(timer)
    }
  })

  async function loadAddress (): Promise<void> {
    try {
      email = (await getAccountClient().getPasswordState()).email
    } catch (err) {
      report(err)
    } finally {
      loading = false
    }
  }

  function report (err: unknown): void {
    error =
      err instanceof PlatformError
        ? mapEmailFormatStatus(mapPasswordPolicyStatus(err.status))
        : new Status(Severity.ERROR, platform.status.InternalServerError, {})
  }

  function mask (value: string): string {
    const at = value.lastIndexOf('@')
    return at > 0 ? value[0] + '•••' + value.slice(at) : '•••'
  }

  function request (): void {
    if (mode !== 'settings' || sent) {
      void send()
      return
    }
    showPopup(MessageBox, {
      label: action,
      message: login.string.ConfirmPasswordCode,
      params: { email },
      okLabel: login.string.SendPasswordCode,
      action: send
    })
  }

  function client (): AccountClient {
    return getAccountClient(mode === 'recovery' ? null : undefined)
  }

  async function send (): Promise<void> {
    if (busy || (sent && now < retryOn)) return
    busy = true
    error = undefined
    try {
      const result = await client().requestPasswordOtp(mode === 'recovery' ? address.trim() : undefined)
      retryOn = result.retryOn
      code = ''
      sent = true
    } catch (err) {
      report(err)
      if (mode === 'settings' && !sent) throw err
    } finally {
      busy = false
    }
  }

  async function verify (): Promise<void> {
    if (busy || !/^\d{6}$/.test(code)) return
    busy = true
    error = undefined
    try {
      grant = await client().verifyPasswordOtp(code, mode === 'recovery' ? address.trim() : undefined)
      passwordChecked = false
      repeatChecked = false
      code = ''
    } catch (err) {
      report(err)
    } finally {
      busy = false
    }
  }

  async function validate (value: string): Promise<void> {
    const call = ++validationRequest
    validationPending = true
    try {
      const validator = await getResource(login.function.ValidatePassword)
      const result = await validator(value)
      if (call === validationRequest) validation = result
    } catch {
      // The service still applies the current policy when metadata is unavailable.
      if (call === validationRequest) validation = undefined
    } finally {
      if (call === validationRequest) validationPending = false
    }
  }

  async function save (): Promise<void> {
    if (
      grant === undefined ||
      busy ||
      password.trim() === '' ||
      password !== repeated ||
      validationPending ||
      validation !== undefined
    ) {
      return
    }
    busy = true
    error = undefined
    let result: LoginInfo | null
    try {
      result = await client().savePasswordWithOtp(grant, password, mode !== 'settings')
    } catch (err) {
      report(err)
      if (
        err instanceof PlatformError &&
        (err.status.code === platform.status.InvalidOtp || err.status.code === platform.status.Unauthorized)
      ) {
        grant = undefined
        password = ''
        repeated = ''
        sent = false
        error = new Status(Severity.ERROR, login.string.PasswordCodeExpired, {})
      }
      return
    } finally {
      busy = false
    }
    grant = undefined
    password = ''
    repeated = ''
    if (mode === 'settings') {
      onSaved()
      return
    }

    saved = true
    if (result?.token == null) return
    try {
      await doLoginNavigate(result, () => {}, navigateUrl)
    } catch {
      // Saving succeeded even when the browser could not establish the session.
    }
  }
</script>

<div class="password-otp" class:standalone={mode !== 'settings'} class:intabia={$loginThemeName === 'intabia'}>
  {#if mode !== 'settings'}
    <h2><Label label={title} /></h2>
  {/if}
  {#if saved}
    <div role="status"><Label label={login.string.PasswordResetDone} /></div>
    <BottomAction
      action={{
        i18n: login.string.LogIn,
        page: 'login-password',
        func: () => {
          goTo('login-password')
        }
      }}
    />
  {:else if loading}
    <Label label={ui.string.Loading} />
  {:else if mode === 'expired' && email === undefined}
    <Label label={login.string.ConfirmEmailForPassword} />
  {:else}
    {#if mode === 'expired' && !sent && email !== undefined}
      <Label label={login.string.PasswordExpiredDesc} />
      <Label label={login.string.ConfirmPasswordCode} params={{ email: mask(email) }} />
    {/if}
    {#if mode === 'recovery' && !sent}
      <form class="fields" on:submit|preventDefault={send}>
        <label>
          <Label label={login.string.Email} />
          <input
            type="text"
            inputmode="email"
            name="email"
            autocomplete="email"
            required
            maxlength={MAX_EMAIL_LENGTH}
            bind:value={address}
          />
        </label>
        <FormButton
          type="submit"
          kind="contrast"
          size="x-large"
          width="100%"
          label={login.string.SendPasswordCode}
          loading={busy}
          disabled={busy || address.trim() === ''}
        />
      </form>
    {:else if mode === 'settings'}
      <div class="password-card">
        <div class="password-card-summary">
          <span class="password-card-icon" aria-hidden="true">
            <Icon icon={ui.icon.Key} size="medium" />
          </span>
          <div class="password-card-text">
            <h2><Label label={hasPassword ? login.string.PasswordSet : login.string.NoPassword} /></h2>
            {#if email === undefined}
              <p><Label label={login.string.ConfirmEmailForPassword} /></p>
            {/if}
          </div>
        </div>
        {#if email !== undefined}
          <Button kind="primary" label={action} loading={busy && !sent} disabled={busy || sent} on:click={request} />
        {/if}
      </div>
    {:else if !sent}
      <div>
        <Button
          kind="primary"
          label={login.string.SendPasswordCode}
          loading={busy && !sent}
          disabled={busy || sent}
          on:click={request}
        />
      </div>
    {/if}

    {#if sent && grant === undefined}
      <form class="fields" on:submit|preventDefault={verify}>
        <div role="status"><Label label={login.string.PasswordCodeSent} /></div>
        <div class="code-field">
          <div id="password-otp-code-label"><Label label={login.string.EnterCode} /></div>
          <CodeInput
            bind:value={code}
            size="medium"
            autofocus
            disabled={busy}
            error={error?.code === platform.status.InvalidOtp}
            aria-labelledby="password-otp-code-label"
            on:input={() => {
              if (error?.code === platform.status.InvalidOtp) error = undefined
            }}
          />
        </div>
        <div class="actions">
          <Button
            kind="primary"
            stopPropagation={false}
            label={login.string.ConfirmCode}
            loading={busy}
            disabled={busy || !/^\d{6}$/.test(code)}
          />
          <div class="resend">
            <Button label={login.string.ResendCode} disabled={busy || now < retryOn} on:click={send} />
          </div>
        </div>
      </form>
    {:else if grant !== undefined}
      <form class="fields" on:submit|preventDefault={save}>
        <label>
          <Label label={login.string.NewPassword} />
          <input
            type="password"
            name="password"
            autocomplete="new-password"
            bind:value={password}
            aria-invalid={showPolicyError ? 'true' : undefined}
            aria-describedby={policyMessage !== undefined && !showPolicyError && error === undefined
              ? 'password-policy-hint'
              : undefined}
            on:input={() => {
              error = undefined
            }}
            on:blur={() => {
              passwordChecked = password.trim() !== ''
            }}
          />
          {#if policyMessage !== undefined && !showPolicyError && error === undefined}
            <span class="hint" id="password-policy-hint">
              <Label label={policyMessage.label} params={policyMessage.params} />
            </span>
          {/if}
        </label>
        <label>
          <Label label={login.string.RepeatNewPassword} />
          <input
            type="password"
            name="password2"
            autocomplete="new-password"
            bind:value={repeated}
            aria-invalid={showMismatch ? 'true' : undefined}
            on:blur={() => {
              repeatChecked = repeated !== ''
            }}
          />
        </label>
        {#if showPolicyError || showMismatch || error !== undefined}
          <div class="error" role="alert">
            {#if error !== undefined}
              <div><StatusLabel status={error} /></div>
            {:else if showPolicyError && policyMessage !== undefined}
              <div><Label label={policyMessage.label} params={policyMessage.params} /></div>
            {/if}
            {#if showMismatch}
              <div><Label label={login.string.PasswordMismatch} /></div>
            {/if}
          </div>
        {/if}
        <div>
          <Button
            kind="primary"
            stopPropagation={false}
            label={presentation.string.Save}
            loading={busy}
            disabled={busy ||
              password.trim() === '' ||
              password !== repeated ||
              validationPending ||
              validation !== undefined}
          />
        </div>
      </form>
    {/if}
  {/if}
  {#if error !== undefined && grant === undefined}<StatusControl status={error} />{/if}
  {#if mode !== 'settings' && !saved}
    <BottomAction
      action={{
        i18n: login.string.LogIn,
        caption: login.string.KnowPassword,
        page: 'login',
        func: () => {
          goTo('login', true)
        }
      }}
    />
    {#if mode === 'recovery' && !signUpDisabled}
      <BottomAction action={signUpAction} />
    {/if}
  {/if}
</div>

<style lang="scss">
  .password-otp,
  .fields,
  label,
  .code-field {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-4);
  }

  .standalone {
    padding: var(--spacing-5);
    color: var(--login-content-color, var(--theme-content-color));
  }

  .standalone.intabia {
    --theme-content-color: var(--login-label-color);
    --theme-caption-color: var(--login-label-color);
    --login-button-contrast-disabled-color: color-mix(
      in srgb,
      var(--login-dark-color) 75%,
      var(--login-button-contrast-disabled)
    );
  }

  .standalone.intabia .actions {
    --primary-button-disabled-color: var(--login-button-contrast-disabled-color);
  }

  .standalone.intabia .resend {
    --theme-darker-color: var(--login-button-contrast-disabled-color);
  }
  label,
  .code-field {
    gap: var(--spacing-1);
  }
  h2 {
    margin: 0;
  }
  input {
    width: 100%;
    padding: var(--spacing-2) var(--spacing-3);
    background-color: var(--theme-button-default);
    color: var(--theme-content-color);
    border: 1px solid var(--theme-button-border);
    border-radius: var(--spacing-1);
  }
  .standalone input {
    color: var(--login-input-text-color, var(--login-content-color, var(--theme-content-color)));
    background-color: var(--login-input-bg, var(--theme-button-default));
    border-color: var(--login-button-border, var(--theme-button-border));
    caret-color: var(--login-caret-color, currentColor);
  }

  .standalone .code-field {
    --global-primary-TextColor: var(--login-input-text-color, var(--login-content-color, var(--theme-content-color)));
    --global-secondary-TextColor: var(--login-label-color, var(--theme-content-color));
    --input-BackgroundColor: var(--login-input-bg, var(--theme-button-default));
    --input-hover-BackgroundColor: var(--login-input-focus-bg, var(--input-BackgroundColor));
    --input-BorderColor: var(--login-button-border, var(--theme-button-border));
  }

  .standalone.intabia input::selection,
  .standalone.intabia .code-field::selection {
    color: var(--login-input-text-color);
    background-color: color-mix(in srgb, var(--login-input-bg) 80%, var(--login-label-link-color));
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

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-2);
  }
  .hint {
    color: var(--global-secondary-TextColor, var(--theme-content-color));
  }
  .error {
    color: var(--theme-error-color);
  }
</style>
