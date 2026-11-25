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
  import type { Doc } from '@hcengineering/core'
  import reports from '@hcengineering/reports'
  import { getClient } from '@hcengineering/presentation'
  import { getEmbeddedLabel, translate } from '@hcengineering/platform'
  import view from '@hcengineering/view'
  import ui, { Component, Label, showPopup, themeStore } from '@hcengineering/ui'
  import { Button, Dropdown, IconButton } from '@hcengineering/ui/kit'
  import type { ReportFilterSession } from '@hcengineering/view'
  import { onDestroy } from 'svelte'
  import { writable } from 'svelte/store'
  import ReportQueryEditor from './ReportQueryEditor.svelte'
  import ReportTemplateEditor from './ReportTemplateEditor.svelte'
  import ReportDataPopup from './ReportDataPopup.svelte'
  import type { ReportQuery, ReportSource } from './reportSource'

  export let source: ReportSource
  export let onChange: (source: ReportSource) => void
  export let filterSession: ReportFilterSession | undefined = undefined
  export let filterSessions: Record<string, ReportFilterSession> = {}
  export let results: Record<string, Doc[]> = {}
  export let loading = false
  export let error = ''
  export let frozen = false
  export let queryStates: Record<string, { loading: boolean, error: string, count: number }> = {}
  const hierarchy = getClient().getHierarchy()
  const summaryId = `report-query-${Math.random().toString(36).slice(2)}`
  let expanded = -1
  let dataPopup: ReturnType<typeof showPopup> | undefined
  const dataState = writable({ source, results, loading, error, queryStates, frozen })
  $: dataState.set({ source, results, loading, error, queryStates, frozen })
  onDestroy(() => {
    dataPopup?.close()
  })
  let queryLabel = ''
  let removeLabel = ''
  $: void translate(reports.string.ReportQuery, {}, $themeStore.language).then((label) => {
    queryLabel = label
  })
  $: void translate(reports.string.ReportQueryRemove, {}, $themeStore.language).then((label) => {
    removeLabel = label
  })
  $: queries = source.queries ?? [source]
  $: selected = queries.find((query) => query.name === source.selectedQuery) ?? queries[0]
  $: queryItems = queries.map((query) => ({ id: query.name, label: getEmbeddedLabel(query.name) }))

  function openData (): void {
    if (dataPopup !== undefined) return
    dataPopup = showPopup(ReportDataPopup, { state: dataState }, 'centered', () => {
      dataPopup = undefined
    })
  }

  function summary (query: ReportQuery, session: ReportFilterSession | undefined): string {
    if (session === undefined || query.class === '') return '[]'
    try {
      return JSON.stringify(
        Array.isArray(query.filter)
          ? session.normalize(query.class, query.filter)
          : session.fromEquality(query.class, query.filter)
      )
    } catch {
      return '[]'
    }
  }

  function updateQuery (index: number, next: ReportSource): void {
    const oldName = queries[index].name
    const name = next.name
    let template = next.template
    if (name !== oldName) {
      template = template.replace(
        new RegExp(
          '(\\{\\{\\s*)' +
            oldName +
            '(\\.(?:count|groups|quadrant|priorityBars|hoursByDay|createdByDay|hoursByMonth|peopleByMonth|openByMonth|closedByMonth|fields\\.))',
          'g'
        ),
        '$1' + name + '$2'
      )
      template = template.replace(new RegExp('(\\{%\\s*for\\s+\\w+\\s+in\\s+)' + oldName + '(?=\\s)', 'g'), '$1' + name)
    }
    if (source.queries === undefined) {
      onChange({
        ...source,
        name: next.name,
        class: next.class,
        filter: next.filter,
        fields: next.fields,
        groupBy: next.groupBy,
        timeZone: next.timeZone,
        history: next.history,
        template
      })
      return
    }
    const { class: cls, filter, fields, groupBy, timeZone, history } = next
    const updated = source.queries.map((query, i) =>
      i === index ? { name, class: cls, filter, fields, groupBy, timeZone, history } : query
    )
    onChange({
      ...source,
      queries: updated,
      selectedQuery: source.selectedQuery === oldName ? name : source.selectedQuery,
      template
    })
  }

  function addQuery (): void {
    let number = queries.length + 1
    while (queries.some((query) => query.name === `query${number}`)) number++
    const next: ReportQuery = { name: `query${number}`, class: '', filter: [] }
    const saved = queries.map(({ name, class: cls, filter, fields, groupBy, timeZone, history }) => ({
      name,
      class: cls,
      filter,
      fields,
      groupBy,
      timeZone,
      history
    }))
    onChange({
      ...source,
      name: 'report',
      class: '',
      filter: [],
      fields: undefined,
      groupBy: undefined,
      history: undefined,
      queries: [...saved, next]
    })
    expanded = saved.length
  }

  function removeQuery (index: number): void {
    const remaining = queries
      .filter((_, i) => i !== index)
      .map(({ name, class: cls, filter, fields, groupBy, timeZone, history }) => ({
        name,
        class: cls,
        filter,
        fields,
        groupBy,
        timeZone,
        history
      }))
    onChange({
      ...source,
      queries: remaining,
      selectedQuery: remaining.some((q) => q.name === source.selectedQuery) ? source.selectedQuery : remaining[0]?.name
    })
    expanded = -1
  }
