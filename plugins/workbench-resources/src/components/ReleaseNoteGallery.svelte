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
  import { createEventDispatcher } from 'svelte'
  import presentation from '@hcengineering/presentation'
  import ui, { Label } from '@hcengineering/ui'
  import { Button, Dialog } from '@hcengineering/ui/kit'
  import type { ReleaseNoteMedia } from '@hcengineering/workbench'
  import ReleaseNoteVideo from './ReleaseNoteVideo.svelte'

  export let media: ReleaseNoteMedia[]
  export let title: string
  export let index: number

  const dispatch = createEventDispatcher<{ close: undefined }>()
  let imageFailed = false
  $: item = media[index]

  function move (offset: number): void {
    imageFailed = false
    index += offset
  }
</script>

<Dialog
  width="large"
  compact
  dividers={false}
  cancelLabel={ui.string.Close}
  hideSubmit
  closeOnEscape
  on:close={() => dispatch('close')}
>
  <svelte:fragment slot="title">{title}</svelte:fragment>
  {#key index}
    {#if item.type === 'video'}
      <ReleaseNoteVideo media={item} {title} />
    {:else if imageFailed}
      <p><Label label={ui.string.PreviewUnavailable} /></p>
    {:else}
      <img src={item.src} alt={item.alt} on:error={() => (imageFailed = true)} />
    {/if}
  {/key}
  <svelte:fragment slot="footerStart">
    {#if media.length > 1}
      <span>{index + 1} / {media.length}</span>
    {/if}
  </svelte:fragment>
  <svelte:fragment slot="footerActions">
    {#if media.length > 1}
      <Button
        label={presentation.string.Previous}
        kind="tertiary"
        size="small"
        disabled={index === 0}
        on:click={() => {
          move(-1)
        }}
      />
      <Button
        label={presentation.string.Next}
        kind="tertiary"
        size="small"
        disabled={index === media.length - 1}
        on:click={() => {
          move(1)
        }}
      />
    {/if}
  </svelte:fragment>
</Dialog>

<style lang="scss">
  img {
    display: block;
    width: 100%;
    max-height: 58dvh;
    object-fit: contain;
  }
</style>
