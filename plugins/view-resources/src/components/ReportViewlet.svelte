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
  import type { Class, Doc, Ref } from '@hcengineering/core'
  import { SortingOrder } from '@hcengineering/core'
  import { getClient } from '@hcengineering/presentation'
  import view from '@hcengineering/view'
  import type { ViewOptions } from '@hcengineering/view'
  import ListView from './list/ListView.svelte'
  import TableBrowser from './TableBrowser.svelte'

  export let _class: Ref<Class<Doc>>
  export let fields: string[]
  export let rows: Doc[]
  export let format: 'issue-list' | 'issue-table'

  const client = getClient()
  const options: ViewOptions = { groupBy: ['#no_category'], orderBy: ['modifiedOn', SortingOrder.Descending] }
  $: viewlets = client.getModel().findAllSync(view.class.Viewlet, { attachTo: _class })
  $: listViewlet = viewlets.find((it) => it.descriptor === view.viewlet.List)
  $: tableViewlet = viewlets.find((it) => it.descriptor === view.viewlet.Table)
</script>

<div class="report-viewlet" style:height={`${Math.min(480, Math.max(80, rows.length * 42 + 48))}px`}>
  {#if format === 'issue-list'}
    <ListView
      {_class}
      viewlet={listViewlet}
      config={listViewlet?.config ?? fields}
      configurations={undefined}
      createItemDialog={undefined}
      createItemLabel={undefined}
      createItemEvent={undefined}
      viewOptions={options}
      suppliedDocs={rows}
      readonly
    />
  {:else}
    <TableBrowser
      {_class}
      query={{}}
      config={fields}
      viewlet={tableViewlet}
      suppliedDocs={rows}
      readonly
      enableChecking={false}
    />
  {/if}
</div>

<style>
  .report-viewlet {
    max-width: 100%;
    height: 30rem;
    overflow: hidden;
  }
</style>
