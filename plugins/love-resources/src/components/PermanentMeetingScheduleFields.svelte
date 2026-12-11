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
  import { EventScheduleFields } from '@hcengineering/calendar-resources'
  import type { RecurringRule } from '@hcengineering/calendar'
  import { DateRangeMode } from '@hcengineering/core'
  import ui, { fromCurrentToTz, fromTzToCurrent, Label, NumberInput, ticker1 } from '@hcengineering/ui'
  import { Button, DateSelect, formatDateValue, Toggle } from '@hcengineering/ui/kit'
  import {
    defaultMeetingStart,
    isScheduleComplete,
    scheduleEnd,
    upcomingMeetingSlots
  } from '../permanentMeetingSchedule'
  import love from '../plugin'

  export let compact = false
  export let inCalendar: boolean
  export let startDate: number | undefined
  export let dueDate: number | undefined
  export let allDay: boolean
  export let timeZone: string
  export let rules: RecurringRule[]
  export let reminderMinutes: number | undefined
  let slotVersion = 0

  $: slots = upcomingMeetingSlots(fromCurrentToTz($ticker1, timeZone).getTime(), compact ? 3 : 6).map((slot) =>
    fromTzToCurrent(slot, timeZone).getTime()
  )

  function initialDateForDay (day: number): number {
    const selected = fromCurrentToTz(day, timeZone).getTime()
    const now = fromCurrentToTz(Date.now(), timeZone).getTime()
    return fromTzToCurrent(defaultMeetingStart(selected, now), timeZone).getTime()
  }
</script>

<section
  class="meeting-form"
  class:antiGrid={!compact}
  class:compact
  data-id={compact ? 'meeting-schedule-popup-fields' : undefined}
>
  {#if !compact}<h3><Label label={love.string.MeetingScheduleSection} /></h3>{/if}
  <div class:antiGrid-row={!compact} class:schedule-toggle={compact}>
    {#if !compact}<div class="antiGrid-row__header" />{/if}
    <!-- svelte-ignore a11y-click-events-have-key-events -->
    <!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
    <div
      class:toggle-wrapper={compact}
      class:flex-row-center={!compact}
      class:flex-wrap={!compact}
      class:gap-2={!compact}
    >
      <Toggle
        checked={inCalendar}
        label={love.string.MeetingScheduleSection}
        size={compact ? 'small' : undefined}
        labelPosition={compact ? 'start' : undefined}
        fullWidth={compact}
        description={compact && !inCalendar ? love.string.ShowInCalendarHint : undefined}
        on:change={(event) => {
          inCalendar = event.detail
        }}
      />
      {#if !compact && !inCalendar}
        <span class="text-sm content-color"><Label label={love.string.ShowInCalendarHint} /></span>
      {/if}
    </div>
  </div>
  {#if !compact || inCalendar}
    <div class:antiGrid-row={!compact}>
      {#if !compact}<div class="antiGrid-row__header" />{/if}
      <div class="quick-slots">
        <Label label={love.string.QuickOneHourAt} />
        {#each slots as slot}
          <Button
            size="small"
            kind="secondary"
            on:click={() => {
              if (slot <= Date.now()) return
              inCalendar = true
              startDate = slot
              dueDate = scheduleEnd(slot)
              allDay = false
              slotVersion++
            }}
          >
            {formatDateValue(fromCurrentToTz(slot, timeZone).getTime(), DateRangeMode.TIME)}
          </Button>
        {/each}
      </div>
    </div>
    <div class:antiGrid-row={!compact} class:schedule-time={compact}>
      {#if !compact}<div class="antiGrid-row__header"><Label label={love.string.Meetings} /></div>{/if}
      <div class="time-editor">
        {#if inCalendar && startDate !== undefined && dueDate !== undefined && isScheduleComplete(true, startDate, dueDate)}
          {#key slotVersion}
            <EventScheduleFields
              bind:startDate
              bind:dueDate
              bind:allDay
              bind:timeZone
              bind:rules
              removable
              responsiveWrap
              focusIndex={2}
              on:ruleschange
            />
          {/key}
        {:else}
          <div class="flex-row-center flex-gap-2">
            <DateSelect
              value={inCalendar ? startDate : undefined}
              mode={DateRangeMode.DATETIME}
              {initialDateForDay}
              {timeZone}
              placeholder={ui.string.StartDate}
              on:change={(event) => {
                startDate = event.detail ?? undefined
                if (startDate !== undefined) inCalendar = true
                dueDate = scheduleEnd(startDate)
              }}
            />
          </div>
        {/if}
      </div>
    </div>
    <div class:antiGrid-row={!compact} class:schedule-reminder={compact}>
      {#if !compact}<div class="h-line" />{/if}
      <div class="flex flex-row flex-row-center gap-2" class:reminder-row={compact}>
        <div class:antiGrid-row__header={!compact}><Label label={love.string.RemindBeforeMinutes} /></div>
        <NumberInput
          bind:value={reminderMinutes}
          minValue={0}
          maxValue={1440}
          maxDigitsAfterPoint={0}
          maxWidth="4rem"
        />
        {#if !compact}<span class="text-sm content-color"><Label label={love.string.RemindBefore} /></span>{/if}
      </div>
    </div>
  {/if}
</section>

<style lang="scss">
  .meeting-form:not(.compact) .antiGrid-row {
    margin-bottom: 0;
    min-height: 2.25rem;
  }
  .meeting-form:not(.compact) .antiGrid-row__header {
    width: 12rem;
    flex-shrink: 0;
  }
  .meeting-form:not(.compact) .antiGrid-row > :not(.antiGrid-row__header) {
    max-width: 28rem;
  }
  .time-editor {
    min-width: 0;
  }
  .quick-slots {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--spacing-1);
  }
  .meeting-form {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .compact {
    gap: var(--spacing-2);
  }
  .toggle-wrapper,
  .schedule-time {
    min-width: 0;
  }
  .schedule-reminder {
    border-top: 1px solid var(--theme-divider-color);
    padding-top: var(--spacing-2);
  }
  .reminder-row {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  @container (max-width: 600px) {
    .meeting-form .antiGrid-row {
      flex-direction: column;
      align-items: stretch;
    }
    .meeting-form .antiGrid-row__header {
      width: auto;
    }
    .time-editor > .flex-row-center {
      flex-wrap: wrap;
    }
  }
</style>
