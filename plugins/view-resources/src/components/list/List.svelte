<!--
// Copyright © 2023 Hardcore Engineering Inc.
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
  import type { Class, Doc, DocumentQuery, FindOptions, Ref, RefTo, Space, SortingQuery } from '@hcengineering/core'
  import core, { getObjectValue, RateLimiter, mergeQueries, type SortingOrder } from '@hcengineering/core'
  import type { IntlString } from '@hcengineering/platform'
  import { createQuery, getClient, reduceCalls } from '@hcengineering/presentation'
  import type { AnyComponent, AnySvelteComponent } from '@hcengineering/ui'
  import type { BuildModelKey, ViewOptionModel, ViewOptions, Viewlet } from '@hcengineering/view'
  import { createEventDispatcher, onDestroy } from 'svelte'
  import type { SelectionFocusProvider } from '../../selection'
  import { buildSortRules, hasSortRules, SortRulesSubscription } from '../../sortRules'
  import { getSortProjection, noLookupSortOptions } from '../../sortOptions'
  import { buildConfigLookup, isRefAttribute } from '../../utils'
  import { getResultOptions, getResultQuery } from '../../viewOptions'
  import ListCategories from './ListCategories.svelte'

  export let _class: Ref<Class<Doc>>
  export let space: Ref<Space> | undefined = undefined
  export let query: DocumentQuery<Doc> = {}
  export let options: FindOptions<Doc> | undefined = undefined
  export let baseMenuClass: Ref<Class<Doc>> | undefined = undefined
  export let config: Array<string | BuildModelKey>
  export let configurations: Record<Ref<Class<Doc>>, Viewlet['config']> | undefined
  export let selectedObjectIds: Doc[] = []
  export let createItemDialog: AnyComponent | AnySvelteComponent | undefined = undefined
  export let createItemDialogProps: Record<string, any> | undefined = undefined
  export let createItemLabel: IntlString | undefined = undefined
  export let createItemEvent: string | undefined = undefined
  export let viewOptionsConfig: ViewOptionModel[] | undefined = undefined
  export let viewlet: Viewlet | undefined = undefined
  export let viewOptions: ViewOptions
  export let flatHeaders = false
  export let disableHeader = false
  export let props: Record<string, any> = {}
  export let selection: number | undefined = undefined
  export let compactMode: boolean = false
  export let listProvider: SelectionFocusProvider
  export let singleCategoryLimit: number | undefined = undefined
  export let readonly: boolean = false
  export let empty: boolean = false

  const limiter = new RateLimiter(10)

  const client = getClient()
  const hierarchy = client.getHierarchy()

  let docs: Doc[] = []
  let fastDocs: Doc[] = []
  let slowDocs: Doc[] = []

  $: orderBy = viewOptions.orderBy

  let sortValue: SortingQuery<Doc> | undefined = undefined
  let sortReady = true
  let sortRequest = 0
  let sortSignature = ''
  let sortSubscription: SortRulesSubscription | undefined

  onDestroy(() => {
    sortRequest++
    sortSubscription?.destroy()
  })

  const updateSort = async function (
    orderBy: [string, SortingOrder] | undefined,
    space: Ref<Space> | undefined,
    request: number,
    subscription: SortRulesSubscription
  ) {
    if (orderBy === undefined) return
    let rules
    try {
      rules = await buildSortRules(client, _class, orderBy[0], orderBy[1], space, viewlet?.descriptor, subscription)
    } catch (err: any) {
      // A failed build keeps the raw order: the list must load anyway.
      console.error('Sort rules build failed', err)
    }
    if (request !== sortRequest) return
    sortValue = { [orderBy[0]]: rules ?? orderBy[1] }
    sortReady = true
  }

  $: {
    const signature =
      orderBy === undefined ? '' : `${_class}|${orderBy[0]}|${orderBy[1]}|${space ?? ''}|${viewlet?.descriptor ?? ''}`
    if (signature !== sortSignature) {
      sortSignature = signature
      sortRequest++
      sortSubscription?.destroy()
      sortSubscription = undefined
      if (orderBy === undefined) {
        sortValue = undefined
        sortReady = true
      } else if (hasSortRules(client, _class, orderBy[0])) {
        sortReady = false
        const subscription = new SortRulesSubscription(() => {
          sortRequest++
          void updateSort(orderBy, space, sortRequest, subscription)
        })
        sortSubscription = subscription
        void updateSort(orderBy, space, sortRequest, subscription)
      } else {
        sortValue = { [orderBy[0]]: orderBy[1] }
        sortReady = true
      }
    }
  }

  const docsQuery = createQuery()
  let docsLoaded = false
  let noCategories = false
  $: empty = docsLoaded && noCategories
  const docsQuerySlow = createQuery()

  $: lookup = buildConfigLookup(client.getHierarchy(), _class, config, options?.lookup)
  $: configOptions = options
  $: resultOptions = {
    ...configOptions,
    ...(query.archived !== undefined ? { showArchived: true } : {}),
    ...(Object.keys(lookup).length > 0 ? { lookup } : {}),
    ...(sortValue !== undefined ? { sort: sortValue } : {})
  }

  const updateOptions = reduceCalls(async function (options: FindOptions<Doc> | undefined, viewOptions: ViewOptions) {
    configOptions = await getResultOptions(options, viewOptionsConfig, viewOptions)
  })
  $: void updateOptions(options, viewOptions)

  let resultQuery: DocumentQuery<Doc> = query

  const update = reduceCalls(async function (query: DocumentQuery<Doc>, viewOptions: ViewOptions) {
    const p = await getResultQuery(hierarchy, query, viewOptionsConfig, viewOptions)
    resultQuery = mergeQueries(p, query)
  })
  $: void update(query, viewOptions)

  $: queryNoLookup = noLookup(resultQuery)

  let fastQueryIds = new Set<Ref<Doc>>()

  let categoryQueryOptions: Partial<FindOptions<Doc>>
  $: categoryQueryOptions = {
    ...noLookupSortOptions(resultOptions),
    projection: {
      ...resultOptions.projection,
      ...getSortProjection(resultOptions.sort),
      _id: 1,
      _class: 1,
      ...getProjection(viewOptions.groupBy, queryNoLookup, _class)
    }
  }

  $: if (sortReady) {
    docsQuery.query(
      _class,
      queryNoLookup,
      (res) => {
        fastDocs = res
        fastQueryIds = new Set(res.map((it) => it._id))
        docsLoaded = true
      },
      { ...categoryQueryOptions, limit: 1000 }
    )
  }

  $: if (sortReady && fastDocs.length === 1000 && queryNoLookup.$search == null) {
    docsQuerySlow.query(
      _class,
      queryNoLookup,
      (res) => {
        slowDocs = res
      },
      categoryQueryOptions
    )
  } else {
    docsQuerySlow.unsubscribe()
    slowDocs = []
  }

  $: docs = [...fastDocs, ...slowDocs.filter((it) => !fastQueryIds.has(it._id))]

  // Build lookups for category references to avoid individual presenter queries
  let categoryRefsMap = new Map<string, Map<Ref<Doc>, Doc>>()
  const categoryRefQueries = new Map<string, ReturnType<typeof createQuery>>()

  $: {
    const groupBy = viewOptions.groupBy
    const currentKeys = new Set(
      groupBy.filter((key) => {
        const attr = hierarchy.findAttribute(_class, key)
        return attr !== undefined && isRefAttribute(attr)
      })
    )

    // Unsubscribe queries for keys that are no longer needed
    for (const [key, query] of categoryRefQueries.entries()) {
      if (!currentKeys.has(key)) {
        query.unsubscribe()
        categoryRefQueries.delete(key)
        categoryRefsMap.delete(key)
      }
    }

    // Create/update queries for each ref-type groupBy key
    for (const key of currentKeys) {
      const attr = hierarchy.findAttribute(_class, key)
      if (!attr || !isRefAttribute(attr)) continue

      // Collect unique reference IDs from docs
      const refIds = new Set<Ref<Doc>>()
      for (const doc of docs) {
        const refId = getObjectValue(key, doc)
        if (refId != null) refIds.add(refId as Ref<Doc>)
      }

      if (refIds.size === 0) {
        categoryRefQueries.get(key)?.unsubscribe()
        categoryRefQueries.delete(key)
        categoryRefsMap.delete(key)
        continue
      }

      const refClass = (attr.type as RefTo<Doc>).to

      // Create or reuse query
      if (!categoryRefQueries.has(key)) {
        categoryRefQueries.set(key, createQuery())
      }

      const query = categoryRefQueries.get(key)
      if (query) {
        query.query(refClass, { _id: { $in: Array.from(refIds) } }, (result) => {
          const refMap = new Map(result.map((d) => [d._id, d]))
          categoryRefsMap.set(key, refMap)
          categoryRefsMap = categoryRefsMap // trigger reactivity
        })
      }
    }
  }

  function getProjection (fields: string[], query: DocumentQuery<Doc>, _class: Ref<Class<Doc>>): Record<string, number> {
    const res: Record<string, number> = {}
    for (const f of fields) {
      /*
        Mongo projection doesn't support properties fields which
        start from $. Such field here is $search. The least we could do
        is to filter all properties which start from $.
      */
      if (!f.startsWith('$')) {
        res[f] = 1
      }
    }
    for (const f of Object.keys(query)) {
      if (!f.startsWith('$')) {
        res[f] = 1
      }
    }
    if (client.getHierarchy().isDerived(_class, core.class.AttachedDoc)) {
      res.attachedTo = 1
      res.attachedToClass = 1
      res.collection = 1
    }
    return res
  }

  function noLookup (query: DocumentQuery<Doc>): DocumentQuery<Doc> {
    const newQuery: DocumentQuery<Doc> = {}
    for (const [k, v] of Object.entries(query)) {
      if (!k.startsWith('$lookup.')) {
        newQuery[k] = v
      }
    }
    return newQuery
  }

  const dispatch = createEventDispatcher()

  $: dispatch('content', docs)

  function uncheckAll (): void {
    dispatch('check', { docs, value: false })
    selectedObjectIds = []
  }

  export function select (
    offset: 2 | -2 | 1 | -1 | 0,
    of?: Doc,
    dir?: 'vertical' | 'horizontal',
    noScroll?: boolean
  ): void {
    if (of !== undefined || offset !== 0) {
      listCategories?.select(offset, of, dir, noScroll)
    }
  }

  let dragItem: {
    doc?: Doc
    revert?: () => void
  } = {}

  let listDiv: HTMLDivElement
  let listCategories: ListCategories
