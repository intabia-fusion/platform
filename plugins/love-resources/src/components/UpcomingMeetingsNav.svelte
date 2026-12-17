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
  import calendar, { type Event, type ReccuringInstance } from '@hcengineering/calendar'
  import { DateRangeMode, getCurrentAccount } from '@hcengineering/core'
  import love, { type PermanentMeeting } from '@hcengineering/love'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import ui, { getCurrentResolvedLocation, location, navigate, NavItem, panelstore } from '@hcengineering/ui'
  import { formatDateValue } from '@hcengineering/ui/kit'
  import { officeDocumentLocation } from '../officeView'
  import { onDestroy } from 'svelte'
  import { currentOrNextOccurrence } from '../period'

  export let selected: boolean = false

  const client = getClient()
  const me = getCurrentAccount().uuid
  let meetings: PermanentMeeting[] = []
  let series: Event[] = []
  let referencedSeries: Event[] = []
  let referencedLoaded = false
  let overrides: ReccuringInstance[] = []
  let seriesLoaded = false
  let overridesLoaded = false
  let now = Date.now()
  const timer = setInterval(() => {
    now = Date.now()
  }, 60_000)
  onDestroy(() => {
    clearInterval(timer)
  })

  const meetingQuery = createQuery()
  meetingQuery.query(love.class.PermanentMeeting, { members: { $in: [me] }, archived: false }, (result) => {
    meetings = result
  })
  const seriesQuery = createQuery()
  const referencedQuery = createQuery()
  $: {
    const refs = meetings.flatMap((meeting) => (meeting.event === undefined ? [] : [meeting.event]))
    if (
      referencedQuery.query(calendar.class.Event, { _id: { $in: refs } }, (result) => {
        referencedSeries = result
        referencedLoaded = true
      })
    ) {
      referencedLoaded = false
    }
  }
  $: {
    const meetingIds = meetings.map((meeting) => meeting._id)
    if (
      seriesQuery.query(
        love.mixin.MeetingEventLink,
        {
          recurringEventId: { $exists: false },
          [`${love.mixin.MeetingEventLink}.permanentMeeting`]: { $in: meetingIds }
        },
        (result) => {
          series = result
          seriesLoaded = true
        }
      )
    ) {
      seriesLoaded = false
    }
  }
  const overrideQuery = createQuery()
  $: allSeries = [...series, ...referencedSeries]
  $: eventIds = allSeries.map((event) => event.eventId)
  $: {
    if (
      overrideQuery.query(calendar.class.ReccuringInstance, { recurringEventId: { $in: eventIds } }, (result) => {
        overrides = result
        overridesLoaded = true
      })
    ) {
      overridesLoaded = false
    }
  }
  $: eventsByRef = new Map(allSeries.map((event) => [event._id, event]))
  $: eventsByMeeting = new Map(
    series.flatMap((event) => {
      const meeting = client.getHierarchy().asIf(event, love.mixin.MeetingEventLink)?.permanentMeeting
      return meeting === undefined ? [] : [[meeting, event] as const]
    })
  )
  $: overridesByEvent = (() => {
    const result = new Map<string, ReccuringInstance[]>()
    for (const override of overrides) {
      const items = result.get(override.recurringEventId) ?? []
      items.push(override)
      result.set(override.recurringEventId, items)
    }
    return result
  })()
  $: entries =
    seriesLoaded && referencedLoaded
      ? meetings
          .flatMap<{ meeting: PermanentMeeting, next: number | undefined }>((meeting) => {
            const event =
              (meeting.event === undefined ? undefined : eventsByRef.get(meeting.event)) ??
              eventsByMeeting.get(meeting._id)
            if (event === undefined) return meeting.event === undefined ? [{ meeting, next: undefined }] : []
            if (!overridesLoaded) return []
            const next = currentOrNextOccurrence(event, now, overridesByEvent.get(event.eventId))
            return next === undefined ? [] : [{ meeting, next }]
          })
          .sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity))
      : []
  $: selectedId =
    $location.path[3] === 'meetings' && $location.path[4] !== undefined
      ? $location.path[4]
      : $panelstore.panel?._class === love.class.PermanentMeeting
        ? $panelstore.panel._id
        : undefined
  $: selectedMeeting = entries.some((entry) => entry.meeting._id === selectedId)
</script>

<NavItem
  _id="meetings"
  label={love.string.Meetings}
  selected={selected && !selectedMeeting}
  isFold={entries.length > 0}
  on:click
>
  <svelte:fragment slot="dropbox">
    {#each entries as entry (entry.meeting._id)}
      <NavItem
        _id={entry.meeting._id}
        icon={entry.next === undefined ? ui.icon.EyeSlash : love.icon.MeetingMinutes}
        type="type-object"
        title={entry.meeting.name}
        subTitle={entry.next === undefined ? undefined : formatDateValue(entry.next, DateRangeMode.DATETIME)}
        selected={selectedMeeting && selectedId === entry.meeting._id}
        on:click={() => {
          navigate(officeDocumentLocation(getCurrentResolvedLocation(), 'meetings', entry.meeting._id))
        }}
      />
    {/each}
  </svelte:fragment>
</NavItem>
