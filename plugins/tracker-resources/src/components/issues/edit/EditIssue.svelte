<!--
// Copyright © 2022, 2023 Hardcore Engineering Inc.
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
  import { AttachmentStyleBoxCollabEditor } from '@hcengineering/attachment-resources'
  import type { Class, Doc, Ref, WithLookup } from '@hcengineering/core'
  import { Panel } from '@hcengineering/panel'
  import presentation, {
    ActionContext,
    ComponentExtensions,
    contextStore,
    createQuery,
    getClient
  } from '@hcengineering/presentation'
  import setting, { settingId } from '@hcengineering/setting'
  import { taskTypeStore, typeStore } from '@hcengineering/task-resources'
  import type { Issue, Milestone } from '@hcengineering/tracker'
  import { TrackerEvents } from '@hcengineering/tracker'
  import type { Action, AnyComponent, Location } from '@hcengineering/ui'
  import ui, {
    Component,
    EditBox,
    FocusHandler,
    Label,
    createFocusManager,
    getCurrentResolvedLocation,
    locationToUrl,
    navigate,
    deviceOptionsStore as deviceInfo
  } from '@hcengineering/ui'
  import { IconButton } from '@hcengineering/ui/kit'
  import view from '@hcengineering/view'
  import {
    DocNavLink,
    ParentsNavigator,
    showMenu,
    RelationsEditor,
    openDocInSidebar
  } from '@hcengineering/view-resources'
  import ProjectPresenter from '../../projects/ProjectPresenter.svelte'
  import MilestonePresenter from '../../milestones/MilestonePresenter.svelte'
  import { NotificationClientImpl } from '@hcengineering/notification-resources'
  import { Analytics } from '@hcengineering/analytics'
  import { createEventDispatcher, onDestroy } from 'svelte'

  import { generateIssueShortLink, getIssueIdByIdentifier } from '../../../issues'
  import tracker from '../../../plugin'
  import IssueStatusActivity from '../IssueStatusActivity.svelte'
  import ControlPanel from './ControlPanel.svelte'
  import CopyToClipboard from './CopyToClipboard.svelte'
  import SubIssueSelector from './SubIssueSelector.svelte'
  import SubIssues from './SubIssues.svelte'
  import ParentIssues from './ParentIssues.svelte'
  import DependentIssues from './DependentIssues.svelte'

  export let _id: Ref<Issue> | string
  export let _class: Ref<Class<Issue>>
  export let embedded: boolean = false
  export let readonly: boolean = false
  export let allowClose: boolean = !embedded
  export let isSidebar: boolean = false

  let lastId: Ref<Issue> | undefined

  const queryClient = createQuery()
  const milestoneQuery = createQuery()
  let milestone: Milestone | undefined
  const dispatch = createEventDispatcher()
  const client = getClient()
  const hierarchy = client.getHierarchy()

  let issue: WithLookup<Issue> | undefined
  let title = ''
  let descriptionBox: AttachmentStyleBoxCollabEditor

  const inboxClient = NotificationClientImpl.getClient()

  let issueId: Ref<Issue> | undefined

  $: if (issue?.milestone != null) {
    milestoneQuery.query(tracker.class.Milestone, { _id: issue.milestone }, (res) => {
      milestone = res[0]
    })
  } else {
    milestoneQuery.unsubscribe()
    milestone = undefined
  }

  $: void getIssueIdByIdentifier(_id).then((res) => {
    issueId = res ?? (_id as Ref<Issue>)

    if (lastId === undefined) {
      lastId = issueId
    }
  })

  $: read(issueId)

  function read (_id?: Ref<Issue>): void {
    if (_id && lastId && lastId !== _id) {
      const prev = lastId
      lastId = _id
      void inboxClient.readDoc(prev)
    }
  }

  onDestroy(async () => {
    if (issueId === undefined) return
    void inboxClient.readDoc(issueId)
  })

  // By the base class, not `_class`: a task type change moves the issue to another class, and a
  // subscription pinned to the old one would lose it and collapse the panel.
  $: if (issueId !== undefined && _class !== undefined) {
    queryClient.query<Issue>(
      tracker.class.Issue,
      { _id: issueId },
      async (result) => {
        if (lastId !== issueId) {
          await save()
        }
        ;[issue] = result
        if (issue !== undefined) {
          title = issue.title
        }
      },
      {
        limit: 1
      }
    )
  }

  $: canSave = title.trim().length > 0
  $: hasParentIssue = issue?.attachedTo !== tracker.ids.NoParent

  let saved = false
  async function save (): Promise<void> {
    if (issue === undefined || !canSave) {
      return
    }

    const trimmedTitle = title.trim()

    if (trimmedTitle.length > 0 && trimmedTitle !== issue.title?.trim()) {
      await client.update(issue, { title: trimmedTitle })
      Analytics.handleEvent(TrackerEvents.IssueTitleUpdated, { issue: issue.identifier ?? issue._id })
    }
  }

  // Rare actions live in the menu, the header keeps only frequent ones.
  function showContextMenu (ev: MouseEvent): void {
    if (issue === undefined) return
    const panelActions: Action[] = [
      {
        label: tracker.string.TaskTypeSettings,
        icon: setting.icon.Setting,
        group: 'other',
        link: locationToUrl(classSettingLocation()),
        opensPage: true,
        action: async () => {
          navigate(classSettingLocation())
        }
      }
    ]
    showMenu(ev, {
      object: issue,
      withHeaderActions: mobileAdaptive,
      excludedActions: [view.action.Open],
      actions: panelActions
    })
  }

  function classSettingLocation (): Location {
    const loc = getCurrentResolvedLocation()
    loc.path[2] = settingId
    if (projectType?._id != null && issue?.kind != null) {
      loc.path[3] = 'spaceTypes'
      loc.path[4] = projectType?._id
      loc.path[5] = 'taskTypes'
      loc.path[6] = issue?.kind
      loc.path.length = 7
    } else {
      loc.path.length = 3
    }
    loc.fragment = undefined
    return loc
  }

  $: showOpenInSidebar = !embedded && issue !== undefined && !mobileAdaptive
  // The title sheds parts only when it does not fit: the parent chain folds, the project hides, then the chain hides.
  let titleRoom = Infinity
  // Natural title width at each level but the last
  let titleWidths = [0, 0, 0]
  $: titleLevel = fittingLevel(titleWidths, titleRoom)
  $: if (_id !== undefined) titleWidths = [0, 0, 0]

  // The first level that fits; an unmeasured level (0) counts as fitting until it is measured.
  function fittingLevel (widths: number[], room: number): number {
    const level = widths.findIndex((width) => width <= room)
    return level === -1 ? widths.length : level
  }

  // Measures the room the header gives the title and the natural width of its content.
  function watchTitle (node: HTMLElement): { destroy: () => void } {
    const room = node.parentElement ?? node
    const content = node.firstElementChild as HTMLElement
    const observer = new ResizeObserver(() => {
      titleRoom = room.clientWidth
      if (titleLevel < titleWidths.length) {
        titleWidths[titleLevel] = content.offsetWidth
        titleWidths = titleWidths
      }
    })
    observer.observe(room)
    observer.observe(content)
    return {
      destroy: () => {
        observer.disconnect()
      }
    }
  }

  const manager = createFocusManager()
  export function canClose (): boolean {
    if (descriptionBox.isFocused()) {
      return false
    }
    return true
  }

  // If it is embedded
  $: lastCtx = $contextStore.getLastContext()
  $: isContextEnabled = lastCtx?.mode === 'editor' || lastCtx?.mode === 'browser'

  $: descriptionKey = hierarchy.getAttribute(tracker.class.Issue, 'description')

  function getEditorFooter (
    _class?: Ref<Class<Doc>>
  ): { footer: AnyComponent, props?: Record<string, any> } | undefined {
    if (_class === undefined) {
      return
    }
    const clazz = hierarchy.getClass(_class)
    const editorMixin = hierarchy.as(clazz, view.mixin.ObjectEditorFooter)
    if (editorMixin?.editor == null && clazz.extends != null) return getEditorFooter(clazz.extends)
    if (editorMixin.editor !== undefined) {
      return { footer: editorMixin.editor, props: editorMixin?.props }
    }
    return undefined
  }
  $: currentClass = issue?._class ?? _class
  $: editorFooter = getEditorFooter(currentClass)

  let content: HTMLElement

  $: taskType = issue?.kind !== undefined ? $taskTypeStore.get(issue?.kind) : undefined

  $: projectType = taskType?.parent !== undefined ? $typeStore.get(taskType.parent) : undefined

  async function unsetParentIssue (): Promise<void> {
    if (issue === undefined || readonly) return

    await client.update(issue, { attachedTo: tracker.ids.NoParent })
    Analytics.handleEvent(TrackerEvents.IssueParentUnset, { issue: issue.identifier ?? issue._id })
  }

  // Mobile header has room for two buttons only: context menu and the properties aside.
  $: mobileAdaptive = $deviceInfo.isMobile && $deviceInfo.minWidth
