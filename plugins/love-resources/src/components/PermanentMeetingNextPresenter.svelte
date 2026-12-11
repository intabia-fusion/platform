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
<!--
  Next occurrence: the schedule lives on the series, the interval on the meeting.
-->
<script lang="ts">
  import calendar, { type Event, type ReccuringInstance } from '@hcengineering/calendar'
  import { DateRangeMode, type DocumentQuery } from '@hcengineering/core'
  import type { OccurrenceOverride, PermanentMeeting } from '@hcengineering/love'
  import { createQuery } from '@hcengineering/presentation'
  import { Label } from '@hcengineering/ui'
  import { formatDateValue, RelativeTime } from '@hcengineering/ui/kit'
  import { onDestroy } from 'svelte'

  import love from '../plugin'
  import { meetingHeaderOccurrence, seriesNextOccurrence } from '../period'

  export let value: PermanentMeeting
  export let header = false
  export let scheduleFallback = false

  let now = Date.now()
  const timer = header
    ? setInterval(() => {
        now = Date.now()
      }, 60_000)
    : undefined
  onDestroy(() => {
    if (timer !== undefined) clearInterval(timer)
  })

  // No occurrences: a copy of the series answers with its own date.
  let series: Event[] = []

  const query = createQuery()
  $: seriesQuery =
    value.event !== undefined
      ? { _id: value.event }
      : ({
          [`${love.mixin.MeetingEventLink}.permanentMeeting`]: value._id,
          recurringEventId: { $exists: false }
        } satisfies DocumentQuery<Event> & Pick<DocumentQuery<ReccuringInstance>, 'recurringEventId'>)
  $: if (
    query.query(value.event === undefined ? love.mixin.MeetingEventLink : calendar.class.Event, seriesQuery, (res) => {
      series = res
    })
  ) {
    series = []
  }

  // The calendar's exceptions to the series: a cancelled or moved occurrence lives only here.
  let overrides: OccurrenceOverride[] = []
  let overridesFor: string | undefined
  const overrideQuery = createQuery()
  $: selectedSeries = value.event !== undefined ? series.find((event) => event._id === value.event) : series[0]
  $: seriesEventId = selectedSeries?.eventId
  $: if (seriesEventId !== overridesFor) {
    overridesFor = seriesEventId
    overrides = []
    const id = seriesEventId
    if (id !== undefined) {
      void overrideQuery.query(calendar.class.ReccuringInstance, { recurringEventId: id }, (res) => {
        if (seriesEventId === id) overrides = res
      })
    } else overrideQuery.unsubscribe()
  }

  // The calendar expansion accounts for changes and cancellations of individual occurrences.
  $: next =
    selectedSeries === undefined
      ? undefined
      : header
        ? meetingHeaderOccurrence(selectedSeries, now, overrides)
        : seriesNextOccurrence(selectedSeries, Date.now(), overrides)
  $: label = next === undefined ? '' : formatDateValue(next, DateRangeMode.DATETIME)
  $: countdown =
    header && next !== undefined && next > now && new Date(next).toDateString() === new Date(now).toDateString()
</script>

<span class="text-sm content-dark-color">
  {#if label === '' && scheduleFallback}
    <Label label={love.string.MeetingScheduleSection} />
  {:else}
    {label}
  {/if}
  {#if countdown}
    <RelativeTime
      value={next}
      format="countdown"
      on:timeout={() => {
        now = Date.now()
      }}
    />
  {/if}
</span>
