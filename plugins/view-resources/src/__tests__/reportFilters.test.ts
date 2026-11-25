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
import type { Class, Doc, Ref, Space } from '@hcengineering/core'
import type { Filter } from '@hcengineering/view'
import view from '../plugin'
import { createReportFilterSession } from '../reportFilters'
import { filtersToQuery } from '../filter'

const mockRemove = jest.fn()

jest.mock('@hcengineering/presentation', () => ({
  getClient: () => ({
    getHierarchy: () => ({
      findAttribute: (_class: string, key: string) => {
        if (key === 'title' || key === 'name') return { label: 'label', type: { _class: 'core:class:TypeString' } }
        if (key === 'status') { return { label: 'status', type: { _class: 'core:class:RefTo', to: 'tracker:class:IssueStatus' } } }
        if (key === 'space') { return { label: 'Project', type: { _class: 'core:class:RefTo', to: 'tracker:class:Project' } } }
        return undefined
      },
      getAllAttributes: () =>
        new Map([['children', { _id: 'collection-id', label: 'Children', type: { _class: 'core:class:Collection' } }]]),
      findClass: () => ({}),
      hasMixin: () => true,
      classHierarchyMixin: () => undefined,
      isDerived: (a: string, b: string) => a === b
    })
  })
}))
jest.mock('../filter', () => ({
  buildFilterKey: (_hierarchy: unknown, _class: string, key: string, attribute: any) => ({
    _class,
    key: key === 'children' ? '_id' : key,
    attribute,
    label: attribute.label,
    component:
      key === 'status'
        ? 'view:component:ObjectFilter'
        : key === 'space'
          ? 'view:component:ValueFilter'
          : 'view:component:StringFilter'
  }),
  getFilterModes: (component: string) =>
    component === 'view:component:ObjectFilter'
      ? { modes: ['view:filter:FilterObjectIn', 'view:filter:FilterObjectNin'] }
      : { modes: ['view:filter:FilterValueIn', 'view:filter:FilterValueNin', 'view:filter:FilterContains'] },
  FilterQuery: { remove: (...args: unknown[]) => mockRemove(...args) },
  filtersToQuery: jest.fn(async (_client, _query, filters) => ({ filters }))
}))

const issue = 'tracker:class:Issue' as Ref<Class<Doc>>
const condition = (key: string, mode: string, value: unknown[], index = 1): Filter => ({
  key: { _class: issue, key, component: 'untrusted', label: 'untrusted', attribute: {} } as unknown as Filter['key'],
  mode: mode as Filter['mode'],
  modes: [],
  value,
  index
})

describe('report filter session', () => {
  beforeEach(() => jest.clearAllMocks())
  it('rebuilds metadata and preserves equality and multiple selected values', async () => {
    const session = createReportFilterSession()
    const filters = [
      condition('title', view.filter.FilterValueIn, [
        ['a', ['a']],
        ['b', ['b']]
      ])
    ]
    const normalized = session.normalize(issue, filters)
    expect(normalized[0].key.component).toBe('view:component:StringFilter')
    expect(normalized[0].value).toEqual(filters[0].value)
    expect(normalized[0].index).toBe(1)
    expect(session.fromEquality(issue, { title: 'a' })[0].value).toEqual([['a', ['a']]])
    await session.query(issue, filters, () => {})
    expect(filtersToQuery).toHaveBeenCalled()
    expect(() => session.normalize(issue, [condition('title', 'view:filter:Unknown', [])])).toThrow(
      'Unsupported report filter mode'
    )
    expect(() => session.normalize(issue, [condition('constructor', view.filter.FilterValueIn, [])])).toThrow(
      'Invalid report filter field'
    )
    expect(() => session.normalize(issue, [filters[0], filters[0]])).toThrow('Duplicate report filter index')
    session.dispose()
  })
  it('isolates nested query indexes and disposes them', async () => {
    const nested = condition('name', view.filter.FilterContains, ['abc'])
    nested.key._class = 'tracker:class:IssueStatus' as Ref<Class<Doc>>
    const filter = condition('status', view.filter.FilterNestedMatch, [], 3)
    filter.nested = nested
    const first = createReportFilterSession()
    const second = createReportFilterSession()
    await first.query(issue, [filter], () => {})
    const firstQuery = (filtersToQuery as jest.Mock).mock.calls[0][2] as Filter[]
    await second.query(issue, [filter], () => {})
    const secondQuery = (filtersToQuery as jest.Mock).mock.calls[1][2] as Filter[]
    expect(firstQuery[0].nested?.index).not.toBe(secondQuery[0].nested?.index)
    await first.query(issue, [filter], () => {})
    expect(((filtersToQuery as jest.Mock).mock.calls[2][2] as Filter[])[0].nested?.index).toBe(
      firstQuery[0].nested?.index
    )
    first.clear()
    expect(mockRemove).toHaveBeenCalledWith(firstQuery[0].nested?.index)
    await first.query(issue, [filter], () => {})
    first.dispose()
    second.dispose()
  })
  it('preserves a project equality and neighboring conditions when editing', async () => {
    const session = createReportFilterSession()
    const filters = session.fromEquality(issue, { space: 'project-ab' as Ref<Space>, title: 'issue' })
    expect(filters[0].mode).toBe(view.filter.FilterValueIn)
    expect(filters[0].value).toEqual([['PROJECT-AB', ['project-ab']]])
    const normalized = session.normalize(issue, filters)
    expect(normalized[1].value).toEqual([['issue', ['issue']]])
    await session.query(issue, normalized, () => {})
    expect(filtersToQuery).toHaveBeenCalledWith(
      expect.anything(),
      {},
      expect.arrayContaining([expect.objectContaining({ value: [['PROJECT-AB', ['project-ab']]] })]),
      expect.any(Function),
      expect.any(Function),
      true
    )
    session.dispose()
  })
  it('restores collection attributes from the model', () => {
    const filter = condition('_id', view.filter.FilterValueIn, [['a', ['a']]])
    Object.assign(filter.key.attribute, { _id: 'collection-id' })
    const session = createReportFilterSession()
    const restored = session.normalize(issue, [filter])
    expect(restored[0].key.key).toBe('_id')
    expect(restored[0].key.attribute.label).toBe('Children')
    session.dispose()
  })
  it('invalidates a pending query on disposal', async () => {
    let finish: (() => void) | undefined
    ;(filtersToQuery as jest.Mock).mockImplementationOnce(
      async (_client, _query, _filters, _update, isActive: () => boolean) => {
        await new Promise<void>((resolve) => {
          finish = resolve
        })
        if (!isActive()) throw new Error('Filter query cancelled')
        return {}
      }
    )
    const session = createReportFilterSession()
    const pending = session.query(issue, [condition('title', view.filter.FilterContains, ['x'])], () => {})
    session.dispose()
    finish?.()
    await expect(pending).rejects.toThrow('Filter query cancelled')
  })
})
