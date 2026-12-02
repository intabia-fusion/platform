<!--
//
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
  The groups tab: every meeting group in one list, each group a section of its meetings. No switch
  here - the groups themselves are what the tab is about. A meeting is created from the meetings
  section, so this tab keeps only the "Merge into group" action.
-->
<!--
  The groups tab: the meetings of this person, one section per group of their own. A section is not
  a `groupBy` of the list - a meeting carries the group of whoever created it - so the sections are
  built here, and drawn by the very parts the list draws its categories with: the header of a
  category, the rows of a category and the caption above them.
-->
<script lang="ts">
  import { type Doc, type DocumentQuery, getCurrentAccount, type Ref, type WithLookup } from '@hcengineering/core'
  import love, { type MeetingGroup, type PermanentMeeting } from '@hcengineering/love'
  import { getResource } from '@hcengineering/platform'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import ui, { Breadcrumb, ExpandCollapse, Header, Scroller, SearchInput } from '@hcengineering/ui'
  import type { AttributeModel, ViewOptions, Viewlet, ViewletPreference } from '@hcengineering/view'
  import view from '@hcengineering/view'
  import {
    buildModel,
    FilterBar,
    FilterButton,
    getDefaults,
    getViewOptions,
    ListHeader,
    ListItem,
    ListSelectionProvider,
    showMenu,
    viewOptionStore,
    ViewletSelector,
    ViewletSettingButton
  } from '@hcengineering/view-resources'

  import { assignMeetingToGroup, meetingGroupSections, myGroups, type MeetingGroupSection } from '../groups'
  import { MEETING_LIST_COLUMNS, MEETING_LIST_MIN_ROW_WIDTH } from '../meetingListColumns'
  import lovePlugin from '../plugin'
  import MeetingListCaption from './MeetingListCaption.svelte'
  import PermanentMeetingsHeaderActions from './PermanentMeetingsHeaderActions.svelte'

  const client = getClient()
  const me = getCurrentAccount().uuid

  // A row here is a row of the meetings list and a section header is a header of a category of that
  // list: the same components, the columns of the same viewlet and the preference picked for it.
  const viewletProps = { columnWidths: MEETING_LIST_COLUMNS, minRowWidth: MEETING_LIST_MIN_ROW_WIDTH }
  const COLLAPSED_KEY = `love_group_collapsed_${window.location.pathname}`
  // One object for every read: a new literal on each update would resubscribe the queries.
  const baseQuery: DocumentQuery<PermanentMeeting> = { members: { $in: [me] } }

  // The header of a section counts the rows checked under it through the provider of the list, so
  // the counter and the select button appear the way they appear in the list.
  const listProvider = new ListSelectionProvider(() => {})
  const selection = listProvider.selection

  // A group in a header is drawn by the presenter the list uses for the attribute. The header hands
  // it to `svelte:component`, so the resource is resolved to the component itself.
  let groupHeader: AttributeModel | undefined = undefined
  void getResource(lovePlugin.component.PermanentMeetingGroupPresenter).then((presenter) => {
    groupHeader = {
      key: 'group',
      presenter,
      label: lovePlugin.string.MeetingGroup
    } as unknown as AttributeModel
  })
  const headerOptions = { groupBy: ['group'], orderBy: [], other: [] } as unknown as ViewOptions

  let meetings: PermanentMeeting[] = []
  let groups: MeetingGroup[] = []
  let sections: MeetingGroupSection[] = []
  let model: AttributeModel[] = []
  let folded = new Set<string>(readFolded())

  let viewlet: WithLookup<Viewlet> | undefined
  let viewOptions: ViewOptions | undefined
  let preference: ViewletPreference | undefined
  let search = ''
  let filterVisible = false
  let filterQuery: DocumentQuery<PermanentMeeting> = {}

  function readFolded (): string[] {
    try {
      return JSON.parse(localStorage.getItem(`love_group_collapsed_${window.location.pathname}`) ?? '[]')
    } catch {
      return []
    }
  }

  // Every meeting this person takes part in, invited ones included: a guest has to see the meeting
  // in their own list to be able to put it into a group of their own. Search and filters of the view
  // narrow the same set, the way they narrow the list of meetings.
  const meetingQuery = createQuery()
  $: void meetingQuery.query(
    love.class.PermanentMeeting,
    // The membership clause is inline: a query object typed ahead of the call does not narrow
    // with the class ref the way the generic of `query` needs it to.
    { members: { $in: [me] }, ...(search === '' ? {} : { $search: search }), ...filterQuery },
    (res) => {
      meetings = res
    }
  )

  const groupQuery = createQuery()
  $: void groupQuery.query(love.class.MeetingGroup, {}, (res) => {
    groups = myGroups(res)
  })

  $: void client.findOne(view.class.Viewlet, { _id: love.viewlet.ListPermanentMeetings }).then((res) => {
    viewlet = res as WithLookup<Viewlet> | undefined
  })

  // The gear writes a preference, and a column picked there has to show up in the rows below it.
  const preferenceQuery = createQuery()
  $: void preferenceQuery.query(
    view.class.ViewletPreference,
    { attachedTo: love.viewlet.ListPermanentMeetings },
    (res) => {
      preference = res[0]
      void rebuildModel()
    }
  )

  // Seeded once and owned by the gear afterwards: the filters below need it to draw.
  $: if (viewOptions === undefined && viewlet !== undefined) {
    viewOptions = getViewOptions(viewlet, $viewOptionStore, getDefaults(viewlet?.viewOptions))
  }

  async function rebuildModel (): Promise<void> {
    const config = preference?.config ?? viewlet?.config
    if (config === undefined) return
    model = await buildModel({
      client,
      _class: love.class.PermanentMeeting,
      keys: config,
      lookup: viewlet?.options?.lookup
    })
  }

  // A header draws the group it points at from this map: the documents of the groups of this person.
  $: groupDocs = new Map([['group', new Map(groups.map((it) => [it._id as Ref<Doc>, it as unknown as Doc]))]])
  $: sections = meetingGroupSections(meetings, groups)
  $: checkedIds = new Set($selection.map((it) => it._id))

  let dragging: PermanentMeeting | undefined = undefined
  let dropTarget: string | undefined = undefined

  function keyOf (section: MeetingGroupSection): string {
    return section.group?._id ?? '#none'
  }

  function toggleSection (key: string): void {
    if (folded.has(key)) folded.delete(key)
    else folded.add(key)
    folded = folded
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...folded]))
  }

  function check (event: CustomEvent<{ docs: Doc[], value: boolean }>): void {
    listProvider.updateSelection(event.detail.docs, event.detail.value)
  }

  /** The rows checked in the list, the way the dialog of a group takes them. */
  function preselectedIds (docs: Doc[]): Array<Ref<PermanentMeeting>> {
    return docs.map((it) => it._id as Ref<PermanentMeeting>)
  }

  function dragStart (ev: DragEvent, meeting: PermanentMeeting): void {
    dragging = meeting
    if (ev.dataTransfer !== null) {
      ev.dataTransfer.effectAllowed = 'move'
      ev.dataTransfer.setData('text/plain', meeting._id)
    }
  }

  function dragEnd (): void {
    dragging = undefined
    dropTarget = undefined
  }

  function dragOver (ev: DragEvent, section: MeetingGroupSection): void {
    if (dragging === undefined) return
    ev.preventDefault()
    if (ev.dataTransfer !== null) ev.dataTransfer.dropEffect = 'move'
    dropTarget = keyOf(section)
  }

  async function drop (ev: DragEvent, section: MeetingGroupSection): Promise<void> {
    ev.preventDefault()
    const meeting = dragging
    dragEnd()
    if (meeting === undefined) return
    await assignMeetingToGroup(client, meeting, section.group, groups)
  }

  function openMenu (event: MouseEvent, meeting: PermanentMeeting): void {
    showMenu(event, { object: meeting })
  }
