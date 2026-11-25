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
  import core, { type AnyAttribute, type Class, type Doc, type Ref } from '@hcengineering/core'
  import { getEmbeddedLabel, translate } from '@hcengineering/platform'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import reports from '@hcengineering/reports'
  import { CheckBox, Component, Label, themeStore, type DropdownIntlItem } from '@hcengineering/ui'
  import { Button, Chip, Dropdown, MenuButton, TextInput } from '@hcengineering/ui/kit'
  import view, { type Filter, type ReportFilterSession } from '@hcengineering/view'
  import type { ReportSource } from './reportSource'
  import { reportClasses } from './reportClasses'

  export let source: ReportSource
  export let onChange: (source: ReportSource) => void
  export let filterSession: ReportFilterSession | undefined
  export let frozen = false
  export let queryNames: string[] = []
  let nameDraft = source.name
  let nameError = false
  const historyId = `report-history-${Math.random().toString(36).slice(2)}`

  function saveName (): void {
    if (
      !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(nameDraft) ||
      (nameDraft !== source.name && queryNames.includes(nameDraft))
    ) {
      nameError = true
      return
    }
    nameError = false
    if (nameDraft !== source.name) onChange({ ...source, name: nameDraft })
  }

  const hierarchy = getClient().getHierarchy()
  const projectsQuery = createQuery()
  let spaces: Array<Ref<Doc>> = []
  function loadProjects (cls: ReportSource['class'], isFrozen: boolean): void {
    if (cls === '' || isFrozen) {
      projectsQuery.unsubscribe()
      return
    }
    projectsQuery.query(
      'tracker:class:Project' as Ref<Class<Doc>>,
      {},
      (result) => {
        spaces = result.map((project) => project._id)
      },
      { projection: { _id: 1 } }
    )
  }
  let classes: Array<DropdownIntlItem<string>> = []
  let attributes: Array<{ key: string, attribute: AnyAttribute, label: string }> = []
  let classGeneration = 0
  let attributeGeneration = 0
  let filters: Filter[] = []
  let filterError = ''

  function readFilters (
    value: ReportSource['filter'],
    session: ReportFilterSession | undefined,
    cls: ReportSource['class']
  ): void {
    if (session === undefined || cls === '') {
      filters = []
      filterError = ''
      return
    }
    try {
      filters = Array.isArray(value) ? session.normalize(cls, value) : session.fromEquality(cls, value)
      filterError = ''
    } catch (err) {
      filters = []
      filterError = err instanceof Error ? err.message : String(err)
    }
  }

  async function loadClasses (language: string): Promise<void> {
    const generation = ++classGeneration
    const result = await Promise.all(
      reportClasses.flatMap((id) => {
        const cls = hierarchy.findClass(id)
        if (cls?.label == null) return []
        const label = id === reportClasses[1] ? reports.string.ReportTimeEntries : cls.label
        return [
          translate(label, {}, language).then((label) => ({ id, label: getEmbeddedLabel(label), sortLabel: label }))
        ]
      })
    )
    const empty = { id: '', label: reports.string.ReportEmptyChoice }
    if (generation === classGeneration) { classes = [empty, ...result.sort((a, b) => a.sortLabel.localeCompare(b.sortLabel))] }
  }

  async function loadAttributes (id: ReportSource['class'], language: string): Promise<void> {
    const generation = ++attributeGeneration
    if (id === '' || hierarchy.findClass(id) === undefined) {
      attributes = []
      return
    }
    const ignored = new Set(hierarchy.classHierarchyMixin(id, view.mixin.ClassFilters)?.ignoreKeys ?? [])
    const result = await Promise.all(
      Array.from(hierarchy.getAllAttributes(id))
        .filter(
          ([key, attr]) =>
            (id === reportClasses[1] && key === 'attachedTo') || (!ignored.has(key) && attr.hidden !== true)
        )
        .map(async ([key, attribute]) => ({ key, attribute, label: await translate(attribute.label, {}, language) }))
    )
    if (generation === attributeGeneration) attributes = result.sort((a, b) => a.label.localeCompare(b.label))
  }

  function setClass (id: string): void {
    if (id === '') {
      onChange({ ...source, class: '', filter: [], groupBy: undefined, history: undefined })
      return
    }
    const target = id as Ref<Class<Doc>>
    if (!reportClasses.includes(target) || target === source.class) return
    const known = hierarchy.getAllAttributes(target)
    let fields = source.fields?.filter((key) => known.has(key))
    if (
      (source.format === 'table' || source.format === 'issue-table' || source.format === 'issue-list') &&
      (fields?.length ?? 0) === 0
    ) {
      fields = target === reportClasses[1] ? ['attachedTo', 'employee', 'date', 'value', 'description'] : ['title']
    }
    const groupBy =
      source.format === 'mermaid' && source.template.trimStart().startsWith('pie')
        ? source.groupBy !== undefined && known.has(source.groupBy)
          ? source.groupBy
          : target === reportClasses[1]
            ? 'value'
            : 'priority'
        : undefined
    let template = source.template
    for (const field of source.fields ?? []) {
      if (!known.has(field)) template = template.replaceAll('{{' + source.name + '.fields.' + field + '}}', '')
    }
    onChange({
      ...source,
      class: target,
      filter: [],
      fields,
      groupBy,
      history: target === reportClasses[0] ? source.history : undefined,
      template
    })
  }

  function isResultAttribute (attribute: AnyAttribute): boolean {
    const type = attribute.type._class
    if (hierarchy.isDerived(type, core.class.TypeMarkup) || hierarchy.isDerived(type, core.class.TypeCollaborativeDoc)) { return false }
    return (
      hierarchy.isDerived(type, core.class.RefTo) ||
      hierarchy.isDerived(type, core.class.TypeString) ||
      hierarchy.isDerived(type, core.class.TypeNumber) ||
      hierarchy.isDerived(type, core.class.TypeBoolean) ||
      hierarchy.isDerived(type, core.class.TypeDate) ||
      hierarchy.isDerived(type, core.class.TypeTimestamp) ||
      hierarchy.classHierarchyMixin(type, view.mixin.AllValuesFunc) !== undefined
    )
  }

  $: loadProjects(source.class, frozen)
  $: readFilters(source.filter, filterSession, source.class)
  $: void loadClasses($themeStore.language)
  $: void loadAttributes(source.class, $themeStore.language)
  $: fieldItems = attributes
    .filter((item) => isResultAttribute(item.attribute))
    .map((item) => ({ id: item.key, label: getEmbeddedLabel(item.label) }))
  $: groupItems =
    source.groupBy !== undefined && !fieldItems.some((item) => item.id === source.groupBy)
      ? [...fieldItems, { id: source.groupBy, label: getEmbeddedLabel(source.groupBy) }]
      : fieldItems
