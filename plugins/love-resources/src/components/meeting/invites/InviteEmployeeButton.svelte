<!--
// Copyright © 2025 Hardcore Engineering Inc.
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
  import type { ButtonBaseSize, IconSize } from '@hcengineering/ui'
  import { showPopup } from '@hcengineering/ui'
  import { Button } from '@hcengineering/ui/kit'
  import type { Employee } from '@hcengineering/contact'
  import contact, { getCurrentEmployee } from '@hcengineering/contact'
  import contactRes from '@hcengineering/contact-resources/src/plugin'
  import love from '../../../plugin'
  import { SelectUsersPopup } from '@hcengineering/contact-resources'
  import { getClient } from '@hcengineering/presentation'
  import type { Ref } from '@hcengineering/core'
  import { createEventDispatcher } from 'svelte'
  import { sendInvites } from '../../../invites'
  import { aiBotPerson, currentMeetingMinutes, infos } from '../../../stores'
  import { ensureAiBotIdentityLoaded } from '@hcengineering/ai-bot-resources'

  export let employee: Employee | undefined = undefined
  export let kind: 'primary' | 'secondary' | 'tertiary' | 'negative' = 'secondary'
  export let type: 'type-button' | 'type-button-icon' = 'type-button'
  export let size: ButtonBaseSize = 'small'
  export let iconSize: IconSize = 'small'
  export let withBackground: boolean = true
  export let personalCall: boolean = false
  export let compact: boolean = false

  const dispatch = createEventDispatcher()
  const hierarchy = getClient().getHierarchy()

  void ensureAiBotIdentityLoaded()

  // Yourself and the AI assistant are not offered a call; anyone but an active employee gets a disabled button.
  $: hidden = employee !== undefined && (employee._id === getCurrentEmployee() || employee._id === $aiBotPerson)
  $: disabled =
    employee !== undefined &&
    !(hierarchy.hasMixin(employee, contact.mixin.Employee) && hierarchy.as(employee, contact.mixin.Employee).active)

  async function invite (): Promise<void> {
    if (employee !== undefined) {
      void sendInvites([employee._id])
    } else {
      openSelectUsersPopup()
    }
  }

  function openSelectUsersPopup (): void {
    const skipAccounts = $infos.filter((p) => p.meeting === $currentMeetingMinutes?._id).map((p) => p.person)
    showPopup(
      SelectUsersPopup,
      {
        okLabel: love.string.Invite,
        skipCurrentAccount: true,
        skipAccounts,
        skipInactive: true,
        showStatus: true
      },
      'top',
      (result?: Ref<Employee>[]) => {
        if (result != null) {
          void sendInvites(result)
        }
        dispatch('close')
      }
    )
  }
</script>

{#if !hidden}
  <div class:button-container={withBackground} data-id="invite-button">
    <Button
      label={personalCall
        ? compact
          ? undefined
          : love.string.CallPerson
        : type === 'type-button-icon'
          ? undefined
          : love.string.Invite}
      icon={love.icon.Invite}
      {size}
      {iconSize}
      kind={personalCall ? 'positive' : kind}
      {disabled}
      tooltip={disabled
        ? { label: contactRes.string.Inactive }
        : type === 'type-button-icon'
          ? { label: personalCall ? love.string.CallPerson : love.string.Invite }
          : undefined}
      on:click={invite}
    />
  </div>
{/if}

<style lang="scss">
  .button-container {
    border-radius: var(--small-BorderRadius);
    display: flex;
    background-color: var(--theme-button-container-color);
  }
</style>
