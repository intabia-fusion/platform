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
  import calendar, { type Event } from '@hcengineering/calendar'
  import { type DocumentQuery, getCurrentAccount, type Ref, type WithLookup } from '@hcengineering/core'
  import love, { type PermanentMeeting } from '@hcengineering/love'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import view, { type Viewlet, type ViewletDescriptor, type ViewOptions } from '@hcengineering/view'
  import { getDefaults } from '@hcengineering/view-resources'
  import { SpecialView } from '@hcengineering/workbench-resources'
  import lovePlugin from '../plugin'
  import CreatePermanentMeetingPopup from './CreatePermanentMeetingPopup.svelte'
  import MeetingViewSelector from './MeetingViewSelector.svelte'
  import { normalizeMeetingColumns } from '../officeView'

  const calendarViewlet = 'calendar:viewlet:Calendar' as Ref<ViewletDescriptor>
  const me = getCurrentAccount().uuid
  const tableViewlet = getClient().getModel().findObject(love.viewlet.TablePermanentMeetings)
  const calendarDefaults = getDefaults(tableViewlet?.viewOptions)
  let viewOptions: ViewOptions | undefined
  $: showArchived = viewOptions?.hideArchived === false
  let archivedEvents: Event[] = []
  let archivedEventsLoaded = false
  const archivedMeetingsQuery = createQuery()
  const archivedEventsQuery = createQuery()
  let selected = love.viewlet.TablePermanentMeetings
  $: if (selected === love.viewlet.CalendarScheduledMeetings) {
    archivedMeetingsQuery.query(
      love.class.PermanentMeeting,
      { archived: true },
      (meetings) => {
        const ids = meetings.map((meeting) => meeting._id)
        if (ids.length === 0) {
          archivedEventsQuery.unsubscribe()
          archivedEvents = []
          archivedEventsLoaded = true
          return
        }
        archivedEventsQuery.query(
          calendar.class.Event,
          {
            [`${love.mixin.MeetingEventLink}.permanentMeeting`]: { $in: ids }
          },
          (events) => {
            archivedEvents = events
            archivedEventsLoaded = true
          },
          { showArchived: true, projection: { _id: 1 } }
        )
      },
      { showArchived: true, projection: { _id: 1 } }
    )
  } else {
    archivedMeetingsQuery.unsubscribe()
    archivedEventsQuery.unsubscribe()
    archivedEventsLoaded = false
  }

  $: myMeetings = {
    members: { $in: [me] },
    ...(showArchived ? {} : { archived: false })
  } satisfies DocumentQuery<PermanentMeeting>
  $: calendarQuery = {
    recurringEventId: { $exists: false },
    ...(showArchived ? {} : { _id: { $nin: archivedEvents.map((event) => event._id) } })
  }

  function selectView (viewlet: WithLookup<Viewlet>): void {
    selected = viewlet._id
  }
</script>

{#if selected === love.viewlet.CalendarScheduledMeetings && archivedEventsLoaded}
  <SpecialView
    _class={love.mixin.MeetingEventLink}
    baseQuery={calendarQuery}
    label={lovePlugin.string.Meetings}
    icon={love.icon.Cam}
    descriptors={[calendarViewlet]}
    defaultViewletDescriptor={calendarViewlet}
    defaultViewOptions={calendarDefaults}
    createComponent={CreatePermanentMeetingPopup}
    hideCustomizeView
    bind:viewOptions
    beforeTitle={MeetingViewSelector}
    beforeTitleProps={{ onSelect: selectView }}
  />
{:else if selected !== love.viewlet.CalendarScheduledMeetings}
  <SpecialView
    _class={love.class.PermanentMeeting}
    baseQuery={myMeetings}
    label={lovePlugin.string.Meetings}
    icon={love.icon.Cam}
    descriptors={[view.viewlet.Table]}
    defaultViewletDescriptor={view.viewlet.Table}
    bind:viewOptions
    beforeTitle={MeetingViewSelector}
    beforeTitleProps={{ onSelect: selectView }}
    normalizeConfig={normalizeMeetingColumns}
  />
{/if}
