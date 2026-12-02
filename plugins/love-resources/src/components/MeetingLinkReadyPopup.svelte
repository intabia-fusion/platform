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
  import presentation, { Card, copyTextToClipboard } from '@hcengineering/presentation'
  import ui, { Button, EditBox, Label } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'
  import love from '../plugin'
  import { notifyCopied, withPassword } from '../utils'

  export let link: string
  // The password the meeting was just created with: the server stores a hash and never returns the
  // plaintext, so this screen is the one place that can offer both forms of the link.
  export let password: string | undefined = undefined

  const dispatch = createEventDispatcher()
  let copied = false

  async function copy (withPasswordInLink: boolean = false): Promise<void> {
    const text = withPasswordInLink && password !== undefined ? withPassword(link, password) : link
    await copyTextToClipboard(text)
    copied = true
    await notifyCopied(love.string.LinkCopied)
  }
</script>

<Card
  label={love.string.LinkReady}
  okAction={() => {
    dispatch('close')
  }}
  okLabel={presentation.string.Ok}
  canSave={true}
  width="medium"
  on:close={() => {
    dispatch('close')
  }}
>
  <div class="link-ready">
    <span class="link-ready__label"><Label label={love.string.CopyMeetingLink} /></span>
    <div class="link-ready__row">
      <div class="link-ready__field">
        <EditBox value={link} disabled />
      </div>
      <Button
        icon={ui.icon.Copy}
        kind="primary"
        showTooltip={{ label: love.string.CopyMeetingLink }}
        on:click={() => {
          void copy(false)
        }}
      />
    </div>
    {#if password !== undefined}
      <Button
        label={love.string.CopyLinkWithPassword}
        kind="secondary"
        on:click={() => {
          void copy(true)
        }}
      />
    {/if}
    {#if copied}
      <span class="link-ready__copied"><Label label={love.string.LinkCopied} /></span>
    {/if}
  </div>
</Card>

<style lang="scss">
  .link-ready {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
    min-width: 0;
  }

  .link-ready__label {
    color: var(--theme-caption-color);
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

  .link-ready__copied {
    color: var(--theme-state-positive-color);
    font-size: 0.8125rem;
  }
</style>
