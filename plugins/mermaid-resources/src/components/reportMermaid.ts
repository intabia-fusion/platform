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
//
import type { MermaidConfig } from 'mermaid'
import { mermaidConfig } from './mermaidConfig'

let pending: Promise<unknown> = Promise.resolve()

function normalizeTimeChart (markup: string, code: string, theme: MermaidConfig['theme']): string {
  if (!/^xychart-beta\s/m.test(code) || !/x-axis \["\d{4}-\d{2}/.test(code)) return markup
  const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml')
  const svg = parsed.documentElement
  const viewBox = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  if (viewBox?.length === 4 && viewBox.every(Number.isFinite)) {
    svg.setAttribute('viewBox', `${viewBox[0] - 16} ${viewBox[1]} ${viewBox[2] + 32} ${viewBox[3]}`)
  }
  const labels = Array.from(svg.querySelectorAll('.bottom-axis .label text'))
  const visible = new Set(
    Array.from({ length: Math.min(6, labels.length) }, (_, index) =>
      Math.round((index * (labels.length - 1)) / Math.max(1, Math.min(5, labels.length - 1)))
    )
  )
  labels.forEach((label, index) => {
    if (!visible.has(index)) label.setAttribute('display', 'none')
  })
  for (const path of Array.from(svg.querySelectorAll('.line-plot-0 path'))) {
    path.setAttribute('stroke', theme === 'dark' ? '#75baff' : '#1558b0')
  }
  return new XMLSerializer().serializeToString(svg)
}

function normalizePie (markup: string): string {
  if (!/<svg\b[^>]*\baria-roledescription=(["'])pie\1/.test(markup)) return markup
  const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml')
  const svg = parsed.documentElement
  if (svg.getAttribute('aria-roledescription') !== 'pie') return markup
  const viewBox = svg
    .getAttribute('viewBox')
    ?.split(/[\s,]+/)
    .map(Number)
  const stylesheet = svg.querySelector('style')?.textContent ?? ''
  const legendSize = /\.legend\s+text\s*\{[^}]*font-size:\s*([\d.]+px)/.exec(stylesheet)?.[1]
  const titleSize = /\.pieTitleText\s*\{[^}]*font-size:\s*([\d.]+px)/.exec(stylesheet)?.[1]
  const sliceSize = /\.slice\s*\{[^}]*font-size:\s*([\d.]+px)/.exec(stylesheet)?.[1]
  if (
    svg.localName !== 'svg' ||
    viewBox?.length !== 4 ||
    viewBox.some((value) => !Number.isFinite(value)) ||
    legendSize === undefined ||
    titleSize === undefined ||
    sliceSize === undefined
  ) {
    throw new Error('Invalid pie SVG')
  }
  const sizes = { legend: legendSize, title: titleSize, slice: sliceSize }

  const namespace = 'http://www.w3.org/2000/svg'
  const safeTags = new Set(['svg', 'g', 'circle', 'path', 'rect', 'text'])
  const geometryAttributes = ['viewBox', 'width', 'height', 'x', 'y', 'cx', 'cy', 'r', 'd', 'transform']
  function copy (source: Element, legend: boolean): SVGElement | undefined {
    if (!safeTags.has(source.localName)) return undefined
    const target = document.createElementNS(namespace, source.localName)
    for (const name of geometryAttributes) {
      const value = source.getAttribute(name)
      if (value !== null) target.setAttribute(name, value)
    }
    const isLegend = legend || source.classList.contains('legend')
    if (source.localName === 'text') {
      target.textContent = source.textContent
      target.style.fontSize = source.classList.contains('pieTitleText')
        ? sizes.title
        : isLegend
          ? sizes.legend
          : sizes.slice
      if (
        source.classList.contains('pieTitleText') ||
        /text-anchor:\s*middle/.test(source.getAttribute('style') ?? '')
      ) {
        target.style.textAnchor = 'middle'
      }
    } else {
      for (const child of Array.from(source.children)) {
        const safe = copy(child, isLegend)
        if (safe !== undefined) target.appendChild(safe)
      }
    }
    return target
  }

  const measured = copy(svg, false) as SVGSVGElement
  measured.style.fontFamily = 'var(--font-family)'
  measured.style.fontSize = '16px'
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none'
  host.appendChild(measured)
  document.body.appendChild(host)
  try {
    const bounds = measured.getBBox()
    const left = Math.min(viewBox[0], bounds.x - 16)
    const top = Math.min(viewBox[1], bounds.y - 16)
    const right = Math.max(viewBox[0] + Math.min(viewBox[2], viewBox[3]), bounds.x + bounds.width + 16)
    const bottom = Math.max(viewBox[1] + viewBox[3], bounds.y + bounds.height + 16)
    svg.setAttribute('viewBox', `${left} ${top} ${right - left} ${bottom - top}`)
    svg.setAttribute('width', String(right - left))
    svg.setAttribute('height', String(bottom - top))
    return new XMLSerializer().serializeToString(svg)
  } finally {
    host.remove()
  }
}

export async function renderReportMermaidDiagram (
  code: string,
  theme: MermaidConfig['theme'],
  compactQuadrant = false
): Promise<{ svg?: string, error?: { message: string } }> {
  const result = pending.then(async () => {
    const mermaid: typeof import('mermaid').default =
      // @ts-expect-error The separate bundled entry isolates config and has no declaration.
      (await import(/* webpackChunkName: "report-mermaid" */ 'mermaid/dist/mermaid.esm.min.mjs')).default
    const config = mermaidConfig(theme, 1048576)
    if (compactQuadrant) {
      config.quadrantChart = {
        ...config.quadrantChart,
        pointLabelFontSize: 24,
        xAxisLabelFontSize: 20,
        yAxisLabelFontSize: 20
      }
    }
    mermaid.initialize(config)
    try {
      const svg = (await mermaid.render(`report-mermaid-${Math.random().toString(36).substring(2, 9)}`, code)).svg
      return { svg: normalizeTimeChart(normalizePie(svg), code, theme) }
    } catch (err) {
      return { error: { message: err instanceof Error ? err.message : String(err) } }
    }
  })
  pending = result.then(
    () => undefined,
    () => undefined
  )
  return await result
}
