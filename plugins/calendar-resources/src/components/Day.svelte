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
  import { getClient } from '@hcengineering/presentation'
  import ui, {
    Icon,
    Label,
    addZero,
    getPlatformColorForTextDef,
    eventToHTMLElement,
    showPopup,
    themeStore,
    tooltip
  } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'
  import calendar from '../plugin'
  import { openEventCard } from '../eventCard'
  import EventsPopup from './EventsPopup.svelte'

  export let events: Event[]
  export let date: Date
  export let today: boolean = false
  export let selected: boolean = false
  export let wrongMonth: boolean = false
  export let meetingCalendar = false
  /** Cell size of the calendar the day sits in: `huge` is the month grid, which lists the events. */
  export let size: 'huge' | undefined = undefined

  const dispatch = createEventDispatcher()
  const eventCount = 3

  // The card is resolved first: a meeting opens in the meeting's own window, a plain event in the
  // calendar's quick-edit popup.
  const client = getClient()

  function openEvent (event: Event): void {
    void openEventCard(client, event, calendar.component.EditEvent)
  }

  function showEvents (event: MouseEvent): void {
    showPopup(EventsPopup, { value: events, meetingCalendar: true }, eventToHTMLElement(event))
  }

  $: tip = {
    label: calendar.string.Events,
    component: EventsPopup,
    props: { value: events }
  }
</script>

{#if size === 'huge'}
  <div
    class="h-full w-full p-0-5 flex-col"
    class:meeting-cell={meetingCalendar}
    use:tooltip={meetingCalendar ? undefined : tip}
  >
    <div class="flex-row-reverse">
      <!-- svelte-ignore a11y-click-events-have-key-events -->
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div
        class="date flex-center"
        class:today
        class:selected
        class:wrongMonth
        on:click={() => {
          dispatch('select', date)
        }}
      >
        {date.getDate()}
      </div>
    </div>
    <!-- svelte-ignore a11y-click-events-have-key-events -->
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div
      class="flex-col flex-grow mt-1"
      on:click={() => {
        dispatch('create', date)
      }}
    >
      {#each events.slice(0, eventCount) as e, index}
        <div
          class="overflow-label mt-1 py-1 flex flex-between event cursor-pointer"
          class:third-event={meetingCalendar && index === 2}
          style="background-color: {getPlatformColorForTextDef(e.space, $themeStore.dark).color};"
          on:click|stopPropagation|preventDefault={() => {
            openEvent(e)
          }}
        >
          <span class="overflow-label event-title">{e.title}</span>
          {#if !e.allDay}
            <div class="flex-no-shrink">
              {addZero(new Date(e.date).getHours())}:{addZero(new Date(e.date).getMinutes())}
            </div>
          {/if}
        </div>
      {/each}
      {#if meetingCalendar && events.length === 0}
        <span class="empty"><Label label={calendar.string.NoEvents} /></span>
      {/if}
      {#if meetingCalendar}
        {#if events.length > eventCount}
          <button class="desktop-more more" on:click|stopPropagation={showEvents}>
            <Label label={calendar.string.AndMore} params={{ count: events.length - eventCount }} />
          </button>
        {/if}
        {#if events.length > 2}
          <button class="mobile-more more" on:click|stopPropagation={showEvents}>
            <span aria-hidden="true">+{events.length - 2}</span>
            <span class="visually-hidden">
              <Label label={calendar.string.AndMore} params={{ count: events.length - 2 }} />
            </span>
          </button>
        {/if}
      {:else if events.length > eventCount}
        <div class="mt-1"><Label label={calendar.string.AndMore} params={{ count: events.length - eventCount }} /></div>
      {/if}
    </div>
    {#if meetingCalendar}
      <button class="create" on:click|stopPropagation={() => dispatch('create', date)}>
        <Icon icon={ui.icon.Plus} size="small" /><span class="visually-hidden"
          ><Label label={calendar.string.CreateEvent} /></span
        >
      </button>
    {/if}
  </div>
{:else}
  <div class="w-full h-full relative flex-center cell" class:today class:selected class:wrongMonth use:tooltip={tip}>
    {date.getDate()}
    {#if meetingCalendar && events.length > 0}<span class="event-dot" />{/if}
  </div>
{/if}

<style lang="scss">
  .meeting-cell {
    container-type: inline-size;
    position: relative;
    padding-bottom: 2rem;
    .event {
      flex-shrink: 0;
    }
  }
  .more {
    align-self: flex-start;
    margin-top: 0.25rem;
    color: var(--global-secondary-TextColor);
    cursor: pointer;
  }
  .mobile-more {
    display: none;
  }
  @container (max-width: 120px) {
    .third-event,
    .desktop-more {
      display: none;
    }
    .mobile-more {
      display: block;
      flex-shrink: 0;
    }
  }
  .event-dot {
    position: absolute;
    bottom: 0.1rem;
    width: 0.25rem;
    height: 0.25rem;
    border-radius: 50%;
    background: currentColor;
  }
  .empty {
    color: var(--global-secondary-TextColor);
    font-size: 0.75rem;
    padding: 0.25rem;
  }
  .create {
    position: absolute;
    bottom: 0;
    right: 0;
    display: flex;
    align-items: center;
    padding: 0.25rem;
    color: var(--global-secondary-TextColor);
    &:hover,
    &:focus-visible {
      color: var(--global-primary-LinkColor);
    }
    &:focus-visible {
      outline: 1px solid currentColor;
    }
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .event-title {
    min-width: 0;
  }
  .event {
    border-radius: 0.25rem;
    padding: 0rem 0.5rem;
    color: var(--theme-caption-color);
  }
  .date {
    width: 1.5rem;
    height: 1.5rem;
    font-size: 0.75rem;
    border-radius: 0.375rem;
  }
  .cell {
    border-radius: 0.25rem;
    border: 1px solid transparent;
  }
  .today {
    color: var(--primary-button-color);
    background-color: #3871e0;
  }
  .selected:not(.today, .wrongMonth) {
    color: var(--theme-caption-color);
    background-color: var(--primary-button-disabled);
    border-color: var(--primary-button-outline);
  }
</style>
