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
  import reports from '@hcengineering/reports'
  import { highlightText } from '@hcengineering/highlight'
  import { getEmbeddedLabel, translate } from '@hcengineering/platform'
  import { Label, themeStore, type DropdownIntlItem } from '@hcengineering/ui'
  import { Button, Dropdown, MenuButton, TextArea } from '@hcengineering/ui/kit'
  import type { ReportSource } from './reportSource'
  import { applyReportPreset, createReportPreset, reportPresets, type ReportPreset } from './reportPresets'

  export let source: ReportSource
  export let onChange: (source: ReportSource) => void
  export let showFormat = true
  export let showTemplate = true
  export let frozen = false
  let editorElement: HTMLDivElement
  const formats = [
    { id: 'markdown', label: reports.string.ReportFormatMarkdown },
    { id: 'mermaid', label: reports.string.ReportFormatMermaid },
    { id: 'issue-table', label: reports.string.ReportFormatIssueTable },
    { id: 'issue-list', label: reports.string.ReportFormatIssueList }
  ]
  let showHelp = false
  let showTransform = source.transform !== undefined
  let exampleGeneration = 0
  let countLabel = ''
  let loopLabel = ''
  let groupsLabel = ''
  let templateLabel = ''
  let transformLabel = ''
  $: queries = source.queries ?? [source]
  $: exampleItems = reportPresets.filter((item) => {
    if (
      ![
        'pie',
        'quadrant',
        'priorityBars',
        'hoursByDay',
        'createdByDay',
        'reopened',
        'participants',
        'openByMonth'
      ].includes(item.id)
    ) { return false }
    if (item.id === 'pie') { return queries.some((query) => ['', 'tracker:class:Issue', 'tracker:class:TimeSpendReport'].includes(query.class)) }
    const cls =
      item.id === 'hoursByDay' || item.id === 'participants' ? 'tracker:class:TimeSpendReport' : 'tracker:class:Issue'
    return queries.some((query) => query.class === cls || query.class === '')
  })
  $: void Promise.all([
    translate(reports.string.ReportInsertCount, {}, $themeStore.language),
    translate(reports.string.ReportInsertLoop, {}, $themeStore.language),
    translate(reports.string.ReportInsertGroups, {}, $themeStore.language),
    translate(reports.string.ReportTemplate, {}, $themeStore.language),
    translate(reports.string.ReportTransform, {}, $themeStore.language)
  ]).then(([count, loop, groups, template, transform]) => {
    countLabel = count
    loopLabel = loop
    groupsLabel = groups
    templateLabel = template
    transformLabel = transform
  })

  $: insertItems = queries.flatMap((query) => {
    const items: Array<DropdownIntlItem<string>> = []
    if (source.format === 'mermaid') {
      if (query.groupBy !== undefined && query.name === (source.selectedQuery ?? queries[0]?.name)) { items.push({ id: `{{${query.name}.groups}}`, label: getEmbeddedLabel(`${query.name} - ${groupsLabel}`) }) }
      if (
        query.class === 'tracker:class:Issue' &&
        source.template.trimStart().startsWith('quadrantChart') &&
        ['title', 'priority', 'estimation'].every((field) => query.fields?.includes(field) === true)
      ) { items.push({ id: `{{${query.name}.quadrant}}`, label: getEmbeddedLabel(`${query.name} - ${quadrantLabel}`) }) }
      if (
        query.class === 'tracker:class:Issue' &&
        source.template.trimStart().startsWith('xychart-beta') &&
        query.fields?.includes('priority') === true
      ) {
        items.push({
          id: `{{${query.name}.priorityBars}}`,
          label: getEmbeddedLabel(`${query.name} - ${priorityBarsLabel}`)
        })
      }
      if (
        query.class === 'tracker:class:Issue' &&
        source.template.trimStart().startsWith('xychart-beta') &&
        query.fields?.includes('createdOn') === true
      ) {
        items.push({
          id: `{{${query.name}.createdByDay}}`,
          label: getEmbeddedLabel(`${query.name} - ${createdByDayLabel}`)
        })
      }
      if (
        query.class === 'tracker:class:TimeSpendReport' &&
        source.template.trimStart().startsWith('xychart-beta') &&
        ['date', 'value'].every((field) => query.fields?.includes(field) === true)
      ) {
        items.push({
          id: `{{${query.name}.hoursByDay}}`,
          label: getEmbeddedLabel(`${query.name} - ${hoursByDayLabel}`)
        })
      }
      return items
    }
    items.push({ id: `{{${query.name}.count}}`, label: getEmbeddedLabel(`${query.name} - ${countLabel}`) })
    if ((query.fields?.length ?? 0) > 0) {
      items.push({
        id: `{% for item in ${query.name} limit:3 %}\n{{item.${query.fields?.[0]}}}\n{% endfor %}`,
        label: getEmbeddedLabel(`${query.name} - ${loopLabel}`)
      })
    }
    for (const field of query.fields ?? []) { items.push({ id: `{{${query.name}.fields.${field}}}`, label: getEmbeddedLabel(`${query.name} - ${field}`) }) }
    return items
  })
  $: availableInsertItems =
    source.transform !== undefined
      ? [
          { id: '{{ result.value | json }}', label: reports.string.ReportTransformResult },
          ...(source.format === 'mermaid'
            ? []
            : [
                {
                  id: '{% for item in result.items %}\n{{item.title}}\n{% endfor %}',
                  label: reports.string.ReportInsertLoop
                }
              ])
        ]
      : insertItems

  function setFormat (format: NonNullable<ReportSource['format']>): void {
    if (format === source.format) return
    const query = queries.find((item) => item.name === source.selectedQuery) ?? queries[0]
    if (source.transform !== undefined) {
      const template =
        format === 'mermaid'
          ? 'mindmap\n  Root'
          : format === 'markdown' && query !== undefined
            ? `{{${query.name}.count}}`
            : ''
      onChange({ ...source, format, transform: undefined, groupBy: undefined, template })
      return
    }
    if (source.queries !== undefined && query !== undefined) {
      if (format === 'mermaid' && query.class !== '') {
        const groupBy = query.groupBy ?? (query.class === 'tracker:class:TimeSpendReport' ? 'value' : 'priority')
        onChange({
          ...source,
          format,
          queries: queries.map((item) => (item === query ? { ...item, groupBy } : item)),
          template: `pie\n{{${query.name}.groups}}`
        })
      } else {
        const isView = format === 'issue-table' || format === 'issue-list'
        const fields =
          isView && (query.fields?.length ?? 0) === 0 && query.class !== ''
            ? query.class === 'tracker:class:TimeSpendReport'
              ? ['attachedTo', 'employee', 'date', 'value', 'description']
              : ['title']
            : query.fields
        onChange({
          ...source,
          format,
          queries: queries.map((item) => (item === query ? { ...item, fields } : item)),
          template:
            format === 'mermaid'
              ? 'mindmap\n  Root'
              : source.format === 'mermaid'
                ? `{{${query.name}.count}}`
                : source.template
        })
      }
      return
    }
    if (format === 'mermaid' && source.class === '') {
      onChange({ ...source, format, groupBy: undefined, template: 'mindmap\n  Root' })
      return
    }
    if (format === 'mermaid') {
      const groupBy = source.groupBy ?? (source.class === 'tracker:class:TimeSpendReport' ? 'value' : 'priority')
      onChange({ ...source, format, groupBy, template: `pie\n{{${source.name}.groups}}` })
      return
    }
    const rest = { ...source }
    delete rest.groupBy
    const isView = format === 'issue-table' || format === 'issue-list'
    const fields =
      isView && (source.fields?.length ?? 0) === 0 && source.class !== ''
        ? source.class === 'tracker:class:TimeSpendReport'
          ? ['attachedTo', 'employee', 'date', 'value', 'description']
          : ['title']
        : source.fields
    onChange({
      ...rest,
      format,
      fields,
      template: source.format === 'mermaid' ? `{{${source.name}.count}}` : source.template
    })
  }

  function insert (value: string): void {
    const input = editorElement.querySelector('textarea')
    if (input === null) return
    input.focus()
    document.execCommand('insertText', false, value)
  }

  function syncHighlight (element: HTMLDivElement): { destroy: () => void } {
    const input = element.querySelector('textarea') as HTMLTextAreaElement
    const highlight = element.querySelector('pre') as HTMLPreElement
    const sync = (): void => {
      highlight.style.width = `${input.clientWidth}px`
      highlight.scrollTop = input.scrollTop
      highlight.scrollLeft = input.scrollLeft
    }
    const observer = new ResizeObserver(sync)
    observer.observe(input)
    input.addEventListener('scroll', sync)
    sync()
    return {
      destroy: () => {
        observer.disconnect()
        input.removeEventListener('scroll', sync)
      }
    }
  }

  async function chooseExample (preset: ReportPreset): Promise<void> {
    const current = ++exampleGeneration
    const original = source
    const example = await createReportPreset(preset)
    if (current !== exampleGeneration || source !== original) return
    const selected = queries.find((query) => query.name === source.selectedQuery) ?? queries[0]
    if (preset === 'pie' && selected?.class === 'tracker:class:TimeSpendReport') {
      example.class = selected.class
      example.groupBy = 'value'
    }
    onChange(applyReportPreset(source, example))
  }

  $: selected =
    source.format === 'table' ? 'issue-table' : source.format === 'text' ? 'markdown' : (source.format ?? 'markdown')
  let quadrantLabel = ''
  let priorityBarsLabel = ''
  let createdByDayLabel = ''
  let hoursByDayLabel = ''
  $: void translate(reports.string.ReportPresetQuadrant, {}, $themeStore.language).then((label) => {
    quadrantLabel = label
  })
  $: void translate(reports.string.ReportPresetPriorityBars, {}, $themeStore.language).then((label) => {
    priorityBarsLabel = label
  })
  $: void translate(reports.string.ReportPresetCreatedByDay, {}, $themeStore.language).then((label) => {
    createdByDayLabel = label
  })
  $: void translate(reports.string.ReportPresetHoursByDay, {}, $themeStore.language).then((label) => {
    hoursByDayLabel = label
  })
