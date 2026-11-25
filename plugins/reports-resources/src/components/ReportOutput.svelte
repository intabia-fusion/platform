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
  import { MessageViewer } from '@hcengineering/presentation'
  import { markdownToMarkup } from '@hcengineering/text-markdown'
  import { getCurrentTheme, isThemeDark } from '@hcengineering/theme'
  import { onDestroy } from 'svelte'
  import type { Doc } from '@hcengineering/core'
  import { translate } from '@hcengineering/platform'
  import reports from '@hcengineering/reports'
  import { Component, Label, themeStore, tooltip } from '@hcengineering/ui'
  import view from '@hcengineering/view'
  import { getResource } from '@hcengineering/platform'
  import mermaid from '@hcengineering/mermaid'

  async function renderReportMermaidDiagram (code: string, theme: string, compactQuadrant = false): Promise<{ svg?: string, error?: { message: string } }> {
    return await (await getResource(mermaid.function.RenderDiagram))(code, theme, compactQuadrant)
  }
  import type { ReportSource } from './reportSource'
  import ReportTable from './ReportTable.svelte'

  export let format: NonNullable<ReportSource['format']> = 'text'
  export let value: string
  export let empty = false
  export let source: ReportSource
  export let rows: Doc[]
  export let diagramWidth: number | null = null
  export let diagramHeight: number | null = null
  export let editable = false
  export let selected = false
  export let preview = false
  export let onResize: (width: number, height: number) => void = () => {}
  export let onRendered: (value: string, error: string | undefined) => void = () => {}

  let generation = 0
  let svg = ''
  let error = ''
  let markdown = ''
  let aspect = 1
  let box: HTMLDivElement
  let resizeLabel = ''
  let size: { width: number, height: number } | undefined
  let drag: { x: number, y: number, width: number, height: number } | undefined
  $: void translate(reports.string.ReportResizeDiagram, {}, $themeStore.language).then((label) => {
    resizeLabel = label
  })

  function resized (width: number, height: number): { width: number, height: number } {
    const maxWidth = box.parentElement?.clientWidth ?? width
    return {
      width: Math.round(Math.min(maxWidth, Math.max(Math.min(160, maxWidth), width))),
      height: Math.round(Math.max(120, Math.min(1200, height)))
    }
  }

  function startResize (event: PointerEvent): void {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const rect = box.getBoundingClientRect()
    drag = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height }
    event.currentTarget instanceof HTMLElement && event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveResize (event: PointerEvent): void {
    if (drag === undefined) return
    size = resized(drag.width + event.clientX - drag.x, drag.height + event.clientY - drag.y)
  }

  function endResize (event: PointerEvent): void {
    if (drag === undefined) return
    if (event.type === 'pointerup' && size !== undefined) onResize(size.width, size.height)
    drag = undefined
    size = undefined
  }

  function resizeKey (event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const rect = box.getBoundingClientRect()
    const next = resized(
      rect.width + (event.key === 'ArrowRight' ? 10 : event.key === 'ArrowLeft' ? -10 : 0),
      rect.height + (event.key === 'ArrowDown' ? 10 : event.key === 'ArrowUp' ? -10 : 0)
    )
    onResize(next.width, next.height)
  }

  async function render (format: NonNullable<ReportSource['format']>, value: string, empty: boolean): Promise<void> {
    const current = ++generation
    error = ''
    svg = ''
    try {
      if (format === 'markdown') markdown = JSON.stringify(markdownToMarkup(value))
      if (format === 'mermaid') {
        onRendered(value, undefined)
        if (empty) {
          onRendered(value, '')
          return
        }
        const result = await renderReportMermaidDiagram(
          value,
          isThemeDark(getCurrentTheme()) ? 'dark' : 'default',
          preview && source.template.includes('.quadrant}}')
        )
        if (current !== generation) return
        if (result.error !== undefined) throw new Error(result.error.message)
        svg = result.svg ?? ''
        const viewBox = new DOMParser()
          .parseFromString(svg, 'image/svg+xml')
          .documentElement.getAttribute('viewBox')
          ?.trim()
          .split(/[\s,]+/)
          .map(Number)
        aspect = viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0 ? viewBox[2] / viewBox[3] : 1
        onRendered(value, '')
      }
    } catch (err) {
      if (current === generation) {
        error = err instanceof Error ? err.message : String(err)
        if (format === 'mermaid') onRendered(value, error)
      }
    }
  }

  $: void render(format, value, empty)
  onDestroy(() => {
    generation++
  })
