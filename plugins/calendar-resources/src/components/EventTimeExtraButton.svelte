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
  import type { RecurringRule } from '@hcengineering/calendar'
  import { Button } from '@hcengineering/ui'
  import { Toggle } from '@hcengineering/ui/kit'
  import { createEventDispatcher } from 'svelte'
  import calendar from '../plugin'
  import RRulePresenter from './RRulePresenter.svelte'
  import TimeZoneSelector from './TimeZoneSelector.svelte'

  export let allDay: boolean
  export let rules: RecurringRule[] = []
  export let noRepeat: boolean = false
  export let timeZone: string
  export let readOnly: boolean = false

  const dispatch = createEventDispatcher()
</script>

<div class="schedule-options">
  <div class="schedule-option">
    <Toggle
      label={calendar.string.AllDay}
      checked={allDay}
      disabled={readOnly}
      on:change={(event) => {
        allDay = event.detail
        dispatch('allday')
      }}
    />
  </div>
  <div class="schedule-option">
    <TimeZoneSelector bind:timeZone disabled={readOnly} />
  </div>
  {#if !noRepeat}
    <div class="schedule-option">
      <Button
        icon={calendar.icon.Repeat}
        label={rules.length > 0 ? undefined : calendar.string.Repeat}
        kind="ghost"
        padding="0 .5rem"
        justify="left"
        disabled={readOnly}
        on:click={() => dispatch('repeat')}
      >
        <svelte:fragment slot="content">
          {#if rules.length > 0}
            <RRulePresenter {rules} />
          {/if}
        </svelte:fragment>
      </Button>
    </div>
  {/if}
</div>

<style lang="scss">
  .schedule-options {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 12px;
    min-width: 0;
  }
  .schedule-option {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
</style>
