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
  import { getWeekday, type RecurringRule } from '@hcengineering/calendar'
  import type { Timestamp } from '@hcengineering/core'
  import type { DropdownIntlItem } from '@hcengineering/ui'
  import ui, {
    Button,
    CheckBox,
    deviceOptionsStore as deviceInfo,
    DropdownLabelsIntl,
    Label,
    NumberInput,
    RadioButton
  } from '@hcengineering/ui'
  import { Button as KitButton } from '@hcengineering/ui/kit'
  import { createEventDispatcher, onMount } from 'svelte'
  import { utcToZonedTime } from 'date-fns-tz'
  import calendar from '../plugin'
  import type { SetPosRules } from '../types'
  import { updateRecurrenceSelectors } from '../recurrenceSelectors'
  import ByDateSelector from './ByDateSelector.svelte'
  import DateEditor from './DateEditor.svelte'
  import MonthSelector from './MonthSelector.svelte'
  import SetPosSelector from './SetPosSelector.svelte'
  import RecurrenceSummary from './RecurrenceSummary.svelte'

  export let rules: RecurringRule[]
  export let startDate: Timestamp
  export let timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone
  // Offered only where nothing is saved yet: removing the rule of an existing series needs the
  // event itself to change class, and that is not what this popup does.
  export let removable: boolean = false
  export let inline: boolean = false

  const initialRules = rules

  type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  let periodType: Freq = (rules[0]?.freq as Freq) ?? 'WEEKLY'
  let interval: number = rules[0]?.interval ?? 1
  let until: number = rules[0]?.endDate ?? Math.max(startDate, Date.now())

  let anchor = utcToZonedTime(startDate, timeZone)
  let anchorDate = startDate
  let anchorZone = timeZone
  let isByMonthDay = rules[0]?.bySetPos === undefined
  let byMonthDay = [...(rules[0]?.byMonthDay ?? [anchor.getDate()])]
  let isYearBySetPos = rules[0]?.bySetPos !== undefined
  let byMonth = [...(rules[0]?.byMonth ?? [anchor.getMonth()])]
  let selectedWeekdays = [
    ...(rules[0]?.freq === 'WEEKLY' ? (rules[0]?.byDay ?? [getWeekday(anchor)]) : [getWeekday(anchor)])
  ]
  const defaultDays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
  let setPos: SetPosRules = {
    bySetPos: [...(rules[0]?.bySetPos ?? [1])],
    byDay: [...(rules[0]?.bySetPos !== undefined ? (rules[0]?.byDay ?? defaultDays) : defaultDays)]
  }
  const initialSelectors = JSON.stringify({
    isByMonthDay,
    byMonthDay,
    isYearBySetPos,
    byMonth,
    selectedWeekdays,
    setPos
  })
  let weekdayExplicit = rules[0]?.byDay !== undefined
  let monthDayExplicit = rules[0]?.byMonthDay !== undefined
  let monthExplicit = rules[0]?.byMonth !== undefined

  $: if (startDate !== anchorDate || timeZone !== anchorZone) {
    const next = utcToZonedTime(startDate, timeZone)
    if (!weekdayExplicit && selectedWeekdays.length === 1 && selectedWeekdays[0] === getWeekday(anchor)) {
      selectedWeekdays = [getWeekday(next)]
    } else weekdayExplicit = true
    if (!monthDayExplicit && byMonthDay.length === 1 && byMonthDay[0] === anchor.getDate()) {
      byMonthDay = [next.getDate()]
    } else monthDayExplicit = true
    if (!monthExplicit && byMonth.length === 1 && byMonth[0] === anchor.getMonth()) {
      byMonth = [next.getMonth()]
    } else monthExplicit = true
    anchor = next
    anchorDate = startDate
    anchorZone = timeZone
  }
  const weekdaysMondayFirst = [
    { id: 'MO', label: calendar.string.MondayShort },
    { id: 'TU', label: calendar.string.TuesdayShort },
    { id: 'WE', label: calendar.string.WednesdayShort },
    { id: 'TH', label: calendar.string.ThursdayShort },
    { id: 'FR', label: calendar.string.FridayShort },
    { id: 'SA', label: calendar.string.SaturdayShort },
    { id: 'SU', label: calendar.string.SundayShort }
  ]
  $: weekdayOffset = ($deviceInfo.firstDayOfWeek + 6) % 7
  $: weekdays = [...weekdaysMondayFirst.slice(weekdayOffset), ...weekdaysMondayFirst.slice(0, weekdayOffset)]

  function weekdayClick (day: string): void {
    weekdayExplicit = true
    selectedWeekdays = selectedWeekdays.includes(day)
      ? selectedWeekdays.filter((it) => it !== day)
      : [...selectedWeekdays, day]
  }

  const dispatch = createEventDispatcher()

  let selected = rules[0]?.endDate !== undefined ? 'on' : rules[0]?.count !== undefined ? 'after' : 'never'
  const initialSelected = selected

  // A rule saved with a fixed number of occurrences keeps it until the end condition is changed.
  const savedCount = rules[0]?.count
  let count = savedCount ?? 1

  const ddItems = [
    {
      id: 'DAILY',
      label: calendar.string.Day
    },
    {
      id: 'WEEKLY',
      label: calendar.string.Week
    },
    {
      id: 'MONTHLY',
      label: calendar.string.Month
    },
    {
      id: 'YEARLY',
      label: calendar.string.Year
    }
  ] as DropdownIntlItem[]

  // Inputs are parameters so `$:` re-runs on them. Existing selectors stay on the rule.
  function buildRule (settings: {
    periodType: Freq
    interval: number
    selected: string
    until: number
    count: number
    isByMonthDay: boolean
    byMonthDay: number[]
    isYearBySetPos: boolean
    byMonth: number[]
    selectedWeekdays: string[]
    setPos: SetPosRules
  }): RecurringRule {
    const res: RecurringRule = { ...(initialRules[0] ?? { freq: settings.periodType }) }
    if (settings.periodType !== (initialRules[0]?.freq ?? 'WEEKLY')) res.freq = settings.periodType
    if (settings.interval !== (initialRules[0]?.interval ?? 1)) res.interval = settings.interval
    if (settings.selected !== initialSelected) {
      delete res.endDate
      delete res.count
      if (settings.selected === 'on') res.endDate = settings.until
      if (settings.selected === 'after') res.count = settings.count
    } else if (settings.selected === 'on' && settings.until !== initialRules[0]?.endDate) {
      res.endDate = settings.until
    } else if (settings.selected === 'after' && settings.count !== initialRules[0]?.count) {
      res.count = settings.count
    }
    const selectors = {
      isByMonthDay: settings.isByMonthDay,
      byMonthDay: settings.byMonthDay,
      isYearBySetPos: settings.isYearBySetPos,
      byMonth: settings.byMonth,
      selectedWeekdays: settings.selectedWeekdays,
      setPos: settings.setPos
    }
    if (settings.periodType !== (initialRules[0]?.freq ?? 'WEEKLY') || JSON.stringify(selectors) !== initialSelectors) {
      updateRecurrenceSelectors(res, selectors)
    }
    return res
  }

  // A rule that cannot produce an occurrence is worse than no rule: the series would look scheduled
  // while nothing ever opens. An end date before the first occurrence is the same story.
  function isInvalid (rule: RecurringRule, date: number): boolean {
    // The end date is picked by day while the series starts at a time, so a rule ending on the very
    // day of its first occurrence is still valid there.
    return rule.endDate !== undefined && new Date(rule.endDate).setHours(23, 59, 59, 999) < date
  }

  $: preview = buildRule({
    periodType,
    interval,
    selected,
    until,
    count,
    isByMonthDay,
    byMonthDay,
    isYearBySetPos,
    byMonth,
    selectedWeekdays,
    setPos
  })
  $: invalid =
    !Number.isInteger(interval) ||
    interval < 1 ||
    (selected === 'after' && (!Number.isInteger(count) || count < 1)) ||
    isInvalid(preview, startDate) ||
    (periodType === 'WEEKLY' && selectedWeekdays.length === 0) ||
    (periodType === 'MONTHLY' && isByMonthDay && byMonthDay.length === 0) ||
    (periodType === 'YEARLY' && byMonth.length === 0)

  let mounted = false
  onMount(() => {
    mounted = true
  })
  $: if (inline && mounted) dispatch('change', { rules: [preview, ...initialRules.slice(1)], invalid })

  function save (): void {
    if (invalid) return
    rules = [preview, ...rules.slice(1)]
    dispatch('close', rules)
  }
