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
// See the License for the specific language governing permissions and
// limitations under the License.
-->
<script lang="ts">
  import type { Doc, DocumentQuery, Ref, Space, WithLookup } from '@hcengineering/core'
  import { getCurrentAccount, isOwnerOrMaintainer } from '@hcengineering/core'
  import type { Asset, IntlString } from '@hcengineering/platform'
  import { translateCB } from '@hcengineering/platform'
  import { ComponentExtensions, getClient } from '@hcengineering/presentation'
  import type { Board, Issue, Project } from '@hcengineering/tracker'
  import { TrackerEvents, canEditBoard } from '@hcengineering/tracker'
  import type { IModeSelector } from '@hcengineering/ui'
  import ui, { BlankView, type DropdownIntlItem, showPopup, themeStore } from '@hcengineering/ui'
  import { columnControlStore } from '@hcengineering/kanban'
  import { setContext } from 'svelte'
  import { writable } from 'svelte/store'
  import { IconButton, MenuButton } from '@hcengineering/ui/kit'
  import type { ViewOptions, Viewlet } from '@hcengineering/view'
  import view from '@hcengineering/view'
  import {
    FilterBar,
    filterStore,
    getDefaults,
    getViewOptions,
    viewOptionStore,
    selectionStore,
    setViewOptions,
    SpaceHeader,
    TimelineMonthSelector,
    ViewletContentView,
    ViewletSettingButton,
    canEditSpace
  } from '@hcengineering/view-resources'
  import task, { type Project as TaskProject } from '@hcengineering/task'
  import { ProjectTypeSettingsLink, TaskTypeDiagramPopup, taskTypeStore } from '@hcengineering/task-resources'
  import type { ProjectWorkflow } from '@hcengineering/workflow'
  import workflow from '@hcengineering/workflow'

  import tracker from '../../plugin'
  import CreateIssue from '../CreateIssue.svelte'
  import { openProjectSettings } from '../../projectSettings'
  import { boardContextKey, boardLocation, reportBoardError, shareBoard } from '../../boards'
  import { activeProjects, exportIssuesToCSV } from '../../utils'
  import IssueStatistics from '../milestones/IssueStatistics.svelte'
  import { normalizeIssueTimeConfig } from './edit/issueTimePreference'
  import MilestoneTimelineAdd from '../milestones/MilestoneTimelineAdd.svelte'

  export let space: Ref<Space> | undefined = undefined
  export let query: DocumentQuery<Issue> = {}
  export let title: IntlString | undefined = undefined
  export let label: string = ''
  export let icon: Asset | undefined = undefined
  export let modeSelectorProps: IModeSelector | undefined = undefined
  // A board turns the kanban into the board's columns, lanes and colors
  export let board: Board | undefined = undefined
  // A board in place of the project issues: picking a viewlet closes it

  const boardStore = writable<Board | undefined>(board)
  $: boardStore.set(board)
  setContext(boardContextKey, boardStore)

  export let viewlet: WithLookup<Viewlet> | undefined = undefined
  function normalizeConfig (config: Viewlet['config'], source: Viewlet): Viewlet['config'] {
    return normalizeIssueTimeConfig(config, source)
  }
  const viewlets: WithLookup<Viewlet>[] | undefined = undefined
  let viewOptions: ViewOptions | undefined
  // A board has no view options button: its header shows the density slider only, the rest is in its settings
  $: if (board !== undefined && viewlet !== undefined) {
    viewOptions = getViewOptions(viewlet, $viewOptionStore, getDefaults(viewlet.viewOptions))
  }

  let search = ''
  let searchQuery: DocumentQuery<Issue> = { ...query }
  function updateSearchQuery (search: string): void {
    searchQuery =
      search === '' ? { ...query } : { ...query, $search: search, $searchIn: ['title', 'identifier', 'content'] }
  }
  $: if (query) updateSearchQuery(search)
  let resultQuery: DocumentQuery<Issue> = { ...searchQuery }

  $: if (title) {
    translateCB(title, {}, $themeStore.language, (res) => {
      label = res
    })
  }

  const client = getClient()
  const hierarchy = client.getHierarchy()

  $: currentProject = space ? ($activeProjects.get(space as Ref<Project>) as ProjectWorkflow | undefined) : undefined
  $: workflowsMap =
    currentProject && hierarchy.hasMixin(currentProject, workflow.mixin.ProjectWorkflow)
      ? hierarchy.as<TaskProject, ProjectWorkflow>(currentProject, workflow.mixin.ProjectWorkflow).workflows
      : undefined
  $: hasWorkflow = workflowsMap != null && Object.keys(workflowsMap).length > 0
  $: currentTaskTypes = currentProject?.type
    ? Array.from($taskTypeStore.values()).filter((t) => t.parent === currentProject.type)
    : []
  $: hasTaskTypes = currentTaskTypes.length > 0
  $: noTaskTypes = currentProject !== undefined && $taskTypeStore.size > 0 && !hasTaskTypes

  $: projectRef = space as Ref<Project> | undefined
  let canEditProject = false
  // Depends on the project itself: on a reload the space is known before the project is loaded
  async function checkCanEditProject (project: ProjectWorkflow | undefined): Promise<void> {
    const can = project !== undefined && (await canEditSpace(project))
    if (project === currentProject) canEditProject = can
  }
  $: void checkCanEditProject(currentProject)

  // Same check as the project type editor in settings
  const canConfigureTypes = isOwnerOrMaintainer()

  const WORKFLOW_ITEM_ID = 'workflow'
  const TASK_TYPES_ITEM_ID = 'task-types'
  const EXPORT_CSV_ITEM_ID = 'export-scv'
  const MERGE_BY_CATEGORY_ITEM_ID = 'merge-columns-by-category'
  const RESET_MERGE_ITEM_ID = 'reset-merged-columns'
  const BOARD_SETTINGS_ITEM_ID = 'board-settings'
  const BOARD_SHARE_ITEM_ID = 'board-share'

  // Column merging of the board shown for this viewlet; only a kanban registers it.
  $: columnControls = viewlet != null ? $columnControlStore.get(viewlet._id) : undefined

  $: menuItems = [
    ...(board !== undefined
      ? [{ id: BOARD_SHARE_ITEM_ID, label: tracker.string.ShareBoard, icon: view.icon.CopyLink }]
      : []),
    ...(board !== undefined && canEditBoard(board, getCurrentAccount().uuid)
      ? [{ id: BOARD_SETTINGS_ITEM_ID, label: tracker.string.BoardSettings, icon: view.icon.Setting }]
      : []),
    ...(hasWorkflow
      ? [
          {
            id: WORKFLOW_ITEM_ID,
            label: workflow.string.WorkflowScheme,
            icon: workflow.icon.Workflow
          }
        ]
      : []),
    ...(hasTaskTypes
      ? [
          {
            id: TASK_TYPES_ITEM_ID,
            label: task.string.TaskTypesDiagram,
            icon: task.icon.TypeHierarchy
          }
        ]
      : []),
    ...[
      {
        id: EXPORT_CSV_ITEM_ID,
        label: tracker.string.ExportToCSV,
        icon: tracker.icon.Export
      }
    ],
    ...(columnControls?.canMergeByGroup === true && viewOptions?.groupBy?.[0] === 'status'
      ? [{ id: MERGE_BY_CATEGORY_ITEM_ID, label: tracker.string.MergeColumnsByCategory, icon: ui.icon.LayoutSplit }]
      : []),
    ...(columnControls?.merged === true
      ? [{ id: RESET_MERGE_ITEM_ID, label: tracker.string.ResetMergedColumns, icon: ui.icon.ArrowUturnLeft }]
      : [])
  ] satisfies DropdownIntlItem[]

  function openWorkflowDiagram (): void {
    if (workflowsMap == null) return
    showPopup(
      workflow.component.WorkflowDiagramPopup,
      {
        space,
        workflowsMap,
        fullSize: false
      },
      'centered'
    )
  }

  function openTaskTypeDiagram (): void {
    if (currentTaskTypes.length === 0) return
    showPopup(
      TaskTypeDiagramPopup,
      {
        taskTypes: currentTaskTypes,
        fullSize: false
      },
      'centered'
    )
  }

  function handleMenuSelected (event?: CustomEvent<string>): void {
    const action = event?.detail
    if (action === WORKFLOW_ITEM_ID) {
      openWorkflowDiagram()
    } else if (action === TASK_TYPES_ITEM_ID) {
      openTaskTypeDiagram()
    } else if (action === EXPORT_CSV_ITEM_ID) {
      void exportIssuesToCSV(resultQuery)
    } else if (action === MERGE_BY_CATEGORY_ITEM_ID) {
      columnControls?.mergeByGroup()
    } else if (action === RESET_MERGE_ITEM_ID) {
      columnControls?.resetMerge()
    } else if (action === BOARD_SETTINGS_ITEM_ID && board !== undefined) {
      boardLocation(board._id, true)
    } else if (action === BOARD_SHARE_ITEM_ID && board !== undefined) {
      void shareBoard(board).catch(reportBoardError)
    }
  }

  $: isFiltered = search !== '' || $filterStore.length > 0
  $: emptyState = isFiltered
    ? { icon: tracker.icon.Issues, header: tracker.string.NoIssuesFound, label: tracker.string.NoIssuesFoundText }
    : { icon: tracker.icon.Issues, header: tracker.string.NoIssuesYet, label: tracker.string.NoIssuesYetText }

  // Prevent groupBy and swimLaneBy from being the same field.
  $: if (viewlet != null && viewOptions != null) {
    const groupBy = (viewOptions.groupBy ?? [])[0]
    const swimLaneBy = (viewOptions as any).swimLaneBy as string | undefined
    if (swimLaneBy != null && swimLaneBy !== 'none' && groupBy === swimLaneBy) {
      const fixed = { ...(viewOptions as any), swimLaneBy: 'none' }
      setViewOptions(viewlet, fixed)
      viewOptions = fixed
    }
  }

  function filterIssues (docs: Doc[]): Issue[] {
    const h = getClient().getHierarchy()
    return (docs ?? []).filter(
      (it) =>
        h.isDerived(it._class, tracker.class.Issue) &&
        (it as Issue).estimation != null &&
        (it as Issue).reportedTime != null &&
        (it as Issue).remainingTime != null
    ) as Issue[]
  }
