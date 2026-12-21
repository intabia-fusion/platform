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
  import type { Doc, Ref } from '@hcengineering/core'
  import { getEmbeddedLabel } from '@hcengineering/platform'
  import { getClient } from '@hcengineering/presentation'
  import ui, { Label } from '@hcengineering/ui'
  import { Menu, SearchInput } from '@hcengineering/ui/kit'
  import workflow, { type Workflow } from '@hcengineering/workflow'
  import { createEventDispatcher, onMount } from 'svelte'

  export let workflows: Array<Ref<Doc>>

  const dispatch = createEventDispatcher<{ close: Ref<Doc> | null, changeContent: null }>()
  const client = getClient()
  let loading = true
  let search = ''
  let menu: Menu<Ref<Doc>> | undefined
  let names = new Map<string, string>()

  $: query = search.trim().toLocaleLowerCase()
  $: items = workflows
    .map((id) => ({ id, name: names.get(id) ?? id }))
    .filter(({ name }) => name.toLocaleLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map(({ id, name }) => ({
      id,
      label: getEmbeddedLabel(name),
      opensPage: true
    }))

  async function load (): Promise<void> {
    const workflowDocs = await client
      .findAll(workflow.class.Workflow, { _id: { $in: workflows as Array<Ref<Workflow>> } })
      .catch(() => [])
    names = new Map(workflowDocs.map((doc) => [doc._id, doc.name]))
    loading = false
  }

  function onSearchKeyDown (event: KeyboardEvent): void {
    if (event.key === 'Enter' && items.length === 1) {
      event.preventDefault()
      event.stopPropagation()
      dispatch('close', items[0].id)
    } else {
      menu?.onKeydown(event)
    }
  }

  function closeOnEscape (event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    // The parent dialog also listens on window. Give Escape to the open picker first.
    event.preventDefault()
    event.stopImmediatePropagation()
    dispatch('close', null)
  }

  onMount(() => {
    void load()
  })
</script>

<svelte:window on:keydown|capture={closeOnEscape} />

<div class="workflow-menu">
  {#if loading}
    <div class="workflow-menu-message" role="status"><Label label={ui.string.Loading} /></div>
  {:else}
    {#if workflows.length > 5}
      <div class="workflow-menu-search">
        <SearchInput
          autofocus
          fullWidth
          delay={0}
          bind:value={search}
          placeholder={ui.string.SearchDots}
          on:keydown={onSearchKeyDown}
        />
      </div>
    {/if}
    <div class="workflow-menu-list">
      {#if items.length > 0}
        <Menu bind:this={menu} {items} embedded autofocus={workflows.length <= 5} on:close on:changeContent />
      {:else}
        <div class="workflow-menu-message" role="status"><Label label={ui.string.NoResults} /></div>
      {/if}
    </div>
  {/if}
</div>

<style lang="scss">
  .workflow-menu {
    inline-size: min(23rem, calc(100vw - 2rem));
    background: var(--theme-popup-color);
    border: 1px solid var(--theme-popup-divider);
    border-radius: var(--small-BorderRadius);
  }

  .workflow-menu-search {
    padding: var(--spacing-1);
    border-bottom: 1px solid var(--theme-popup-divider);
  }

  .workflow-menu-list {
    max-block-size: min(13.5rem, 42vh);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .workflow-menu-message {
    padding: var(--spacing-2);
    color: var(--theme-content-color);
    text-align: center;
  }
</style>
