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
  import { translate, type IntlString } from '@hcengineering/platform'
  import type { Doc } from '@hcengineering/core'
  import { Card } from '@hcengineering/presentation'
  import reports from '@hcengineering/reports'
  import { Label, themeStore } from '@hcengineering/ui'
  import { Dropdown } from '@hcengineering/ui/kit'
  import type { ReportFilterSession } from '@hcengineering/view'
  import { createEventDispatcher, onDestroy, onMount } from 'svelte'
  import ReportConfig from './ReportConfig.svelte'
  import ReportOutput from './ReportOutput.svelte'
  import { reportPreview } from './reportPreview'
  import { parseReportSource } from './reportSource'
  import { createReportPreset, reportPresets, type ReportPreset } from './reportPresets'
  import { createReportQueryRuntime } from './reportQueryRuntime'
  import type { ReportFlowRow } from './reportFlow'
  import type { ReportSource } from './reportSource'

  export let source: ReportSource
  const dispatch = createEventDispatcher()
  let filterSessions: Record<string, ReportFilterSession> = {}
  let results: Record<string, Doc[]> = {}
  let flowResults: Record<string, ReportFlowRow[]> = {}
  let queryStates: Record<string, { loading: boolean, error: string, count: number }> = {}
  let loading = false
  let queryError = ''
  let selectedPreset = false
  let activePreset: ReportPreset | undefined
  let choiceGeneration = 0
  let labelsGeneration = 0
  let priorityLabels: Map<string, string> | undefined
  let renderedValue = ''
  let renderStatus: string | undefined
  let preview: Awaited<ReturnType<typeof reportPreview>> | undefined
  let previewGeneration = 0
  let previewAbort: AbortController | undefined
  let previewTimer: ReturnType<typeof setTimeout> | undefined

  function updatePreview (
    value: ReportSource | undefined,
    rows: Record<string, Doc[]>,
    states: typeof queryStates,
    labels: typeof priorityLabels,
    flows: typeof flowResults
  ): void {
    const current = ++previewGeneration
    previewAbort?.abort()
    clearTimeout(previewTimer)
    previewAbort = new AbortController()
    if (value === undefined) {
      preview = undefined
      return
    }
    const signal = previewAbort.signal
    async function update (): Promise<void> {
      const next = await reportPreview(value as ReportSource, rows, states, labels, flows, undefined, signal)
      if (current === previewGeneration) preview = next
    }
    if (value.transform === undefined) void update()
    else {
      preview = undefined
      previewTimer = setTimeout(() => {
        void update()
      }, 250)
    }
  }

  async function loadPriorityLabels (language: string): Promise<void> {
    const current = ++labelsGeneration
    priorityLabels = undefined
    const names = ['NoPriority', 'Urgent', 'High', 'Medium', 'Low']
    const labels = await Promise.all(
      names.map((name) => translate(('tracker:string:' + name) as IntlString, {}, language))
    )
    if (current === labelsGeneration) priorityLabels = new Map(labels.map((label, index) => [String(index), label]))
  }

  function parse (value: ReportSource): { source?: ReportSource, error: string } {
    try {
      return { source: parseReportSource(JSON.stringify(value)), error: '' }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  }

  const runtime = createReportQueryRuntime((snapshot) => {
    filterSessions = snapshot.filterSessions
    results = snapshot.results
    flowResults = snapshot.flowResults
    queryStates = snapshot.queryStates
    loading = Object.values(queryStates).some((state) => state.loading)
    const failed = Object.entries(queryStates).find(([, state]) => state.error !== '')
    queryError = failed === undefined ? '' : `${failed[0]}: ${failed[1].error}`
  })

  function runQueries (value: ReportSource, selected: boolean): void {
    if (!selected) {
      runtime.run(undefined)
      return
    }
    try {
      runtime.run(parseReportSource(JSON.stringify(value), false))
    } catch {
      runtime.run(undefined)
    }
  }

  $: void loadPriorityLabels($themeStore.language)
  $: runQueries(source, selectedPreset)
  $: parsed = selectedPreset ? parse(source) : { error: '' }
  $: updatePreview(parsed.source, results, queryStates, priorityLabels, flowResults)
  $: valid =
    selectedPreset &&
    preview !== undefined &&
    !preview.loading &&
    preview.error === '' &&
    (parsed.source?.format !== 'mermaid' || (renderedValue === preview.value && renderStatus === ''))
  onDestroy(() => {
    choiceGeneration++
    labelsGeneration++
    previewGeneration++
    previewAbort?.abort()
    clearTimeout(previewTimer)
    runtime.dispose()
  })

  async function choose (preset: ReportPreset): Promise<void> {
    const current = ++choiceGeneration
    activePreset = preset
    selectedPreset = false
    const example = await createReportPreset(preset)
    if (current !== choiceGeneration) return
    source = example
    selectedPreset = true
  }
  onMount(() => {
    void choose('counter')
  })
</script>

<Card
  label={reports.string.ReportTemplateDialog}
  okLabel={reports.string.ReportInsert}
  canSave={valid && selectedPreset}
  okAction={() => {
    dispatch('update', source)
  }}
  on:close={() => {
    dispatch('close')
  }}
  on:changeContent
>
  <div class="wizard">
    <div class="preset-picker">
      <Label label={reports.string.ReportPreset} />
      <Dropdown
        items={reportPresets}
        selected={activePreset}
        placeholder={reports.string.ReportPreset}
        size="small"
        on:selected={(event) => {
          void choose(event.detail)
        }}
      />
    </div>
    {#if selectedPreset}
      <div class="report-preview" class:diagram-preview={parsed.source?.format === 'mermaid'}>
        {#if parsed.error}<div role="alert"><Label label={reports.string.ReportError} />: {parsed.error}</div>
        {:else if preview?.loading}<Label label={reports.string.ReportLoading} />
        {:else if preview?.error}<div role="alert">
            <Label label={reports.string.ReportError} />: {preview.error}
          </div>
        {:else if parsed.source !== undefined && preview !== undefined}
          <ReportOutput
            preview
            format={parsed.source.format ?? 'text'}
            value={preview.value}
            empty={preview.empty}
            source={preview.query === undefined ? parsed.source : { ...parsed.source, ...preview.query }}
            rows={preview.rows}
            onRendered={(value, error) => {
              renderedValue = value
              renderStatus = error
            }}
          />
        {/if}
      </div>
    {/if}
    <ReportConfig
      {source}
      {filterSessions}
      {results}
      {queryStates}
      {loading}
      error={queryError}
      onChange={(next) => {
        source = next
      }}
    />
  </div>
</Card>

<style>
  .wizard {
    display: grid;
    gap: 0.75rem;
  }
  .preset-picker {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .report-preview {
    border-block: 1px solid var(--theme-divider-color);
    padding: 0.75rem 0;
    min-width: 0;
    max-height: min(20rem, 35vh);
    overflow: auto;
  }
  .report-preview.diagram-preview {
    max-height: none;
    overflow: visible;
  }
</style>