</script>

{#if error}
  <div role="alert">{error}</div>
{:else if format === 'markdown'}
  {#if markdown}<MessageViewer message={markdown} />{/if}
{:else if format === 'mermaid'}
  {#if svg}
    <div
      class="diagram"
      bind:this={box}
      style:width={size !== undefined ? `${size.width}px` : diagramWidth !== null ? `${diagramWidth}px` : undefined}
      style:height={size !== undefined ? `${size.height}px` : diagramHeight !== null ? `${diagramHeight}px` : undefined}
    >
      <div
        class="painted"
        class:selected={editable && selected}
        style:width={preview
          ? `min(100%, ${18 * aspect}rem, ${30 * aspect}vh)`
          : size !== undefined
            ? `min(100%, ${size.height * aspect}px)`
            : diagramHeight !== null && diagramWidth !== null
              ? `min(100%, ${diagramHeight * aspect}px)`
              : '100%'}
      >
        <img alt="Mermaid" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)} />
        {#if editable}<button
            class="resize"
            aria-label={resizeLabel}
            use:tooltip={{ label: reports.string.ReportResizeDiagram }}
            on:pointerdown={startResize}
            on:pointermove={moveResize}
            on:pointerup={endResize}
            on:pointercancel={endResize}
            on:keydown={resizeKey}
          />{/if}
      </div>
    </div>
    {#if source.template.includes('.quadrant}}')}<div>
        <Label label={reports.string.ReportQuadrantRanges} />
      </div>{/if}
  {:else if empty}
    {#if source.transform !== undefined || /\.(hoursByDay|createdByDay|hoursByMonth|peopleByMonth|openByMonth|closedByMonth)\s*\}\}/.test(source.template)}<Label
        label={reports.string.ReportEmptyRows}
      />{:else}<div>0</div>{/if}
  {/if}
{:else if format === 'table'}
  <ReportTable {source} {rows} />
{:else if (format === 'issue-list' || format === 'issue-table') && source.class !== ''}
  <Component
    is={view.component.ReportViewlet}
    props={{ _class: source.class, fields: source.fields ?? [], rows, format }}
  />
{:else}
  <div class="result">{value}</div>
{/if}

<style>
  .result {
    white-space: pre-wrap;
  }
  .diagram {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    max-width: 100%;
    max-height: 1200px;
  }
  .painted {
    position: relative;
    min-width: 0;
    max-width: 100%;
  }
  .painted.selected {
    outline: 1px dashed var(--theme-divider-color);
    outline-offset: -1px;
  }
  img {
    display: block;
    width: 100%;
    max-width: 100%;
    max-height: 1200px;
  }
  .resize {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 1.5rem;
    height: 1.5rem;
    cursor: nwse-resize;
    touch-action: none;
    background: none;
    border: 0;
  }
  .resize::after {
    content: '';
    position: absolute;
    right: 0.2rem;
    bottom: 0.2rem;
    width: 0.55rem;
    height: 0.55rem;
    background: linear-gradient(
      135deg,
      transparent 52%,
      var(--theme-content-color) 53%,
      var(--theme-content-color) 60%,
      transparent 61%,
      transparent 72%,
      var(--theme-content-color) 73%,
      var(--theme-content-color) 80%,
      transparent 81%
    );
  }
  .resize:focus-visible {
    outline: 2px solid var(--theme-editbox-focus-border);
    outline-offset: 1px;
  }
  @media print {
    .painted.selected {
      outline: none;
    }
    .resize {
      display: none;
    }
  }
</style>
