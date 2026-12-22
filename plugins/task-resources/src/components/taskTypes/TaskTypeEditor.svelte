<!--
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2022, 2023, 2024 Hardcore Engineering Inc.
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
  import view from '@hcengineering/view'
  import { onDestroy } from 'svelte'
  import type { Ref, Status } from '@hcengineering/core'
  import { SortingOrder } from '@hcengineering/core'
  import type { Asset, IntlString } from '@hcengineering/platform'
  import { getResource } from '@hcengineering/platform'
  import presentation, { MessageBox, createQuery, getClient } from '@hcengineering/presentation'
  import { ClassAttributes, clearSettingsStore, settingsStore } from '@hcengineering/setting-resources'
  import type { ProjectType, Task, TaskType } from '@hcengineering/task'
  import task, {
    calculateStatuses,
    findStatusAttr,
    getMissingTaskTypeStatuses,
    alignTaskTypeStatusOrder,
    hasTaskTypeStatusOrderMismatch
  } from '@hcengineering/task'
  import ui, {
    Icon,
    NavItem,
    Separator,
    defineSeparators,
    secondNavSeparators,
    Label,
    Scroller,
    ModernEditbox,
    getCurrentLocation,
    navigate,
    resolvePaletteColor,
    showPopup
  } from '@hcengineering/ui'
  import { Toggle, Button, Callout, IconButton } from '@hcengineering/ui/kit'
  import { IconPicker, deleteObjects, statusStore } from '@hcengineering/view-resources'
  import setting from '@hcengineering/setting'
  import workflow from '@hcengineering/workflow'

  import TaskTypeTiedWorkflows from './TaskTypeTiedWorkflows.svelte'
  import ExportTaskTypePopup from './ExportTaskTypePopup.svelte'
  import { taskTypeStore, typeStore } from '../..'
  import { pendingStatusRenameOrders } from '../../statusRenameState'
  import plugin from '../../plugin'
  import StatesProjectEditor from '../state/StatesProjectEditor.svelte'
  import AddExistingStatusPopup from '../state/AddExistingStatusPopup.svelte'
  import TaskTypeIcon from './TaskTypeIcon.svelte'
  import TaskTypeHierarchySection from './TaskTypeHierarchySection.svelte'
  import MissingTaskTypeStatuses from './MissingTaskTypeStatuses.svelte'

  export let spaceType: ProjectType
  export let objectId: Ref<TaskType>
  export let name: string | undefined
  export let icon: Asset | undefined
  export let color: number | number[] | undefined
  export let readonly: boolean = true

  const client = getClient()

  let taskTypes: TaskType[] = []
  const taskTypesQuery = createQuery()
  $: taskTypesQuery.query(
    task.class.TaskType,
    { _id: { $in: spaceType?.tasks ?? [] } },
    (res) => {
      taskTypes = res
    },
    { sort: { _id: SortingOrder.Ascending } }
  )

  $: taskType = taskTypes.find((tt) => tt._id === objectId)
  $: name = taskType?.name
  $: icon = taskType?.icon
  $: color = resolvePaletteColor(taskType?.color)
  $: descriptor = client.getModel().findAllSync(task.class.TaskTypeDescriptor, { _id: taskType?.descriptor })
  $: states = (taskType?.statuses.map((p) => $statusStore.byId.get(p)).filter((p) => p !== undefined) as Status[]) ?? []

  $: orderProjectType = $typeStore.get(spaceType._id)
  $: orderTaskType = $taskTypeStore.get(objectId)
  $: renameOrderSnapshot = $pendingStatusRenameOrders.get(spaceType._id)?.get(objectId)
  $: statusOrderMismatch =
    renameOrderSnapshot ??
    (orderProjectType !== undefined &&
      hasTaskTypeStatusOrderMismatch(orderProjectType, orderTaskType, $taskTypeStore, $statusStore.byId))
  let tasksWithMissingStatus: Array<Pick<Task, 'kind' | 'status'>> = []
  const missingStatusQuery = createQuery()
  $: if (taskType !== undefined) {
    missingStatusQuery.query(
      task.class.Task,
      {
        kind: taskType._id,
        status: { $nin: taskType.statuses }
      },
      (res) => {
        tasksWithMissingStatus = res
      },
      { projection: { kind: 1, status: 1 } }
    )
  } else {
    missingStatusQuery.unsubscribe()
    tasksWithMissingStatus = []
  }
  $: missingStatusIds =
    getMissingTaskTypeStatuses(tasksWithMissingStatus, new Map(taskTypes.map((item) => [item._id, item]))).get(
      objectId
    ) ?? []

  let tasksCounter: number = 0
  let loading: boolean = true
  const tasksCounterQuery = createQuery()
  $: if (taskType !== undefined) {
    loading = tasksCounterQuery.query(
      task.class.Task,
      { kind: taskType._id },
      (res) => {
        tasksCounter = res.total
        loading = false
      },
      {
        total: true,
        limit: 1,
        projection: {
          _id: 1
        }
      }
    )
  }

  let errorMessage: IntlString | undefined = undefined
  let errorTaskTypeId: Ref<TaskType> | undefined = undefined

  $: if (taskType !== undefined && errorTaskTypeId !== taskType._id) {
    errorTaskTypeId = taskType._id
    errorMessage = undefined
  }

  function commitName (value: string): void {
    if (taskType === undefined || readonly) return

    const trimmed = value.trim()
    if (trimmed.length === 0) {
      errorMessage = plugin.string.TaskTypeNameEmpty
      return
    }

    const isDuplicate = taskTypes.some((tt) => tt._id !== taskType._id && isSameString(tt.name, trimmed))
    if (isDuplicate) {
      errorMessage = plugin.string.TaskTypeNameAlreadyExists
      return
    }
    errorMessage = undefined
    if (trimmed !== taskType.name) {
      void client.diffUpdate(taskType, { name: trimmed })
    }
  }

  function isSameString (a: string, b: string): boolean {
    return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
  }

  function selectIcon (el: MouseEvent): void {
    if (readonly) {
      return
    }
    // TODO: Be aware icon equal to descriptor one will not be shown in lists.
    const icons: Asset[] = [descriptor[0].icon]

    showPopup(
      IconPicker,
      { icon: taskType?.icon, color: taskType?.color, icons, showColor: false },
      el.target as HTMLElement,
      async (result) => {
        if (result !== undefined && result !== null && taskType !== undefined) {
          await client.update(taskType, { color: result.color, icon: result.icon })
        }
      }
    )
  }

  // Same anchor navigation as the project type editor (SpaceTypeEditor), in the order of the page
  const navigator: Array<{ id: string, label: IntlString }> = [
    { id: 'general', label: setting.string.General },
    { id: 'statuses', label: plugin.string.ProcessStates },
    { id: 'hierarchy', label: plugin.string.HierarchyRelations },
    { id: 'properties', label: setting.string.Properties }
  ]
  const sectionRefs: Record<string, HTMLElement | undefined> = {}
  defineSeparators('taskTypeEditor', secondNavSeparators)

  function handleAddExistingStatus (): void {
    if (taskType === undefined || readonly) return
    showPopup(AddExistingStatusPopup, { type: spaceType, taskType }, 'top')
  }

  function handleAddStatus (): void {
    if (taskType === undefined || readonly) {
      return
    }

    const icons: Asset[] = []
    const attr = findStatusAttr(getClient().getHierarchy(), taskType.ofClass)
    $settingsStore = {
      id: '#',
      component: task.component.CreateStatePopup,
      props: {
        status: undefined,
        taskType,
        _class: taskType.statusClass,
        category: task.statusCategory.Active,
        type: spaceType,
        ofAttribute: attr._id,
        icon: undefined,
        color: 0,
        icons,
        readonly
      }
    }
  }

  let isDeleting = false
  let isAligning = false

  $: canDelete = !loading && !isDeleting && tasksCounter === 0 && taskTypes.length > 1

  async function handleDelete (): Promise<void> {
    if (!canDelete || readonly || taskType == null || isDeleting) {
      return
    }
    isDeleting = true
    try {
      const tiedWorkflows = await client.findAll(workflow.class.Workflow, { taskType: taskType._id })

      showPopup(MessageBox, {
        label: plugin.string.Delete,
        message: plugin.string.Delete,
        component: tiedWorkflows.length > 0 ? TaskTypeTiedWorkflows : undefined,
        componentProps: { workflows: tiedWorkflows },
        dangerous: true,
        action: async () => {
          if (taskType == null) {
            return
          }

          await deleteObjects(client, [taskType])

          const loc = getCurrentLocation()
          loc.path.length -= 2
          navigate(loc)
        }
      })
    } finally {
      isDeleting = false
    }
  }
  async function showIssuesOfTaskType (): Promise<void> {
    if (taskType == null) return
    const descriptor = client
      .getModel()
      .findAllSync(task.class.TaskTypeDescriptor, { _id: taskType?.descriptor })
      .shift()
    if (descriptor?.openTasks !== undefined) {
      const f = await getResource(descriptor.openTasks)
      await f?.(taskType)
    }
  }

  function handleExport (): void {
    if (taskType == null) return
    showPopup(ExportTaskTypePopup, { taskType, taskTypes }, 'center')
  }

  onDestroy(() => {
    clearSettingsStore()
  })
