//
// Copyright © 2020 Anticrm Platform Contributors.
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

import core, { DOMAIN_MODEL } from '@hcengineering/core'
import type {
  AccountRole,
  BlobMetadata,
  DocumentQuery,
  Blob as PlatformBlob,
  Space,
  Tx,
  Class,
  Doc,
  Mixin,
  Ref
} from '@hcengineering/core'
import { Mixin as ModelMixin, Prop, Type, TypeRef, TypeString, type Builder } from '@hcengineering/model'
import type { Asset, IntlString, Resource } from '@hcengineering/platform'
import type { AnyComponent, ComponentExtensionId } from '@hcengineering/platform/ui'
// Import plugin directly to prevent .svelte components to being exposed to type typescript.
import presentation from './presentation'
// Import types to prevent .svelte components to being exposed to type typescript.
import type {
  ComponentExt,
  CreateExtensionKind,
  DocAttributeRule,
  DocCreateAnalyticsPropsFunction,
  DocCreateFunction,
  FileOrBlob,
  ObjectSearchContext,
  ObjectSearchFactory,
  PresentationMiddlewareCreator,
  ComponentPointExtension
} from './presentation'

export { default, presentationId } from './presentation'
export type {
  CreateExtensionKind,
  DocCreateAnalyticsPropsFunction,
  DocCreateExtension,
  DocCreateFunction,
  ObjectSearchCategory,
  ObjectSearchFactory
} from './presentation'

export interface TObjectSearchCategory extends Doc {}
@Type(presentation.class.ObjectSearchCategory, core.class.Doc, DOMAIN_MODEL)
export abstract class TObjectSearchCategory {
  declare label: IntlString

  declare icon: Asset

  declare title: IntlString

  declare context: ObjectSearchContext[]

  // Query for documents with pattern
  declare query: Resource<ObjectSearchFactory>

  declare classToSearch?: Ref<Class<Doc>>

  declare includeChilds?: boolean

  declare priority?: number
}

export interface TPresentationMiddlewareFactory extends Doc {}
@Type(presentation.class.PresentationMiddlewareFactory, core.class.Doc, DOMAIN_MODEL)
export abstract class TPresentationMiddlewareFactory {
  declare createPresentationMiddleware: Resource<PresentationMiddlewareCreator>
}

export interface TComponentPointExtension extends Doc, ComponentExt {}
@Type(presentation.class.ComponentPointExtension, core.class.Doc, DOMAIN_MODEL)
export abstract class TComponentPointExtension {
  // Extension point we should extend.
  declare extension: ComponentExtensionId

  declare accessLevel?: AccountRole
}

export interface TDocCreateExtension extends Doc {}
@Type(presentation.class.DocCreateExtension, core.class.Doc, DOMAIN_MODEL)
export abstract class TDocCreateExtension {
  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare ofClass: Ref<Class<Doc>>

  declare components: Partial<Record<CreateExtensionKind, AnyComponent>>

  declare apply: Resource<DocCreateFunction>

  declare getAnalyticsProps?: Resource<DocCreateAnalyticsPropsFunction>
}

export interface TDocRules extends Doc {}
@Type(presentation.class.DocRules, core.class.Doc, DOMAIN_MODEL)
export abstract class TDocRules {
  // Could be mixin, will be applied if mixin will be set for document.
  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare ofClass: Ref<Class<Doc>>

  // attribute modification rules
  declare fieldRules: DocAttributeRule[]

  // Check if document create is allowed for project based on query.
  declare createRule?: {
    // If query matched, document create is disallowed.
    disallowQuery: DocumentQuery<Space>
    mixin?: Ref<Mixin<Space>>
  }
}

export interface TFilePreviewExtension extends ComponentPointExtension {}
@Type(presentation.class.FilePreviewExtension, presentation.class.ComponentPointExtension)
export abstract class TFilePreviewExtension {
  @Prop(TypeString(), presentation.string.ContentType)
  declare contentType: string | string[]

  declare alignment?: string

  declare metadataProvider?: Resource<(file: FileOrBlob, blob: Ref<PlatformBlob>) => Promise<BlobMetadata | undefined>>

  // Extension is only available if this checker returns true
  declare availabilityChecker?: Resource<() => Promise<boolean>>
}

export interface TInstantTransactions extends Class<Doc> {}
@ModelMixin(presentation.mixin.InstantTransactions, core.class.Class)
export abstract class TInstantTransactions {
  declare txClasses: Array<Ref<Class<Tx>>>
}

export function createModel (builder: Builder): void {
  builder.createModel(
    TObjectSearchCategory,
    TPresentationMiddlewareFactory,
    TComponentPointExtension,
    TDocCreateExtension,
    TDocRules,
    TFilePreviewExtension,
    TInstantTransactions
  )
}
