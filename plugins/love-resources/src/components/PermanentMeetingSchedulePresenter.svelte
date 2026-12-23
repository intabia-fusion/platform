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
  import calendar, { type Event } from '@hcengineering/calendar'
  import { openEventCard } from '@hcengineering/calendar-resources'
  import { DateRangeMode, type Ref } from '@hcengineering/core'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import { DatePresenter, DateTimeRangePresenter, DateRangePresenter } from '@hcengineering/ui'
  import { localScheduleDate } from '../permanentMeetingSchedule'

  export let value: Ref<Event> | Event | null | undefined = undefined
  let event: Event | undefined
  const query = createQuery()
  $: if (typeof value === 'string') {
    if (
      query.query(calendar.class.Event, { _id: value }, (events) => {
        event = events[0]
      })
    ) {
      event = undefined
    }
  } else {
    query.unsubscribe()
    event = value ?? undefined
  }

  function open (): void {
    if (event !== undefined) void openEventCard(getClient(), event, calendar.component.EditEvent)
  }
</script>

{#if event !== undefined}
  <!-- svelte-ignore a11y-click-events-have-key-events -->
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div
    class="antiSelect cursor-pointer flex-row-center flex-no-shrink"
    data-id="meeting-schedule-presenter"
    on:click={open}
  >
    {#if event.allDay}
      <DatePresenter value={localScheduleDate(event.date, true)} />
      {#if new Date(localScheduleDate(event.date, true)).toDateString() !== new Date(localScheduleDate(event.dueDate, true)).toDateString()}
        <span class="p-1">-</span><DatePresenter value={localScheduleDate(event.dueDate, true)} />
      {/if}
    {:else}
      <DateTimeRangePresenter value={event.date} /><span class="p-1">-</span>
      {#if new Date(event.date).toDateString() === new Date(event.dueDate).toDateString()}
        <DateRangePresenter value={event.dueDate} mode={DateRangeMode.TIME} editable={false} />
      {:else}
        <DateTimeRangePresenter value={event.dueDate} />
      {/if}
    {/if}
  </div>
{/if}
