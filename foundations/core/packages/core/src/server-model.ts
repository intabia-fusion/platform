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

import type {
  Class,
  Doc,
  DocumentQuery,
  FindOptions,
  FindResult,
  Hierarchy,
  MeasureContext,
  Mixin,
  Obj,
  Ref,
  Space,
  Tx
} from './index'
import { type Asset, type Metadata, type Plugin, type Resource, plugin } from '@hcengineering/platform'

export interface ServerFindOptions<T extends Doc> extends FindOptions<T> {
  prefix?: string

  skipClass?: boolean
  skipSpace?: boolean

  // using for join query security
  allowedSpaces?: Ref<Space>[]

  // Optional measure context, for server side operations
  ctx?: MeasureContext

  // If passed, a cursor requesting will be used.
  memoryLimit?: number // in bytes
  // A bulk size for cursor fetching
  bulkSize?: number
}

/**
 * @public
 */
export interface Trigger<T = unknown> extends Doc {
  trigger: Resource<T>

  // In case defiled, trigger will be executed asyncronously after transaction will be done, trigger shouod use
  isAsync?: boolean

  // We should match transaction
  txMatch?: DocumentQuery<Tx>
}

/**
 * @public
 */
export interface WithFind {
  findAll: <T extends Doc>(
    ctx: MeasureContext,
    clazz: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: ServerFindOptions<T>
  ) => Promise<FindResult<T>>
}

/**
 * Allow to contribute and find all derived objects for document.
 * @public
 */
export interface ObjectDDParticipant<T = unknown> extends Class<Obj> {
  // Collect more items to be deleted if parent document is deleted.
  collectDocs: Resource<T>
}

export type ObjectDDParticipantFunc = (
  doc: Doc,
  hiearachy: Hierarchy,
  findAll: <T extends Doc>(
    clazz: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ) => Promise<FindResult<T>>
) => Promise<Doc[]>

/**
 * @public
 */
export type SearchPresenterProvider = (
  doc: Doc,
  parent: Doc | undefined,
  space: Space | undefined,
  hierarchy: Hierarchy,
  mode: string,
  ctx: MeasureContext,
  storage: WithFind
) => string | Promise<string>

export type FieldParamKind = 'space' | 'parent'

/**
 * @public
 */
export interface SearchFacets {
  values: string[]
  // Appended to the document's `fulltextExtra`: searchable text it does not hold as an attribute, such as its link urls.
  extra?: string
}

/**
 * @public
 */
export type SearchFacetsProvider = (
  doc: Doc,
  hierarchy: Hierarchy,
  ctx: MeasureContext,
  storage: WithFind,
  /** The documents indexed together with this one, to load what they need in one query. */
  batch: Doc[]
) => SearchFacets | Promise<SearchFacets>

export type FieldTemplateParam =
  | /* field */ [string]
  | [/* kind */ 'func', /* Presenter function */ Resource<SearchPresenterProvider>, /* mode */ string]
  | [/* kind */ FieldParamKind, /* field */ string]
/**
 * A concationation template, if string just put string, if obj, use source and field name.
 * @public
 */
export type FieldTemplate = /* text */ (string | /* field inject */ FieldTemplateParam)[]
export interface FieldTemplateComponent {
  component?: Resource<any>
  fields?: FieldTemplateParam[] // Extra fields

  template?: FieldTemplate // Primary value in index
  extraFields?: FieldTemplate[] // Additional values in index.
}
/**
 * @public
 */
export interface SearchScoring {
  attr: string
  value: string
  boost: number
}

/**
 * @public
 */
export interface SearchPresenter<T = unknown> extends Class<Doc> {
  searchIcon?: Asset
  iconConfig?: FieldTemplateComponent
  title: FieldTemplateComponent | FieldTemplate
  shortTitle?: FieldTemplateComponent | FieldTemplate
  scoring?: SearchScoring[]
  highlightableField?: string
  /** Highlights `fulltextExtra` too, when it is searched: it is short for this class, a file keeps a whole document there. */
  highlightExtra?: boolean
  /** Main text attribute: goes to `fulltextSummary`, the rest to `fulltextExtra` */
  contentField?: string
  indexCollection?: boolean
  facets?: Resource<T>
}

/** @public */
export const serverCoreId = 'server-core' as Plugin

const serverCore = plugin(serverCoreId, {
  class: { Trigger: '' as Ref<Class<Trigger>> },
  mixin: {
    ObjectDDParticipant: '' as Ref<ObjectDDParticipant>,
    SearchPresenter: '' as Ref<Mixin<SearchPresenter>>
  },
  metadata: {
    FrontUrl: '' as Metadata<string>,
    FilesUrl: '' as Metadata<string>,
    ElasticIndexName: '' as Metadata<string>,
    ElasticIndexVersion: '' as Metadata<string>
  }
})

export default serverCore