</script>

<div class="query" on:click|stopPropagation>
  <div class="row identity">
    <TextInput
      label={reports.string.ReportQueryName}
      bind:value={nameDraft}
      error={nameError}
      on:change={saveName}
    />
    <span class="type"
      ><span class="identity-label"><Label label={reports.string.ReportQueryClass} /></span>
      <Dropdown
        items={classes}
        selected={source.class}
        placeholder={reports.string.ReportQueryClass}
        size="small"
        on:selected={(event) => {
          setClass(event.detail)
        }}
      />
    </span>
  </div>
  {#if nameError}<span role="alert"><Label label={reports.string.ReportInvalidQueryName} /></span>{/if}
  {#if source.class !== ''}
    {#if source.class === 'tracker:class:Issue'}
      <div class="row">
        <CheckBox
          id={historyId}
          checked={source.history === true}
          on:value={(event) => {
            onChange({ ...source, history: event.detail })
          }}
        /><label for={historyId}><Label label={reports.string.ReportQueryHistory} /></label>
      </div>
    {/if}
    <div class="detail-row">
      <span class="section"><Label label={reports.string.ReportQueryFilters} /></span>
      <div class="row detail-content">
        {#if filterError !== ''}
          <div role="alert"><Label label={reports.string.ReportLegacyFiltersUnsupported} />: {filterError}</div>
          <Button
            kind="secondary"
            size="small"
            label={reports.string.ReportQueryClearFilters}
            on:click={() => {
              onChange({ ...source, filter: [] })
            }}
          />
        {:else if filterSession !== undefined}
          <div class="filter-scroll">
            <Component
              is={view.component.FilterConditions}
              props={{
                _class: source.class,
                value: JSON.stringify(filters),
                removable: true,
                spaces,
                addLabel: reports.string.ReportQueryAddFilter
              }}
              on:change={(event) => {
                onChange({ ...source, filter: event.detail === '' ? [] : JSON.parse(event.detail) })
              }}
            />
          </div>
        {/if}
      </div>
    </div>
    <div class="detail-row">
      <span class="section"><Label label={reports.string.ReportQueryFields} /></span>
      <div class="row detail-content fields">
        {#each source.fields ?? [] as key (key)}
          <Chip
            label={getEmbeddedLabel(attributes.find((item) => item.key === key)?.label ?? key)}
            kind="neutral"
            size="small"
            removable
            on:remove={() => {
              onChange({ ...source, fields: source.fields?.filter((field) => field !== key) })
            }}
          />
        {/each}
        <MenuButton
          items={fieldItems.filter((item) => !(source.fields ?? []).includes(item.id))}
          label={reports.string.ReportQueryAddField}
          kind="secondary"
          size="small"
          noSelection
          on:selected={(event) => {
            onChange({ ...source, fields: [...(source.fields ?? []), event.detail] })
          }}
        />
      </div>
    </div>
    {#if source.format === 'mermaid' && source.template.trimStart().startsWith('pie')}
      <div class="row">
        <Label label={reports.string.ReportQueryGroup} />
        <Dropdown
          items={groupItems}
          selected={source.groupBy}
          placeholder={reports.string.ReportQueryGroup}
          size="small"
          on:selected={(event) => {
            onChange({ ...source, groupBy: event.detail })
          }}
        />
      </div>
    {/if}
  {/if}
</div>

<style lang="scss">
  .query {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
    container-type: inline-size;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .section {
    font-weight: 600;
  }
  .identity {
    align-items: end;
    gap: 0.75rem;
  }
  .type {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--spacing-0_5);
    min-width: 0;
  }
  .identity-label {
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1rem;
    color: var(--global-primary-TextColor);
  }
  .detail-row {
    display: grid;
    grid-template-columns: 9rem minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem;
  }
  .detail-content {
    min-width: 0;
  }
  .filter-scroll {
    max-width: 100%;
    min-width: 0;
    overflow-x: auto;
  }
  @container (max-width: 420px) {
    .detail-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.25rem;
    }
  }
</style>
