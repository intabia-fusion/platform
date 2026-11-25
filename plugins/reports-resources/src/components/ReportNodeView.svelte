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
  import { generateId, type Doc, type Ref } from '@hcengineering/core'
  import document, { createDocument, type Document } from '@hcengineering/document'
  import reports from '@hcengineering/reports'
  import { getResource, translate, type IntlString } from '@hcengineering/platform'
  import { createMarkup, getClient } from '@hcengineering/presentation'
  import { jsonToMarkup, type MarkupNode } from '@hcengineering/text'
  import type { ReportFilterSession } from '@hcengineering/view'
  import view from '@hcengineering/view'
  import ui, { Label, themeStore } from '@hcengineering/ui'
  import { Button, IconButton } from '@hcengineering/ui/kit'
  import { onDestroy } from 'svelte'
  import { NodeViewWrapper, editorContextPluginKey, type NodeViewProps } from '@hcengineering/text-editor-resources'
  import { getReportQueries, parseReportSource, type ReportQuery, type ReportSource } from './reportSource'
  import ReportOutput from './ReportOutput.svelte'
  import ReportConfig from './ReportConfig.svelte'
  import { reportPreview } from './reportPreview'
  import { createReportQueryRuntime } from './reportQueryRuntime'
  import type { ReportFlowRow } from './reportFlow'
  import { createReportSnapshot, parseReportSnapshot, type ReportSnapshot } from './reportSnapshot'

  export let selected = false
  export let node: NodeViewProps['node']
  export let editor: NodeViewProps['editor']
  export let updateAttributes: NodeViewProps['updateAttributes']

  let destroyed = false
  let revision = 0
  let previewGeneration = 0
  let previewAbort: AbortController | undefined
  let previewTimer: ReturnType<typeof setTimeout> | undefined
  let loading = false
  let error = ''
  let snapshotError = ''
  let actionError = ''
  let result = ''
  let renderedValue = ''
  let renderedError: string | undefined
  let empty = false
  let activeSource: ReportSource | undefined
  let configuring = false
  let editable = editor.isEditable
  let freezing = false
  let configureLabel = ''
  let freezeLabel = ''
  let priorityLabels: Map<string, string> | undefined
  let labelsGeneration = 0
  let emptyText = ''
  let results: Record<string, Doc[]> = {}
  let flowResults: Record<string, ReportFlowRow[]> = {}
  let filterSessions: Record<string, ReportFilterSession> = {}
  let queryStates: Record<string, { loading: boolean, error: string, count: number }> = {}
  let selectedQuery: ReportQuery | undefined
  let selectedRows: Doc[] = []
  let source: string
  let snapshot: ReportSnapshot | undefined
  let object: Document | undefined
  let previewData: { source: ReportSource, results: Record<string, Doc[]>, context: { asOf: number, timeZone: string } } | undefined
  const context = editorContextPluginKey.getState(editor.state)
  if (context?.objectId !== undefined && context.objectClass === document.class.Document && context.objectAttr === 'content') {
    void getClient().findOne(document.class.Document, { _id: context.objectId as Ref<Document> }).then((value) => { object = value })
  }
  $: initialSource = { name: 'issues', class: '', filter: [], format: 'markdown', template: emptyText } satisfies ReportSource

  function updateEditable (): void { editable = editor.isEditable }
  editor.on('update', updateEditable)
  editor.on('transaction', updateEditable)

  function readSource (text: string): ReportSource | undefined {
    try { return parseReportSource(text, false) } catch { return undefined }
  }

  function changeSource (value: ReportSource): void {
    updateAttributes({ source: JSON.stringify(value, null, 2) })
  }

  async function loadPriorityLabels (language: string): Promise<void> {
    const current = ++labelsGeneration
    priorityLabels = undefined
    const names = ['NoPriority', 'Urgent', 'High', 'Medium', 'Low']
    const labels = await Promise.all(names.map((name) => translate(('tracker:string:' + name) as IntlString, {}, language)))
    if (current !== labelsGeneration || destroyed) return
    priorityLabels = new Map(labels.map((label, index) => [String(index), label]))
    revision++
  }

  const runtime = createReportQueryRuntime((data) => {
    results = data.results
    flowResults = data.flowResults
    filterSessions = data.filterSessions
    queryStates = data.queryStates
    revision++
  })

  function run (text: string, frozen: boolean, frozenData: unknown): ReportSource | undefined {
    let parsed: ReportSource | undefined
    snapshot = undefined
    snapshotError = ''
    try {
      if (text !== '') parsed = parseReportSource(text)
      error = ''
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
    if (frozen) {
      try {
        if (typeof frozenData !== 'string') throw new Error('Snapshot is unavailable')
        if (parsed !== undefined) snapshot = parseReportSnapshot(frozenData, parsed)
      } catch (err) {
        snapshotError = err instanceof Error ? err.message : String(err)
      }
    }
    runtime.run(frozen ? undefined : (parsed ?? readSource(text)))
    revision++
    return parsed
  }

  function refresh (_revision: number, currentSource: ReportSource | undefined, frozen: boolean, saved: ReportSnapshot | undefined): void {
    const current = ++previewGeneration
    previewAbort?.abort()
    clearTimeout(previewTimer)
    previewAbort = new AbortController()
    previewData = undefined
    loading = !frozen && Object.values(queryStates).some((state) => state.loading)
    const failed = Object.entries(queryStates).find(([, state]) => state.error !== '')
    if (!frozen && failed !== undefined) error = `${failed[0]}: ${failed[1].error}`
    if (currentSource === undefined || (frozen && saved === undefined)) return
    const currentContext = saved === undefined
      ? { asOf: Date.now(), timeZone: getReportQueries(currentSource).find((query) => query.name === currentSource.selectedQuery)?.timeZone ?? getReportQueries(currentSource)[0]?.timeZone ?? currentSource.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone }
      : { asOf: saved.asOf, timeZone: saved.timeZone }
    const signal = previewAbort.signal
    async function update (): Promise<void> {
      const preview = await reportPreview(currentSource as ReportSource, saved?.results ?? results, frozen ? {} : queryStates,
        priorityLabels, frozen ? {} : flowResults, currentContext, signal)
      if (destroyed || current !== previewGeneration) return
      loading = preview.loading
      error = preview.error
      result = preview.value
      empty = preview.empty
      selectedQuery = preview.query
      selectedRows = preview.rows
      if (!frozen && !preview.loading && preview.error === '') {
        previewData = { source: currentSource as ReportSource, results, context: currentContext }
      }
    }
    if (currentSource.transform === undefined) void update()
    else {
      loading = true
      previewTimer = setTimeout(() => { void update() }, 250)
    }
  }

  async function freeze (): Promise<void> {
    if (freezing || object === undefined || previewData === undefined || loading || error !== '') return
    freezing = true
    actionError = ''
    const currentSource = source
    const currentResult = result
    const currentPreview = previewData
    try {
      const data = createReportSnapshot(currentPreview.source, currentPreview.results, currentPreview.context)
      const projected = await reportPreview(currentPreview.source, data.results, {}, priorityLabels, {}, currentPreview.context)
      if (destroyed || currentSource !== source) return
      if (projected.loading || projected.error !== '' || projected.value !== currentResult) {
        throw new Error('Select every query field required by the report before creating a snapshot')
      }
      const markup = jsonToMarkup({
        type: 'doc',
        content: [{
          type: 'report',
          attrs: {
            source: currentSource,
            reportId: generateId(),
            selectedSnapshot: null,
            frozenData: JSON.stringify(data),
            diagramWidth: node.attrs.diagramWidth ?? null,
            diagramHeight: node.attrs.diagramHeight ?? null
          }
        }]
      } as unknown as MarkupNode)
      const client = getClient()
      const id = await createDocument(client, object.space, {
        title: `${object.title} - ${new Date(currentPreview.context.asOf).toLocaleString($themeStore.language)}`,
        parent: object._id,
        content: markup
      }, createMarkup)
      const open = await getResource(view.function.OpenDocument)
      if (!(await open(document.class.Document, id))) throw new Error(`Snapshot document ${id} was created but could not be opened`)
    } catch (err) {
      if (!destroyed) actionError = err instanceof Error ? err.message : String(err)
    } finally {
      if (!destroyed) freezing = false
    }
  }

  onDestroy(() => {
    destroyed = true
    editor.off('update', updateEditable)
    editor.off('transaction', updateEditable)
    labelsGeneration++
    previewGeneration++
    previewAbort?.abort()
    clearTimeout(previewTimer)
    runtime.dispose()
  })
  $: source = node.attrs.source as string
  $: frozenData = node.attrs.frozenData
  $: frozen = frozenData != null || node.attrs.selectedSnapshot != null
  $: editSource = readSource(source)
  $: supported = editSource !== undefined && ['text', 'markdown', 'mermaid'].includes(editSource.format ?? 'text')
  $: canFreeze = !frozen && !freezing && !loading && error === '' && previewData !== undefined && (activeSource?.format !== 'mermaid' || (renderedValue === result && renderedError === ''))
  $: void translate(reports.string.ReportFreeze, {}, $themeStore.language).then((label) => { freezeLabel = label })
  $: void translate(reports.string.ReportEmptyMessage, {}, $themeStore.language).then((label) => { emptyText = label })
  $: void loadPriorityLabels($themeStore.language)
  $: void translate(configuring ? reports.string.ReportDone : reports.string.ReportConfigure, {}, $themeStore.language).then((label) => { configureLabel = label })
  $: activeSource = run(source, frozen, frozenData)
  $: refresh(revision, activeSource, frozen, snapshot)
</script>

<NodeViewWrapper data-type="report" contenteditable="false">
  <div class="report" class:configuring class:selected>
    {#if editable || (supported && object !== undefined && !frozen)}
      <header on:click|stopPropagation>
        {#if supported && object !== undefined && !frozen}
          <Button kind="ghost" size="small" aria-label={freezeLabel}
            tooltip={{ label: reports.string.ReportFreeze }} disabled={!canFreeze} on:click={() => { void freeze() }}>❄</Button>
        {/if}
        {#if editable}
          <IconButton icon={configuring ? ui.icon.ArrowsIn : ui.icon.PencilLine} kind="ghost" size="small"
            aria-label={configureLabel} aria-expanded={configuring}
            tooltip={{ label: configuring ? reports.string.ReportDone : reports.string.ReportConfigure }}
            on:click={() => { configuring = !configuring }} />
        {/if}
      </header>
    {/if}
    {#if actionError !== ''}<div role="alert"><Label label={reports.string.ReportError} />: {actionError}</div>{/if}
    {#if editable}
      <div class="report-editor" on:click|stopPropagation>
        {#if configuring}
          <ReportConfig {frozen} source={editSource ?? initialSource} onChange={changeSource} {filterSessions}
            results={frozen ? (snapshot?.results ?? {}) : results}
            queryStates={frozen ? Object.fromEntries(Object.entries(snapshot?.results ?? {}).map(([name, rows]) => [name, { loading: false, error: snapshotError, count: rows.length }])) : queryStates}
            {loading} {error} />
        {/if}
      </div>
    {/if}
    {#if snapshotError !== ''}
      <div role="alert"><Label label={reports.string.ReportError} />: {snapshotError}</div>
    {:else if source === ''}
      <div><Label label={reports.string.ReportEmptyMessage} /></div>
    {:else if loading}
      <div><Label label={reports.string.ReportLoading} /></div>
    {:else if error !== ''}
      <div role="alert"><Label label={reports.string.ReportError} />: {error}</div>
    {:else if activeSource !== undefined}
      <ReportOutput format={activeSource.format ?? 'text'} value={result} {empty}
        source={selectedQuery === undefined ? activeSource : { ...activeSource, ...selectedQuery }} rows={selectedRows}
        diagramWidth={node.attrs.diagramWidth ?? null} diagramHeight={node.attrs.diagramHeight ?? null}
        {editable} selected={selected || configuring}
        onRendered={(value, renderError) => { renderedValue = value; renderedError = renderError }}
        onResize={(width, height) => { updateAttributes({ diagramWidth: width, diagramHeight: height }) }} />
    {/if}
  </div>
</NodeViewWrapper>

<style lang="scss">
  .report {
    position: relative;
    border: 1px solid var(--theme-button-border);
    border-radius: 0.25rem;
    min-height: 3rem;
    box-sizing: border-box;
    padding: 0.5rem 5rem 0.5rem 0.5rem;
  }
  .report:hover {
    border-color: var(--theme-caption-color);
  }
  .report.selected,
  .report:focus-within {
    border-color: var(--theme-editbox-focus-border);
  }
  header {
    position: absolute;
    right: 0.5rem;
    top: 0.5rem;
    z-index: 1;
    display: flex;
    gap: 0.25rem;
  }
  .report-editor {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .report.configuring .report-editor {
    margin: -0.5rem -5rem 0.5rem -0.5rem;
    padding: 0.75rem;
    background: var(--theme-popup-color);
    border-bottom: 1px solid var(--theme-popup-divider);
  }
  .report-editor :global(.format-row) {
    padding-right: 5rem;
  }
</style>
