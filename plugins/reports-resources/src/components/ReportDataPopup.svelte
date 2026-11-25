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
  import { getEmbeddedLabel, translate } from '@hcengineering/platform'
  import { Card } from '@hcengineering/presentation'
  import reports from '@hcengineering/reports'
  import { Label, themeStore } from '@hcengineering/ui'
  import { Dropdown } from '@hcengineering/ui/kit'
  import { createEventDispatcher } from 'svelte'
  import type { Readable } from 'svelte/store'
  import ReportTable from './ReportTable.svelte'
  import type { ReportSource } from './reportSource'

  export let state: Readable<{
    source: ReportSource
    results: Record<string, Doc[]>
    loading: boolean
    error: string
    queryStates: Record<string, { loading: boolean, error: string, count: number }>
    frozen: boolean
  }>
  const dispatch = createEventDispatcher()
  let selectedName = ''
  let queryLabel = ''
  let title = ''
  $: void translate(reports.string.ReportQuery, {}, $themeStore.language).then((label) => {
    queryLabel = label
  })
  $: void translate(reports.string.ReportShowRows, {}, $themeStore.language).then((label) => {
    title = label
  })
  $: queries = $state.source.queries ?? [$state.source]
  $: queryItems = queries.map((query) => ({ id: query.name, label: getEmbeddedLabel(query.name) }))
  $: selected =
    queries.find((query) => query.name === selectedName) ??
    queries.find((query) => query.name === $state.source.selectedQuery) ??
    queries[0]
  $: queryState = selected !== undefined ? $state.queryStates[selected.name] : undefined
</script>

<div role="dialog" aria-modal="true" aria-label={title}>
  <Card
    label={reports.string.ReportShowRows}
    okAction={() => {}}
    hideFooter
    on:close={() => {
      dispatch('close')
    }}
    on:changeContent
  >
    <div class="report-data-popup" data-id="reportDataPopup">
      {#if queries.length > 1}
        <div class="query-picker">
          <Label label={reports.string.ReportQuery} />
          <Dropdown
            items={queryItems}
            selected={selected?.name}
            aria-label={queryLabel}
            size="small"
            on:selected={(event) => {
              selectedName = event.detail
            }}
          />
        </div>
      {/if}
      {#if queryState?.loading ?? $state.loading}
        <Label label={reports.string.ReportLoading} />
      {:else if queryState?.error}
        <div role="alert">{queryState.error}</div>
      {:else if selected === undefined || selected.class === ''}
        <Label label={reports.string.ReportEmptyRows} />
      {:else}
        {#key selected.name}
          <ReportTable
            source={{
              ...$state.source,
              ...selected,
              class: selected.class,
              fields:
                $state.frozen || (selected.fields?.length ?? 0) > 0
                  ? selected.fields
                  : selected.class === 'tracker:class:Issue'
                    ? ['title']
                    : ['description', 'value']
            }}
            rows={$state.results[selected.name] ?? []}
            frozen={$state.frozen}
            maxHeight="min(50vh, 28rem)"
          />
        {/key}
      {/if}
    </div>
  </Card>
</div>

<style>
  .report-data-popup {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
    max-width: 100%;
  }
  .query-picker {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
