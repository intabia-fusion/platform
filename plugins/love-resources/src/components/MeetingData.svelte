<!--
// Copyright © 2024 Hardcore Engineering Inc.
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
  Meeting switch of the event form. Meetings run in the workspace service room.
-->
<script lang="ts">
  import type { RecurringRule } from '@hcengineering/calendar'
  import { Button, CheckBox } from '@hcengineering/ui'
  import type { Writable } from 'svelte/store'
  import love from '../plugin'

  export let state: Writable<Record<string, any>>
  // The repeat rule the calendar form holds. It decides only whether a room can be picked: a series
  // of meetings lives in the workspace meeting room, so there is nothing to choose there.
  export let rules: RecurringRule[] = []

  let isMeeting = $state.isMeeting === true

  function changeIsMeeting (val: boolean): void {
    $state.isMeeting = val
    if (val) $state.room = undefined
  }
</script>

<div class="flex-row-center gap-1-5 mt-1">
  <CheckBox
    bind:checked={isMeeting}
    kind="primary"
    on:value={(ev) => {
      changeIsMeeting(ev.detail)
    }}
  />
  <Button
    label={love.string.CreateMeeting}
    kind="ghost"
    padding="0 .5rem"
    justify="left"
    flex="1"
    on:click={() => {
      if (isMeeting) {
        isMeeting = false
        changeIsMeeting(false)
        return
      }
      isMeeting = true
      changeIsMeeting(true)
    }}
  />
</div>