</script>

<Header adaptive={filterVisible ? 'freezeActions' : 'disabled'}>
  <svelte:fragment slot="beforeTitle">
    <ViewletSelector
      bind:viewlet
      bind:preference
      defaultViewletDescriptor={view.viewlet.List}
      ignoreFragment
      viewletQuery={{
        attachTo: love.class.PermanentMeeting,
        variant: { $exists: false },
        descriptor: { $in: [view.viewlet.List] }
      }}
    />
    <ViewletSettingButton bind:viewOptions bind:viewlet />
  </svelte:fragment>
  <Breadcrumb icon={ui.icon.People} label={lovePlugin.string.MeetingGroups} size="large" isCurrent />
  <svelte:fragment slot="search">
    <SearchInput bind:value={search} collapsed />
    <FilterButton _class={love.class.PermanentMeeting} bind:visible={filterVisible} />
  </svelte:fragment>
  <svelte:fragment slot="actions">
    <PermanentMeetingsHeaderActions
      groupOnly
      inline={false}
      preselected={preselectedIds($selection)}
      on:merged={() => {
        listProvider.updateSelection($selection, false)
      }}
    />
  </svelte:fragment>
</Header>

<FilterBar
  _class={love.class.PermanentMeeting}
  space={undefined}
  query={baseQuery}
  {viewOptions}
  on:change={(e) => {
    filterQuery = e.detail
  }}
