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
  import presentation from '@hcengineering/presentation'
  import ui, { Button, Label, Status as StatusControl, StatusLabel, TimeLeft } from '@hcengineering/ui'
  import { Button as KitButton, CodeInput } from '@hcengineering/ui/kit'
  import { createEventDispatcher, onMount } from 'svelte'

  import { signUpAction } from '../actions'
  import login from '../plugin'
  import { loginThemeName } from '../theme'
  import BottomAction from './BottomAction.svelte'
  import PasswordOtpForm from './internal/PasswordOtpForm.svelte'
  import FormButton from './internal/FormButton.svelte'
  import { doLoginNavigate, getAccountClient, goTo } from '../utils'
  import { mapEmailFormatStatus, mapPasswordPolicyStatus } from '../validations'

  type PasswordClient = Pick<AccountClient, 'requestPasswordOtp' | 'verifyPasswordOtp' | 'savePasswordWithOtp'>
  export let passwordClient: PasswordClient | undefined = undefined
  export let mode: 'settings' | 'recovery' | 'expired'
  export let email: string | undefined = undefined
  export let hasPassword = true
  export let navigateUrl: string | undefined = undefined

  const dispatch = createEventDispatcher<{ close: boolean }>()

  const signUpDisabled = getMetadata(login.metadata.DisableSignUp) === true

  let address = ''
  let requestedAddress = ''
  let recoveryRetries = new Map<string, number>()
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

  $: recoveryRetryOn = recoveryRetries.get(address.trim().toLowerCase()) ?? 0
  $: passwordInvalid = password.trim() === '' || password !== repeated || validationPending || validation !== undefined
  $: title = mode === 'expired' ? login.string.UpdatePassword : login.string.PasswordRecovery
  $: dialogTitle = hasPassword ? login.string.ResetPassword : login.string.CreatePassword
  $: submitLabel = !sent
    ? login.string.SendPasswordCode
    : grant === undefined
      ? login.string.ConfirmCode
      : presentation.string.Save
  $: canSubmit =
    (mode === 'recovery' || email !== undefined) &&
    (!sent || (grant === undefined ? /^\d{6}$/.test(code) : !passwordInvalid))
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

  export function canClose (): boolean {
    return !busy
  }

  async function submit (): Promise<void> {
    if (!sent) await send()
    else if (grant === undefined) await verify()
    else await save()
  }

  function client (): PasswordClient {
    return passwordClient ?? getAccountClient(mode === 'recovery' ? null : undefined)
  }

  async function handleCodeError (err: unknown): Promise<void> {
    report(err)
    if (mode !== 'recovery' && err instanceof PlatformError && err.status.code === platform.status.Conflict) {
      sent = false
      code = ''
      await loadAddress()
    }
  }

  async function send (): Promise<void> {
    if (busy || (mode !== 'recovery' && email === undefined)) return
    if (mode === 'recovery' ? now < recoveryRetryOn : sent && now < retryOn) return
    busy = true
    error = undefined
    const recipient = mode === 'recovery' ? address.trim() : undefined
    try {
      const result = await client().requestPasswordOtp(recipient, mode === 'recovery' ? undefined : email)
      retryOn = result.retryOn
      if (recipient !== undefined) {
        requestedAddress = recipient
        recoveryRetries = new Map(recoveryRetries).set(requestedAddress.toLowerCase(), result.retryOn)
      }
      code = ''
      sent = true
    } catch (err) {
      await handleCodeError(err)
    } finally {
      busy = false
    }
  }

  function changeEmail (): void {
    sent = false
    code = ''
    error = undefined
  }

  function returnToCode (): void {
    address = requestedAddress
    sent = true
    error = undefined
  }

  async function verify (): Promise<void> {
    if (busy || !/^\d{6}$/.test(code)) return
    busy = true
    error = undefined
    try {
      grant = await client().verifyPasswordOtp(
        code,
        mode === 'recovery' ? requestedAddress : undefined,
        mode === 'recovery' ? undefined : email
      )
      passwordChecked = false
      repeatChecked = false
      code = ''
    } catch (err) {
      await handleCodeError(err)
    } finally {
      busy = false
    }
  }

  function focusPassword (input: HTMLInputElement): void {
    if (mode === 'settings') input.focus()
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
    if (grant === undefined || busy || passwordInvalid) return
    busy = true
    error = undefined
    let result: LoginInfo | null
    try {
      result = await client().savePasswordWithOtp(grant, password, mode !== 'settings')
    } catch (err) {
      report(err)
      const unconfirmed = !(err instanceof PlatformError) || err.status.code === platform.status.ServiceUnavailable
      if (
        unconfirmed ||
        err.status.code === platform.status.InvalidOtp ||
        err.status.code === platform.status.Unauthorized
      ) {
        grant = undefined
        password = ''
        repeated = ''
        sent = false
        error = new Status(
          Severity.ERROR,
          unconfirmed ? login.string.PasswordSaveUnconfirmed : login.string.PasswordCodeExpired,
          {}
        )
      }
      return
    } finally {
      busy = false
    }
    grant = undefined
    password = ''
    repeated = ''
    if (mode === 'settings') {
      dispatch('close', true)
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
            disabled={busy}
          />
        </label>
        <FormButton
          type="submit"
          kind="contrast"
          size="x-large"
          width="100%"
          label={login.string.SendPasswordCode}
          loading={busy}
          disabled={busy || address.trim() === '' || now < recoveryRetryOn}
        />
        {#if requestedAddress !== ''}
          <Button label={login.string.EnterCode} disabled={busy} on:click={returnToCode} />
        {/if}
      </form>
    {:else if mode === 'expired' && !sent}
      <div>
        <Button kind="primary" label={login.string.SendPasswordCode} loading={busy} disabled={busy} on:click={send} />
      </div>
    {/if}

    {#if mode === 'settings' || sent}
      <PasswordOtpForm
        dialogTitle={mode === 'settings' ? dialogTitle : undefined}
        footer={!sent || grant !== undefined}
        {submitLabel}
        {canSubmit}
        {busy}
        on:submit={submit}
        on:close={() => dispatch('close', false)}
      >
        {#if !sent && email === undefined}
          <Label label={login.string.ConfirmEmailForPassword} />
        {:else if !sent}
          <Label label={login.string.ConfirmPasswordCode} params={{ email }} />
        {:else if grant === undefined}
          {#if mode === 'recovery'}
            <div class="recipient-row">
              <div class="recipient" role="status">
                <Label label={login.string.SentTo} />
                <strong>{requestedAddress}</strong>
              </div>
              <FormButton
                type="button"
                kind="ghost"
                size="small"
                label={login.string.ChangeEmail}
                disabled={busy}
                on:click={changeEmail}
              />
            </div>
          {:else if mode === 'settings'}
            <div class="recipient" role="status">
              <Label label={login.string.SentTo} />
              <strong>{email}</strong>
            </div>
          {:else}
            <div role="status"><Label label={login.string.PasswordCodeSent} /></div>
          {/if}
          <div class="code-field" class:dialog-code={mode === 'settings'}>
            <div id="password-otp-code-label"><Label label={login.string.EnterCode} /></div>
            <CodeInput
              bind:value={code}
              size="fluid"
              separator={false}
              autofocus
              disabled={busy}
              error={error?.code === platform.status.InvalidOtp}
              aria-labelledby="password-otp-code-label"
              on:input={() => {
                if (error?.code === platform.status.InvalidOtp) error = undefined
              }}
            />
          </div>
          <div class="code-actions" class:dialog-code-actions={mode === 'settings'}>
            {#if mode === 'settings'}
              <div class="dialog-actions">
                <KitButton
                  kind="brand"
                  size="extra-large"
                  label={login.string.ConfirmCode}
                  loading={busy}
                  disabled={busy || !canSubmit}
                  on:click={verify}
                />
                <KitButton
                  kind="ghost"
                  label={login.string.ResendCode}
                  disabled={busy || now < retryOn}
                  on:click={send}
                />
              </div>
            {:else}
              <div class="actions">
                <Button
                  kind="primary"
                  stopPropagation={false}
                  label={login.string.ConfirmCode}
                  loading={busy}
                  disabled={busy || !canSubmit}
                />
                <div class="resend">
                  <Button label={login.string.ResendCode} disabled={busy || now < retryOn} on:click={send} />
                </div>
              </div>
            {/if}
            {#if now < retryOn}
              <div class="retry-time" class:standalone-retry-time={mode !== 'settings'}>
                <Label label={login.string.ResendAvailableIn} />
                <TimeLeft
                  time={retryOn}
                  on:timeout={() => {
                    now = Date.now()
                  }}
                />
              </div>
            {/if}
          </div>
        {:else}
          <label>
            <Label label={login.string.NewPassword} />
            <input
              type="password"
              name="password"
              use:focusPassword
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
          {#if mode !== 'settings'}
            <FormButton
              type="submit"
              kind="contrast"
              size="x-large"
              width="100%"
              label={presentation.string.Save}
              loading={busy}
              disabled={busy || passwordInvalid}
            />
          {/if}
        {/if}
        {#if error !== undefined && grant === undefined}<StatusControl status={error} />{/if}
      </PasswordOtpForm>
    {/if}
  {/if}
  {#if error !== undefined && !sent && mode !== 'settings'}<StatusControl status={error} />{/if}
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

  .password-otp:not(.standalone) {
    --button-disabled-LabelColor: var(--global-secondary-TextColor);
  }

  .standalone {
    padding: var(--spacing-5);
    color: var(--login-content-color, var(--theme-content-color));
  }

  .standalone.intabia {
    --theme-content-color: var(--login-label-color);
    --theme-caption-color: var(--login-label-color);
    --login-button-contrast-disabled-color: var(--login-dark-color);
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

  .recipient-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .recipient {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    overflow-wrap: anywhere;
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

  .dialog-code {
    gap: 1rem;
    font-size: 1.75rem;
    font-weight: 700;
    line-height: 2.25rem;
  }

  .code-actions,
  .dialog-actions {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-4);
  }

  .dialog-code-actions,
  .dialog-actions {
    gap: 1rem;
  }

  .retry-time {
    display: flex;
    justify-content: center;
    gap: 0.25rem;
    font-size: 0.8125rem;
    color: var(--global-secondary-TextColor);
  }

  .standalone-retry-time {
    justify-content: flex-start;
    color: var(--login-label-color, var(--theme-content-color));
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
