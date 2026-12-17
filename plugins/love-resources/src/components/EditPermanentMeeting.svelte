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
  Panel header of a permanent meeting: the name, followed live, and the way into the meeting. The
  document, attachments and chat below it are rendered by the generic panel, the same way a session
  gets them. The settings of the meeting - name, members, period, guest password - have one place,
  the properties panel beside this card.
-->
<script lang="ts">
  import calendar, { type Event } from '@hcengineering/calendar'
  import { LIVE_MEETING_STATUSES, type MeetingMinutes, type PermanentMeeting } from '@hcengineering/love'
  import { getCurrentAccount } from '@hcengineering/core'
  import presentation, { copyTextToClipboard, createQuery, getClient } from '@hcengineering/presentation'
  import ui, { EditBox, Label, showPopup } from '@hcengineering/ui'
  import { Button, SplitButton } from '@hcengineering/ui/kit'
  import { createEventDispatcher, onMount } from 'svelte'
  import love from '../plugin'
  import { isPermanentMeetingCreator } from '../permissions'
  import { joinMeeting, joinMeetingBySession, leaveMeeting } from '../meetings'
  import { currentMeetingMinutes } from '../stores'
  import { lkSessionConnected } from '../liveKitClient'
  import { getEventMeetingLink, notifyCopied, videoVisible } from '../utils'
  import view from '@hcengineering/view'
  import { openWidgetTab } from '@hcengineering/workbench-resources'
  import { ObjectPresenter } from '@hcengineering/view-resources'
  import PermanentMeetingNextPresenter from './PermanentMeetingNextPresenter.svelte'
  import MeetingLinkPopup from './MeetingLinkPopup.svelte'
  import PermanentMeetingForm from './PermanentMeetingForm.svelte'

  export let object: PermanentMeeting
  export let readonly: boolean = false

  const client = getClient()
  const dispatch = createEventDispatcher()

  let live: PermanentMeeting = object
  // Destroyed with the card: a non-destroying query would keep its subscription (and this component
  // with it) for the whole session, one pair per opened meeting.
  const query = createQuery()

  $: query.query(object._class, { _id: object._id }, (res) => {
    if (res.length > 0) live = res[0] as PermanentMeeting
  })

  let currentName = object.name
  let newName = object.name
  $: if (live.name !== currentName) {
    newName = live.name
    currentName = live.name
  }

  // The series created together with the meeting carries the same title: renaming one renames the
  // other, otherwise the planner and the meeting list keep showing the old name.
  async function changeName (): Promise<void> {
    const name = newName.trim()
    if (readonly || !canRename || name === '' || name === live.name) return
    await client.diffUpdate(live, { name })
    const known = live.event !== undefined ? await client.findOne(calendar.class.Event, { _id: live.event }) : undefined
    const series =
      known !== undefined
        ? [known]
        : await client.findAll(calendar.class.Event, {
          [`${love.mixin.MeetingEventLink}.permanentMeeting`]: object._id
        })
    for (const event of series) {
      if (event.title !== name) await client.update(event as Event, { title: name })
    }
  }

  // These fields have dedicated editors in the header and properties panel.
  onMount(() => {
    dispatch('open', {
      ignoreKeys: [
        'name',
        'description',
        'event',
        'startDate',
        'duration',
        'repeatEvery',
        'reminderBefore',
        'meetingAccess'
      ]
    })
  })

  // A session someone already started is a meeting in progress: a member joins it as a participant
  // instead of opening the room, which would start a session of their own.
  let liveSession: MeetingMinutes | undefined
  const sessionQuery = createQuery()

  $: sessionQuery.query(
    love.class.MeetingMinutes,
    { meeting: object._id, status: { $in: LIVE_MEETING_STATUSES } },
    (res) => {
      liveSession = res[0]
    }
  )

  // The creator edits settings; other owners can still rename the meeting.
  $: canEdit = isPermanentMeetingCreator(live, getCurrentAccount())
  $: canRename = live.owners?.includes(getCurrentAccount().uuid) === true

  let linkElement: HTMLButtonElement | undefined
  let scheduleElement: HTMLButtonElement | undefined
  let linkMenuPressed = false
  let scheduleMenuPressed = false
  let copyingLink = false

  function openSchedule (): void {
    if (!canEdit || readonly || scheduleMenuPressed || scheduleElement === undefined) return
    scheduleMenuPressed = true
    const anchor = scheduleElement
    showPopup(
      PermanentMeetingForm,
      { object: live, scheduleOnly: true },
      {
        getBoundingClientRect: () => {
          const rect = anchor.getBoundingClientRect()
          const right = Math.min(rect.right, document.body.clientWidth - 16)
          const left = Math.min(rect.left, right)
          return DOMRect.fromRect({ x: left, y: rect.y, width: right - left, height: rect.height })
        }
      },
      () => {
        scheduleMenuPressed = false
      }
    )
  }

  async function copyLink (): Promise<void> {
    if (copyingLink) return
    copyingLink = true
    try {
      const link = await getEventMeetingLink(live._id, 'meeting')
      if (link === '') return
      await copyTextToClipboard(link)
      await notifyCopied(love.string.LinkCopied)
    } finally {
      copyingLink = false
    }
  }

  // Joining a running session directly: the room is already open, there is nothing to start.
  function joinLive (): void {
    if (liveSession === undefined) return
    void joinMeeting(liveSession)
  }

  // The header follows the call: while this meeting is the one being attended, the button
  // leaves it instead of offering to join again.
  $: inThisMeeting =
    $lkSessionConnected && ($currentMeetingMinutes?.meeting === object._id || $currentMeetingMinutes === undefined)

  let leaving = false
  async function handleLeaveRoom (): Promise<void> {
    if (leaving) return
    leaving = true
    try {
      await leaveMeeting()
    } finally {
      leaving = false
    }
  }
