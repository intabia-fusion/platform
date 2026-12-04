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
  import { createEventDispatcher, onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { getCurrentAccount } from '@hcengineering/core'
  import { themeStore } from '@hcengineering/theme'
  import ui, { Label, notificationsStore } from '@hcengineering/ui'
  import { AccordionItem, Dialog } from '@hcengineering/ui/kit'
  import type { ReleaseNoteMedia as Media, ReleaseNotes } from '@hcengineering/workbench'
  import workbench from '../plugin'
  import { getReleaseNotificationGroup, getReleaseStateKey, markReleaseHandled } from '../whatsNew'
  import ReleaseNoteMedia from './ReleaseNoteMedia.svelte'

  export let notes: ReleaseNotes

  const dispatch = createEventDispatcher()
  const sections = [
    { key: 'added', label: workbench.string.WhatsNewAdded },
    { key: 'improved', label: workbench.string.WhatsNewImproved },
    { key: 'fixed', label: workbench.string.WhatsNewFixed }
  ] as const

  let playing: Media | undefined
  let expanded = { added: true, improved: true, fixed: true }

  onMount(() => {
    const key = getReleaseStateKey(getCurrentAccount().uuid)
    markReleaseHandled(key, notes.version)

    const group = getReleaseNotificationGroup(key, notes.version)
    const notification = get(notificationsStore).find((notification) => notification.group === group)
    if (notification !== undefined) notificationsStore.removeNotification(notification.id)
  })

  $: date = notes.date !== undefined ? new Date(notes.date) : undefined
  $: formattedDate =
    date !== undefined && Number.isFinite(date.getTime())
      ? date.toLocaleDateString($themeStore.language, { dateStyle: 'long', timeZone: 'UTC' })
      : undefined
</script>

<div class="release-dialog">
  <Dialog
    width="full"
    padding="none"
    compact
    dividers={false}
    cancelLabel={ui.string.Close}
    hideSubmit
    closeOnEscape
    on:close={() => dispatch('close')}
  >
    <svelte:fragment slot="title">
      <span class="heading">
        <Label label={workbench.string.WhatsNew} />
        <span class="version">{notes.version}</span>
        <span class="sparkle" aria-hidden="true">✨</span>
      </span>
    </svelte:fragment>
    <div class="notes">
      {#if formattedDate !== undefined}
        <p class="date">{formattedDate}</p>
      {/if}
      {#each sections as { key, label } (key)}
        {@const items = notes.sections[key] ?? []}
        {#if items.length > 0}
          <div class="section">
            <AccordionItem
              {label}
              size="small"
              open={expanded[key]}
              counter={items.length}
              on:toggle={({ detail }) => {
                expanded = { ...expanded, [key]: detail }
              }}
            >
              <ul class="changes">
                {#each items as item}
                  <li>
                    <strong>{item.title}</strong>
                    {#if item.description}<div class="description">{item.description}</div>{/if}
                    {#if expanded[key] && item.media !== undefined && item.media.length > 0}
                      <ReleaseNoteMedia media={item.media} title={item.title} bind:playing />
                    {/if}
                  </li>
                {/each}
              </ul>
            </AccordionItem>
          </div>
        {/if}
      {/each}
    </div>
  </Dialog>
</div>

<style lang="scss">
  .release-dialog {
    width: min(37.5rem, calc(100vw - 2rem));
    height: 80vh;
    height: 80dvh;
  }

  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-1);
    color: var(--global-primary-TextColor);
    font-size: 1.125rem;
    font-weight: 600;
    line-height: 1.5rem;
    text-transform: none;
  }

  .sparkle {
    font-size: 1rem;
    line-height: 1;
  }

  .version {
    padding: var(--spacing-0_25) var(--spacing-0_75);
    border-radius: var(--small-BorderRadius);
    background-color: var(--global-ui-hover-BackgroundColor);
    font-size: 0.875rem;
    font-weight: 700;
    line-height: 1.25rem;
    white-space: nowrap;
  }

  .notes {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-0_75);
    padding: var(--spacing-0_25) var(--spacing-2);
  }

  .section {
    padding: 0 var(--spacing-1);
    border-radius: var(--small-BorderRadius);
    background-color: color-mix(in srgb, var(--global-ui-hover-BackgroundColor) 55%, transparent);
  }

  .date {
    margin: 0;
    color: var(--content-dark-color);
  }
  .changes {
    margin: 0;
    padding: 0 var(--spacing-1) var(--spacing-1_5) var(--spacing-3);
    overflow-wrap: anywhere;
    li + li {
      margin-top: 0.75rem;
    }
  }

  .description {
    margin-top: 0.125rem;
    color: var(--global-secondary-TextColor);
  }
</style>
