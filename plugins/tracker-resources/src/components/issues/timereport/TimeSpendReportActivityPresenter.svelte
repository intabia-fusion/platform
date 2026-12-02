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
  import type { Timestamp } from '@hcengineering/core'
  import type { TimeSpendReport as Report } from '@hcengineering/tracker'
  import { themeStore } from '@hcengineering/ui'

  import TimePresenter from './TimePresenter.svelte'
  import TimeSpendReport from './TimeSpendReport.svelte'

  export let value: Report
  export let disabled = false

  $: description = (value.description ?? '').trim()
  $: date = formatDate(value.date, $themeStore.language)

  function formatDate (date: Timestamp | null, language: string): string {
    if (date == null) return ''
    const day = new Date(date)
    const sameYear = day.getFullYear() === new Date().getFullYear()
    return day.toLocaleDateString(language, {
      day: 'numeric',
      month: 'short',
      year: sameYear ? undefined : 'numeric'
    })
  }
</script>

<span class="report">
  {#if disabled}
    <TimePresenter value={value.value} accent />
  {:else}
    <TimeSpendReport {value} currentProject={undefined} accent />
  {/if}
  {#if description !== ''}
    <span class="description">— {description}</span>
  {/if}
  {#if date !== ''}
    <span class="date">({date})</span>
  {/if}
</span>

<style lang="scss">
  .report {
    display: inline-flex;
    align-items: baseline;
    gap: 0.25rem;
    min-width: 0;
  }

  .date {
    flex-shrink: 0;
    color: var(--global-primary-TextColor);
    white-space: nowrap;
  }

  .description {
    min-width: 0;
    color: var(--global-primary-TextColor);
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