</script>

<div class="report-config" on:click|stopPropagation>
  <ReportTemplateEditor {source} {onChange} {frozen} showTemplate={false} />
  <div class="query-title">
    <Label label={reports.string.ReportQuery} />{#if !frozen}<Button
      kind="ghost"
      size="small"
      icon={ui.icon.Plus}
      label={reports.string.ReportQuery}
      disabled={queries.length >= 20}
      on:click={addQuery}
    />{/if}
  </div>
  {#each queries as query, index}
    <div class="query-row">
      <Button
        kind="ghost"
        size="small"
        icon={expanded === index ? ui.icon.ChevronDown : ui.icon.ChevronRight}
        aria-expanded={expanded === index}
        aria-labelledby={summaryId + '-name-' + index + ' ' + summaryId + '-summary-' + index}
        data-id="reportQueryToggle"
        disabled={frozen}
        on:click={() => {
          if (!frozen) expanded = expanded === index ? -1 : index
        }}
      >
        <span id={summaryId + '-name-' + index}>{query.name}</span>
      </Button>
      <span class="query-summary" id={summaryId + '-summary-' + index}>
        {#if query.class !== ''}
          {@const classLabel = hierarchy.findClass(query.class)?.label}
          {#if query.class === 'tracker:class:TimeSpendReport'}<Label
              label={reports.string.ReportTimeEntries}
            />{:else if classLabel !== undefined}<Label
              label={classLabel}
            />{/if}
          {#if !frozen && expanded !== index}<span class="filter-summary" inert
              ><Component
                is={view.component.FilterConditions}
                props={{
                  _class: query.class,
                  value: summary(query, filterSessions[query.name] ?? filterSession),
                  disabled: true
                }}
              /></span
            >{/if}
        {/if}
      </span>
      {#if queryStates[query.name] !== undefined}
        {#if queryStates[query.name].loading}<Label
            label={reports.string.ReportLoading}
          />{:else if queryStates[query.name].error}<span role="alert">{queryStates[query.name].error}</span
          >{:else}<span>{queryStates[query.name].count}</span>{/if}
      {/if}
      {#if !frozen && expanded === index && queries.length > 1}
        <IconButton
          icon={ui.icon.Trash}
          kind="ghost"
          size="small"
          aria-label={removeLabel + ' ' + query.name}
          tooltip={{ label: getEmbeddedLabel(removeLabel + ' ' + query.name) }}
          on:click={() => {
            removeQuery(index)
          }}
        />
      {/if}
    </div>
    {#if !frozen && expanded === index}
      {#key query.name + ':' + query.class}
        <ReportQueryEditor
          {frozen}
          source={{ ...source, ...query }}
          onChange={(next) => {
            updateQuery(index, next)
          }}
          filterSession={filterSessions[query.name] ?? filterSession}
          queryNames={queries.map((item) => item.name)}
        />
      {/key}
    {/if}
  {/each}
  {#if queries.length > 1 && (source.format === 'issue-list' || source.format === 'issue-table' || source.format === 'table')}
    <div class="query-actions">
      <Dropdown
        items={queryItems}
        selected={selected?.name}
        aria-label={queryLabel}
        size="small"
        on:selected={(event) => {
          onChange({ ...source, selectedQuery: event.detail })
        }}
      />
    </div>
  {/if}
  <ReportTemplateEditor {source} {onChange} {frozen} showFormat={false}>
    <Button
      slot="data"
      kind="ghost"
      size="small"
      label={reports.string.ReportShowRows}
      aria-haspopup="dialog"
      on:click={openData}
    />
  </ReportTemplateEditor>
</div>

<style>
  .report-config {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 0.5rem;
  }
  .query-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-weight: 600;
  }
  .query-row {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    align-items: center;
    gap: 0.5rem;
    border-bottom: 1px solid var(--theme-divider-color);
  }
  .query-summary {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .filter-summary {
    pointer-events: none;
    min-width: 0;
    max-width: 100%;
    overflow: auto;
  }
  .filter-summary :global(.add) {
    display: none;
  }
  .query-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
</style>
