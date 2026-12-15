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

import core, { type AnyAttribute, type Class, type Doc, type Ref, type TxOperations } from '@hcengineering/core'
import { getResource } from '@hcengineering/platform'
import { buildSortRules, hasSortRules, SortRulesSubscription } from '../sortRules'
import { sortCategories } from '../utils'
import { CategoryQuery } from '../viewOptions'

// The real modules pull the UI and a live client in; `hasSortRules` only reads the model.
jest.mock('@hcengineering/presentation', () => ({
  getAttributePresenterClass: (_hierarchy: any, type: any) => ({
    attrClass: type.to ?? type._class,
    category: 'attribute'
  })
}))
jest.mock('@hcengineering/platform', () => ({
  ...jest.requireActual('@hcengineering/platform'),
  getResource: jest.fn()
}))
jest.mock('../utils', () => ({ sortCategories: jest.fn() }))
jest.mock('../viewOptions', () => ({ CategoryQuery: { remove: jest.fn() } }))

const classRef = (id: string): Ref<Class<Doc>> => id as Ref<Class<Doc>>

function makeClient (
  attr: AnyAttribute,
  modelDocs: Array<{ _id: string }> = [],
  allValues = false,
  preferLiveValues = false
): TxOperations {
  return {
    getHierarchy: () => ({
      findAttribute: () => attr,
      // A class is derived from itself; a type class is derived from `core.class.Type`.
      isDerived: (from: Ref<Class<Doc>>, of: Ref<Class<Doc>>) => from === of || of === core.class.Type,
      classHierarchyMixin: () =>
        allValues
          ? { func: 'test:function:AllValues', ...(preferLiveValues ? { preferLiveValues: true } : {}) }
          : undefined
    }),
    getModel: () => ({
      findAllSync: () => modelDocs
    })
  } as unknown as TxOperations
}

describe('hasSortRules', () => {
  const issue = classRef('tracker:class:Issue')
  const target = classRef('test:class:Target')

  it('does not build rules for an enum: it keeps its declaration order', () => {
    const attr = { type: { _class: core.class.EnumOf, of: 'test:enum:Severity' } } as unknown as AnyAttribute
    expect(hasSortRules(makeClient(attr), issue, 'severity')).toBe(false)
  })

  it('builds rules for a reference whose values are in the model', () => {
    const attr = { type: { _class: core.class.RefTo, to: target } } as unknown as AnyAttribute
    expect(hasSortRules(makeClient(attr, [{ _id: 'test:doc:a' }]), issue, 'target')).toBe(true)
  })

  it('leaves a reference without model values and without its own values to the plain sort', () => {
    const attr = { type: { _class: core.class.RefTo, to: target } } as unknown as AnyAttribute
    expect(hasSortRules(makeClient(attr), issue, 'target')).toBe(false)
  })

  // A milestone or a component lives in the workspace, so the model is empty; without the
  // workspace values the sort falls back to the refs and orders issues by id instead of by name.
  it('builds rules for a reference that names its own values', () => {
    const attr = { type: { _class: core.class.RefTo, to: target } } as unknown as AnyAttribute
    expect(hasSortRules(makeClient(attr, [], true), issue, 'target')).toBe(true)
  })
})

describe('buildSortRules live values', () => {
  it('uses preferred live values even when values exist in the model', async () => {
    const attr = { type: { _class: core.class.RefTo, to: classRef('test:class:Target') } } as unknown as AnyAttribute
    const client = makeClient(attr, [{ _id: 'stale' }], true, true)
    const allValues = jest.fn(async () => ['current'])
    jest.mocked(getResource).mockResolvedValue(allValues as never)
    jest.mocked(sortCategories).mockImplementation(async (_client, _class, _space, values) => values)
    const result = await buildSortRules(
      client,
      classRef('tracker:class:Issue'),
      'kind',
      1,
      undefined,
      undefined,
      new SortRulesSubscription(jest.fn())
    )
    expect(result?.cases.map((value) => value.query)).toEqual(['current'])
    expect(allValues).toHaveBeenCalledTimes(1)
  })

  it('uses model values for a status with an ordinary all-values function', async () => {
    const attr = { type: { _class: core.class.RefTo, to: core.class.Status } } as unknown as AnyAttribute
    const client = makeClient(attr, [{ _id: 'model-status' }], true)
    jest.mocked(getResource).mockClear()
    jest.mocked(sortCategories).mockImplementation(async (_client, _class, _space, values) => values)
    const result = await buildSortRules(
      client,
      classRef('tracker:class:Issue'),
      'status',
      1,
      undefined,
      undefined,
      new SortRulesSubscription(jest.fn())
    )
    expect(result?.cases.map((value) => value.query)).toEqual(['model-status'])
    expect(getResource).not.toHaveBeenCalled()
  })

  it('rebuilds the ordering after a live update and reuses the query', async () => {
    const issue = classRef('tracker:class:Issue')
    const attr = { type: { _class: core.class.RefTo } } as unknown as AnyAttribute
    const client = makeClient(attr, [{ _id: 'stale' }], true, true)
    let notify = (): void => {}
    let names = ['a', 'b']
    const allValues = jest.fn(async (_query: unknown, onUpdate: () => void, _id: unknown) => {
      notify = onUpdate
      return ['a', 'b']
    })
    jest.mocked(getResource).mockResolvedValue(allValues as never)
    jest
      .mocked(sortCategories)
      .mockImplementation(async (_client, _class, _space, values) =>
        [...values].sort((a, b) => names.indexOf(a) - names.indexOf(b))
      )
    const remove = jest.spyOn(CategoryQuery, 'remove')
    const update = jest.fn()
    const subscription = new SortRulesSubscription(update)
    const first = await buildSortRules(client, issue, 'component', 1, undefined, undefined, subscription)
    names = ['b', 'a']
    notify()
    expect(update).toHaveBeenCalledTimes(1)
    const second = await buildSortRules(client, issue, 'component', 1, undefined, undefined, subscription)
    expect(first?.cases.map((value) => value.query)).toEqual(['a', 'b'])
    expect(second?.cases.map((value) => value.query)).toEqual(['b', 'a'])
    expect(allValues.mock.calls[0][2]).toBe(allValues.mock.calls[1][2])
    subscription.destroy()
    expect(remove).toHaveBeenCalledWith(subscription.id)
    remove.mockRestore()
    notify()
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('removes a query created after the subscription was destroyed', async () => {
    const issue = classRef('tracker:class:Issue')
    const attr = { type: { _class: core.class.RefTo } } as unknown as AnyAttribute
    const client = makeClient(attr, [], true)
    let complete: (values: string[]) => void = () => {}
    const allValues = jest.fn(
      async () =>
        await new Promise<string[]>((resolve) => {
          complete = resolve
        })
    )
    jest.mocked(getResource).mockResolvedValue(allValues as never)
    const remove = jest.spyOn(CategoryQuery, 'remove')
    const subscription = new SortRulesSubscription(jest.fn())
    const pending = buildSortRules(client, issue, 'component', 1, undefined, undefined, subscription)
    await Promise.resolve()
    expect(allValues).toHaveBeenCalledTimes(1)
    subscription.destroy()
    complete([])
    await pending
    expect(remove).toHaveBeenCalledTimes(2)
    expect(remove).toHaveBeenLastCalledWith(subscription.id)
    remove.mockRestore()
  })
})