</script>

<SpaceHeader
  _class={tracker.class.Issue}
  spaces={board?.projects}
  {icon}
  bind:viewlet
  bind:search
  showLabelSelector={$$slots.label_selector}
  viewletQuery={{ attachTo: tracker.class.Issue, variant: { $exists: false } }}
  defaultViewletDescriptor={board !== undefined ? tracker.viewlet.Kanban : undefined}
  hideViewlets={board !== undefined}
  searchFirst={board !== undefined}
  adaptive={board !== undefined ? 'freezeActions' : undefined}
  {viewlets}
  {label}
  {space}
  {resultQuery}
  {modeSelectorProps}
>
  <svelte:fragment slot="header-tools">
    <!-- Made with the viewlet known: made before, its binding writes its empty viewlet over the one
         a cached viewlet query sets while the header mounts, and the button stays empty -->
    {#if viewlet !== undefined && board === undefined}
      <ViewletSettingButton bind:viewOptions bind:viewlet {normalizeConfig} />
    {/if}
  </svelte:fragment>

  <svelte:fragment slot="label_selector">
    <slot name="label_selector" />
  </svelte:fragment>

  <svelte:fragment slot="type_selector">
    <slot name="type_selector" {viewlet} />
  </svelte:fragment>

  <svelte:fragment slot="afterSearch">
    <slot name="afterSearch" />
  </svelte:fragment>

  <svelte:fragment slot="actions">
    <slot name="board_actions" {viewlet} {viewOptions} />
    {#if menuItems.length > 0}
      <MenuButton
        data-id="btnIssuesMenu"
        icon={board !== undefined ? ui.icon.DotsVertical : ui.icon.DotsHorizontal}
        kind="secondary"
        size="small"
        noSelection
        tooltip={{ label: view.string.MoreActions }}
        items={menuItems}
        on:selected={handleMenuSelected}
      />
    {/if}
    {#if canEditProject && space !== undefined}
      <IconButton
        data-id="btnProjectSettings"
        icon={view.icon.Setting}
        kind="secondary"
        size="small"
        tooltip={{ label: tracker.string.ProjectSettings }}
        on:click={() => {
          if (projectRef !== undefined) openProjectSettings(projectRef)
        }}
      />
    {/if}
    <ComponentExtensions
      extension={tracker.extensions.IssueListHeader}
      props={{ size: 'small', kind: 'tertiary', space }}
    />
  </svelte:fragment>
  <svelte:fragment slot="extra">
    {#if viewlet?.descriptor === view.viewlet.Timeline}
      <TimelineMonthSelector />
      <MilestoneTimelineAdd {space} />
    {/if}
    {#if $selectionStore.docs.length > 0}
      {@const issues = filterIssues($selectionStore.docs)}
      {#if issues.length > 0}
        <IssueStatistics docs={issues} itemsProj={issues} />
      {/if}
    {/if}
  </svelte:fragment>
</SpaceHeader>
<FilterBar
  _class={tracker.class.Issue}
  spaces={board?.projects}
  {space}
  query={searchQuery}
  {viewOptions}
  on:change={(e) => (resultQuery = e.detail)}
/>
<slot name="afterHeader" />
{#if noTaskTypes && currentProject !== undefined}
  <div class="flex-col-center flex-grow">
    {#if canConfigureTypes}
      <BlankView
        icon={tracker.icon.Issues}
        header={tracker.string.NoProjectTaskTypes}
        label={tracker.string.NoProjectTaskTypesText}
      >
        <ProjectTypeSettingsLink projectType={currentProject.type} />
      </BlankView>
    {:else}
      <BlankView
        icon={tracker.icon.Issues}
        header={tracker.string.NoProjectTaskTypes}
        label={tracker.string.NoProjectTaskTypesAskOwner}
      />
    {/if}
  </div>
{:else if viewlet !== undefined && viewOptions !== undefined}
  <ViewletContentView
    _class={tracker.class.Issue}
    {viewlet}
    query={resultQuery}
    {space}
    {viewOptions}
    createItemDialog={CreateIssue}
    createItemLabel={tracker.string.AddIssueTooltip}
    createItemEvent={TrackerEvents.IssuePlusButtonClicked}
    createItemDialogProps={{ shouldSaveDraft: true }}
    {emptyState}
    {normalizeConfig}
  />
{/if}