</script>

<div class="template-editor">
  {#if showFormat && !frozen}
    <div class="format-row">
      <Label label={reports.string.ReportFormat} />
      <Dropdown
        items={formats}
        {selected}
        placeholder={reports.string.ReportFormat}
        size="small"
        on:selected={(event) => {
          setFormat(event.detail)
        }}
      />
    </div>
  {/if}
  {#if showTemplate}
    <div class="buttons">
      {#if source.format !== 'table' && source.format !== 'issue-table' && source.format !== 'issue-list'}
        <strong><Label label={reports.string.ReportTemplate} /></strong>
        <MenuButton
          items={availableInsertItems}
          label={reports.string.ReportInsert}
          kind="secondary"
          size="small"
          noSelection
          on:selected={(event) => {
            insert(event.detail)
          }}
        />
        {#if !frozen && source.format === 'mermaid'}<MenuButton
            items={exampleItems}
            label={reports.string.ReportPreset}
            kind="secondary"
            size="small"
            noSelection
            on:selected={(event) => {
              void chooseExample(event.detail)
            }}
          />{/if}
      {/if}
      <div class="secondary-actions">
        <Button
          kind="ghost"
          size="small"
          label={reports.string.ReportFormatHelp}
          aria-expanded={showHelp}
          on:click={() => {
            showHelp = !showHelp
          }}
        />
        <slot name="data" />
      </div>
    </div>
    {#if showHelp}
      <div class="help">
        {#if source.transform === undefined}
          <Label
            label={source.format === 'mermaid'
              ? reports.string.ReportHelpMermaid
              : source.format === 'issue-table' || source.format === 'issue-list' || source.format === 'table'
                ? reports.string.ReportHelpView
                : reports.string.ReportHelpMarkdown}
          />
          {#if source.format === 'mermaid'}<p><Label label={reports.string.ReportMermaidDataHelp} /></p>{/if}
          <p><Label label={reports.string.ReportTransformHelp} /></p>
          {#each queries as query}<div>
              {#if source.format === 'mermaid'}{#if query.groupBy !== undefined && query.name === (source.selectedQuery ?? queries[0]?.name)}<code
                    >{'{{' + query.name + '.groups}}'}</code
                  >{:else if source.template
                    .trimStart()
                    .startsWith('quadrantChart') && query.class === 'tracker:class:Issue'}<code
                    >{'{{' + query.name + '.quadrant}}'}</code
                  >{:else if source.template.includes('.createdByDay}}') && query.class === 'tracker:class:Issue'}<code
                    >{'{{' + query.name + '.createdByDay}}'}</code
                  >{:else if source.template.includes('.hoursByDay}}') && query.class === 'tracker:class:TimeSpendReport'}<code
                    >{'{{' + query.name + '.hoursByDay}}'}</code
                  >{:else if source.template
                    .trimStart()
                    .startsWith('xychart-beta') && query.class === 'tracker:class:Issue'}<code
                    >{'{{' + query.name + '.priorityBars}}'}</code
                  >{/if}{:else}<code>{'{{' + query.name + '.count}}'}</code>{#each query.fields ?? [] as field}
                  <code>{'{{' + query.name + '.fields.' + field + '}}'}</code>{/each}{/if}
            </div>{/each}
          {#if source.format !== 'mermaid'}
            {#each queries as query}
              {#if (query.fields?.length ?? 0) > 0}<div>
                  <code>{'{% for item in ' + query.name + ' limit:3 %}'}</code>
                  {#each query.fields ?? [] as field}<code>{'{{item.' + field + '}}'}</code>
                  {/each}<code>&#123;% endfor %&#125;</code>
                </div>{/if}
            {/each}
          {/if}
        {/if}
        {#if source.transform !== undefined}<p><Label label={reports.string.ReportTransformHelp} /></p>
          <p><Label label={reports.string.ReportHistoryHelp} /></p>{/if}
      </div>
    {/if}
    {#if source.format !== 'table' && source.format !== 'issue-table' && source.format !== 'issue-list'}
      <div class="template-input" bind:this={editorElement} use:syncHighlight>
        <TextArea
          aria-label={templateLabel}
          value={source.template}
          rows={4}
          maxRows={14}
          on:input={(event) => {
            onChange({ ...source, template: event.detail })
          }}
        />
        <!-- highlightText escapes the source before returning highlighted HTML. -->
        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
        <pre class="highlight hljs" aria-hidden="true">{@html highlightText(source.template, {
          language: source.format === 'mermaid' ? 'report-mermaid' : 'report-markdown'
        })}</pre>
      </div>
      <Button
        kind="ghost"
        size="small"
        label={reports.string.ReportTransform}
        aria-expanded={showTransform}
        on:click={() => {
          showTransform = !showTransform
        }}
      />
      {#if showTransform}
        <div class="template-input" use:syncHighlight>
          <TextArea
            aria-label={transformLabel}
            value={source.transform ?? ''}
            rows={4}
            maxRows={14}
            on:input={(event) => {
              onChange({ ...source, transform: event.detail || undefined })
            }}
          />
          <!-- highlightText escapes the source before returning highlighted HTML. -->
          <!-- eslint-disable-next-line svelte/no-at-html-tags -->
          <pre class="highlight hljs" aria-hidden="true">{@html highlightText(source.transform ?? '', {
            language: 'javascript'
          })}</pre>
        </div>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .template-editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 0.5rem;
  }
  .format-row,
  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .secondary-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    margin-left: auto;
  }
  .help {
    overflow-wrap: anywhere;
  }
  .template-input {
    position: relative;
    min-width: 0;
  }
  .template-input :global(textarea) {
    font-family: var(--mono-font);
    color: transparent;
  }
  .highlight {
    position: absolute;
    inset: var(--spacing-0_75) auto var(--spacing-0_75) 0;
    box-sizing: border-box;
    margin: 0;
    padding: 0 var(--spacing-1_5);
    overflow: hidden;
    pointer-events: none;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font: 400 0.875rem/1.25rem var(--mono-font);
  }
  .highlight::after {
    content: ' ';
  }
  .highlight :global(span) {
    font-weight: inherit;
    font-style: inherit;
  }
  @media (forced-colors: active) {
    .template-input :global(textarea) {
      color: CanvasText;
    }
    .highlight {
      display: none;
    }
  }
</style>
