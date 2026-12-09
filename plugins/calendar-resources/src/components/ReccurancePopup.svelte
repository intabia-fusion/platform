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
  import ui, { Button, CheckBox, DropdownLabelsIntl, Label, NumberInput, RadioButton } from '@hcengineering/ui'
  import { Button as KitButton } from '@hcengineering/ui/kit'
  import { createEventDispatcher } from 'svelte'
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
  // Offered only where nothing is saved yet: removing the rule of an existing series needs the
  // event itself to change class, and that is not what this popup does.
  export let removable: boolean = false

  type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  let periodType: Freq = (rules[0]?.freq as Freq) ?? 'WEEKLY'
  let interval: number = rules[0]?.interval ?? 1
  let until: number = rules[0]?.endDate ?? Math.max(startDate, Date.now())

  let isByMonthDay = rules[0]?.bySetPos === undefined
  let byMonthDay = [...(rules[0]?.byMonthDay ?? [new Date(startDate).getDate()])]
  let isYearBySetPos = rules[0]?.bySetPos !== undefined
  let byMonth = [...(rules[0]?.byMonth ?? [new Date(startDate).getMonth()])]
  let selectedWeekdays = [
    ...(rules[0]?.freq === 'WEEKLY'
      ? (rules[0]?.byDay ?? [getWeekday(new Date(startDate))])
      : [getWeekday(new Date(startDate))])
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
  const weekdays = [
    { id: 'MO', label: calendar.string.MondayShort },
    { id: 'TU', label: calendar.string.TuesdayShort },
    { id: 'WE', label: calendar.string.WednesdayShort },
    { id: 'TH', label: calendar.string.ThursdayShort },
    { id: 'FR', label: calendar.string.FridayShort },
    { id: 'SA', label: calendar.string.SaturdayShort },
    { id: 'SU', label: calendar.string.SundayShort }
  ]

  function weekdayClick (day: string): void {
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
    const res: RecurringRule = { ...(rules[0] ?? { freq: settings.periodType }) }
    if (settings.periodType !== (rules[0]?.freq ?? 'WEEKLY')) res.freq = settings.periodType
    if (settings.interval !== (rules[0]?.interval ?? 1)) res.interval = settings.interval
    if (settings.selected !== initialSelected) {
      delete res.endDate
      delete res.count
      if (settings.selected === 'on') res.endDate = settings.until
      if (settings.selected === 'after') res.count = settings.count
    } else if (settings.selected === 'on' && settings.until !== rules[0]?.endDate) {
      res.endDate = settings.until
    } else if (settings.selected === 'after' && settings.count !== rules[0]?.count) {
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
    if (settings.periodType !== (rules[0]?.freq ?? 'WEEKLY') || JSON.stringify(selectors) !== initialSelectors) {
      updateRecurrenceSelectors(res, selectors)
    }
    return res
  }

  // A rule that cannot produce an occurrence is worse than no rule: the series would look scheduled
  // while nothing ever opens. An end date before the first occurrence is the same story.
  function isInvalid (rule: RecurringRule): boolean {
    // The end date is picked by day while the series starts at a time, so a rule ending on the very
    // day of its first occurrence is still valid there.
    return rule.endDate !== undefined && new Date(rule.endDate).setHours(23, 59, 59, 999) < startDate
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
    isInvalid(preview) ||
    (periodType === 'WEEKLY' && selectedWeekdays.length === 0) ||
    (periodType === 'MONTHLY' && isByMonthDay && byMonthDay.length === 0) ||
    (periodType === 'YEARLY' && byMonth.length === 0)

  function save (): void {
    if (invalid) return
    rules = [preview, ...rules.slice(1)]
    dispatch('close', rules)
  }
</script>

<div class="repeatPopup-container">
  <div class="header">
    <Label label={calendar.string.Repeat} />
  </div>
  <div class="content flex-col flex-gap-2">
    <div class="flex-row-center gap-1-5">
      <span class="min-w-12"><Label label={calendar.string.Every} /></span>
      <NumberInput bind:value={interval} maxWidth="4rem" maxDigitsAfterPoint={0} minValue={1} />
      <DropdownLabelsIntl bind:selected={periodType} items={ddItems} size="medium" params={{ count: interval }} />
    </div>
    {#if periodType === 'WEEKLY'}
      <div class="flex-row-center mt-3">
        <span class="min-w-12"><Label label={calendar.string.On} /></span>
        <div class="flex-row-center flex-wrap gap-1-5 ml-1-5">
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
      </div>
    {:else if periodType === 'MONTHLY'}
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
    {:else if periodType === 'YEARLY'}
      <MonthSelector bind:selected={byMonth} />
      <div class="flex-row-center flex-gap-1">
        <CheckBox bind:checked={isYearBySetPos} />
        <Label label={calendar.string.OnThe} />
      </div>
      <SetPosSelector bind:setPos disabled={!isYearBySetPos} />
    {/if}
    <div class="flex-row-center min-h-8">
      <Label label={calendar.string.Ends} />
    </div>
    <div class="flex-col flex-gap-2">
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
        <DateEditor bind:date={until} withoutTime kind="secondary" disabled={selected !== 'on'} />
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
        <NumberInput
          bind:value={count}
          maxWidth="3rem"
          maxDigitsAfterPoint={0}
          minValue={1}
          disabled={selected !== 'after'}
        />
        <Label label={calendar.string.Times} params={{ count }} />
      </div>
    </div>
  </div>
  <div class="preview flex-row-center">
    <RecurrenceSummary rules={[preview]} {startDate} />
  </div>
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
    }
  }
</style>
