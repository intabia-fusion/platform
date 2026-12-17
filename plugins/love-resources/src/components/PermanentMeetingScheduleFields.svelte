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
  import { Button, DateSelect, formatDateValue, Radio, Toggle } from '@hcengineering/ui/kit'
  import { createEventDispatcher } from 'svelte'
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
  export let recurrenceInvalid = false
  let reminderDraft = reminderMinutes
  $: if (reminderDraft != null) reminderMinutes = reminderDraft
  $: reminderEnabled = (reminderMinutes ?? 0) > 0
  let slotVersion = 0
  let scheduleTab: 'none' | 'quick' | 'manual' = inCalendar ? 'manual' : 'none'
  let selectedSlot: number | 'now' | undefined
  let quickStart: number | undefined
  let quickEnd: number | undefined
  const dispatch = createEventDispatcher<{ ruleschange: RecurringRule[] }>()

  $: if (selectedSlot !== undefined && (startDate !== quickStart || dueDate !== quickEnd || allDay)) {
    selectedSlot = undefined
  }
  $: if (typeof selectedSlot === 'number' && selectedSlot <= $ticker1) selectedSlot = undefined

  $: slots = compact
    ? []
    : upcomingMeetingSlots(fromCurrentToTz($ticker1, timeZone).getTime(), 6).map((slot) =>
        fromTzToCurrent(slot, timeZone).getTime()
      )

  function initialDateForDay (day: number): number {
    const selected = fromCurrentToTz(day, timeZone).getTime()
    const now = fromCurrentToTz(Date.now(), timeZone).getTime()
    return fromTzToCurrent(defaultMeetingStart(selected, now), timeZone).getTime()
  }

  function enableSchedule (): void {
    if (!isScheduleComplete(true, startDate, dueDate)) {
      startDate = initialDateForDay(Date.now())
      dueDate = scheduleEnd(startDate)
      allDay = false
    }
    inCalendar = true
  }

  function selectSlot (slot: number | 'now'): void {
    const date = slot === 'now' ? Date.now() : slot
    if (slot !== 'now' && date <= Date.now()) return
    inCalendar = true
    startDate = date
    dueDate = scheduleEnd(date)
    allDay = false
    rules = []
    dispatch('ruleschange', rules)
    quickStart = startDate
    quickEnd = dueDate
    selectedSlot = slot
    slotVersion++
  }
</script>

<section
  class="meeting-form"
  class:antiGrid={!compact}
  class:compact
  data-id={compact ? 'meeting-schedule-popup-fields' : undefined}