</script>

{#if !embedded && !isSidebar}
  <FocusHandler {manager} isEnabled={isContextEnabled} />
  <ActionContext
    context={{
      mode: 'editor'
    }}
  />
{/if}

{#if issue !== undefined}
  <Panel
    object={issue}
    isHeader={false}
    withoutInput={readonly}
    {allowClose}
    isSub={false}
    {embedded}
    withoutActivity={false}
    printAside={true}
    adaptive="default"
    useMaxWidth={mobileAdaptive ? undefined : true}
    maxWidthToggle="gutter"
    bind:content
    on:open
    on:close={() => dispatch('close')}
    on:select
  >
    <svelte:fragment slot="title">
      <!-- Clips instead of running under the header buttons when space is short -->
      <div class="issue-title" use:watchTitle>
        <div class="issue-title__content">
          {#if !embedded && !mobileAdaptive && titleLevel < 2 && issue.space}
            <ProjectPresenter value={issue.space} openIssues={true} />
            <span class="breadcrumb-separator">›</span>
          {/if}
          {#if !embedded && !mobileAdaptive && titleLevel < 3 && issue.attachedTo !== tracker.ids.NoParent}
            <ParentsNavigator element={issue} maxItems={titleLevel > 0 ? 1 : Infinity} />
          {/if}
          {#if embedded}
            <DocNavLink noUnderline object={issue}>
              <div class="title">{issue.identifier}</div>
            </DocNavLink>
          {:else}
            <div class="title not-active overflow-label">{issue.identifier}</div>
          {/if}

          {#if !mobileAdaptive && (projectType?.tasks.length ?? 0) > 1 && taskType !== undefined}
            ({taskType.name})
          {/if}
          {#if milestone !== undefined}
            <span class="milestone" data-id="issue-title-milestone">(<MilestonePresenter value={milestone} />)</span>
          {/if}
          <ComponentExtensions
            extension={tracker.extensions.EditIssueTitle}
            props={{ size: 'medium', kind: 'ghost', space: issue.space, value: issue, readonly }}
          />
        </div>
      </div>
    </svelte:fragment>
    <svelte:fragment slot="pre-utils">
      <!-- A narrow header has no room for them: the menu gets them as header actions -->
      {#if !mobileAdaptive}
        <ComponentExtensions
          extension={view.extensions.EditDocTitleExtension}
          props={{ _id: issue._id, _class: currentClass, value: issue, readonly }}
        />
      {/if}
      <ComponentExtensions
        extension={tracker.extensions.EditIssueHeader}
        props={{ size: 'medium', kind: 'ghost', space: issue.space, readonly, value: issue }}
      />
      {#if saved}
        <Label label={presentation.string.Saved} />
      {/if}
    </svelte:fragment>

    <svelte:fragment slot="utils">
      {#if !readonly && !mobileAdaptive}
        <CopyToClipboard issueUrl={generateIssueShortLink(issue.identifier)} />
      {/if}
      {#if showOpenInSidebar}
        <IconButton
          size="small"
          icon={view.icon.Sidebar}
          iconSize="medium"
          kind="ghost"
          data-id="btnOpenInSidebar"
          tooltip={{ label: view.string.OpenInSidebar }}
          on:click={() => {
            if (issue !== undefined) {
              void openDocInSidebar(issue)
            }
          }}
        />
      {/if}
      {#if !readonly}
        <IconButton
          size="small"
          tooltip={{ label: view.string.MoreActions }}
          icon={ui.icon.DotsHorizontal}
          iconSize="medium"
          kind="ghost"
          data-id="btnMoreActions"
          on:click={showContextMenu}
        />
      {/if}
    </svelte:fragment>

    {#if hasParentIssue}
      <div class="mb-6 flex-row-center">
        <SubIssueSelector {issue} />
        {#if !readonly}
          <div class="ml-2">
            <IconButton
              size="small"
              icon={tracker.icon.UnsetParent}
              iconProps={{ size: 'medium' }}
              kind="ghost"
              tooltip={{ label: tracker.string.UnsetParentIssue }}
              data-id="btnUnsetParent"
              on:click={() => {
                void unsetParentIssue()
              }}
            />
          </div>
        {/if}
      </div>
    {/if}
    <EditBox
      focusIndex={1}
      bind:value={title}
      disabled={readonly}
      placeholder={tracker.string.IssueTitlePlaceholder}
      kind="large-style"
      on:blur={save}
    />
    <div class="w-full mt-6">
      <AttachmentStyleBoxCollabEditor
        focusIndex={30}
        object={issue}
        {readonly}
        key={{ key: 'description', attr: descriptionKey }}
        bind:this={descriptionBox}
        identifier={issue?.identifier}
        placeholder={tracker.string.IssueDescriptionPlaceholder}
        boundary={content}
        on:saved={(evt) => {
          saved = evt.detail
        }}
      />
    </div>
    <div class="mt-6">
      {#key issue._id}
        <SubIssues focusIndex={50} {issue} shouldSaveDraft />
        {#if taskType?.showParentTasks === true}
          <ParentIssues {issue} />
        {/if}
        <DependentIssues {issue} />
      {/key}
    </div>

    <RelationsEditor object={issue} {readonly} />

    {#if editorFooter}
      <div class="step-tb-6">
        <Component
          is={editorFooter.footer}
          props={{ object: issue, _class: currentClass, ...editorFooter.props, readonly }}
        />
      </div>
    {/if}

    <span slot="actions-label" class="select-text">
      {issue.identifier}
    </span>

    <svelte:fragment slot="custom-attributes">
      {#if issue !== undefined}
        <div class="space-divider" />
        <ControlPanel {issue} {readonly} />
      {/if}

      <div class="popupPanel-body__aside-grid">
        <div class="divider" />
        <IssueStatusActivity {issue} />
      </div>
    </svelte:fragment>
  </Panel>
{/if}

<style lang="scss">
  .issue-title {
    display: flex;
    align-items: center;
    gap: var(--spacing-0_5);
    min-width: 0;
    overflow: hidden;

    // Keeps its natural width so an overflow is measurable and folds the chain instead
    &__content {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: var(--spacing-0_5);
    }
  }
  .breadcrumb-separator {
    margin: 0 0.5rem;
    color: var(--theme-caption-color);
  }
  .milestone {
    display: flex;
    align-items: center;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }
</style>
