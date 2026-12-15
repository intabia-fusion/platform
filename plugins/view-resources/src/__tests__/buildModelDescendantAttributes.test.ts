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

import type { AnyAttribute, Class, Client, Doc, Lookup, Ref, Type } from '@hcengineering/core'
import { injectDescendantAttributes } from '../descendantAttributes'

test('injects each saved descendant key once and preserves its first class', () => {
  const firstClass = 'test:class.First' as Ref<Class<Doc>>
  const secondClass = 'test:class.Second' as Ref<Class<Doc>>
  const result = injectDescendantAttributes(
    ['title'],
    [
      { _class: firstClass, key: 'name' },
      { _class: secondClass, key: 'name' },
      { _class: secondClass, key: 'title' }
    ]
  )

  expect(result).toEqual([
    'title',
    { key: 'name', displayProps: { key: 'name', _class: firstClass, compression: true, custom: true } }
  ])
})

test('maps saved keys before removing duplicates', () => {
  const fileClass = 'test:class.File' as Ref<Class<Doc>>
  const result = injectDescendantAttributes(
    ['title'],
    [
      { _class: fileClass, key: 'file' },
      { _class: fileClass, key: 'version' }
    ],
    { file: '$lookup.file.version', version: '$lookup.file.version' }
  )

  expect(result).toEqual([
    'title',
    {
      key: '$lookup.file.version',
      displayProps: { key: '$lookup.file.version', _class: fileClass, compression: true, custom: true }
    }
  ])
})

const presenterStub = { name: 'stub-presenter' }

jest.mock('@hcengineering/platform', () => ({
  ...jest.requireActual('@hcengineering/platform'),
  getResource: jest.fn(async () => presenterStub),
  getMetadata: jest.fn(() => undefined),
  translate: jest.fn(async (id: string) => id),
  getEmbeddedLabel: jest.fn((value: string) => value)
}))

jest.mock('@hcengineering/presentation', () => ({
  __esModule: true,
  default: { class: {}, mixin: {}, string: {}, component: {} },
  createQuery: jest.fn(() => ({ query: jest.fn(), unsubscribe: jest.fn() })),
  getClient: jest.fn(),
  getFiltredKeys: jest.fn(),
  getRawLiveQuery: jest.fn(),
  hasResource: jest.fn(() => true),
  isCollectionAttr: jest.fn(() => false),
  // Types only carry their own class here, so the category stays 'attribute'.
  getAttributePresenterClass: (hierarchy: unknown, type: Type<any>) => ({
    attrClass: type._class,
    category: 'attribute'
  })
}))

jest.mock('@hcengineering/ui', () => ({
  ErrorPresenter: { name: 'error-presenter' },
  getColorNumberByText: jest.fn(),
  getCurrentResolvedLocation: jest.fn(),
  getPanelURI: jest.fn(),
  getPlatformColorForText: jest.fn(),
  locationToUrl: jest.fn(),
  navigate: jest.fn(),
  resolvedLocationStore: { subscribe: jest.fn(() => () => {}) }
}))

jest.mock('@hcengineering/contact', () => ({
  getAllSocialStringsByPersonRef: jest.fn(),
  getCurrentEmployee: jest.fn()
}))

describe('buildModel descendant attributes', () => {
  const parentClass = 'test:class.Parent' as Ref<Class<Doc>>
  const childClass = 'test:class.Child' as Ref<Class<Doc>>
  const versionClass = 'test:class.FileVersion' as Ref<Class<Doc>>
  const typeRef = 'test:class.TypeString' as Ref<Class<Doc>>

  const childAttribute: AnyAttribute = {
    _id: 'test:attribute:Child.childName',
    name: 'childName',
    label: 'Child name',
    type: { _class: typeRef },
    attributeOf: childClass,
    hidden: false,
    readonly: false,
    typeOf: []
  } as unknown as AnyAttribute
  const versionAttribute = { ...childAttribute, name: 'version', attributeOf: versionClass }

  const hierarchy = {
    isDerived: jest.fn(() => false),
    getAttribute: jest.fn((_class: Ref<Class<Doc>>, key: string) => {
      if (_class === childClass && key === 'childName') return childAttribute
      if (_class === versionClass && key === 'version') return versionAttribute
      throw new Error(`attribute not found: ${_class}.${key}`)
    }),
    findAttribute: jest.fn((_class: Ref<Class<Doc>>, key: string) => {
      if (_class === childClass && key === 'childName') return childAttribute
      if (_class === versionClass && key === 'version') return versionAttribute
      return undefined
    }),
    classHierarchyMixin: jest.fn(() => ({ presenter: 'test:resource:Presenter' })),
    getClass: jest.fn(() => ({ label: 'Child' }))
  }

  const client = {
    getHierarchy: () => hierarchy,
    getModel: () => ({ findAllSync: () => [] })
  } as unknown as Client

  beforeEach(() => {
    jest.clearAllMocks()
  })

  beforeAll(() => {
    // utils.ts reads saved viewlets from localStorage on import
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: jest.fn(() => null),
        setItem: jest.fn(),
        removeItem: jest.fn(),
        clear: jest.fn()
      },
      configurable: true,
      writable: true
    })
  })

  it('resolves the presenter for the descendant class from displayProps._class', async () => {
    const { buildModel } = await import('../utils')
    const model = await buildModel({
      client,
      _class: parentClass,
      keys: [{ key: 'childName', displayProps: { _class: childClass } }]
    })

    expect(model).toHaveLength(1)
    expect(model[0].key).toBe('childName')
    expect(model[0].presenter).toBe(presenterStub)
    expect(hierarchy.getAttribute).toHaveBeenCalledWith(childClass, 'childName')
    expect(hierarchy.getAttribute).not.toHaveBeenCalledWith(parentClass, 'childName')
    expect(model[0].castRequest).toBeUndefined()
  })

  it('resolves and sorts a mapped lookup by its full key', async () => {
    const { buildModel } = await import('../utils')
    const key = '$lookup.file.version'
    const model = await buildModel({
      client,
      _class: parentClass,
      keys: [{ key, displayProps: { key, _class: childClass } }],
      lookup: { file: versionClass } as unknown as Lookup<Doc>
    })

    expect(model).toHaveLength(1)
    expect(model[0]).toMatchObject({ key, sortingKey: key, presenter: presenterStub, isLookup: true })
  })

  it('skips a descendant attribute the model cannot render', async () => {
    const { buildModel } = await import('../utils')
    const model = await buildModel({
      client,
      _class: parentClass,
      keys: [
        { key: 'childName', displayProps: { _class: childClass } },
        // No presenter on the class and no attribute with that name on it
        { key: 'parent', displayProps: { _class: childClass } }
      ]
    })

    expect(model).toHaveLength(1)
    expect(model[0].key).toBe('childName')
  })
})
