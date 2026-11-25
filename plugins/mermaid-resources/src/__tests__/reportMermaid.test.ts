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
import { renderReportMermaidDiagram } from '../components/reportMermaid'
import { mermaidConfig } from '../components/mermaidConfig'

const mockInitialize = jest.fn()
const mockRender = jest.fn()
jest.mock(
  'mermaid/dist/mermaid.esm.min.mjs',
  () => ({
    __esModule: true,
    default: { initialize: mockInitialize, render: mockRender }
  }),
  { virtual: true }
)

test('serializes report rendering and leaves the ordinary size limit unchanged', async () => {
  let finish: ((value: { svg: string }) => void) | undefined
  mockRender
    .mockImplementationOnce(
      async () =>
        await new Promise((resolve) => {
          finish = resolve
        })
    )
    .mockResolvedValueOnce({ svg: 'second' })
  const first = renderReportMermaidDiagram('x'.repeat(51000), 'dark')
  const second = renderReportMermaidDiagram('second', 'default')
  await new Promise((resolve) => setImmediate(resolve))
  if (finish === undefined) throw new Error('Render did not start')
  expect(mockInitialize).toHaveBeenCalledTimes(1)
  expect(mockInitialize.mock.calls[0][0].maxTextSize).toBe(1048576)
  expect(mermaidConfig('dark').maxTextSize).toBeUndefined()
  finish({ svg: 'first' })
  expect(await first).toEqual({ svg: 'first' })
  expect(await second).toEqual({ svg: 'second' })
  expect(mockInitialize).toHaveBeenCalledTimes(2)
})

test('does not parse a non-pie SVG', async () => {
  const parser = jest.fn()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser')
  Object.defineProperty(globalThis, 'DOMParser', { configurable: true, value: parser })
  try {
    mockRender.mockResolvedValueOnce({ svg: '<svg aria-roledescription="xychart"><text>pie</text></svg>' })
    expect(await renderReportMermaidDiagram('xychart-beta', 'default')).toEqual({
      svg: '<svg aria-roledescription="xychart"><text>pie</text></svg>'
    })
    expect(parser).not.toHaveBeenCalled()
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'DOMParser')
    else Object.defineProperty(globalThis, 'DOMParser', previous)
  }
})

test('enlarges quadrant labels only in preview', async () => {
  mockRender.mockResolvedValueOnce({ svg: 'preview' }).mockResolvedValueOnce({ svg: 'document' })
  await renderReportMermaidDiagram('quadrantChart', 'default', true)
  expect(mockInitialize.mock.lastCall?.[0].quadrantChart.pointLabelFontSize).toBe(24)
  await renderReportMermaidDiagram('quadrantChart', 'default')
  expect(mockInitialize.mock.lastCall?.[0].quadrantChart.pointLabelFontSize).toBeUndefined()
})

test('keeps evenly spaced date labels and gives the line a contrasting color', async () => {
  const labels = Array.from({ length: 47 }, () => ({ setAttribute: jest.fn() }))
  const line = { setAttribute: jest.fn() }
  const root = {
    getAttribute: () => '0 0 700 500',
    setAttribute: jest.fn(),
    querySelectorAll: (selector: string) => (selector.includes('bottom-axis') ? labels : [line])
  }
  const parser = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser')
  const serializer = Object.getOwnPropertyDescriptor(globalThis, 'XMLSerializer')
  Object.defineProperty(globalThis, 'DOMParser', {
    configurable: true,
    value: class {
      parseFromString (): unknown {
        return { documentElement: root }
      }
    }
  })
  Object.defineProperty(globalThis, 'XMLSerializer', {
    configurable: true,
    value: class {
      serializeToString (): string {
        return 'normalized'
      }
    }
  })
  try {
    mockRender.mockResolvedValueOnce({ svg: '<svg />' })
    expect(await renderReportMermaidDiagram('xychart-beta\nx-axis ["2026-01-01"]\nline [1]', 'default')).toEqual({
      svg: 'normalized'
    })
    expect(
      labels
        .map((label, index) => (label.setAttribute.mock.calls.length === 0 ? index : -1))
        .filter((index) => index >= 0)
    ).toEqual([0, 9, 18, 28, 37, 46])
    expect(line.setAttribute).toHaveBeenCalledWith('stroke', '#1558b0')
    expect(root.setAttribute).toHaveBeenCalledWith('viewBox', '-16 0 732 500')
  } finally {
    if (parser === undefined) Reflect.deleteProperty(globalThis, 'DOMParser')
    else Object.defineProperty(globalThis, 'DOMParser', parser)
    if (serializer === undefined) Reflect.deleteProperty(globalThis, 'XMLSerializer')
    else Object.defineProperty(globalThis, 'XMLSerializer', serializer)
  }
})
