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
  import { Label } from '@hcengineering/login-resources'
  import { formatDuration, themeStore, ticker } from '@hcengineering/ui'
  import { formatOccurrence } from '../../occurrenceTime'
  import love from '../../plugin'

  export let mode: 'before' | 'after'
  export let title: string | undefined = undefined
  export let nextOccurrence: number | undefined = undefined
  let duration = ''
  $: remaining = (nextOccurrence ?? 0) - $ticker
  $: if (remaining > 0) {
    void formatDuration(remaining, $themeStore.language).then((value) => {
      duration = value
    })
  }
</script>

<div class="center" data-id={'guest-meeting-' + mode}>
  <div class="message flex flex-col items-center">
    {#if title}<div class="fs-title mb-2">{title}</div>{/if}
    {#if mode === 'after'}
      <Label label={love.string.MeetingIsOver} />
    {:else if nextOccurrence !== undefined && remaining > 0}
      <div>
        <Label label={love.string.MeetingStart} />
        <time datetime={new Date(nextOccurrence).toISOString()}>
          {formatOccurrence(nextOccurrence, $themeStore.language)}
        </time>
      </div>
      <div><Label label={love.string.ScheduledIn} /> <span class="duration">{duration}</span></div>
    {:else}
      <Label label={love.string.WaitForHost} />
    {/if}
    <slot />
  </div>
</div>

<style>
  .duration {
    color: var(--accent-color-base);
  }
</style>
