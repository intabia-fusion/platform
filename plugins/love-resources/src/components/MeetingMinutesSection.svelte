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
<script lang="ts">
  import type { Class, Doc, DocumentQuery, FindOptions, Ref, Space } from '@hcengineering/core'
  import { AccountRole, getCurrentAccount, hasAccountRole } from '@hcengineering/core'
  import type { MeetingMinutes } from '@hcengineering/love'
  import type { IntlString } from '@hcengineering/platform'
  import { Label, location, panelstore, Section, Scroller } from '@hcengineering/ui'
  import { FilterBar, getDefaults, getResultOptions, Table, ViewletsSettingButton } from '@hcengineering/view-resources'
  import type { Viewlet, ViewletPreference, ViewOptions } from '@hcengineering/view'

  import love from '../plugin'

  export let objectId: Ref<Doc>
  export let space: Ref<Space>
  export let _class: Ref<Class<Doc>>
  export let readonly: boolean = false
  export let meetings: number
  // Sessions of a permanent meeting or a series are found by their own link, not by attachedTo.
  export let query: DocumentQuery<MeetingMinutes> | undefined = undefined
  export let label: IntlString = love.string.MeetingMinutes

  const me = getCurrentAccount()

  let viewlet: Viewlet | undefined
  let preference: ViewletPreference | undefined
  let loading = true
  let viewOptions: ViewOptions | undefined

  let canViewMinutes: boolean = false
  $: canViewMinutes = hasAccountRole(me, AccountRole.User)

  let resultOptions: FindOptions<MeetingMinutes> | undefined

  $: void getResultOptions<MeetingMinutes>(undefined, viewlet?.viewOptions?.other, viewOptions).then((opts) => {
    resultOptions = opts
  })

  let baseQuery: DocumentQuery<MeetingMinutes>
  $: baseQuery = query ?? { attachedTo: objectId }
  let resultQuery: DocumentQuery<MeetingMinutes>
  $: resultQuery = { ...baseQuery }

  $: effectiveViewOptions = viewOptions ?? getDefaults(viewlet?.viewOptions)
  $: tableConfig = (preference?.config ?? viewlet?.config ?? []).map((column) => {
    if ($location.path[3] === 'meetings' && $location.path[4] === objectId) return column
    if ($panelstore.panel?._class !== love.class.PermanentMeeting || $panelstore.panel._id !== objectId) return column
    if (column === '') return { key: '', props: { openInPopup: true } }
    if (typeof column !== 'string' && column.key === '') {
      return { ...column, props: { ...column.props, openInPopup: true } }
    }
    return column
  })
</script>

{#if canViewMinutes}
  <Section {label} icon={love.icon.Cam}>
    <svelte:fragment slot="header">
      <!-- One settings entry: `ViewletsSettingButton` already renders the grouping selector
           and the "customize view" button. `viewOptions` is read back from it. -->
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
            loadingProps={{ length: meetings }}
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
{/if}
