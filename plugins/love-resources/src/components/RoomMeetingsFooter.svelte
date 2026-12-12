<!--
// Copyright © 2026 Intabia Fusion.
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
  import {
    SortingOrder,
    type Class,
    type Doc,
    type DocumentQuery,
    type FindOptions,
    type Ref
  } from '@hcengineering/core'
  import { MeetingStatus, type MeetingMinutes, type Room } from '@hcengineering/love'
  import { createQuery } from '@hcengineering/presentation'
  import { Label, location, Section, Scroller, TimeSince } from '@hcengineering/ui'
  import { FilterBar, getDefaults, getResultOptions, Table, ViewletsSettingButton } from '@hcengineering/view-resources'
  import type { Viewlet, ViewletPreference, ViewOptions } from '@hcengineering/view'

  import love from '../plugin'
  import MeetingMinutesPresenter from './MeetingMinutesPresenter.svelte'

  export let object: Room
  export let _class: Ref<Class<Doc>>
  export let readonly: boolean = false
  export let finishedOnly: boolean = false

  let viewlet: Viewlet | undefined
  let preference: ViewletPreference | undefined
  let loading = true
  let viewOptions: ViewOptions | undefined

  const meetingsQuery = createQuery()
  let meetingsCount: number = 0
  let meetings: MeetingMinutes[] = []

  $: meetingsQuery.query(
    love.class.MeetingMinutes,
    { roomId: object._id, ...(finishedOnly ? { status: MeetingStatus.Finished } : {}) },
    (result) => {
      meetingsCount = result.total
      meetings = result
    },
    { ...(finishedOnly ? { sort: { createdOn: SortingOrder.Descending } } : { limit: 1 }), total: true }
  )

  let resultOptions: FindOptions<MeetingMinutes> | undefined

  $: void getResultOptions<MeetingMinutes>(undefined, viewlet?.viewOptions?.other, viewOptions).then((opts) => {
    resultOptions = opts
  })

  let baseQuery: DocumentQuery<MeetingMinutes>
  $: baseQuery = { roomId: object._id, ...(finishedOnly ? { status: MeetingStatus.Finished } : {}) }
  let resultQuery: DocumentQuery<MeetingMinutes>
  $: resultQuery = { ...baseQuery }

  $: effectiveViewOptions = viewOptions ?? getDefaults(viewlet?.viewOptions)
  $: tableConfig = (preference?.config ?? viewlet?.config ?? []).map((column) => {
    if ($location.path[3] === 'rooms' && $location.path[4] === object._id) return column
    if (column === '') return { key: '', props: { openInPopup: true } }
    if (typeof column !== 'string' && column.key === '') {
      return { ...column, props: { ...column.props, openInPopup: true } }
    }
    return column
  })
</script>

{#if finishedOnly}
  {#each meetings as meeting (meeting._id)}
    <div class="meeting-row">
      <MeetingMinutesPresenter value={meeting} />
      {#if meeting.createdOn}<TimeSince value={meeting.createdOn} />{/if}
    </div>
  {:else}
    <div class="antiSection-empty"><Label label={love.string.NoMeetingMinutes} /></div>
  {/each}
{:else}
  <div class="step-tb-6">
    <Section label={love.string.MeetingMinutes} icon={love.icon.MeetingMinutes}>
      <svelte:fragment slot="header">
        <!-- One settings entry: `ViewletsSettingButton` already renders the grouping selector
           and the "customize view" button, so a second one drew the pair twice. -->
        <ViewletsSettingButton
          viewletQuery={{ _id: love.viewlet.TableMeetingMinutesEmbedded }}
          kind="tertiary"
          bind:viewlet
          bind:loading
          bind:preference
          bind:viewOptions
        />
      </svelte:fragment>

      <svelte:fragment slot="content">
        {#if viewlet}
          <FilterBar
            _class={love.class.MeetingMinutes}
            space={undefined}
            query={baseQuery}
            viewOptions={effectiveViewOptions}
            on:change={(e) => (resultQuery = e.detail)}
          />
          <Scroller horizontal>
            <Table
              _class={love.class.MeetingMinutes}
              config={tableConfig}
              query={resultQuery}
              options={resultOptions}
              loadingProps={{ length: meetingsCount }}
              preferredSorting="createdOn"
              {readonly}
            />
          </Scroller>
        {:else}
          <div class="antiSection-empty solid flex-col mt-3">
            <span class="content-dark-color">
              <Label label={love.string.NoMeetingMinutes} />
            </span>
          </div>
        {/if}
      </svelte:fragment>
    </Section>
  </div>
{/if}

<style lang="scss">
  .meeting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.5rem 0;
  }

  .step-tb-6 {
    margin-top: 1.5rem;
    margin-bottom: 1.5rem;
  }

  .antiSection-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    color: var(--theme-dark-color);
  }
</style>
