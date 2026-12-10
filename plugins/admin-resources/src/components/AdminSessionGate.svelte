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
  import { Form, LoginAppBase } from '@hcengineering/login-resources'
  import { OK, PlatformError, Severity, Status } from '@hcengineering/platform'
  import { Label, ticker1 } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'

  import adminRes from '../plugin'
  import { getAccountClient, openAdminSession } from '../utils'

  const dispatch = createEventDispatcher()

  const form = { code: '' }
  const fields = [{ id: 'otp-code', name: 'code', i18n: adminRes.string.OtpCode, testId: 'admin-session-code' }]
  let status: Status = OK
  let retryOn = 0
  let codeSent = false
  let sending = false
  let confirming = false

  async function sendCode (): Promise<void> {
    if (retryLeft > 0 || sending) return
    sending = true
    status = OK
    codeSent = false
    try {
      const info = await getAccountClient().requestAdminOperationOtp()
      retryOn = info.retryOn
      codeSent = true
    } catch (err) {
      console.error('Failed to send admin session OTP:', err)
      status = new Status(Severity.ERROR, adminRes.string.OtpSendFailed, {})
    } finally {
      sending = false
    }
  }

  async function confirm (): Promise<void> {
    if (confirming) return
    confirming = true
    try {
      await openAdminSession(form.code.trim())
      dispatch('opened')
    } catch (err: any) {
      console.error('Failed to open the admin session:', err)
      status =
        err instanceof PlatformError ? err.status : new Status(Severity.ERROR, adminRes.string.AdminSessionRejected, {})
      form.code = ''
    } finally {
      confirming = false
    }
  }

  void sendCode()

  $: retryLeft = Math.max(0, Math.ceil((retryOn - $ticker1) / 1000))
</script>

<LoginAppBase>
  <svelte:fragment slot="form-content">
    <Form
      caption={adminRes.string.AdminSessionTitle}
      hint={adminRes.string.AdminSessionHint}
      {status}
      {fields}
      object={form}
      action={{ i18n: adminRes.string.Confirm, func: confirm }}
      bottomActions={[{ i18n: adminRes.string.SendCode, func: sendCode }]}
      ignoreInitialValidation
      testId="admin-session-confirm"
    >
      <svelte:fragment slot="context">
        {#if retryLeft > 0}
          <div class="resend-timer"><Label label={adminRes.string.SendCode} />: {retryLeft}s</div>
        {/if}
      </svelte:fragment>
      <svelte:fragment slot="after-fields">
        {#if codeSent && status.severity === Severity.OK}
          <div class="sent-notice" role="status"><Label label={adminRes.string.OtpSent} /></div>
        {/if}
      </svelte:fragment>
    </Form>
  </svelte:fragment>
</LoginAppBase>

<style lang="scss">
  .sent-notice {
    font-size: 0.875rem;
  }

  .resend-timer {
    text-align: center;
    margin-bottom: 0.75rem;
    color: var(--login-label-color, var(--theme-content-color));
  }
</style>