/>

<div class="list-container w-full h-full py-4 clear-mins relative">
  <Scroller padding="0 1rem" noFade checkForHeaders>
    <MeetingListCaption />
    {#each sections as section, index (keyOf(section))}
      {@const key = keyOf(section)}
      {@const isFolded = folded.has(key)}
      {@const lastSection = index === sections.length - 1}
      <div
        class="category-container listGrid-container"
        class:collapsed={isFolded}
        class:category-last={lastSection}
        class:section-drop={dropTarget === key}
        on:dragover={(ev) => {
          dragOver(ev, section)
        }}
        on:drop={(ev) => {
          void drop(ev, section)
        }}
      >
        <ListHeader
          categoryRefsMap={groupDocs}
          groupByKey="group"
          category={section.group?._id}
          headerComponent={groupHeader}
          space={undefined}
          limited={section.meetings.length}
          items={section.meetings}
          itemsProj={section.meetings}
          collapsed={isFolded}
          lastCat={lastSection}
          level={0}
          {listProvider}
          viewOptions={headerOptions}
          props={viewletProps}
          newObjectProps={() => undefined}
          on:collapse={() => {
            toggleSection(key)
          }}
        />
        <Scroller horizontal shrink noFade showOverflowArrows>
          <ExpandCollapse isExpanded={!isFolded}>
            {#each section.meetings as meeting, i (meeting._id)}
              {@const lastRow = i === section.meetings.length - 1}
              <ListItem
                docObject={meeting}
                {model}
                groupByKey={undefined}
                checked={checkedIds.has(meeting._id)}
                selected={false}
                last={lastRow}
                lastCat={lastRow && (lastSection || sections.length === 1)}
                props={viewletProps}
                on:check={check}
                on:contextmenu={(ev) => {
                  openMenu(ev, meeting)
                }}
                on:dragstart={(ev) => {
                  dragStart(ev, meeting)
                }}
                on:dragend={dragEnd}
              />
            {/each}
          </ExpandCollapse>
        </Scroller>
      </div>
    {/each}
  </Scroller>
</div>

<style lang="scss">
  // A section is as wide as the columns of its rows: the rows roll sideways instead of squeezing the
  // cells into unreadable slivers, the same way a category of the list does it.
  .category-container :global(.expandcollapse-content) {
    width: max-content;
    min-width: 100%;
  }

  // A drop takes the whole section: the row under the cursor is not the target, the group is.
  .category-container.section-drop {
    border-radius: 0.25rem;
    background-color: var(--theme-button-default);
  }
</style>
