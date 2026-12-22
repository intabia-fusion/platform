//
// Copyright © 2024 Hardcore Engineering Inc.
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

import { Mixin, Type, type Class, type Client, type Doc, type Ref, type Role, type Space } from '@hcengineering/core'
import type { Asset, IntlString, Plugin, Resource } from '@hcengineering/platform'

import { plugin } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import { ActionCategory, Viewlet, type Action, type KeyFilter } from '@hcengineering/view'
import type { ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import type { DocumentSpaceType, DocumentSpaceTypeDescriptor } from '@hcengineering/controlled-documents'
import { Product, ProductVersion, ProductVersionState } from './types'

/** @public */
export const productsId = 'products' as Plugin

/** @public */
export const productsPlugin = plugin(productsId, {
  role: {
    QARA: '' as Ref<Role>,
    Manager: '' as Ref<Role>,
    QualifiedUser: '' as Ref<Role>
  },
  action: {
    DeleteProductVersion: '' as Ref<Action<Doc, any>>
  },
  function: {
    GetVisibleFilters: '' as Resource<(filters: KeyFilter[], space?: Ref<Space>) => Promise<KeyFilter[]>>,
    CanDeleteProductVersion: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    ProductIdentifierProvider: '' as Resource<<T extends Doc>(client: Client, ref: Ref<T>, doc?: T) => Promise<string>>
  },
  completion: {
    ProductQuery: '' as Resource<ObjectSearchFactory>,
    ProductQueryCategory: '' as Ref<ObjectSearchCategory>
  },
  app: {
    Products: '' as Ref<Doc>
  },
  icon: {
    Product: '' as Asset,
    ProductVersion: '' as Asset,
    ProductsApplication: '' as Asset
  },
  class: {
    Product: '' as Ref<Class<Product>>,
    ProductVersion: '' as Ref<Class<ProductVersion>>,
    TypeProductVersionState: '' as Ref<Class<Type<ProductVersionState>>>
  },
  mixin: {
    ProductTypeData: '' as Ref<Mixin<Product>>
  },
  string: {
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString,
    Product: '' as IntlString,
    Products: '' as IntlString,
    ProductsApplication: '' as IntlString,
    ProductNamePlaceholder: '' as IntlString,
    ProductDescriptionPlaceholder: '' as IntlString,
    ProductVersion: '' as IntlString,
    ProductVersions: '' as IntlString,
    ProductVersionDescriptionPlaceholder: '' as IntlString,
    ProductVersionParent: '' as IntlString,
    ProductVersionState: '' as IntlString,
    SearchProduct: '' as IntlString,
    CreateProduct: '' as IntlString,
    CreateProductVersion: '' as IntlString,
    NoProductVersionParent: '' as IntlString,
    NoProductVersions: '' as IntlString,
    CreateDialogClose: '' as IntlString,
    CreateDialogCloseNote: '' as IntlString,
    Description: '' as IntlString,
    Icon: '' as IntlString,
    Color: '' as IntlString,
    Major: '' as IntlString,
    Minor: '' as IntlString,
    Patch: '' as IntlString,
    Codename: '' as IntlString,
    Private: '' as IntlString,
    Public: '' as IntlString,
    Members: '' as IntlString,
    ProductVersionStateActive: '' as IntlString,
    ProductVersionStateReleased: '' as IntlString,
    ChangeControl: '' as IntlString,
    ChangeSeverity: '' as IntlString
  },
  category: {
    Products: '' as Ref<ActionCategory>
  },
  component: {
    ProductSearchIcon: '' as AnyComponent,
    EditProduct: '' as AnyComponent,
    EditProductVersion: '' as AnyComponent,
    CreateProduct: '' as AnyComponent,
    ProductPresenter: '' as AnyComponent,
    NewProductHeader: '' as AnyComponent,
    CreateProductVersion: '' as AnyComponent,
    ChangeControlInlineEditor: '' as AnyComponent,
    ProductVersionPresenter: '' as AnyComponent,
    ProductVersionInlineEditor: '' as AnyComponent,
    ProductVersionsEditor: '' as AnyComponent,
    ProductVersionsPresenter: '' as AnyComponent,
    ProductVersionStateEditor: '' as AnyComponent,
    ProductVersionStatePresenter: '' as AnyComponent,
    ProductVersionVersionPresenter: '' as AnyComponent
  },
  ids: {
    NoParentVersion: '' as Ref<ProductVersion>
  },
  spaceType: {
    ProductType: '' as Ref<DocumentSpaceType>
  },
  spaceTypeDescriptor: {
    ProductType: '' as Ref<DocumentSpaceTypeDescriptor>
  },
  viewlet: {
    TableProduct: '' as Ref<Viewlet>,
    TableProductVersion: '' as Ref<Viewlet>
  }
})

/**
 * @public
 */
export default productsPlugin
