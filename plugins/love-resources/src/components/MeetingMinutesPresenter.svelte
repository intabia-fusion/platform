<!--
// Copyright © 2024 Hardcore Engineering Inc.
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
  import type { MeetingMinutes } from '@hcengineering/love'
  import love from '@hcengineering/love'
  import type { WithLookup } from '@hcengineering/core'
  import type { ObjectPresenterType } from '@hcengineering/view'
  import { getEmbeddedLabel } from '@hcengineering/platform'
  import { DocNavLink, ObjectMention } from '@hcengineering/view-resources'
  import ui, { tooltip, Icon, showPopup } from '@hcengineering/ui'
  import view from '@hcengineering/view'

  export let value: WithLookup<MeetingMinutes>
  export let inline: boolean = false
  export let disabled: boolean = false
  export let accent: boolean = false
  export let noUnderline: boolean = false
  export let shouldShowAvatar = true
  export let type: ObjectPresenterType = 'link'
  export let openInPopup = false

  function openMeeting (event: MouseEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.currentTarget instanceof HTMLAnchorElement) {
      window.open(event.currentTarget.href, '_blank', 'noopener')
      return
    }
    showPopup(view.component.EditDoc, { _id: value._id, _class: value._class }, 'content')
  }
</script>

{#if value}
  {#if inline}
    <ObjectMention object={value} {disabled} />
  {:else if type === 'link'}
    <DocNavLink object={value} {disabled} {accent} {noUnderline} onClick={openInPopup ? openMeeting : undefined}>
      <div class="flex-presenter" use:tooltip={{ label: getEmbeddedLabel(value.name) }}>
        {#if shouldShowAvatar}
          <div class="icon">
            <Icon icon={love.icon.MeetingMinutes} size="medium" />
          </div>
        {/if}
        <div
          class="label nowrap flex flex-gap-2 meeting-name"
          class:no-underline={noUnderline || disabled}
          class:fs-bold={accent}
        >
          <span class="overflow-label">{value.name}</span>
          {#if value.private}
            <span class="lock-icon" use:tooltip={{ label: getEmbeddedLabel('Private') }}>
              <Icon icon={ui.icon.LockFill} size="small" />
            </span>
          {/if}
        </div>
      </div>
    </DocNavLink>
  {:else if type === 'text'}
    <span class="overflow-label flex flex-gap-2 items-center" use:tooltip={{ label: getEmbeddedLabel(value.name) }}>
      <span>{value.name}</span>
      {#if value.private}
        <span class="lock-icon" use:tooltip={{ label: getEmbeddedLabel('Private') }}>
          <Icon icon={ui.icon.LockFill} size="small" />
        </span>
      {/if}
    </span>
  {/if}
{/if}

<style lang="scss">
  .meeting-name {
    max-width: min(32rem, 50vw);
  }

  .lock-icon {
    display: inline-flex;
    align-items: center;
    color: var(--theme-dark-color);
  }
</style>
