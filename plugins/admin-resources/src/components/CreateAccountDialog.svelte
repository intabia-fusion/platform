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
  import { ADMIN_CREATE_ACCOUNTS_LIMIT, type AdminAccountInput } from '@hcengineering/account-client'
  import ui, { Button, CheckBox, Label, ModernDialog, ModernEditbox } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'

  import { parseAccountCsv } from '../accountCsv'
  import adminRes from '../plugin'
  import { getAccountClient, requestAdminOtpCode, runAdminAction } from '../utils'

  const dispatch = createEventDispatcher()
  const accountClient = getAccountClient()
  let accounts: Array<AdminAccountInput & { blocked: boolean }> = []
  let draft = { email: '', firstName: '', lastName: '', password: '', blocked: false }
  let csvInput: HTMLInputElement
  let creating = false
  let csvError = false
  let importing = false
  $: draftHasValues =
    draft.email !== '' || draft.firstName !== '' || draft.lastName !== '' || draft.password !== '' || draft.blocked
  $: draftValid = draft.email.trim() !== '' && draft.firstName.trim() !== '' && draft.password !== ''
  $: pending = draftHasValues ? [...accounts, draft] : accounts
  $: valid =
    pending.length > 0 &&
    pending.length <= ADMIN_CREATE_ACCOUNTS_LIMIT &&
    pending.every(
      (account) => account.email.trim() !== '' && account.firstName.trim() !== '' && account.password !== ''
    ) &&
    new Set(pending.map((account) => account.email.trim().toLowerCase())).size === pending.length

  const importCsv = async (event: Event): Promise<void> => {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (file == null) return
    importing = true
    try {
      const imported = parseAccountCsv(await file.text())
      const merged = [...accounts, ...imported]
      const emails = merged.map((account) => account.email.trim().toLowerCase())
      if (draft.email.trim() !== '') emails.push(draft.email.trim().toLowerCase())
      if (
        merged.length + (draftHasValues ? 1 : 0) > ADMIN_CREATE_ACCOUNTS_LIMIT ||
        merged.some(
          (account) => account.email.trim() === '' || account.firstName.trim() === '' || account.password === ''
        ) ||
        new Set(emails).size !== emails.length
      ) {
        throw new Error('Invalid CSV')
      }
      accounts = merged
      csvError = false
    } catch {
      csvError = true
    }
    input.value = ''
    importing = false
  }

  const create = async (): Promise<void> => {
    if (creating || importing || !valid) return
    const batch = pending.map((account) => ({
      ...account,
      email: account.email.trim(),
      firstName: account.firstName.trim(),
      lastName: account.lastName.trim()
    }))
    creating = true
    try {
      const code = await requestAdminOtpCode()
      if (code === undefined) return
      const created = await runAdminAction(async () => {
        await accountClient.adminCreateAccount(batch, code)
        return true
      })
      if (created) dispatch('close', true)
    } finally {
      creating = false
    }
  }
</script>

<ModernDialog
  label={adminRes.string.CreateAccount}
  width="min(36rem, calc(100vw - 2rem))"
  submitLabel={adminRes.string.Create}
  canSubmit={!creating && !importing && valid}
  loading={creating}
  shouldSubmitOnEnter
  on:submit={create}
  on:close={() => dispatch('close')}
>
  <div class="flex-col-stretch flex-gap-4">
    <div class="flex flex-col" data-testid="create-account-fields">
      <div class="flex flex-col flex-gap-4">
        <ModernEditbox bind:value={draft.email} label={adminRes.string.Email} size="medium" autoFocus />
        <ModernEditbox bind:value={draft.password} label={adminRes.string.AccountPassword} size="medium" password />
        <ModernEditbox bind:value={draft.firstName} label={adminRes.string.AccountFirstName} size="medium" />
        <ModernEditbox bind:value={draft.lastName} label={adminRes.string.AccountLastName} size="medium" />
      </div>
      <div class="flex-row-center mt-2">
        <CheckBox id="new-account-blocked" bind:checked={draft.blocked} />
        <label for="new-account-blocked" class="ml-1"><Label label={adminRes.string.CreateAccountBlocked} /></label>
      </div>
      <div class="mt-2" data-testid="create-account-add">
        <Button
          label={adminRes.string.AccountAdd}
          size="small"
          disabled={importing || creating || !draftValid || !valid}
          on:click={() => {
            accounts = [...accounts, draft]
            draft = { email: '', firstName: '', lastName: '', password: '', blocked: false }
          }}
        />
      </div>
    </div>
    <div>
      <input
        bind:this={csvInput}
        type="file"
        accept=".csv,text/csv"
        data-testid="create-account-csv"
        on:change={importCsv}
        hidden
      />
      <Button
        label={adminRes.string.AccountCsvImport}
        size="small"
        disabled={importing || creating}
        on:click={() => {
          csvInput.click()
        }}
      />
    </div>
    {#if csvError}<div role="alert"><Label label={adminRes.string.AccountCsvInvalid} /></div>{/if}
    {#if accounts.length > 0}
      <div class="table-scroll">
        <table>
          <thead
            ><tr>
              <th><Label label={adminRes.string.Email} /></th>
              <th><Label label={adminRes.string.Name} /></th>
              <th><Label label={adminRes.string.AccountPassword} /></th>
              <th><Label label={adminRes.string.Blocked} /></th>
              <th></th>
            </tr></thead
          >
          <tbody>
            {#each accounts as account, i}
              <tr data-testid="create-account-row">
                <td>{account.email}</td><td>{account.firstName} {account.lastName}</td>
                <td>••••••</td><td>{account.blocked ? '✓' : ''}</td>
                <td data-testid="create-account-remove">
                  <Button
                    icon={ui.icon.CrossCircleSmallFill}
                    size="small"
                    on:click={() => {
                      accounts = accounts.filter((_, index) => index !== i)
                    }}
                  />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</ModernDialog>

<style lang="scss">
  .table-scroll {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    padding: 0.375rem;
    text-align: left;
    border-bottom: 1px solid var(--theme-divider-color, #8883);
  }
  th {
    color: var(--theme-caption-color);
    font-weight: 500;
  }
  td {
    overflow-wrap: anywhere;
  }
</style>
