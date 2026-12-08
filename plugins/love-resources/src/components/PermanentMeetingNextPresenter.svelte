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
  import love, { type OccurrenceOverride, type PermanentMeeting } from '@hcengineering/love'
  import { createQuery } from '@hcengineering/presentation'
  import { formatDateValue } from '@hcengineering/ui/kit'

  import { nextOccurrence, seriesNextOccurrence } from '../period'

  export let value: PermanentMeeting

  // No occurrences: a copy of the series answers with its own date.
  let series: Event[] = []

  const query = createQuery()
  $: seriesQuery = {
    [`${love.mixin.MeetingEventLink}.permanentMeeting`]: value._id,
    recurringEventId: { $exists: false }
  } satisfies DocumentQuery<Event> & Pick<DocumentQuery<ReccuringInstance>, 'recurringEventId'>
  $: void query.query(calendar.class.Event, seriesQuery, (res) => {
    series = res
  })

  // The calendar's exceptions to the series: a cancelled or moved occurrence lives only here.
  let overrides: OccurrenceOverride[] = []
  let overridesFor: string | undefined
  const overrideQuery = createQuery()
  $: seriesEventId = series[0]?.eventId
  $: if (seriesEventId !== overridesFor) {
    overridesFor = seriesEventId
    overrides = []
    const id = seriesEventId
    if (id !== undefined) {
      void overrideQuery.query(calendar.class.ReccuringInstance, { recurringEventId: id }, (res) => {
        if (seriesEventId === id) overrides = res
      })
    }
  }

  // The series answers through the calendar's own expansion; a meeting that exists only as a link
  // keeps its schedule on the document itself.
  $: next =
    series.length > 0
      ? seriesNextOccurrence(series[0], Date.now(), overrides)
      : value.startDate === undefined || value.repeatEvery === undefined || value.repeatEvery <= 0
        ? undefined
        : nextOccurrence(value.startDate, value.repeatEvery, Date.now())
  $: label = next === undefined ? '' : formatDateValue(next, DateRangeMode.DATETIME)
</script>

<span class="text-sm content-dark-color">{label}</span>
