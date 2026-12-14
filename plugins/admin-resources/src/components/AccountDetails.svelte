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
  import type { AccountAggregatedInfo, AccountActivityStats, AccountAccessInfo } from '@hcengineering/account-client'
  import type { SocialIdType } from '@hcengineering/core'
  import { getEmbeddedLabel } from '@hcengineering/platform'
  import { copyTextToClipboard, isAdminUser, isBillingAdminUser, MessageBox } from '@hcengineering/presentation'
  import ui, { Button, Dialog, EditBox, Label, Loading, showPopup } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'

  import adminRes from '../plugin'
  import WorkspaceDetails from './WorkspaceDetails.svelte'
  import {
    getAccountClient,
    listWorkspacesPaged,
    requestAdminOtpCode,
    requestAdminOtpConfirm,
    runAdminAction
  } from '../utils'

  export let account: AccountAggregatedInfo
  export let canRunPayment: boolean

  const accountClient = getAccountClient()
  const dispatch = createEventDispatcher()

  let blockedOn: number | undefined = account.blockedOn

  let blocking = false

  async function setBlocked (blocked: boolean): Promise<void> {
    if (blocking) return
    blocking = true
    try {
      const code = await requestAdminOtpCode()
      if (code === undefined) return
      const ok = await runAdminAction(async () => {
        await accountClient.adminSetAccountBlocked(account.uuid, blocked, code)
        return true
      })
      if (ok) {
        blockedOn = blocked ? Date.now() : undefined
      }
    } finally {
      blocking = false
    }
  }

  let deleting = false

  // The checkbox in the dialog skips the deferral and purges the identity right away.
  async function deleteAccount (): Promise<void> {
    if (deleting) return
    deleting = true
    try {
      const check = await accountClient.canDeleteAccount(account.uuid).catch(() => undefined)
      if (check?.canDelete === false) {
        const blockedBy = check.ownedWorkspaces.map((ws) => ws.name)
        showPopup(MessageBox, {
          label: adminRes.string.Delete,
          message:
            blockedBy.length > 0
              ? adminRes.string.OwnedWorkspacesBlockDeletion
              : adminRes.string.CannotDeleteOwnAccount,
          params: { workspaces: blockedBy.join(', ') },
          canSubmit: false
        })
        return
      }

      const res = await requestAdminOtpConfirm(adminRes.string.DeleteNow)
      if (res === undefined) return
      const ok = await runAdminAction(async () => {
        await accountClient.deleteAccount(account.uuid, res.code, res.option)
        return true
      })
      if (ok) {
        dispatch('close')
      }
    } finally {
      deleting = false
    }
  }

  const readOnly = isBillingAdminUser() && !isAdminUser()

  let releasing: string | undefined
  let releaseError: string | undefined

  // Releasing a social id can cut the person's login -> OTP-gated on the server
  async function releaseSocialId (type: SocialIdType, value: string): Promise<void> {
    const code = await requestAdminOtpCode()
    if (code === undefined) return
    releasing = value
    releaseError = undefined
    try {
      await accountClient.adminReleaseSocialId(account.uuid, type, value, code)
      account.socialIds = account.socialIds.filter((s) => s.value !== value)
    } catch (err: any) {
      releaseError = String(err?.message ?? err)
    } finally {
      releasing = undefined
    }
  }

  // Walk the person's workspaces one by one: the account cannot go while it owns a live one.
  async function openWorkspace (uuid: string): Promise<void> {
    const page = await listWorkspacesPaged({ search: uuid, limit: 1 })
    const workspace = page?.workspaces?.find((ws) => ws.uuid === uuid)
    if (workspace == null) {
      showPopup(MessageBox, {
        label: adminRes.string.Workspace,
        message: adminRes.string.WorkspaceNotFound,
        canSubmit: false
      })
      return
    }
    showPopup(WorkspaceDetails, { workspace, canRunPayment })
  }

  let editingMaxWorkspaces = false
  let maxWorkspacesValue = ''

  // The override lives in a SMALLINT column: anything larger is a 500 after the OTP is already spent.
  const MAX_WORKSPACE_LIMIT = 32767

  function startEditMaxWorkspaces (): void {
    maxWorkspacesValue = account.maxWorkspaces != null ? String(account.maxWorkspaces) : ''
    editingMaxWorkspaces = true
  }

  let savingMaxWorkspaces = false

  // Blank value drops the override and the platform limit applies
  async function saveMaxWorkspaces (): Promise<void> {
    if (savingMaxWorkspaces) return
    const trimmed = maxWorkspacesValue.trim()
    // Digits only: Number() would take '0x10' as 16 and store something the admin never typed.
    // Invalid input keeps the editor open instead of looking like a successful save.
    if (trimmed !== '' && (!/^[1-9]\d*$/.test(trimmed) || Number(trimmed) > MAX_WORKSPACE_LIMIT)) return
    const maxWorkspaces = trimmed === '' ? null : Number(trimmed)
    savingMaxWorkspaces = true
    try {
      const code = await requestAdminOtpCode()
      if (code === undefined) return
      const ok = await runAdminAction(async () => {
        const res = await accountClient.adminUpdateAccountWorkspaceLimit(account.uuid, maxWorkspaces, code)
        account = { ...account, maxWorkspaces, workspaceLimit: res.workspaceLimit }
        return true
      })
      if (ok) editingMaxWorkspaces = false
    } finally {
      savingMaxWorkspaces = false
    }
  }

  const ACTIVITY_WEEKS = 12

  let stats: AccountActivityStats | null = null
  let accessHistory: AccountAccessInfo[] = []
  let accessHistoryError = false
  let loading = true

  async function load (): Promise<void> {
    loading = true
    try {
      const from = Date.now() - ACTIVITY_WEEKS * 7 * 24 * 3600 * 1000
      const [statsResult, history] = await Promise.all([
        accountClient.getAccountActivityStats(account.uuid, from).catch(() => null),
        accountClient.getAccountAccessHistory(account.uuid).catch(() => null)
      ])
      stats = statsResult
      accessHistoryError = history === null
      accessHistory = history ?? []
    } finally {
      loading = false
    }
  }

  void load()

  function fmtDate (ts: number | undefined): string {
    return ts != null && ts > 0 ? new Date(ts).toLocaleString() : '-'
  }

  $: weekly = stats?.weekly ?? []
  $: maxWeekly = Math.max(1, ...weekly.map((p) => p.count))
