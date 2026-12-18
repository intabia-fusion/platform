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
  import type { Doc, Ref, Status } from '@hcengineering/core'
  import type { IntlString } from '@hcengineering/platform'
  import type { MergeStatusesResult } from '@hcengineering/task'
  import ui, { Button, Icon, Label, closePopup, showPopup, type PopupResult } from '@hcengineering/ui'
  import { Button as MenuTrigger } from '@hcengineering/ui/kit'
  import { statusStore } from '@hcengineering/view-resources'
  import { onDestroy } from 'svelte'
  import task from '../../plugin'
  import { openWorkflowSettings } from '../../utils'
  import ConflictWorkflowMenu from './ConflictWorkflowMenu.svelte'

  export let title: IntlString
  export let inModal = false
  export let onForceTransfer: (() => Promise<void>) | undefined = undefined
  export let transferring = false
  export let conflicts: MergeStatusesResult['conflicts'] = []

  let anchor: HTMLButtonElement | undefined
  let menu: PopupResult | undefined

  $: canForceTransfer =
    onForceTransfer !== undefined && conflicts.length > 0 && conflicts.every((it) => it.kind === 'forbiddenTask')
  $: workflows = [...new Set(conflicts.flatMap(({ workflow }) => (workflow === undefined ? [] : [workflow])))]
  $: reasons = uniqueReasons(conflicts)

  function uniqueReasons (items: MergeStatusesResult['conflicts']): MergeStatusesResult['conflicts'] {
    const seen = new Set<string>()
    return items.filter((item) => {
      const key = JSON.stringify([item.kind, item.names ?? item.statuses ?? item.message])
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  function navigateToWorkflow (id: Ref<Doc>): void {
    if (inModal) closePopup()
    openWorkflowSettings(id)
  }

  function chooseWorkflow (): void {
    if (workflows.length === 1) {
      navigateToWorkflow(workflows[0])
    } else if (menu === undefined) {
      menu = showPopup(ConflictWorkflowMenu, { workflows }, anchor, (id?: Ref<Doc> | null) => {
        menu?.close()
        menu = undefined
        if (id != null) navigateToWorkflow(id)
      })
    }
  }

  onDestroy(() => menu?.close())

  function statusName (id: string | undefined): string {
    return $statusStore.byId.get(id as Ref<Status>)?.name ?? id ?? ''
  }
</script>

<div class="conflict-panel">
  <div class="conflict-title" role="alert">
    <span class="conflict-icon" aria-hidden="true"><Icon icon={ui.icon.ExclamationCircle} size="small" /></span>
    <Label label={title} />
  </div>
  <div class="conflict-copy">
    <div class="conflict-reasons">
      {#each reasons as conflict}
        <div>
          {#if conflict.kind === 'self' && conflict.names !== undefined}
            <Label label={task.string.MergeConflictSelf} params={{ name: conflict.names[0] }} />
          {:else if conflict.kind === 'conflict' && conflict.names?.length === 2}
            <Label
              label={task.string.MergeConflictClash}
              params={{ name: conflict.names[0], other: conflict.names[1] }}
            />
          {:else if conflict.kind === 'forbiddenTask' && conflict.statuses?.length === 2}
            <Label
              label={task.string.MergeConflictTask}
              params={{ from: statusName(conflict.statuses[0]), to: statusName(conflict.statuses[1]) }}
            />
          {:else}
            {conflict.message}
          {/if}
        </div>
      {/each}
      <slot />
    </div>
    {#if canForceTransfer}
      <div class="conflict-hint"><Label label={task.string.ForceStatusTransferHint} /></div>
    {/if}
  </div>
  {#if workflows.length > 0 || canForceTransfer}
    <div class="conflict-actions">
      {#if workflows.length > 0}
        <MenuTrigger
          bind:element={anchor}
          kind="secondary"
          size="small"
          hasMenu={workflows.length > 1}
          pressed={menu !== undefined}
          label={task.string.MergeStatusesOpenWorkflow}
          disabled={transferring}
          on:click={chooseWorkflow}
        >
          {#if workflows.length > 1}
            <span>({workflows.length})</span>
            <Icon icon={ui.icon.ChevronDownSmall} size="x-small" />
          {/if}
        </MenuTrigger>
      {/if}
      {#if canForceTransfer}
        <Button
          kind="negative"
          size="small"
          disabled={transferring}
          loading={transferring}
          label={task.string.ForceStatusTransfer}
          on:click={onForceTransfer}
        />
      {/if}
    </div>
  {/if}
</div>

<style lang="scss">
  .conflict-panel {
    display: grid;
    gap: var(--spacing-1);
    min-width: 0;
    padding: var(--spacing-1_5);
    border: 1px solid color-mix(in srgb, var(--theme-error-color) 28%, transparent);
    border-radius: var(--small-BorderRadius);
    background: color-mix(in srgb, var(--theme-error-color) 8%, transparent);
    font-size: 0.8125rem;
    line-height: 1.4;
  }

  .conflict-title {
    display: flex;
    align-items: center;
    gap: var(--spacing-0_75);
    color: var(--theme-error-color);
    font-weight: 600;
  }

  .conflict-icon {
    display: inline-flex;
    flex-shrink: 0;
  }

  .conflict-copy {
    display: grid;
    gap: var(--spacing-0_5);
    overflow-wrap: anywhere;
    color: var(--theme-caption-color);
  }

  .conflict-hint {
    color: var(--theme-content-color);
  }

  .conflict-reasons {
    display: grid;
    gap: var(--spacing-0_5);
    max-block-size: min(8rem, 24vh);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .conflict-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-1);
    margin-top: var(--spacing-0_5);
  }
</style>
