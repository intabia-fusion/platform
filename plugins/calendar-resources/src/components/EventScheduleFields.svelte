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
  import { showPopup } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'
  import EventTimeEditor from './EventTimeEditor.svelte'
  import EventTimeExtraButton from './EventTimeExtraButton.svelte'
  import ReccurancePopup from './ReccurancePopup.svelte'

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

  const dispatch = createEventDispatcher<{ ruleschange: RecurringRule[] }>()
  const allDayDuration = 24 * 60 * 60 * 1000 - 1

  function changeAllDay (): void {
    if (allDay) {
      startDate = new Date(startDate).setHours(0, 0, 0, 0)
      if (dueDate - startDate < allDayDuration) dueDate = allDayDuration + startDate
      else dueDate = new Date(dueDate).setHours(23, 59, 59, 999)
    } else {
      dueDate = startDate + 60 * 60 * 1000
    }
  }

  function setRecurrence (): void {
    if (readOnly) return
    showPopup(ReccurancePopup, { rules, startDate, removable }, undefined, (result) => {
      if (!Array.isArray(result)) return
      rules = result
      dispatch('ruleschange', rules)
    })
  }
</script>

<EventTimeEditor bind:startDate bind:dueDate {allDay} {timeZone} disabled={readOnly} {focusIndex} {responsiveWrap} />
<EventTimeExtraButton
  bind:allDay
  bind:timeZone
  bind:rules
  {readOnly}
  {noRepeat}
  on:repeat={setRecurrence}
  on:allday={changeAllDay}
/>