>
  {#if compact}
    <div class="schedule-toggle">
      <div class="toggle-wrapper">
        <Toggle
          checked={inCalendar}
          label={love.string.MeetingScheduleSection}
          on:change={(event) => {
            if (event.detail) enableSchedule()
            else {
              inCalendar = false
              recurrenceInvalid = false
            }
          }}
        />
      </div>
    </div>
  {/if}
  {#if !compact || inCalendar}
    {#if !compact}
      <fieldset class="schedule-modes">
        <legend class="visually-hidden"><Label label={love.string.MeetingScheduleSection} /></legend>
        <Radio
          name="meeting-schedule-mode"
          value="none"
          bind:group={scheduleTab}
          label={love.string.NoSchedule}
          on:change={() => {
            inCalendar = false
            recurrenceInvalid = false
          }}
        />
        <Radio
          name="meeting-schedule-mode"
          value="quick"
          bind:group={scheduleTab}
          label={love.string.QuickMeeting}
          on:change={() => {
            recurrenceInvalid = false
            if (!inCalendar || selectedSlot === undefined) {
              selectSlot('now')
            } else if (rules.length > 0) {
              rules = []
              dispatch('ruleschange', rules)
            }
          }}
        />
        <Radio
          name="meeting-schedule-mode"
          value="manual"
          bind:group={scheduleTab}
          label={love.string.ManualSchedule}
          on:change={() => {
            enableSchedule()
          }}
        />
      </fieldset>
    {/if}
    {#if !compact && scheduleTab !== 'none'}
      <div class="schedule-divider" aria-hidden="true" />
    {/if}
    {#if !compact && scheduleTab === 'quick'}
      <div>
        <div class="quick-slots">
          <Button
            size="small"
            kind="secondary"
            selected={selectedSlot === 'now'}
            label={love.string.MeetingNow}
            on:click={() => {
              selectSlot('now')
            }}
          />
          {#each slots as slot}
            <Button
              size="small"
              kind="secondary"
              selected={selectedSlot === slot}
              on:click={() => {
                selectSlot(slot)
              }}
            >
              {formatDateValue(fromCurrentToTz(slot, timeZone).getTime(), DateRangeMode.TIME)}
            </Button>
          {/each}
        </div>
      </div>
    {/if}
    {#if compact || scheduleTab === 'manual'}
      <div class:schedule-time={compact}>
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
                inlineRecurrence
                bind:recurrenceInvalid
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
                  if (startDate === undefined) recurrenceInvalid = false
                  if (startDate !== undefined && allDay) startDate = new Date(startDate).setHours(0, 0, 0, 0)
                  if (startDate !== undefined) inCalendar = true
                  dueDate = scheduleEnd(startDate, undefined, allDay)
                }}
              />
            </div>
          {/if}
        </div>
      </div>
    {/if}
    {#if inCalendar && (compact || scheduleTab !== 'none')}
      <div class="schedule-reminder">
        <div
          class="flex flex-row flex-row-center flex-wrap"
          class:gap-2={!compact && scheduleTab !== 'manual'}
          class:reminder-manual={compact || scheduleTab === 'manual'}
        >
          {#if compact || scheduleTab === 'manual'}
            <span id="meeting-reminder-label" class="reminder-label"><Label label={love.string.RemindBefore} /></span>
            <Toggle
              checked={reminderEnabled}
              aria-labelledby="meeting-reminder-label"
              on:change={(event) => {
                reminderDraft = event.detail ? 15 : 0
              }}
            />
          {:else}
            <div>
              <Toggle
                checked={reminderEnabled}
                label={love.string.RemindBefore}
                on:change={(event) => {
                  reminderDraft = event.detail ? 15 : 0
                }}
              />
            </div>
          {/if}
          <NumberInput
            bind:value={reminderDraft}
            compactWidth="72px"
            minValue={0}
            maxValue={1440}
            maxDigitsAfterPoint={0}
            maxWidth="4rem"
            disabled={!reminderEnabled}
          />
          <span class="text-sm content-color"><Label label={ui.string.MinutesShort} params={{ value: '' }} /></span>
        </div>
      </div>
    {/if}
  {/if}
</section>

<style lang="scss">
  .time-editor {
    min-width: 0;
  }
  .schedule-modes {
    min-width: 0;
    padding: 0;
    margin: 0;
    border: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-2);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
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
    gap: 10px;
  }
  .compact {
    gap: var(--spacing-2);
  }
  .toggle-wrapper,
  .schedule-time {
    min-width: 0;
  }
  .schedule-divider {
    border-top: 1px dashed var(--theme-divider-color);
  }
  .schedule-reminder {
    border-top: 1px solid var(--theme-divider-color);
    padding-top: var(--spacing-2);
  }
  .meeting-form:not(.compact) .schedule-reminder {
    padding-top: 10px;
  }
  .reminder-manual {
    flex-wrap: nowrap;
    column-gap: 1rem;
  }
  .reminder-label {
    flex: 0 0 9rem;
    text-align: right;
  }
  @container (max-width: 440px) {
    .reminder-manual {
      column-gap: 0.5rem;
    }
    .reminder-label {
      flex-basis: 5.5rem;
    }
  }
  @container (max-width: 600px) {
    .time-editor > .flex-row-center {
      flex-wrap: wrap;
    }
  }
</style>