</script>

<div class="list-container" bind:this={listDiv} style:min-width={props.minRowWidth}>
  <ListCategories
    bind:this={listCategories}
    bind:empty={noCategories}
    newObjectProps={() => (space != null ? { space } : {})}
    {docs}
    {categoryRefsMap}
    {_class}
    {space}
    {selection}
    query={resultQuery}
    {lookup}
    {baseMenuClass}
    {config}
    {configurations}
    {viewOptions}
    {viewOptionsConfig}
    {selectedObjectIds}
    {limiter}
    {listProvider}
    level={0}
    groupPersistKey=""
    {createItemDialog}
    {createItemDialogProps}
    {createItemLabel}
    {createItemEvent}
    {singleCategoryLimit}
    on:check
    on:uncheckAll={uncheckAll}
    on:row-focus
    {flatHeaders}
    {disableHeader}
    {props}
    {listDiv}
    {compactMode}
    bind:dragItem
    on:select={(evt) => {
      select(0, evt.detail)
    }}
    on:select-next={(evt) => {
      select(2, evt.detail)
    }}
    on:select-prev={(evt) => {
      select(-2, evt.detail)
    }}
    on:collapsed
    {resultQuery}
    {resultOptions}
    {readonly}
  />
</div>

<style lang="scss">
  .list-container {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: max-content;
    min-width: auto;
    min-height: 0;
  }
</style>
