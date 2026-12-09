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
  import type { ActivityMessage } from '@hcengineering/activity'
  import { createAndGetDirect, type DirectMessage } from '@hcengineering/chunter'
  import { ChannelEmbeddedContent, ChannelHeader } from '@hcengineering/chunter-resources'
  import type { Employee } from '@hcengineering/contact'
  import { employeeByIdStore } from '@hcengineering/contact-resources'
  import { getCurrentAccount, type Ref } from '@hcengineering/core'
  import { isOffice } from '@hcengineering/love'
  import { getClient } from '@hcengineering/presentation'
  import ui, { Label, Loading, location } from '@hcengineering/ui'
  import { Button, IconButton } from '@hcengineering/ui/kit'
  import love from '../plugin'
  import { rooms } from '../stores'
  import RoomMeetingsFooter from './RoomMeetingsFooter.svelte'
  import RoomKnock from './RoomKnock.svelte'

  let historyOpen = false
  let direct: DirectMessage | undefined
  let requested: string | undefined
  let threadId: Ref<ActivityMessage> | undefined
  let loading = false
  let failed = false

  $: room = $rooms.find((item) => item._id === $location.path[4])
  $: office = room !== undefined && isOffice(room) && room.person !== null ? room : undefined
  $: person = office?.person != null ? $employeeByIdStore.get(office.person as Ref<Employee>) : undefined
  $: if (person !== undefined && requested !== person._id) {
    requested = person._id
    direct = undefined
    threadId = undefined
    failed = false
    loading = person.active && person.personUuid != null
    if (loading) void loadDirect(person)
  }

  async function loadDirect (employee: Employee): Promise<void> {
    if (employee.personUuid == null) return
    try {
      const result = await createAndGetDirect(getClient(), [getCurrentAccount().uuid, employee.personUuid])
      if (requested === employee._id) {
        direct = result
        failed = result === undefined
      }
    } catch (error) {
      console.error('[PersonOffice.loadDirect] Failed to open chat', error)
      if (requested === employee._id) failed = true
    } finally {
      if (requested === employee._id) loading = false
    }
  }
</script>

{#if office !== undefined && person !== undefined}
  {@const headerObject = direct !== undefined && requested === person._id ? direct : person}
  <div class="person-office">
    <ChannelHeader
      _id={headerObject._id}
      _class={headerObject._class}
      object={headerObject}
      withSearch={false}
      withPinned={false}
      canOpenInSidebar={headerObject === direct}
    >
      <svelte:fragment slot="direct-actions" let:compact>
        <RoomKnock object={office} compact />
        <Button
          icon={love.icon.MeetingMinutes}
          size="small"
          iconSize="small"
          kind="ghost"
          label={compact ? undefined : love.string.PastMeetings}
          selected={historyOpen}
          tooltip={{ label: love.string.PastMeetings }}
          on:click={() => (historyOpen = !historyOpen)}
        />
      </svelte:fragment>
    </ChannelHeader>
    <div class="body">
      <div class="chat">
        {#if direct !== undefined && requested === person._id}
          <ChannelEmbeddedContent
            object={direct}
            width="100%"
            height="100%"
            {threadId}
            onReply={(message) => (threadId = message._id)}
            on:channel={() => (threadId = undefined)}
            on:close={() => (threadId = undefined)}
          />
        {:else if loading}
          <Loading />
        {:else if failed || !person.active || person.personUuid == null}
          <Label label={ui.string.StatusError} />
        {/if}
      </div>
      {#if historyOpen}
        <aside class="history">
          <div class="flex-between">
            <strong><Label label={love.string.PastMeetings} /></strong>
            <IconButton
              icon={ui.icon.Cross}
              size="small"
              tooltip={{ label: ui.string.Close }}
              on:click={() => (historyOpen = false)}
            />
          </div>
          <RoomMeetingsFooter object={office} _class={office._class} finishedOnly />
        </aside>
      {/if}
    </div>
  </div>
{/if}

<style lang="scss">
  .person-office {
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
  }
  .body {
    display: flex;
    position: relative;
    flex: 1;
    min-height: 0;
    min-width: 0;
  }
  .chat {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
  .history {
    width: min(28rem, 100%);
    flex-shrink: 0;
    overflow: auto;
    padding: 1rem;
    border-left: 1px solid var(--theme-divider-color);
    background: var(--theme-panel-color);
  }
  @media (max-width: 700px) {
    .history {
      position: absolute;
      inset: 0 0 0 auto;
      z-index: 1;
    }
  }
</style>
