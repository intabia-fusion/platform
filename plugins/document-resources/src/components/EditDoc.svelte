<!--
//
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
//
-->
<script lang="ts">
  import { Analytics } from '@hcengineering/analytics'
  import type { Attachment } from '@hcengineering/attachment'
  import attachment from '@hcengineering/attachment'
  import contact from '@hcengineering/contact'
  import type { Doc, Ref, WithLookup } from '@hcengineering/core'
  import core, { generateId, type Blob } from '@hcengineering/core'
  import type { Document, Teamspace } from '@hcengineering/document'
  import { DocumentEvents } from '@hcengineering/document'
  import notification from '@hcengineering/notification'
  import { Panel } from '@hcengineering/panel'
  import { getResource, setPlatformStatus, unknownError } from '@hcengineering/platform'
  import {
    ComponentExtensions,
    IconWithEmoji,
    MessageBox,
    copyTextToClipboard,
    createQuery,
    getClient
  } from '@hcengineering/presentation'
  import tags from '@hcengineering/tags'
  import type { MarkupNode } from '@hcengineering/text'
  import type { Heading } from '@hcengineering/text-editor'
  import { TableOfContents } from '@hcengineering/text-editor-resources'
  import type { ButtonItem } from '@hcengineering/ui'
  import ui, {
    Component,
    FocusHandler,
    Label,
    TimeSince,
    createFocusManager,
    getPaletteColorDef,
    showPopup,
    themeStore
  } from '@hcengineering/ui'
  import { Button, IconButton } from '@hcengineering/ui/kit'
  import view from '@hcengineering/view'
  import {
    ClassAttributeBar,
    IconPicker,
    ParentsNavigator,
    RelationsEditor,
    restrictionStore,
    showMenu,
    openDocInSidebar
  } from '@hcengineering/view-resources'
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'

  import TeamspacePresenter from './teamspace/TeamspacePresenter.svelte'
  import { unlockContent } from '..'
  import document from '../plugin'
  import { getDocumentUrl } from '../utils'
  import DocumentEditor from './DocumentEditor.svelte'
  import DocumentPresenter from './DocumentPresenter.svelte'
  import DocumentTitle from './DocumentTitle.svelte'
  import History from './sidebar/History.svelte'
  import References from './sidebar/References.svelte'

  export let _id: Ref<Document>
  export let readonly: boolean = false
  export let embedded: boolean = false
  // Sidebar preview renders embedded but still needs its own close button.
  export let allowClose: boolean = !embedded
  export let isSidebar: boolean = false

  $: locked = doc?.lockedBy != null
  $: readonly = $restrictionStore.readonly || locked

  let useMaxWidth = getUseMaxWidth()
  $: saveUseMaxWidth(useMaxWidth)

  export function canClose (): boolean {
    return false
  }

  let lastId: Ref<Doc> = _id
  const query = createQuery()
  const dispatch = createEventDispatcher()
  const client = getClient()

  let doc: WithLookup<Document> | undefined
  let title = ''
  let innerWidth: number

  let isCopied = false
  let copyTimeout: ReturnType<typeof setTimeout>

  let headings: Heading[] = []

  let loadedDocumentContent = false

  const notificationClient = getResource(notification.function.GetNotificationsClient).then((res) => res())

  $: read(_id)
  function read (_id: Ref<Doc>): void {
    if (lastId !== _id) {
      loadedDocumentContent = false
      const prev = lastId
      lastId = _id
      void notificationClient.then((client) => client.readDoc(prev))
    }
  }

  onDestroy(async () => {
    void notificationClient.then((client) => client.readDoc(_id))
    clearTimeout(copyTimeout)
  })

  async function createEmbedding (file: File): Promise<{ file: Ref<Blob>, type: string } | undefined> {
    if (doc === undefined) {
      return undefined
    }

    try {
      const uploadFile = await getResource(attachment.helper.UploadFile)
      const { uuid, metadata } = await uploadFile(file)
      const attachmentId: Ref<Attachment> = generateId()

      await client.addCollection(
        attachment.class.Embedding,
        doc.space,
        doc._id,
        document.class.Document,
        'embeddings',
        {
          file: uuid,
          name: file.name,
          type: file.type,
          size: file.size,
          lastModified: file.lastModified,
          metadata
        },
        attachmentId
      )

      return { file: uuid, type: file.type }
    } catch (err: any) {
      await setPlatformStatus(unknownError(err))
    }
  }

  $: _id !== undefined &&
    query.query(document.class.Document, { _id }, async (result) => {
      const prev = doc
      ;[doc] = result
      // reset only when title itself changed on server, otherwise unrelated updates clobber unsaved input
      if (prev?._id !== doc?._id || prev?.title !== doc?.title) {
        title = doc?.title ?? ''
      }
    })

  $: canSave = title.trim().length > 0

  async function saveTitle (ev: Event): Promise<void> {
    ev.preventDefault()

    if (doc === undefined || !canSave) {
      return
    }

    const nameTrimmed = title.trim()

    if (nameTrimmed.length > 0 && nameTrimmed !== doc.title) {
      await client.update(doc, { title: nameTrimmed })
    }
  }

  async function chooseIcon (): Promise<void> {
    if (doc !== undefined) {
      const { icon, color } = doc
      const icons = [document.icon.Document, document.icon.Teamspace]
      const update = async (result: any): Promise<void> => {
        if (result !== undefined && result !== null && doc !== undefined) {
          await client.update(doc, { icon: result.icon, color: result.color })
        }
      }
      showPopup(IconPicker, { icon, color, icons }, 'top', update, update)
    }
  }

  function showContextMenu (ev: MouseEvent): void {
    if (doc !== undefined) {
      showMenu(ev, { object: doc, excludedActions: [view.action.Open] })
    }
  }

  function getUseMaxWidth (): boolean {
    const useMaxWidth = localStorage.getItem('document.useMaxWidth')
    return useMaxWidth === 'true'
  }

  function saveUseMaxWidth (useMaxWidth: boolean): void {
    localStorage.setItem('document.useMaxWidth', useMaxWidth.toString())
  }

  let sideContentSpace = 0

  function updateSizeContentSpace (width: number): void {
    sideContentSpace = width
  }

  onMount(() => {
    dispatch('open', { ignoreKeys: ['comments', 'name'] })
  })

  $: aside = [
    {
      id: 'references',
      icon: document.icon.References,
      showTooltip: { label: document.string.Backlinks, direction: 'bottom' }
    },
    ...(readonly
      ? []
      : [
          {
            id: 'history',
            icon: document.icon.History,
            showTooltip: { label: document.string.History, direction: 'bottom' as const }
          }
        ])
  ] satisfies ButtonItem[]
  let selectedAside: string | boolean = false

  $: copyLinkLabel = isCopied ? document.string.DocumentUrlCopied : document.string.CopyDocumentUrl

  async function copyLink (): Promise<void> {
    if (doc === undefined) return
    try {
      await copyTextToClipboard(getDocumentUrl(doc))
    } catch {
      // No check when the browser refuses clipboard access
      return
    }
    isCopied = true
    clearTimeout(copyTimeout)
    copyTimeout = setTimeout(() => {
      isCopied = false
    }, 1500)
  }

  let editor: DocumentEditor
  let content: HTMLElement

  function getCurrentContent (): MarkupNode | undefined {
    if (!loadedDocumentContent) return undefined
    let result: MarkupNode | undefined
    editor?.commands()?.command(({ editor }) => {
      result = editor.getJSON() as MarkupNode
      return true
    })
    return result
  }

  function restoreVersion (node: MarkupNode): void {
    showPopup(
      MessageBox,
      {
        label: document.string.RestoreVersion,
        message: document.string.RestoreVersionConfirm,
        dangerous: true
      },
      undefined,
      (result?: boolean) => {
        if (result !== true) return
        // replace the editor state, collaboration propagates it to everyone
        editor?.commands()?.command(({ commands }) => commands.setContent(node as any, { emitUpdate: false }))
      }
    )
  }

  const manager = createFocusManager()

  onMount(() => {
    Analytics.handleEvent(DocumentEvents.DocumentOpened, { id: _id })
  })

  let spaceElement: Teamspace | undefined
  const spaceQuery = createQuery()

  $: if (doc?.space !== undefined) {
    spaceQuery.query(document.class.Teamspace, { _id: doc.space }, ([space]) => {
      spaceElement = space
    })
  }
  $: currentSpace = spaceElement?._id === doc?.space ? spaceElement : undefined
