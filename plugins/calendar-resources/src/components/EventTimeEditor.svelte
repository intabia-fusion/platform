<!--
// Copyright © 2023 Hardcore Engineering Inc.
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
  import { areDatesEqual, getUserTimezone, TimeShiftPresenter } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'
  import { utcToZonedTime } from 'date-fns-tz'
  import { Label } from '@hcengineering/ui'
  import calendar from '../plugin'
  import DateEditor from './DateEditor.svelte'
  import { allDayEnd } from '../allDay'

  export let startDate: number
  export let dueDate: number
  export let allDay: boolean
  export let disabled: boolean = false
  export let timeZone: string = getUserTimezone()
  export let focusIndex = -1
  export let grow: boolean = false
  export let responsiveWrap: boolean = false
  export let splitTime: boolean = false
  export let fixed: string | undefined = undefined

  $: sameDate = areDatesEqual(utcToZonedTime(startDate, timeZone), utcToZonedTime(dueDate, timeZone))

  const dispatch = createEventDispatcher()

  function dateChange (ev: CustomEvent<number | Date>): void {
    // DateEditor dispatches `update` with the value it ended up on; the handler ignored it and
    // recomputed from the stale prop, so the form applied the date only on the next edit.
    const previousStart = startDate
    const previousEnd = dueDate
    const detail = ev.detail
    if (typeof detail === 'number') startDate = detail
    else if (detail instanceof Date) startDate = detail.getTime()
    startDate = allDay ? new Date(startDate).setHours(0, 0, 0, 0) : startDate
    dueDate = allDay ? allDayEnd(previousStart, previousEnd, startDate) : startDate + (previousEnd - previousStart)
    dispatch('change', { startDate, dueDate })
  }

  function dueChange (ev: CustomEvent<number | Date>): void {
    const previousEnd = dueDate
    const detail = ev.detail
    if (typeof detail === 'number') dueDate = detail
    else if (detail instanceof Date) dueDate = detail.getTime()
    const newDiff = dueDate - startDate
    if (newDiff > 0) {
      dueDate = allDay ? new Date(dueDate).setHours(23, 59, 59, 999) : dueDate
    } else {
      dueDate = allDay ? allDayEnd(startDate, startDate, startDate) : previousEnd
    }
    dispatch('dueChange', { dueDate })
  }
</script>

{#if splitTime}
  <div class="schedule-container">
    <div class="schedule-grid">
      <div class="schedule-label"><Label label={calendar.string.AllDay} /></div>
      <div class="schedule-value" data-id="schedule-all-day"><slot name="allDay" /></div>
      <div class="schedule-divider" />
      <div class="schedule-label"><Label label={calendar.string.Starts} /></div>
      <div class="schedule-value schedule-start" data-id="schedule-start">
        <DateEditor
          date={startDate}
          withoutTime={allDay}
          direction="horizontal"
          {timeZone}
          on:update={dateChange}
          {disabled}
          {focusIndex}
        />
      </div>
      <div class="schedule-label schedule-end-label"><Label label={calendar.string.Ends} /></div>
      <div class="schedule-value schedule-end" data-id="schedule-end">
        <DateEditor
          date={dueDate}
          withoutTime={allDay}
          direction="horizontal"
          {timeZone}
          on:update={dueChange}
          {disabled}
          focusIndex={focusIndex !== -1 ? focusIndex + 1 : focusIndex}
        />
        {#if !allDay}
          <div class="schedule-duration" data-id="schedule-duration">
            <TimeShiftPresenter value={dueDate - startDate} exact />
          </div>
        {/if}
      </div>
      <div class="schedule-divider" />
      <div class="schedule-label"><Label label={calendar.string.TimeZone} /></div>
      <div class="schedule-value" data-id="schedule-time-zone"><slot name="timeZone" /></div>
    </div>
  </div>
{:else}
  <div class="flex-row-center flex-gap-2 flex-no-shrink" class:flex-grow={grow} class:responsive-wrap={responsiveWrap}>
    <DateEditor
      date={startDate}
      direction={sameDate ? 'horizontal' : 'vertical'}
      withoutTime={allDay}
      {timeZone}
      on:update={dateChange}
      {disabled}
      {focusIndex}
      fixed={fixed === undefined ? undefined : fixed + '-startDate'}
    />
    <div class="flex-no-shrink content-darker-color">—</div>
    <DateEditor
      date={dueDate}
      direction={sameDate ? 'horizontal' : 'vertical'}
      withoutTime={allDay}
      showDate={!sameDate}
      difference={startDate}
      {disabled}
      {timeZone}
      focusIndex={focusIndex !== -1 ? focusIndex + 1 : focusIndex}
      fixed={fixed === undefined ? undefined : fixed + '-dueDate'}
      on:update={dueChange}
    />
  </div>
{/if}

<style lang="scss">
  .schedule-container {
    container-type: inline-size;
  }
  .schedule-grid {
    display: grid;
    grid-template-columns: 9rem minmax(0, 1fr);
    column-gap: 1rem;
    row-gap: 8px;
    align-items: center;
  }
  .schedule-label {
    text-align: right;
  }
  .schedule-value {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    min-width: 0;
  }
  .schedule-divider {
    grid-column: 1 / -1;
    border-top: 1px dashed var(--theme-divider-color);
  }
  .schedule-end-label {
    align-self: start;
    padding-top: 6px;
  }
  .schedule-duration {
    border-left: 1px solid var(--theme-divider-color);
    margin-left: 8px;
    padding-left: 8px;
  }
  @container (max-width: 440px) {
    .schedule-grid {
      grid-template-columns: 5.5rem minmax(0, 1fr);
      column-gap: 0.5rem;
    }
    .schedule-duration {
      border-left: 0;
      margin-left: 0;
      padding-left: 0;
    }
  }
  @container (max-width: 600px) {
    .responsive-wrap {
      flex-wrap: wrap;
    }
  }
</style>
