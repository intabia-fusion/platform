<!--
// Copyright © 2024 Hardcore Engineering Inc.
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
  import { createEventDispatcher, onMount, onDestroy } from 'svelte'
  import presentation from '@hcengineering/presentation'
  import { Label, Modal, ticker1 } from '@hcengineering/ui'
  import love from '@hcengineering/love'
  import { callRoomTitle } from '../officeView'

  import { currentRoom, currentMeetingMinutes, roomModalActive } from '../stores'
  import RoomComponent from './Room.svelte'
  import { lk, formatElapsedTime } from '../utils'

  const dispatch = createEventDispatcher()

  $: title = $currentRoom === undefined ? undefined : callRoomTitle($currentRoom, $currentMeetingMinutes?.name)

  $: if ($currentRoom === undefined) {
    console.log('[RoomModal] currentRoom is undefined, dispatching close')
    dispatch('close')
  }

  onMount(() => {
    console.log('[RoomModal.onMount] Opening room modal', {
      roomId: $currentRoom?._id,
      roomName: $currentRoom?.name,
      lkState: lk.state,
      remoteParticipantsCount: lk.remoteParticipants.size,
      localParticipant: lk.localParticipant?.identity ?? 'none'
    })
    $roomModalActive = true
    console.log('[RoomModal.onMount] roomModalActive set to true')
  })

  onDestroy(() => {
    console.log('[RoomModal.onDestroy] Closing room modal', {
      roomId: $currentRoom?._id,
      lkState: lk.state,
      roomModalActiveBefore: $roomModalActive
    })
    $roomModalActive = false
    console.log('[RoomModal.onDestroy] roomModalActive set to false')
  })
</script>

{#if $currentRoom !== undefined}
  <Modal
    type="type-popup"
    okLabel={presentation.string.Create}
    hideFooter
    padding="0"
    on:close={() => dispatch('close')}
  >
    <svelte:fragment slot="title">
      {#if title !== undefined}
        {title}
      {:else}
        <Label label={love.string.Meeting} />
      {/if}
      {#if $currentMeetingMinutes?.createdOn !== undefined}
        <span class="ml-2 font-normal secondary-textColor"
          >{formatElapsedTime($ticker1 - $currentMeetingMinutes.createdOn)}</span
        >
      {/if}
    </svelte:fragment>
    <RoomComponent room={$currentRoom} canMaximize={false} isModal={true} />
  </Modal>
{/if}
