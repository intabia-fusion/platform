<script lang="ts">
  import { DocNavLink } from '@hcengineering/view-resources'
  import type { MeetingMinutes, Room } from '@hcengineering/love'
  import love, { isServiceRoom, MeetingStatus } from '@hcengineering/love'
  import type { Ref } from '@hcengineering/core'
  import { Label } from '@hcengineering/ui'
  import { onMount } from 'svelte'
  import { meetings, currentMeetingMinutes as currentMeetingStore } from '../../stores'
  import { formatElapsedTime } from '../../utils'
  import { meetingTitle } from '../../officeView'

  export let room: Room
  export let meetingId: Ref<MeetingMinutes> | undefined = undefined

  let currentMeetingMinutes: MeetingMinutes | undefined

  // Live from the meetings store: a one-shot findOne would never pick up the meeting start.
  $: selectedMeetingId = meetingId ?? (isServiceRoom(room) ? $currentMeetingStore?._id : undefined)
  $: currentMeetingMinutes = $meetings.find((m) => {
    if (m.roomId !== room._id) return false
    if (isServiceRoom(room) && selectedMeetingId === undefined) return false
    if (selectedMeetingId !== undefined && m._id !== selectedMeetingId) return false
    return m.status === MeetingStatus.Active || m.status === MeetingStatus.Pending
  })
  $: title = meetingTitle(currentMeetingMinutes?.name)

  let now = Date.now()

  onMount(() => {
    const interval = setInterval(() => {
      now = Date.now()
    }, 1000)

    return () => {
      clearInterval(interval)
    }
  })
</script>

{#if currentMeetingMinutes !== undefined}
  <div class="flex-between flex-gap-2">
    {#if !isServiceRoom(room)}
      <DocNavLink object={room}>
        <span class="font-medium-12 secondary-textColor overflow-label">{room.name}</span>
      </DocNavLink>
    {/if}

    <!-- elapsed time from start -->
    {#if currentMeetingMinutes?.createdOn !== undefined}
      {@const elapsed = now - currentMeetingMinutes.createdOn}
      <div class="font-medium-12 secondary-textColor">{formatElapsedTime(elapsed)}</div>
    {/if}
  </div>
{/if}

<div class="flex-between flex-gap-2">
  <!-- title -->
  {#if currentMeetingMinutes !== undefined}
    <DocNavLink object={currentMeetingMinutes}>
      <span class="font-medium overflow-label"
        >{#if title !== undefined}{title}{:else}<Label label={love.string.Meeting} />{/if}</span
      >
    </DocNavLink>
  {:else if isServiceRoom(room)}
    <Label label={love.string.Meeting} />
  {:else}
    <DocNavLink object={room}>
      <span class="font-medium overflow-label">{room.name}</span>
    </DocNavLink>
  {/if}
</div>