</script>

<Dialog
  label={getEmbeddedLabel(`${account.firstName ?? ''} ${account.lastName ?? ''}`.trim() || account.uuid)}
  on:close
>
  {#if loading}
    <Loading />
  {:else}
    <div class="flex-row-top flex-wrap">
      <div class="mr-8 mb-2">
        <div class="fs-title mb-1"><Label label={adminRes.string.Info} /></div>
        <div class="flex-row-center">
          <Label label={adminRes.string.Uuid} />: {account.uuid}
          <Button
            icon={ui.icon.Copy}
            size="small"
            kind="ghost"
            on:click={() => copyTextToClipboard(account.uuid)}
            showTooltip={{ label: adminRes.string.CopyUuid }}
          />
        </div>
        {#if account.timezone != null}
          <div><Label label={adminRes.string.Timezone} />: {account.timezone}</div>
        {/if}
        {#if blockedOn != null}
          <div class="error-color"><Label label={adminRes.string.Blocked} /></div>
        {/if}
        {#if !readOnly}
          <div class="flex-row-center mt-1">
            <Button
              size="small"
              label={blockedOn != null ? adminRes.string.Unblock : adminRes.string.Block}
              loading={blocking}
              on:click={() => {
                void setBlocked(blockedOn == null)
              }}
            />
            <Button
              icon={ui.icon.SquareFill}
              size="small"
              kind="dangerous"
              label={adminRes.string.Delete}
              loading={deleting}
              on:click={() => {
                void deleteAccount()
              }}
            />
          </div>
        {/if}
      </div>

      <div class="mr-8 mb-2">
        <div class="fs-title mb-1"><Label label={adminRes.string.SocialIds} /> ({account.socialIds.length})</div>
        {#each account.socialIds as socialId}
          <div class="flex-row-center">
            <span>{socialId.type}: {socialId.value}</span>
            {#if !readOnly}
              <Button
                icon={ui.icon.SquareFill}
                size="small"
                kind="ghost"
                disabled={releasing !== undefined}
                showTooltip={{ label: adminRes.string.ReleaseSocialId }}
                on:click={() => {
                  void releaseSocialId(socialId.type, socialId.value)
                }}
              />
            {/if}
          </div>
        {/each}
        {#if releaseError !== undefined}
          <div class="error-color">{releaseError}</div>
        {/if}
      </div>
    </div>

    <div class="fs-title mt-3 mb-1 flex-row-center">
      <Label label={adminRes.string.Workspaces} />
      ({account.createdWorkspaces ?? account.workspaces.length}{#if canRunPayment}
        / {account.workspaceLimit ?? account.maxWorkspaces ?? '—'}{/if})
      {#if canRunPayment && !readOnly}
        {#if editingMaxWorkspaces}
          <div class="ml-2 edit-inline"><EditBox bind:value={maxWorkspacesValue} kind="editbox" autoFocus /></div>
          <Button
            size="small"
            kind="ghost"
            label={adminRes.string.Save}
            loading={savingMaxWorkspaces}
            on:click={saveMaxWorkspaces}
          />
        {:else}
          <Button size="small" kind="ghost" label={adminRes.string.Edit} on:click={startEditMaxWorkspaces} />
        {/if}
      {/if}
    </div>
    {#if account.workspaces.length > 0}
      <div class="scroll-list">
        <table class="info-table">
          <thead>
            <tr>
              <th><Label label={adminRes.string.Name} /></th>
              <th><Label label={adminRes.string.Url} /></th>
              <th><Label label={adminRes.string.Uuid} /></th>
            </tr>
          </thead>
          <tbody>
            {#each account.workspaces as ws}
              <tr>
                <td>{ws.name}</td>
                <td>{ws.url}</td>
                <td>
                  <div class="flex-row-center">
                    {ws.uuid}
                    <Button
                      icon={ui.icon.Copy}
                      size="small"
                      kind="ghost"
                      on:click={() => copyTextToClipboard(ws.uuid)}
                      showTooltip={{ label: adminRes.string.CopyUuid }}
                    />
                    <Button
                      icon={ui.icon.PanelRightLine}
                      size="small"
                      kind="ghost"
                      label={adminRes.string.Details}
                      on:click={() => {
                        void openWorkspace(ws.uuid)
                      }}
                    />
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    <div class="fs-title mt-3 mb-1"><Label label={adminRes.string.WeeklyActivity} /></div>
    {#if weekly.length === 0}
      <div class="content-dark-color"><Label label={adminRes.string.NoActivity} /></div>
    {:else}
      <div class="activity">
        {#each weekly as p}
          <div class="bar-slot" title={`${p.week}: ${p.count} tx`}>
            <div class="bar" style:height={`${Math.max(2, (p.count / maxWeekly) * 48)}px`}></div>
            <div class="bar-label">{p.week.slice(5)}</div>
          </div>
        {/each}
      </div>
    {/if}

    <div class="fs-title mt-3 mb-1"><Label label={adminRes.string.ActivityByWorkspaces} /></div>
    {#if (stats?.workspaces ?? []).length === 0}
      <div class="content-dark-color"><Label label={adminRes.string.NoActivity} /></div>
    {:else}
      <div class="scroll-list">
        <table class="info-table">
          <thead>
            <tr>
              <th><Label label={adminRes.string.Workspace} /></th>
              <th><Label label={adminRes.string.Tx} /></th>
              <th><Label label={adminRes.string.LastActivity} /></th>
            </tr>
          </thead>
          <tbody>
            {#each stats?.workspaces ?? [] as w}
              <tr>
                <td>{w.name ?? w.url ?? w.workspace}</td>
                <td>{w.count}</td>
                <td>{fmtDate(w.lastTx)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    <div class="fs-title mt-3 mb-1"><Label label={adminRes.string.AccessHistory} /></div>
    {#if accessHistoryError}
      <div class="error-color"><Label label={adminRes.string.AccessHistoryError} /></div>
    {:else if accessHistory.length === 0}
      <div class="content-dark-color"><Label label={adminRes.string.NoAccessHistory} /></div>
    {:else}
      <div class="scroll-list">
        <table class="info-table">
          <thead>
            <tr>
              <th><Label label={adminRes.string.LastActivity} /></th>
              <th><Label label={adminRes.string.Operation} /></th>
              <th><Label label={adminRes.string.IpAddress} /></th>
              <th><Label label={adminRes.string.Device} /></th>
            </tr>
          </thead>
          <tbody>
            {#each accessHistory as entry}
              <tr>
                <td>{fmtDate(entry.createdOn)}</td>
                <td>{entry.operation}</td>
                <td>{entry.ip}</td>
                <td class="device-cell" title={entry.userAgent ?? ''}>{entry.userAgent ?? '-'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</Dialog>

<style lang="scss">
  .activity {
    display: flex;
    align-items: flex-end;
    gap: 4px;
  }
  .bar-slot {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .bar {
    width: 14px;
    background: var(--primary-button-default, #3b82f6);
    border-radius: 2px 2px 0 0;
  }
  .bar-label {
    font-size: 0.65rem;
    color: var(--theme-dark-color, #888);
    margin-top: 2px;
  }
  .info-table {
    border-collapse: collapse;
    th,
    td {
      text-align: left;
      padding: 0.15rem 1rem 0.15rem 0;
      border-bottom: 1px solid var(--theme-divider-color, #8883);
    }
  }
  .scroll-list {
    max-height: 14rem;
    overflow-y: auto;
  }
  .edit-inline {
    width: 5rem;
  }
  .device-cell {
    max-width: 18rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