</script>

<div class="flex-row-center flex-wrap flex-gap-2 mb-4">
  <div class="title flex-grow flex-col gap-1">
    <EditBox
      focusIndex={1}
      bind:value={newName}
      disabled={readonly || !canRename}
      placeholder={love.string.Meeting}
      kind="large-style"
      on:blur={changeName}
    />
    <!-- The room is part of the meeting and a user looks for it here, next to the name: the crumbs of
         the panel show the navigation path, not the links of the document. -->
    {#if live.room !== undefined}
      <div class="flex-row-center gap-1 room" data-id="permanent-meeting-room">
        <span class="text-sm content-color"><Label label={love.string.MeetingRoom} /></span>
        <ObjectPresenter objectId={live.room} _class={love.class.Room} shouldShowAvatar={false} />
      </div>
    {/if}
  </div>
  <div class="meeting-actions flex-row-center flex-wrap flex-gap-2">
    {#if !canEdit || readonly || inThisMeeting}
      <span class="flex-no-shrink"><PermanentMeetingNextPresenter value={live} header /></span>
    {/if}
    {#if inThisMeeting}
      {#if !$videoVisible}
        <Button
          label={love.string.ShowVideo}
          size="large"
          kind="secondary"
          on:click={() => {
            openWidgetTab(love.ids.MeetingWidget, 'video')
          }}
        />
      {/if}
      <Button
        label={love.string.LeaveRoom}
        size="large"
        kind="negative"
        on:click={handleLeaveRoom}
        loading={leaving}
        data-id="permanent-meeting-leave"
      />
    {:else}
      {#if liveSession !== undefined}
        <Button label={love.string.JoinAsParticipant} size="large" kind="secondary" on:click={joinLive} />
      {/if}
      {#if canEdit && !readonly}
        <div class="meeting-action flex">
          <SplitButton
            bind:element={scheduleElement}
            icon={ui.icon.Calendar}
            size="large"
            kind="secondary"
            menuPressed={scheduleMenuPressed}
            menuTooltip={{ label: love.string.MeetingScheduleSection }}
            on:click={openSchedule}
            on:menu={openSchedule}
          >
            <PermanentMeetingNextPresenter value={live} header scheduleFallback />
          </SplitButton>
        </div>
      {/if}
      <div class="meeting-action flex">
        <SplitButton
          bind:element={linkElement}
          icon={view.icon.CopyLink}
          label={presentation.string.CopyLink}
          size="large"
          kind="secondary"
          hasMenu={canEdit && !readonly}
          menuPressed={linkMenuPressed}
          menuTooltip={{ label: love.string.MeetingLinkSettings }}
          loading={copyingLink}
          on:click={copyLink}
          on:menu={() => {
            if (linkMenuPressed || linkElement === undefined) return
            linkMenuPressed = true
            showPopup(MeetingLinkPopup, { meeting: live }, linkElement, () => {
              linkMenuPressed = false
            })
          }}
        />
      </div>
      <Button
        label={love.string.JoinMeeting}
        size="large"
        kind="primary"
        on:click={() => {
          void joinMeetingBySession(live._id, 'meeting')
        }}
        data-id="permanent-meeting-join"
      />
    {/if}
  </div>
</div>

<style lang="scss">
  .meeting-actions {
    max-width: 100%;
  }

  .meeting-action {
    flex-shrink: 0;
    max-width: 100%;
  }

  .title {
    min-width: min(16rem, 100%);
    max-width: 100%;
    font-weight: 500;
    font-size: 1.25rem;
    color: var(--theme-caption-color);
  }

  @media (max-width: 600px) {
    .title {
      flex-basis: 100%;
    }
  }

  // The room is a note beside the name, not a second title.
  .room {
    font-weight: 400;
    font-size: 0.875rem;
  }
</style>
