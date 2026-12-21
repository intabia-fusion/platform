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
  import { DeleteConfirmationPopup } from '@hcengineering/contact-resources'
  import type { Status } from '@hcengineering/core'
  import type { ProjectType, TaskType } from '@hcengineering/task'
  import ui, { Button, eventToHTMLElement, Label } from '@hcengineering/ui'
  import plugin from '../../plugin'
  import { confirmStatusMerge, pickStatusForMerge } from '../../statusMergeFlow'
  import StatePresenter from './StatePresenter.svelte'

  export let object: Status
  // Absent when deleting from the whole project type.
  export let taskType: TaskType | undefined = undefined
  export let deleteAction: (() => Promise<void>) | undefined = undefined
  export let selectableStates: Status[] = []
  export let type: ProjectType
  export let taskTypes: TaskType[] = []
  export let tasks: number = 0
  // Projects of the project type that have the status as their default
  export let projects: number = 0
  export let workflows: number = 0
  export let transferDone: (() => void) | undefined = undefined
  export let onBusyChange: ((busy: boolean) => void) | undefined = undefined

  // The same category and name first: tasks keep their meaning, no category change
  const sameName = (it: Status): boolean => it.name.trim().toLowerCase() === object.name.trim().toLowerCase()
  const sameCategory = selectableStates.filter((it) => it.category === object.category)
  let selected = (sameCategory.find(sameName) ?? sameCategory[0] ?? selectableStates[0])?._id ?? ''

  $: selectedState = selectableStates.find((it) => it._id === selected)

  function pickTarget (ev: MouseEvent): void {
    pickStatusForMerge(
      eventToHTMLElement(ev),
      type,
      selectableStates,
      taskTypes,
      'into',
      (id) => {
        selected = id
      },
      plugin.string.StatusDeleteTransferTo
    )
  }
  // Tasks and transitions need a new status; the server moves them and deletes this one
  // A project default needs one too: the merge rewrites it
  $: inUse = tasks > 0 || projects > 0 || workflows > 0
  $: transfer = taskType !== undefined || inUse

  async function confirm (): Promise<void> {
    if (!transfer) {
      onBusyChange?.(true)
      try {
        await deleteAction?.()
      } finally {
        onBusyChange?.(false)
      }
    } else if (selectedState !== undefined) {
      confirmStatusMerge(type, [object], selectedState, taskTypes, transferDone, {
        transfer: taskType === undefined,
        origin: 'delete',
        taskType: taskType?._id,
        onBusyChange
      })
    }
  }
</script>

<DeleteConfirmationPopup
  {object}
  deleteAction={confirm}
  on:close
  skipCheck
  title={plugin.string.StatusDelete}
  confirmation={plugin.string.StatusDeleteConfirm}
  okLabel={plugin.string.Delete}
  cancelLabel={ui.string.Cancel}
  confirmationParams={{}}
  canDeleteExtra={!transfer || selectedState !== undefined}
>
  <svelte:fragment slot="object">
    <StatePresenter value={object} projectType={type._id} />
  </svelte:fragment>
  <div class="flex-grow mt-4">
    {#if inUse}
      <div class="flex-grow justify-between">
        <span class="fs-title">
          <Label label={plugin.string.StatusDeleteInUse} params={{ tasks, workflows }} />
          {#if projects > 0}
            <Label label={plugin.string.StatusDeleteInUseProjects} params={{ projects }} />
          {/if}
        </span>
      </div>
    {:else}
      <span><Label label={plugin.string.StatusDeleteUnused} /></span>
    {/if}
    {#if transfer}
      <div class="flex-grow justify-between mt-2">
        <span><Label label={plugin.string.StatusDeleteTransferTo} /></span>
        <Button kind="regular" size="medium" on:click={pickTarget}>
          <svelte:fragment slot="content">
            {#if selectedState !== undefined}
              <StatePresenter value={selectedState} projectType={type._id} />
            {/if}
          </svelte:fragment>
        </Button>
      </div>
    {/if}
  </div>
</DeleteConfirmationPopup>
