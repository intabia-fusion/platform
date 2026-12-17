<!--
// Copyright © 2022 Hardcore Engineering Inc.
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
  import type { Event } from '@hcengineering/calendar'
  import { DateRangeMode } from '@hcengineering/core'
  import { getClient } from '@hcengineering/presentation'
  import { DatePresenter, DateTimeRangePresenter, Label, DateRangePresenter } from '@hcengineering/ui'
  import calendar from '../plugin'
  import { openEventCard } from '../eventCard'

  export let value: Event
  export let hideDetails: boolean = false
  export let inline: boolean = false
  export let meetingList: boolean = false

  // Opens the same card the tile does: a meeting in the meeting's window, a plain event in the
  // quick edit. The mixin editor here sent a meeting into the quick edit of its occurrence.
  function click (): void {
    if (hideDetails) return
    void openEventCard(getClient(), value, calendar.component.EditEvent)
  }
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<!-- svelte-ignore a11y-no-static-element-interactions -->
<div
  class="antiSelect w-full cursor-pointer flex-center flex-between event-presenter"
  class:meeting-list={meetingList}
  on:click={click}
>
  {#if value}
    <div class="event-title mr-4">
      {#if !hideDetails}
        {value.title}
      {:else}
        <Label label={calendar.string.Busy} />
      {/if}
    </div>
    {#if !inline}
      {#if value.allDay}
        <DatePresenter value={value.date} />
      {:else}
        <div class="flex-row-center flex-no-shrink">
          <DateTimeRangePresenter value={value.date} /> <span class="p-1">-</span>
          <DateRangePresenter value={value.dueDate} mode={DateRangeMode.TIME} editable={false} />
        </div>
      {/if}
    {/if}
  {/if}
</div>

<style lang="scss">
  .event-presenter {
    max-width: min(32rem, calc(100vw - 2rem));
  }

  .meeting-list {
    flex: 0 0 auto;
    min-width: 0;

    @media (max-width: 440px) {
      align-items: flex-start;
      flex-direction: column;
    }
  }

  .event-title {
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
