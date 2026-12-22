//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2022 Hardcore Engineering Inc.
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

import { Class, Doc, Ref, type Client } from '@hcengineering/core'
import type { Asset, IntlString, Plugin, Resource, StatusCode } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { Action, ActionCategory, ViewAction, Viewlet } from '@hcengineering/view'
import { plugin } from '@hcengineering/platform'

import type { Category, Product, Variant } from './model'

export type { Category, Product, Variant } from './model'

/**
 * @public
 */
export const inventoryId = 'inventory' as Plugin

/**
 * @public
 */
const inventory = plugin(inventoryId, {
  function: {
    ProductIdProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    CategoryIdProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>
  },
  viewlet: {
    TableProduct: '' as Ref<Viewlet>
  },
  component: {
    Categories: '' as AnyComponent,
    CreateProduct: '' as AnyComponent,
    EditProduct: '' as AnyComponent,
    CategoryPresenter: '' as AnyComponent,
    CategoryRefPresenter: '' as AnyComponent,
    Variants: '' as AnyComponent,
    ProductPresenter: '' as AnyComponent,
    VariantPresenter: '' as AnyComponent
  },
  category: {
    Inventory: '' as Ref<ActionCategory>
  },
  actionImpl: {
    CreateSubcategory: '' as ViewAction
  },
  action: {
    CreateSubcategory: '' as Ref<Action>
  },
  string: {
    Categories: '' as IntlString,
    Category: '' as IntlString,
    CategoryCreateLabel: '' as IntlString,
    CreateCategory: '' as IntlString,
    CreateSubcategory: '' as IntlString,
    Inventory: '' as IntlString,
    ProductCreateLabel: '' as IntlString,
    CreateProduct: '' as IntlString,
    Products: '' as IntlString,
    Product: '' as IntlString,
    SKU: '' as IntlString,
    Variant: '' as IntlString,
    Variants: '' as IntlString,
    NoVariantsForProduct: '' as IntlString,
    CreateVariant: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString
  },
  status: {
    CategoryRequired: '' as StatusCode,
    NameRequired: '' as StatusCode
  },
  class: {
    Product: '' as Ref<Class<Product>>,
    Category: '' as Ref<Class<Category>>,
    Variant: '' as Ref<Class<Variant>>
  },
  icon: {
    InventoryApplication: '' as Asset,
    Products: '' as Asset,
    Categories: '' as Asset,
    Variant: '' as Asset
  },
  global: {
    // Global category root, if not attached to some other object.
    Category: '' as Ref<Category>
  },
  app: {
    Inventory: '' as Ref<Doc>
  }
})

export default inventory