</script>

<div class="repeatPopup-container" class:inline>
  {#if !inline}
    <div class="header">
      <Label label={calendar.string.Repeat} />
    </div>
  {/if}
  <div class="content flex-col flex-gap-2">
    <div class="flex-row-center every-row" class:gap-1-5={!inline}>
      <span class="min-w-12 row-label"><Label label={calendar.string.Every} /></span>
      <div class="every-options">
        <NumberInput
          bind:value={interval}
          maxWidth="4rem"
          maxDigitsAfterPoint={0}
          minValue={1}
          compactWidth={inline ? '68px' : undefined}
        />
        <DropdownLabelsIntl bind:selected={periodType} items={ddItems} size="medium" params={{ count: interval }} />
      </div>
    </div>
    {#if periodType === 'WEEKLY'}
      <div class="flex-row-center mt-3 weekday-row">
        <span class="min-w-12 row-label"><Label label={calendar.string.On} /></span>
        {#if inline}
          <div class="weekday-grid">
            {#each weekdays as day}
              <button
                type="button"
                class:selected={selectedWeekdays.includes(day.id)}
                aria-pressed={selectedWeekdays.includes(day.id)}
                on:click={() => {
                  weekdayClick(day.id)
                }}
              >
                <Label label={day.label} />
              </button>
            {/each}
          </div>
        {:else}
          <div class="flex-row-center flex-wrap gap-1-5 ml-1-5 weekday-options">
            {#each weekdays as day}
              <KitButton
                shape="round"
                size="extra-small"
                kind="secondary"
                selected={selectedWeekdays.includes(day.id)}
                label={day.label}
                on:click={() => {
                  weekdayClick(day.id)
                }}
              />
            {/each}
          </div>
        {/if}
      </div>
    {:else if periodType === 'MONTHLY'}
      {#if inline}
        <div class="monthly-row" class:monthly-each={isByMonthDay}>
          <div class="monthly-labels">
            <RadioButton
              group={isByMonthDay}
              value={true}
              labelIntl={calendar.string.Each}
              action={() => {
                isByMonthDay = true
              }}
            />
            <RadioButton
              group={isByMonthDay}
              value={false}
              labelIntl={calendar.string.OnThe}
              action={() => {
                isByMonthDay = false
              }}
            />
          </div>
          {#if isByMonthDay}
            <div class="month-days"><ByDateSelector bind:selected={byMonthDay} disabled={false} /></div>
          {:else}
            <div class="monthly-selector"><SetPosSelector bind:setPos disabled={false} /></div>
          {/if}
        </div>
      {:else}
        <RadioButton
          group={isByMonthDay}
          value={true}
          labelIntl={calendar.string.Each}
          action={() => {
            isByMonthDay = true
          }}
        />
        <ByDateSelector bind:selected={byMonthDay} disabled={!isByMonthDay} />
        <RadioButton
          group={isByMonthDay}
          value={false}
          labelIntl={calendar.string.OnThe}
          action={() => {
            isByMonthDay = false
          }}
        />
        <SetPosSelector bind:setPos disabled={isByMonthDay} />
      {/if}
    {:else if periodType === 'YEARLY'}
      <MonthSelector bind:selected={byMonth} />
      <div class="flex-row-center flex-gap-1">
        <CheckBox bind:checked={isYearBySetPos} />
        <Label label={calendar.string.OnThe} />
      </div>
      <SetPosSelector bind:setPos disabled={!isYearBySetPos} />
    {/if}
    <div class="ends-row">
      <div class="flex-row-center min-h-8 row-label">
        <Label label={calendar.string.Ends} />
      </div>
      <div class="ends-options" class:flex-col={!inline} class:flex-gap-2={!inline}>
        <RadioButton
          labelIntl={calendar.string.Never}
          value="never"
          group={selected}
          action={() => {
            selected = 'never'
          }}
        />
        <div class="flex-row-center flex-gap-2">
          <RadioButton
            labelIntl={calendar.string.OnUntil}
            value="on"
            group={selected}
            action={() => {
              selected = 'on'
            }}
          />
          <div class:inactive-end={inline && selected !== 'on'}>
            <DateEditor bind:date={until} withoutTime kind="secondary" disabled={selected !== 'on'} />
          </div>
        </div>
        <div class="flex-row-center flex-gap-2">
          <RadioButton
            labelIntl={calendar.string.After}
            value="after"
            group={selected}
            action={() => {
              selected = 'after'
            }}
          />
          <div class="flex-row-center flex-gap-2" class:inactive-end={inline && selected !== 'after'}>
            <NumberInput
              bind:value={count}
              compactWidth={inline ? '68px' : undefined}
              maxWidth="3rem"
              maxDigitsAfterPoint={0}
              minValue={1}
              disabled={selected !== 'after'}
            />
            <Label label={calendar.string.Times} params={{ count }} />
          </div>
        </div>
      </div>
    </div>
  </div>
  {#if !inline}
    <div class="preview flex-row-center">
      <RecurrenceSummary rules={[preview]} {startDate} />
    </div>
  {/if}
  {#if !inline}
    <div class="pool flex-between">
      <div>
        {#if removable}
          <Button label={calendar.string.DoNotRepeat} kind="ghost" on:click={() => dispatch('close', [])} />
        {/if}
      </div>
      <div class="flex-row-reverse flex-gap-3">
        <Button label={ui.string.Save} on:click={save} kind="primary" disabled={invalid} />
        <Button label={ui.string.Cancel} on:click={() => dispatch('close')} />
      </div>
    </div>
  {/if}
</div>

<style lang="scss">
  .repeatPopup-container {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--theme-popup-color);
    box-shadow: var(--theme-popup-shadow);
    width: 25rem;
    max-width: calc(100vw - 2rem);
    border-radius: 1rem;

    &.inline {
      width: 100%;
      max-width: 100%;
      box-shadow: none;
      background: transparent;

      .content {
        padding: 0;
      }
    }

    .header {
      padding: 1.25rem;
      font-weight: 500;
      font-size: 1rem;
    }

    .content {
      padding: 0 1.25rem 1.25rem;
    }

    .preview {
      padding: 0 1.25rem 1.25rem;
    }

    .pool {
      padding: 1.25rem;
      border-top: 1px solid var(--theme-divider-color);
      flex-wrap: wrap;
      gap: var(--spacing-2);
    }
  }
  .every-options {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .repeatPopup-container.inline {
    .content {
      gap: 12px;
    }
    .every-row,
    .weekday-row,
    .ends-row {
      display: grid;
      grid-template-columns: 9rem minmax(0, 1fr);
      column-gap: 1rem;
      align-items: center;
      margin-top: 0;
    }
    .row-label {
      display: block;
      text-align: right;
      min-height: 0;
    }
    .every-options,
    .ends-options {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .monthly-row {
      display: grid;
      grid-template-columns: 9rem minmax(0, 1fr);
      column-gap: 1rem;
      grid-template-rows: 24px 24px;
      row-gap: 12px;
      align-items: center;
    }
    .monthly-labels {
      grid-row: 1 / 3;
      display: grid;
      grid-template-rows: subgrid;
      align-items: center;
      justify-self: end;
    }
    .monthly-selector {
      grid-column: 2;
      grid-row: 2;
      align-self: center;
    }
    .month-days {
      grid-column: 2;
      grid-row: 1 / 3;
      align-self: start;
      width: min(100%, 196px);
    }
    .monthly-each {
      min-height: 120px;
    }
    .weekday-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(24px, 28px));
      width: min(100%, 196px);
      button {
        min-width: 24px;
        aspect-ratio: 1;
        border: 1px solid var(--theme-divider-color);
        border-right: 0;
        background: transparent;
        color: inherit;
        cursor: pointer;
        &:last-child {
          border-right: 1px solid var(--theme-divider-color);
        }
        &:hover {
          background: var(--theme-toggle-bg-hover);
        }
        &:focus-visible {
          outline: 2px solid var(--theme-toggle-on-bg-color);
          outline-offset: -2px;
        }
        &.selected {
          background: var(--theme-toggle-on-bg-color);
          color: var(--theme-toggle-on-sw-color);
        }
      }
    }
  }
  @container (max-width: 440px) {
    .repeatPopup-container.inline {
      .every-row,
      .weekday-row,
      .ends-row,
      .monthly-row {
        grid-template-columns: 5.5rem minmax(0, 1fr);
        column-gap: 0.5rem;
      }
      .inactive-end {
        display: none;
      }
    }
  }

  @container (max-width: 270px) {
    .repeatPopup-container.inline .weekday-grid {
      grid-column: 1 / -1;
    }
  }
  @media (max-height: 720px) {
    .repeatPopup-container.inline .content {
      gap: 10px;
    }
    .repeatPopup-container.inline .monthly-row {
      row-gap: 10px;
    }
  }
</style>
