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
<!--
  Shown right after a permanent meeting is created: the guest link is the thing the author needs to
  share, and digging it out of the settings window afterwards is the step this screen removes.
-->
<script lang="ts">
  import { copyTextToClipboard } from '@hcengineering/presentation'
  import ui, { Label } from '@hcengineering/ui'
  import { Button, Spinner } from '@hcengineering/ui/kit'
  import type { Ref } from '@hcengineering/core'
  import type { PermanentMeeting } from '@hcengineering/love'
  import { onMount } from 'svelte'
  import love from '../plugin'
  import { getEventMeetingLink, notifyCopied, withPassword } from '../utils'

  export let meeting: Ref<PermanentMeeting>
  // The password the meeting was just created with: the server stores a hash and never returns the
  // plaintext, so this screen is the one place that can offer both forms of the link.
  export let password: string | undefined = undefined

  let link = ''
  let loading = true
  let copied = false

  async function loadLink (): Promise<void> {
    loading = true
    // Both kinds of meeting are addressed by their own id: the link is issued for the meeting.
    link = await getEventMeetingLink(meeting, 'meeting')
    loading = false
  }
  onMount(() => {
    void loadLink()
  })

  async function copy (withPasswordInLink: boolean = false): Promise<void> {
    const text = withPasswordInLink && password !== undefined ? withPassword(link, password) : link
    await copyTextToClipboard(text)
    copied = true
    await notifyCopied(love.string.LinkCopied)
  }
</script>

<div class="link-ready">
  {#if loading}
    <Spinner size="small" />
  {:else if link === ''}
    <Label label={ui.string.StatusError} />
    <Button label={ui.string.Retry} {loading} on:click={loadLink} />
  {:else}
    <h3 id="guest-link-label"><Label label={love.string.LinkReady} /></h3>
    <div class="link-ready__row">
      <div class="link-ready__field">
        <input value={link} readonly aria-labelledby="guest-link-label" />
      </div>
      <Button
        icon={ui.icon.Copy}
        kind="brand"
        size="medium"
        label={love.string.CopyMeetingLink}
        on:click={() => {
          void copy(false)
        }}
      />
    </div>
    {#if password !== undefined}
      <Button
        label={love.string.CopyLinkWithPassword}
        kind="secondary"
        size="medium"
        on:click={() => {
          void copy(true)
        }}
      />
    {/if}
    {#if copied}
      <span class="link-ready__copied"><Label label={love.string.LinkCopied} /></span>
    {/if}
  {/if}
</div>

<style lang="scss">
  .link-ready {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
    min-width: 0;
  }

  // The link takes the width and the button sits beside it: one row, no stray empty space.
  .link-ready__row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-width: 0;
  }

  .link-ready__field {
    flex: 1;
    min-width: 0;
  }

  .link-ready__field input {
    width: 100%;
    border: 0;
    outline-offset: 2px;
    background: transparent;
    color: inherit;
    font: inherit;
  }

  .link-ready__copied {
    color: var(--theme-state-positive-color);
    font-size: 0.8125rem;
  }
</style>
