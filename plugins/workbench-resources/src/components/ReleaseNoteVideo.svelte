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
  import ui, { Label } from '@hcengineering/ui'
  import type { ReleaseNoteMedia } from '@hcengineering/workbench'

  export let media: Extract<ReleaseNoteMedia, { type: 'video' }>
  export let title: string

  let player: HTMLVideoElement | undefined
  let failed = false

  onDestroy(() => {
    player?.pause()
    player?.removeAttribute('src')
    player?.load()
  })
</script>

{#if failed}
  <p class="unavailable"><Label label={ui.string.PreviewUnavailable} /></p>
{:else}
  <!-- svelte-ignore a11y-media-has-caption: release clips can be silent; the item describes the change -->
  <video
    bind:this={player}
    src={media.src}
    poster={media.poster}
    aria-label={media.title ?? title}
    controls
    autoplay
    playsinline
    preload="metadata"
    on:error={() => (failed = true)}
  />
{/if}

<style lang="scss">
  video {
    display: block;
    width: 100%;
    max-height: 55dvh;
    border-radius: var(--small-BorderRadius);
    background-color: #000;
  }

  .unavailable {
    margin: 0;
    padding: var(--spacing-1);
  }
</style>
