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
import { Node } from '@tiptap/core'

function parseDimension (value: string | null, max = Infinity): number | null {
  if (value === null) return null
  const number = Number(value)
  return Number.isFinite(number) && number > 0 && number <= max ? number : null
}

export const ReportNode = Node.create({
  name: 'report',
  group: 'block',
  atom: true,
  addAttributes () {
    return {
      source: { default: '', parseHTML: (element) => element.getAttribute('data-source') ?? '' },
      reportId: { default: null, parseHTML: (element) => element.getAttribute('data-report-id') },
      selectedSnapshot: { default: null, parseHTML: (element) => element.getAttribute('data-selected-snapshot') },
      frozenData: { default: null, parseHTML: (element) => element.getAttribute('data-frozen-data') },
      diagramWidth: {
        default: null,
        parseHTML: (element) => parseDimension(element.getAttribute('data-diagram-width'))
      },
      diagramHeight: {
        default: null,
        parseHTML: (element) => parseDimension(element.getAttribute('data-diagram-height'), 1200)
      }
    }
  },
  parseHTML () {
    return [{ tag: 'div[data-type="report"]' }]
  },
  renderHTML ({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-type': 'report',
        'data-source': HTMLAttributes.source,
        ...(HTMLAttributes.reportId != null ? { 'data-report-id': HTMLAttributes.reportId } : {}),
        ...(HTMLAttributes.selectedSnapshot != null
          ? { 'data-selected-snapshot': HTMLAttributes.selectedSnapshot }
          : {}),
        ...(HTMLAttributes.frozenData != null ? { 'data-frozen-data': HTMLAttributes.frozenData } : {}),
        ...(HTMLAttributes.diagramWidth != null ? { 'data-diagram-width': HTMLAttributes.diagramWidth } : {}),
        ...(HTMLAttributes.diagramHeight != null ? { 'data-diagram-height': HTMLAttributes.diagramHeight } : {})
      }
    ]
  }
})
