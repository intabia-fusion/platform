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
  import type { Doc, RefTo } from '@hcengineering/core'
  import { getAttributePresenterClass, getClient } from '@hcengineering/presentation'
  import reports from '@hcengineering/reports'
  import { Component, Label } from '@hcengineering/ui'
  import { Button } from '@hcengineering/ui/kit'
  import view from '@hcengineering/view'
  import type { ReportSource } from './reportSource'

  export let source: ReportSource
  export let rows: Doc[]
  export let maxHeight: string | undefined = undefined
  export let frozen = false
  const client = getClient()
  const hierarchy = client.getHierarchy()
  let page = 0

  $: attributes = source.class === '' ? undefined : hierarchy.getAllAttributes(source.class)
  $: columns = (source.fields ?? []).map((key) => {
    if (source.class === '' || attributes === undefined) return { key }
    const attribute = attributes.get(key)
    if (attribute === undefined) return { key }
    const { attrClass, category } = getAttributePresenterClass(hierarchy, attribute.type)
    const override =
      client
        .getModel()
        .findAllSync(view.class.AttrPresenter, { objectClass: source.class, attribute: attribute._id, category })[0] ??
      client.getModel().findAllSync(view.class.AttrPresenter, { attribute: attribute._id, category })[0]
    const presenter =
      override?.component ?? hierarchy.classHierarchyMixin(attrClass, view.mixin.AttributePresenter)?.presenter
    const target = category === 'object' ? (attribute.type as RefTo<Doc>).to : undefined
    return { key, attribute, presenter, target }
  })
  $: page = Math.min(page, Math.max(0, Math.ceil(rows.length / 50) - 1))
  $: visibleRows = rows.slice(page * 50, (page + 1) * 50) as Array<Doc & Record<string, string | number | boolean | object | null | undefined>>
</script>

{#if rows.length === 0}
  <div><Label label={reports.string.ReportEmptyRows} /></div>
{:else}
  <div class="scroll" style:max-height={maxHeight}>
    <table>
      <thead
        ><tr
          >{#each columns as column (column.key)}<th scope="col"
              >{#if column.attribute !== undefined}<Label label={column.attribute.label} />{:else}{column.key}{/if}</th
            >{/each}</tr
        ></thead
      >
      <tbody>
        {#each visibleRows as row, index (frozen ? index : row._id)}
          <tr>
            {#each columns as column (column.key)}
              {@const value = row[column.key]}
              <td>
                {#if value !== undefined && value !== null}
                  {#if frozen}
                    {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                  {:else if column.target !== undefined}
                    <Component
                      is={view.component.ObjectPresenter}
                      props={{ objectId: value, _class: column.target, noUnderline: true }}
                    />
                  {:else if column.presenter !== undefined}
                    <Component is={column.presenter} props={{ value, readonly: true }} />
                  {:else if typeof value === 'object'}
                    {JSON.stringify(value)}
                  {:else if typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'}
                    {value}
                  {/if}
                {/if}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if rows.length > 50}
    <div class="pages">
      <Button
        label={reports.string.ReportPrevious}
        disabled={page === 0}
        size="small"
        on:click={() => {
          page--
        }}
      />
      <span>{page + 1} / {Math.ceil(rows.length / 50)}</span>
      <Button
        label={reports.string.ReportNext}
        disabled={(page + 1) * 50 >= rows.length}
        size="small"
        on:click={() => {
          page++
        }}
      />
    </div>
  {/if}
{/if}

<style>
  .scroll {
    min-width: 0;
    max-width: 100%;
    overflow: auto;
    border: 1px solid var(--theme-table-border-color);
    border-radius: 0.25rem;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    overflow-wrap: anywhere;
    text-align: left;
    vertical-align: top;
    padding: 0.5rem;
    border-bottom: 1px solid var(--theme-table-border-color);
  }
  th {
    background: var(--theme-table-header-color);
    font-weight: 600;
  }
  tbody tr:last-child td {
    border-bottom: 0;
  }
  .pages {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
</style>
