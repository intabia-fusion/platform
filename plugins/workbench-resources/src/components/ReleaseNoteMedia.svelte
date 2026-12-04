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
  import { onDestroy } from 'svelte'
  import ui, { Icon, showPopup, type PopupResult } from '@hcengineering/ui'
  import { Button } from '@hcengineering/ui/kit'
  import type { ReleaseNoteMedia } from '@hcengineering/workbench'
  import ReleaseNoteGallery from './ReleaseNoteGallery.svelte'
  import ReleaseNoteVideo from './ReleaseNoteVideo.svelte'

  export let media: ReleaseNoteMedia[]
  export let title: string
  export let playing: ReleaseNoteMedia | undefined

  const visibleCount = 3
  let gallery: PopupResult | undefined
  let failedImages = new Set<number>()

  function open (index: number): void {
    const item = media[index]
    playing = undefined
    if (media.length === 1 && item.type === 'video') {
      playing = item
    } else {
      gallery = showPopup(ReleaseNoteGallery, { media, title, index }, 'center')
    }
  }

  onDestroy(() => {
    gallery?.close()
    if (playing !== undefined && media.includes(playing)) playing = undefined
  })
</script>

{#if media.length === 1 && media[0].type === 'video' && playing === media[0]}
  <div class="player">
    <ReleaseNoteVideo media={media[0]} {title} />
  </div>
{:else}
  <div class="media" class:single={media.length === 1}>
    {#each media.slice(0, visibleCount) as item, index}
      {@const preview = item.type === 'image' ? item.thumbnail : item.poster}
      <button
        type="button"
        class="thumbnail"
        aria-label={item.type === 'image' ? item.alt : (item.title ?? title)}
        on:click={() => {
          open(index)
        }}
      >
        {#if preview !== undefined && !failedImages.has(index)}
          <img
            src={preview}
            alt=""
            loading="lazy"
            decoding="async"
            on:error={() => (failedImages = new Set([...failedImages, index]))}
          />
        {/if}
        {#if item.type === 'video' || preview === undefined || failedImages.has(index)}
          <span class="symbol" aria-hidden="true">
            <Icon icon={item.type === 'video' ? ui.icon.PlayFill : ui.icon.Image} size="medium" />
          </span>
        {/if}
      </button>
    {/each}
    {#if media.length > visibleCount}
      <Button
        label={ui.string.MoreCount}
        labelParams={{ count: media.length - visibleCount }}
        kind="secondary"
        size="small"
        on:click={() => {
          open(visibleCount)
        }}
      />
    {/if}
  </div>
{/if}

<style lang="scss">
  .media {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-0_75);
    margin-top: var(--spacing-1);
  }

  .player {
    margin-top: var(--spacing-1);
  }

  .thumbnail {
    display: grid;
    place-items: center;
    position: relative;
    width: min(7rem, 100%);
    aspect-ratio: 16 / 10;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--theme-dialog-border-color);
    border-radius: var(--small-BorderRadius);
    background-color: var(--theme-dialog-background-color);
    color: var(--global-primary-TextColor);
    cursor: pointer;
  }

  .single .thumbnail {
    width: min(24rem, 100%);
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: contain;
  }

  .symbol {
    position: absolute;
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    background-color: var(--theme-dialog-background-color);
  }
</style>