</script>

{#if !embedded && !isSidebar}
  <FocusHandler {manager} />
{/if}

{#if doc !== undefined}
  <Panel
    withoutActivity={!loadedDocumentContent}
    object={doc}
    {allowClose}
    isAside={true}
    customAside={aside}
    bind:selectedAside
    isHeader={false}
    isCustomAttr={false}
    isSub={false}
    bind:useMaxWidth
    maxWidthToggle="gutter"
    {sideContentSpace}
    printHeader={false}
    {embedded}
    adaptive="default"
    bind:content
    bind:innerWidth
    floatAside={false}
    on:open
    on:close={() => dispatch('close')}
  >
    <svelte:fragment slot="title">
      {#if currentSpace !== undefined}
        <TeamspacePresenter value={currentSpace} noCursor /> /
      {/if}
      <ParentsNavigator element={doc} />
      <DocumentPresenter value={doc} breadcrumb noUnderline />
      {#if locked}
        <div class="ml-2">
          <Button
            icon={document.icon.Lock}
            iconProps={{ size: 'x-small' }}
            label={document.string.Locked}
            kind="secondary"
            size="small"
            on:click={async () => {
              if (doc !== undefined) {
                await unlockContent(doc)
              }
            }}
          />
        </div>
      {/if}
    </svelte:fragment>

    <svelte:fragment slot="utils">
      {#if !$restrictionStore.disableActions}
        {#key doc._id}
          <Component
            is={contact.component.CollaboratorEditor}
            props={{
              object: doc,
              readonly: readonly || currentSpace === undefined,
              allowedAccounts: currentSpace?.private === true ? currentSpace.members : undefined
            }}
          />
        {/key}
      {/if}
      {#if doc}
        <ComponentExtensions
          extension={view.extensions.EditDocTitleExtension}
          props={{ _id: doc._id, _class: doc._class, value: doc, readonly }}
        />
      {/if}
      <!-- Same order as the issue header: link, sidebar, then the menu -->
      {#if !$restrictionStore.disableActions}
        <span class="copy-button" class:copied={isCopied}>
          <IconButton
            size="small"
            icon={isCopied ? ui.icon.Check : ui.icon.Link}
            iconSize="medium"
            kind="ghost"
            data-id="btnCopyDocumentUrl"
            tooltip={{ label: copyLinkLabel, direction: 'bottom' }}
            on:click={copyLink}
          />
        </span>
      {/if}
      {#if !embedded && doc}
        <IconButton
          size="small"
          icon={view.icon.Sidebar}
          iconSize="medium"
          kind="ghost"
          data-id="btnOpenInSidebar"
          tooltip={{ label: view.string.OpenInSidebar, direction: 'bottom' }}
          on:click={() => {
            if (doc !== undefined) {
              void openDocInSidebar(doc)
            }
          }}
        />
      {/if}
      {#if !$restrictionStore.disableActions}
        <IconButton
          size="small"
          id="btn-doc-title-open-more"
          icon={ui.icon.DotsHorizontal}
          iconSize="medium"
          kind="ghost"
          tooltip={{ label: view.string.MoreActions, direction: 'bottom' }}
          on:click={showContextMenu}
        />
      {/if}
    </svelte:fragment>

    <div class="container">
      <div class="title flex-row-center">
        <div class="icon">
          <IconButton
            size="medium"
            kind="ghost"
            icon={doc.icon === view.ids.IconWithEmoji ? IconWithEmoji : (doc.icon ?? document.icon.Document)}
            iconProps={doc.icon === view.ids.IconWithEmoji
              ? { icon: doc.color, size: 'large' }
              : {
                  size: 'large',
                  fill: getPaletteColorDef(doc.color, $themeStore.dark)?.icon ?? 'currentColor'
                }}
            disabled={readonly}
            tooltip={{ label: document.string.Icon, direction: 'bottom' }}
            on:click={chooseIcon}
          />
        </div>

        <DocumentTitle
          focusIndex={1}
          fill
          bind:value={title}
          {readonly}
          placeholder={document.string.DocumentNamePlaceholder}
          on:blur={(evt) => saveTitle(evt)}
          on:keydown={(evt) => {
            if (evt.key === 'Enter' || evt.key === 'ArrowDown') {
              editor.focus('start')
            }
          }}
        />
      </div>

      <div class="content select-text mt-4">
        <div class="toc-container">
          <div class="toc">
            <TableOfContents
              items={headings}
              on:select={(evt) => {
                const heading = evt.detail
                const element = window.document.getElementById(heading.id)
                element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
            />
          </div>
        </div>

        {#key doc._id}
          <DocumentEditor
            focusIndex={30}
            object={doc}
            {readonly}
            boundary={content}
            overflow="none"
            editorAttributes={{ style: 'padding: 0 2em 2em; margin: 0 -2em; min-height: 30vh' }}
            requestSideSpace={updateSizeContentSpace}
            attachFile={async (file) => {
              return await createEmbedding(file)
            }}
            on:headings={(evt) => {
              headings = evt.detail
            }}
            on:loaded={() => {
              loadedDocumentContent = true
            }}
            bind:this={editor}
          />
        {/key}
      </div>
    </div>

    <RelationsEditor object={doc} {readonly} />

    <svelte:fragment slot="aside">
      {#if selectedAside === 'references'}
        <References doc={doc._id} />
      {:else if selectedAside === 'history'}
        <History
          value={doc}
          {readonly}
          {getCurrentContent}
          on:restore={(evt) => {
            restoreVersion(evt.detail)
          }}
        />
      {/if}
    </svelte:fragment>

    <svelte:fragment slot="custom-attributes">
      <!-- TODO show other properties -->
      <ClassAttributeBar object={doc} _class={doc._class} to={core.class.Doc} ignoreKeys={['name']} {readonly} />

      <div class="doc-divider" />

      <div class="popupPanel-body__aside-grid">
        <span class="labelOnPanel">
          <Label label={core.string.Modified} />
        </span>
        <span class="time ml-1"><TimeSince value={doc?.modifiedOn} /></span>

        <div class="divider" />

        <span class="labelOnPanel">
          <Label label={document.string.Labels} />
        </span>
        <div class="flex">
          <Component
            is={tags.component.TagsAttributeEditor}
            props={{ object: doc, label: document.string.AddLabel, readonly }}
          />
        </div>
        <div class="divider" />
      </div>
    </svelte:fragment>
  </Panel>
{/if}

<style lang="scss">
  // A quiet confirmation of the copied link, same as in the issue header
  .copy-button {
    display: contents;
  }
  .copied :global(.button__icon) {
    animation: copied-pop 0.2s ease-out;
  }
  @keyframes copied-pop {
    from {
      transform: scale(0.6);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .copied :global(.button__icon) {
      animation: none;
    }
  }

  .container {
    display: flex;
    flex-direction: column;
    width: 100%;
    margin: auto;
  }

  .toc-container {
    position: absolute;
    pointer-events: none;
    inset: 0;
    z-index: 1;
  }

  .toc {
    width: 1rem;
    pointer-events: all;
    margin-left: -3rem;
    position: sticky;
    top: 0;
  }

  .content {
    position: relative;
    color: var(--content-color);
    line-height: 150%;
  }
  .title {
    font-size: 2.25rem;
    margin-top: 1.75rem;
    margin-bottom: 1rem;

    .icon {
      margin-left: -3rem;
      width: 3rem;
    }
  }
  .doc-divider {
    flex-shrink: 0;
    margin: 0 0 0.5rem;
    height: 1px;
    background-color: var(--theme-divider-color);
  }
</style>
