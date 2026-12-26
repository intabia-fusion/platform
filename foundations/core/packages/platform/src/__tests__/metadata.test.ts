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

import type { Asset, Resource } from '..'
import { getMetadata, loadAssets, loadMetadata, setMetadata } from '..'
import ui, { type AnyComponent } from '../ui'

describe('asset metadata', () => {
  it('resolves aliases registered before their target, preserving both ids', () => {
    const alias = 'test:icon:Alias' as Asset
    const direct = 'test:icon:Direct' as Asset

    loadAssets({ alias, direct }, { alias: { asset: ui.icon.Document }, direct: 'test.svg#custom' })
    expect(ui.icon.Document).toBe('ui:icon:Document')
    expect(ui.string.Ok).toBe('ui:string:Ok')
    expect(getMetadata(alias)).toBeUndefined()
    expect(getMetadata(direct)).toBe('test.svg#custom')

    loadMetadata({ Document: ui.icon.Document }, { Document: 'kit.svg#document' })
    expect(getMetadata(alias)).toBe('kit.svg#document')
    setMetadata(ui.icon.Document, 'new-kit.svg#document')
    expect(getMetadata(alias)).toBe('new-kit.svg#document')
    loadMetadata({ alias }, { alias: 'overridden.svg#document' })
    expect(getMetadata(alias)).toBe('overridden.svg#document')
  })

  it('checks completeness and rejects cycles', () => {
    const first = 'test:icon:First' as Asset
    const second = 'test:icon:Second' as Asset

    expect(() => {
      // @ts-expect-error Missing icon must also fail at runtime for JavaScript callers.
      loadAssets({ first, second }, { first: 'test.svg#first' })
    }).toThrow('no metadata provided')
    loadAssets({ second }, { second: { asset: first } })
    expect(() => {
      loadAssets({ first }, { first: { asset: second } })
    }).toThrow('Cyclic asset alias')
    expect(getMetadata(second)).toBe('test.svg#first')
  })

  it('keeps standalone component references distinct from other resources', () => {
    const componentIsFunction: AnyComponent extends Resource<() => void> ? true : false = false
    const functionIsComponent: Resource<() => void> extends AnyComponent ? true : false = false
    expect(componentIsFunction).toBe(false)
    expect(functionIsComponent).toBe(false)
  })
})
