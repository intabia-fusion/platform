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
  Office navigator. A floor is where people sit - picking one is how you find someone to call.
  Meetings lists what is planned, past meetings what has already happened.
-->
<script lang="ts">
  import { AccountRole, getCurrentAccount, hasAccountRole } from '@hcengineering/core'
  import {
    deviceOptionsStore as deviceInfo,
    getCurrentLocation,
    HeaderButton,
    navigate,
    panelstore,
    Scroller,
    showPopup
  } from '@hcengineering/ui'
  import { SearchInput } from '@hcengineering/ui/kit'
  import { getClient } from '@hcengineering/presentation'
  import love, { loveId } from '@hcengineering/love'
  import { NavFooter, NavHeader, SavedView, TreeSeparator } from '@hcengineering/workbench-resources'
  import plugin from '../plugin'
  import { officeView } from '../stores'
  import EditFloorPopup from './EditFloorPopup.svelte'
  import FloorsNav from './FloorsNav.svelte'
  import PeopleNav from './PeopleNav.svelte'
  import UpcomingMeetingsNav from './UpcomingMeetingsNav.svelte'
  import CreatePermanentMeetingPopup from './CreatePermanentMeetingPopup.svelte'

  let search: string | undefined = ''
  let savedViewSelected = false
  $: normalizedSearch = (search ?? '').trim().toLowerCase()

  const canAddFloor =
    hasAccountRole(getCurrentAccount(), AccountRole.Owner) ||
    hasAccountRole(getCurrentAccount(), AccountRole.Maintainer)

  // Dropping the fragment closes whatever document was opened in the centre.
  function open (segment: string): void {
    const loc = getCurrentLocation()
    loc.path[3] = segment
    loc.path.length = 4
    loc.fragment = undefined
    navigate(loc)
  }
</script>

<div
  class="antiPanel-navigator {$deviceInfo.navigator.direction === 'horizontal' ? 'portrait' : 'landscape'} border-left"
  class:fly={$deviceInfo.navigator.float}
>
  <div class="antiPanel-wrap__content hulyNavPanel-container">
    <NavHeader label={plugin.string.Office}>
      <div class="search">
        <SearchInput bind:value={search} collapsed kind="ghost" fullWidth />
      </div>
    </NavHeader>
    <HeaderButton
      client={getClient()}
      mainActionId={plugin.string.CreateMeeting}
      visibleActions={canAddFloor
        ? [plugin.string.CreateMeeting, plugin.string.AddAFloor]
        : [plugin.string.CreateMeeting]}
      actions={[
        {
          id: plugin.string.CreateMeeting,
          label: plugin.string.CreateMeeting,
          callback: () => showPopup(CreatePermanentMeetingPopup, {}, 'center')
        },
        {
          id: plugin.string.AddAFloor,
          label: plugin.string.AddAFloor,
          callback: () => showPopup(EditFloorPopup, {}, 'center')
        }
      ]}
    />
    <Scroller shrink>
      <SavedView alias={loveId} on:select={(event) => (savedViewSelected = event.detail)} />
      <div class="flex-col flex-no-shrink">
        <UpcomingMeetingsNav
          selected={!savedViewSelected &&
            ($officeView === 'meetings' || $officeView === 'meeting') &&
            $panelstore.panel?._class !== love.class.Room}
          on:click={() => {
            open('meetings')
          }}
        />
      </div>
      <TreeSeparator line />
      <div class="flex-col flex-no-shrink">
        <FloorsNav search={normalizedSearch} deselect={savedViewSelected} />
      </div>
      <div class="min-h-3 flex-no-shrink" />
      <div class="flex-col flex-no-shrink">
        <PeopleNav search={normalizedSearch} />
      </div>
    </Scroller>
    <NavFooter split />
  </div>
</div>

<style lang="scss">
  .search {
    display: flex;
    flex: 1;
    justify-content: flex-end;
    min-width: 0;
  }
</style>
