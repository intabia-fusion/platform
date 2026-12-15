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

import core, {
  generateId,
  type AnyAttribute,
  type Class,
  type Doc,
  type Ref,
  type SortingOrder,
  type SortingRules,
  type Space,
  type TxOperations
} from '@hcengineering/core'
import { getResource } from '@hcengineering/platform'
import { getAttributePresenterClass } from '@hcengineering/presentation'
import view, { type ViewletDescriptor } from '@hcengineering/view'
import { sortCategories } from './utils'
import { CategoryQuery } from './viewOptions'

export class SortRulesSubscription {
  readonly id = generateId<Doc>()
  private destroyed = false

  constructor (private readonly update: () => void) {}

  onUpdate = (): void => {
    if (!this.destroyed) this.update()
  }

  destroy (): void {
    this.destroyed = true
    CategoryQuery.remove(this.id)
  }

  get active (): boolean {
    return !this.destroyed
  }
}

type ValuesSource = 'model' | 'allValues' | undefined

// An enum keeps its declaration order: the server and the client already sort it by that order, and its
// values have no presentation order of their own.
function valuesSource (client: TxOperations, attr: AnyAttribute, attrClass: Ref<Class<Doc>>): ValuesSource {
  if (attr.type._class === core.class.EnumOf) return undefined
  // A dictionary living in the workspace (a milestone or a component) has no documents in
  // the model, so `model` cannot feed the rules. Without its own values the field would fall back to
  // the raw refs and sort by id, not by name.
  const allValues = client.getHierarchy().classHierarchyMixin(attrClass, view.mixin.AllValuesFunc)
  if (allValues?.preferLiveValues === true) return 'allValues'
  if (attr.type._class === core.class.RefTo && client.getModel().findAllSync(attrClass, {}).length > 0) return 'model'
  return allValues !== undefined ? 'allValues' : undefined
}

async function getValues (
  client: TxOperations,
  attr: AnyAttribute,
  attrClass: Ref<Class<Doc>>,
  source: ValuesSource,
  space: Ref<Space> | undefined,
  subscription: SortRulesSubscription
): Promise<any[]> {
  const model = client.getModel()
  if (source === 'model') {
    return model.findAllSync(attrClass, {}).map((it) => it._id)
  }
  if (source === 'allValues') {
    const mixin = client.getHierarchy().classHierarchyMixin(attrClass, view.mixin.AllValuesFunc)
    if (mixin === undefined) return []
    const func = await getResource(mixin.func)
    if (!subscription.active) return []
    try {
      const values = await func(undefined, subscription.onUpdate, subscription.id, attr, space)
      return values !== undefined ? [...values] : []
    } finally {
      if (!subscription.active) CategoryQuery.remove(subscription.id)
    }
  }
  return []
}

/**
 * @public
 */
export function hasSortRules (client: TxOperations, _class: Ref<Class<Doc>>, key: string): boolean {
  const hierarchy = client.getHierarchy()
  const attr = hierarchy.findAttribute(_class, key)
  if (attr === undefined) return false
  const attrClass = getAttributePresenterClass(hierarchy, attr.type).attrClass
  return valuesSource(client, attr, attrClass) !== undefined
}

/**
 * @public
 */
export async function buildSortRules (
  client: TxOperations,
  _class: Ref<Class<Doc>>,
  key: string,
  order: SortingOrder,
  space: Ref<Space> | undefined,
  viewletDescriptorId: Ref<ViewletDescriptor> | undefined,
  subscription: SortRulesSubscription
): Promise<SortingRules<any> | undefined> {
  const hierarchy = client.getHierarchy()
  const attr = hierarchy.findAttribute(_class, key)
  if (attr === undefined) return undefined
  const attrClass = getAttributePresenterClass(hierarchy, attr.type).attrClass
  const source = valuesSource(client, attr, attrClass)
  if (source === undefined) return undefined

  const values = await getValues(client, attr, attrClass, source, space, subscription)
  if (values.length === 0) return undefined

  const ordered = await sortCategories(client, attrClass, space, values, viewletDescriptorId)

  const seen = new Set<string>()
  const cases: SortingRules<any>['cases'] = []
  for (const value of ordered) {
    if (value === undefined || value === null) continue
    const id = String(value)
    if (seen.has(id)) continue
    seen.add(id)
    cases.push({ query: value, index: cases.length })
  }
  if (cases.length === 0) return undefined
  return { order, default: cases.length, cases }
}
