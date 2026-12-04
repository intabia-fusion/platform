<!--
// Copyright © 2022-2023 Hardcore Engineering Inc.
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
  import type { DocumentQuery } from '@hcengineering/core'
  import { SortingOrder } from '@hcengineering/core'
  import { createQuery } from '@hcengineering/presentation'
  import type { Issue, TimeSpendReport } from '@hcengineering/tracker'
  import { splitReportedTime } from '@hcengineering/tracker'
  import { Expandable, Label, Spinner, floorFractionDigits } from '@hcengineering/ui'
  import { Toggle } from '@hcengineering/ui/kit'
  import tracker from '../../../plugin'
  import TimePresenter from './TimePresenter.svelte'
  import TimeSpendReportsList from './TimeSpendReportsList.svelte'

  export let issue: Issue
  export let query: DocumentQuery<TimeSpendReport>
  export let childQuery: DocumentQuery<TimeSpendReport>

  const subIssuesQuery = createQuery()

  let reports: TimeSpendReport[] | undefined

  let showSubIssues = true

  $: subIssuesQuery.query(
    tracker.class.TimeSpendReport,
    showSubIssues ? childQuery : query,
    async (result) => {
      reports = result
    },
    {
      sort: { date: SortingOrder.Ascending, modifiedOn: SortingOrder.Descending },
      lookup: {
        attachedTo: tracker.class.Issue
      }
    }
  )

  $: split = splitReportedTime(reports ?? [])
  $: spent = floorFractionDigits(split.spent, 3)
  $: planned = floorFractionDigits(split.planned, 3)
</script>

{#if reports}
  <Expandable expanded={true} contentColor bordered>
    <svelte:fragment slot="title">
      <span class="overflow-label flex-nowrap">
        <Label label={tracker.string.ReportedTime} />:
        <span class="caption-color">
          <TimePresenter value={spent} />
        </span>
        {#if planned > 0}
          <span class="ml-2">
            <Label label={tracker.string.PlannedTime} />:
            <span class="caption-color">
              <TimePresenter value={planned} />
            </span>
          </span>
        {/if}
      </span>
    </svelte:fragment>
    <svelte:fragment slot="tools">
      <Toggle bind:checked={showSubIssues} label={tracker.string.SubIssues} size="small" />
    </svelte:fragment>
    <TimeSpendReportsList {issue} {reports} />
  </Expandable>
{:else}
  <div class="flex-center">
    <Spinner />
  </div>
{/if}
