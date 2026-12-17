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
  import type { RecurringRule } from '@hcengineering/calendar'
  import { Label, showPopup } from '@hcengineering/ui'
  import { Toggle } from '@hcengineering/ui/kit'
  import calendar from '../plugin'
  import { createEventDispatcher } from 'svelte'
  import { deepEqual } from 'fast-equals'
  import EventTimeEditor from './EventTimeEditor.svelte'
  import EventTimeExtraButton from './EventTimeExtraButton.svelte'
  import ReccurancePopup from './ReccurancePopup.svelte'
  import TimeZoneSelector from './TimeZoneSelector.svelte'
  import RecurrenceSummary from './RecurrenceSummary.svelte'
  import { allDayEnd } from '../allDay'

  export let startDate: number
  export let dueDate: number
  export let allDay: boolean
  export let timeZone: string
  export let rules: RecurringRule[] = []
  export let readOnly = false
  export let noRepeat = false
  export let removable = false
  export let focusIndex = -1
  export let responsiveWrap = false
  export let inlineRecurrence = false
  export let recurrenceInvalid = false
  let repeatEnabled = rules.length > 0
  let timedStart: number | undefined
  let timedEnd: number | undefined

  const dispatch = createEventDispatcher<{ ruleschange: RecurringRule[] }>()

  function changeAllDay (): void {
    if (allDay) {
      startDate = new Date(startDate).setHours(0, 0, 0, 0)
      dueDate = allDayEnd(startDate, dueDate, startDate)
    } else {
      dueDate = startDate + 60 * 60 * 1000
    }
  }

  function dateWithTime (date: number, time: number): number {
    const source = new Date(time)
    return new Date(date).setHours(
      source.getHours(),
      source.getMinutes(),
      source.getSeconds(),
      source.getMilliseconds()
    )
  }

  function changeInlineAllDay (value: boolean): void {
    allDay = value
    if (allDay) {
      timedStart = startDate
      timedEnd = dueDate
      changeAllDay()
      return
    }
    if (timedStart === undefined || timedEnd === undefined) {
      changeAllDay()
      return
    }
    startDate = dateWithTime(startDate, timedStart)
    dueDate = dateWithTime(dueDate, timedEnd)
    if (dueDate <= startDate) dueDate = startDate + (timedEnd - timedStart)
  }

  function setRecurrence (): void {
    if (readOnly) return
    showPopup(ReccurancePopup, { rules, startDate, timeZone, removable }, undefined, (result) => {
      if (!Array.isArray(result)) return
      rules = result
      dispatch('ruleschange', rules)
    })
  }
</script>

<EventTimeEditor
  bind:startDate
  bind:dueDate
  {allDay}
  {timeZone}
  disabled={readOnly}
  {focusIndex}
  {responsiveWrap}
  splitTime={inlineRecurrence}
>
  <svelte:fragment slot="allDay">
    {#if inlineRecurrence}
      <Toggle
        tooltip={{ label: calendar.string.AllDay }}
        checked={allDay}
        disabled={readOnly}
        on:change={(event) => {
          changeInlineAllDay(event.detail)
        }}
      />
    {/if}
  </svelte:fragment>
  <svelte:fragment slot="timeZone">
    {#if inlineRecurrence}
      <TimeZoneSelector bind:timeZone disabled={readOnly} valueOnly />
    {/if}
  </svelte:fragment>
</EventTimeEditor>
{#if !inlineRecurrence}
  <EventTimeExtraButton
    bind:allDay
    bind:timeZone
    bind:rules
    {readOnly}
    {noRepeat}
    on:repeat={setRecurrence}
    on:allday={changeAllDay}
  />
{/if}
{#if inlineRecurrence && !noRepeat}
  <div class="repeat-container">
    <div class="inline-repeat" data-id="schedule-repeat">
      <div class="repeat-label"><Label label={calendar.string.Repeat} /></div>
      <div class="repeat-control">
        <Toggle
          tooltip={{ label: calendar.string.Repeat }}
          checked={repeatEnabled}
          disabled={readOnly}
          on:change={(event) => {
            repeatEnabled = event.detail
            recurrenceInvalid = repeatEnabled
            if (!repeatEnabled) {
              rules = []
              dispatch('ruleschange', rules)
            }
          }}
        />
        {#if repeatEnabled && !recurrenceInvalid && rules.length > 0}
          <RecurrenceSummary {rules} {startDate} />
        {/if}
      </div>
      {#if repeatEnabled}
        <div class="repeat-settings">
          <ReccurancePopup
            {rules}
            {startDate}
            {timeZone}
            inline
            on:change={(event) => {
              recurrenceInvalid = event.detail.invalid
              if (!recurrenceInvalid && !deepEqual(rules, event.detail.rules)) {
                rules = event.detail.rules
                dispatch('ruleschange', rules)
              }
            }}
          />
        </div>
      {/if}
    </div>
  </div>
{/if}

<style lang="scss">
  .repeat-container {
    container-type: inline-size;
  }
  .inline-repeat {
    display: grid;
    grid-template-columns: 9rem minmax(0, 1fr);
    column-gap: 1rem;
    row-gap: 12px;
    align-items: center;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px dashed var(--theme-divider-color);
  }
  .repeat-control {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .repeat-label {
    align-self: start;
    padding-top: 2px;
    text-align: right;
  }
  .repeat-settings {
    grid-column: 1 / -1;
  }
  @container (max-width: 440px) {
    .inline-repeat {
      grid-template-columns: 5.5rem minmax(0, 1fr);
      column-gap: 0.5rem;
    }
  }
  @media (max-height: 720px) {
    .inline-repeat {
      row-gap: 10px;
      margin-top: 10px;
      padding-top: 10px;
    }
  }
</style>