</script>

{#if taskType !== undefined}
  <div class="hulyComponent-content__container columns">
    <div class="hulyComponent-content__column">
      <div class="hulyComponent-content__navHeader">
        <div class="hulyComponent-content__navHeader-menu">
          <IconButton
            kind="tertiary"
            icon={ui.icon.TextLines}
            size="small"
            inheritColor
            tooltip={{ label: task.string.TaskType }}
          />
        </div>
      </div>
      {#each navigator as navItem (navItem.id)}
        <NavItem
          type="type-anchor-link"
          label={navItem.label}
          on:click={() => {
            sectionRefs[navItem.id]?.scrollIntoView()
          }}
        />
      {/each}
    </div>
    <Separator name="taskTypeEditor" index={0} color="transparent" />
    <div class="hulyComponent-content__column content">
      <Scroller align="center" padding="var(--spacing-3)" bottomPadding="var(--spacing-3)">
        <div class="hulyComponent-content gap">
          <div id="general" bind:this={sectionRefs.general} class="hulyComponent-content__column-group mt-4">
            <div class="hulyComponent-content__header mb-6">
              <div class="flex-row-center gap-1-5">
                {#if !readonly}
                  <IconButton
                    icon={TaskTypeIcon}
                    iconProps={{ value: taskType, size: 'medium' }}
                    size="large"
                    kind="secondary"
                    data-id="btnSelectIcon"
                    disabled={readonly}
                    tooltip={{ label: view.string.Icon }}
                    on:click={selectIcon}
                  />
                {/if}
              </div>
              <div class="flex-row gap-1">
                <Button
                  icon={ui.icon.ArrowSquareOut}
                  label={plugin.string.CountTasks}
                  labelParams={{ count: tasksCounter }}
                  disabled={tasksCounter === 0}
                  kind="tertiary"
                  size="medium"
                  hasMenu
                  on:click={() => {
                    void showIssuesOfTaskType()
                  }}
                />
                <IconButton
                  icon={task.icon.Export}
                  tooltip={{ label: plugin.string.Export }}
                  kind="secondary"
                  size="small"
                  on:click={handleExport}
                />
                {#if canDelete}
                  <IconButton
                    icon={ui.icon.Trash}
                    size="small"
                    kind="secondary"
                    loading={isDeleting}
                    disabled={readonly || isDeleting}
                    tooltip={{ label: presentation.string.Delete }}
                    on:click={handleDelete}
                  />
                {/if}
              </div>
            </div>

            <div class="name" class:editable={!readonly}>
              <ModernEditbox
                value={taskType?.name ?? ''}
                label={plugin.string.TaskTypeName}
                size="large"
                kind="ghost"
                width="100%"
                disabled={readonly}
                error={errorMessage !== undefined}
                limit={32}
                on:input={() => {
                  if (errorMessage !== undefined) {
                    errorMessage = undefined
                  }
                }}
                on:blur={(evt) => {
                  commitName(evt.detail ?? '')
                }}
              />
              {#if errorMessage !== undefined}
                <div class="name-error">
                  <Icon icon={ui.icon.ExclamationCircle} size="small" fill="var(--theme-error-color)" />
                  <span><Label label={errorMessage} /></span>
                </div>
              {/if}
            </div>
          </div>

          <div id="statuses" bind:this={sectionRefs.statuses} class="hulyTableAttr-container">
            <div class="hulyTableAttr-header font-medium-12">
              <Icon icon={task.icon.ManageTemplates} size="small" />
              <span><Label label={plugin.string.ProcessStates} /></span>
              <div class="flex-row-center flex-gap-2">
                <IconButton
                  kind="secondary"
                  icon={task.icon.Import}
                  size="small"
                  data-id="btnAddExistingStatus"
                  tooltip={{ label: plugin.string.AddStatusExisting }}
                  on:click={handleAddExistingStatus}
                  disabled={readonly}
                />
                <IconButton
                  kind="primary"
                  icon={ui.icon.Plus}
                  size="small"
                  tooltip={{ label: presentation.string.Add }}
                  on:click={handleAddStatus}
                  disabled={readonly}
                />
              </div>
            </div>
            {#if statusOrderMismatch}
              <div class="m-4 status-order-warning">
                <Callout tone="warning" label={plugin.string.TaskTypeStatusOrderWarning}>
                  <Button
                    slot="actions"
                    kind="secondary"
                    size="small"
                    label={plugin.string.AlignTaskTypeStatusOrder}
                    disabled={readonly || renameOrderSnapshot !== undefined}
                    loading={isAligning}
                    on:click={async () => {
                      if (
                        orderProjectType === undefined ||
                        orderTaskType === undefined ||
                        readonly ||
                        isAligning ||
                        $pendingStatusRenameOrders.get(spaceType._id)?.has(objectId) === true
                      ) {
                        return
                      }
                      const statuses = alignTaskTypeStatusOrder(
                        orderProjectType,
                        orderTaskType,
                        $taskTypeStore,
                        $statusStore.byId
                      )
                      isAligning = true
                      try {
                        const apply = client.apply(`task-status:${orderProjectType._id}`, 'align-status-order')
                        apply.match(task.class.ProjectType, {
                          _id: orderProjectType._id,
                          modifiedOn: orderProjectType.modifiedOn
                        })
                        apply.match(task.class.TaskType, {
                          _id: orderTaskType._id,
                          modifiedOn: orderTaskType.modifiedOn
                        })
                        await apply.update(orderTaskType, { statuses })
                        await apply.commit()
                      } finally {
                        isAligning = false
                      }
                    }}
                  />
                </Callout>
              </div>
            {/if}
            <StatesProjectEditor
              {taskType}
              type={spaceType}
              {states}
              {readonly}
              on:delete={async (evt) => {
                if (taskType === undefined) {
                  return
                }
                const index = taskType.statuses.findIndex((p) => p === evt.detail.state._id)
                taskType.statuses.splice(index, 1)
                await client.update(taskType, {
                  statuses: taskType.statuses
                })
                await client.update(spaceType, {
                  statuses: calculateStatuses(spaceType, $taskTypeStore, [
                    { taskTypeId: taskType._id, statuses: taskType.statuses }
                  ])
                })
              }}
              on:move={async (evt) => {
                if (taskType === undefined || readonly) {
                  return
                }
                const index = taskType.statuses.findIndex((p) => p === evt.detail.stateID)
                if (index === -1) return
                const reordered = [...taskType.statuses]
                const state = reordered.splice(index, 1)[0]

                if (evt.detail.newCategory !== undefined) {
                  const stateDoc = $statusStore.byId.get(evt.detail.stateID)
                  if (stateDoc !== undefined) {
                    await client.update(stateDoc, {
                      category: evt.detail.newCategory
                    })
                  }
                }

                const statuses = [
                  ...reordered.slice(0, evt.detail.position),
                  state,
                  ...reordered.slice(evt.detail.position)
                ]
                await client.update(taskType, {
                  statuses
                })

                await client.update(spaceType, {
                  statuses: calculateStatuses(spaceType, $taskTypeStore, [{ taskTypeId: taskType._id, statuses }])
                })
              }}
            />
            {#if missingStatusIds.length > 0}
              <div class="m-4 missing-statuses-row">
                <MissingTaskTypeStatuses type={spaceType} {taskType} ids={missingStatusIds} disabled={readonly} />
              </div>
            {/if}
          </div>

          <div id="hierarchy" bind:this={sectionRefs.hierarchy}>
            <TaskTypeHierarchySection {taskType} {taskTypes} {readonly} />
          </div>

          <div class="flex-row-center mt-4 ml-4 mr-4 gap-4">
            <Toggle
              size="small"
              label={plugin.string.ShowParentTasks}
              checked={taskType.showParentTasks ?? false}
              disabled={readonly}
              on:change={(evt) => {
                if (taskType === undefined) {
                  return
                }
                void client.diffUpdate(taskType, { showParentTasks: evt.detail })
              }}
            />
          </div>

          <div id="properties" bind:this={sectionRefs.properties}>
            <ClassAttributes _class={taskType.targetClass} showHierarchy showMixins disabled={readonly} />
          </div>
        </div>
      </Scroller>
    </div>
  </div>
{/if}

<style lang="scss">
  .missing-statuses-row {
    align-self: stretch;
    display: flex;
    justify-content: flex-end;
  }

  .status-order-warning {
    align-self: stretch;
  }

  .status-order-warning :global(.callout__actions) {
    align-self: center;
  }

  .name {
    width: 100%;
    font-weight: 500;
    margin-left: 1rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    font-size: 1.5rem;

    &.editable {
      margin-left: 0;
    }

    .name-error {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      margin-top: 0.375rem;
      font-size: 0.8125rem;
      font-weight: 400;
      color: var(--global-negative-TextColor, #ef4444);
    }
  }
</style>
