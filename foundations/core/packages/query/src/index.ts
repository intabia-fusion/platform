//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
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

import { Analytics } from '@hcengineering/analytics'
import core, {
  Association,
  AssociationQuery,
  BulkUpdateEvent,
  Class,
  Client,
  DOMAIN_MODEL,
  Doc,
  DocumentQuery,
  FindOptions,
  FindResult,
  Hierarchy,
  IndexingUpdateEvent,
  Lookup,
  LookupData,
  Mixin,
  ModelDb,
  Ref,
  Relation,
  ReverseLookups,
  SearchOptions,
  SearchQuery,
  SearchResult,
  SortingQuery,
  Space,
  Tx,
  TxCreateDoc,
  TxMixin,
  TxProcessor,
  TxRemoveDoc,
  TxResult,
  TxUpdateDoc,
  TxWorkspaceEvent,
  WithLookup,
  WithTx,
  WorkspaceEvent,
  checkMixinKey,
  clone,
  findProperty,
  generateId,
  getObjectValue,
  matchQuery,
  resultSort,
  setObjectValue,
  platformNow,
  RateLimiter,
  reduceCalls,
  shouldShowArchived,
  toFindResult,
  type DomainParams,
  type DomainRequestOptions,
  type DomainResult,
  type OperationDomain
} from '@hcengineering/core'
import { deepEqual } from 'fast-equals'
import { lookupFields, lookupProjection, projectionAt, txTouchesProjected, withLiveQueryOptions } from './projection'
import { Refs } from './refs'
import { ResultArray } from './results'
import { Callback, Query, type QueryId } from './types'

const CACHE_SIZE = 125

/**
 * @public
 * Stats returned from {@link LiveQuery.refreshConnect} so callers can log
 * what was dropped vs refreshed after a reconnect.
 */
export interface RefreshConnectStats {
  gapMs: number
  dropIdle: boolean
  droppedQueries: number
  droppedDocs: number
  activeQueries: number
  activeDocs: number
  droppedByClass: Map<string, { count: number, docs: number }>
  activeByClass: Map<string, { count: number, docs: number }>
}

// What a batch of txes has asked the server already: documents by key, and the answers of requests.
class TxCache {
  readonly docs = new Map<string, Doc>()
  readonly found = new Map<string, Doc[]>()
  readonly refreshQueries = new Set<Query>()

  constructor (readonly deferRefresh = false) {}
}

/**
 * @public
 */
export class LiveQuery implements WithTx, Client {
  private readonly client: Client
  private readonly queries = new Map<Ref<Class<Doc>>, Map<QueryId, Query>>()
  private readonly queue = new Map<QueryId, Query & { lastUsed: number }>()
  private queryCounter: number = 0
  private closed: boolean = false

  private readonly queriesToUpdate = new Map<number, Query>()

  private readonly refs = new Refs(() => this.getHierarchy())

  constructor (client: Client) {
    this.client = client
  }

  public isClosed (): boolean {
    return this.closed
  }

  async close (): Promise<void> {
    this.closed = true
    await this.client.close()
  }

  getHierarchy (): Hierarchy {
    return this.client.getHierarchy()
  }

  getModel (): ModelDb {
    return this.client.getModel()
  }

  // Drop idle queries when reconnect gap exceeds this window.
  // Idle = sits in queue with no active callbacks. Holding stale results across
  // long disconnects (sleep/network drop) is wasteful — drop and let next
  // subscription refetch fresh.
  static readonly IDLE_DROP_GAP_MS = 5000

  // Concurrency cap for parallel refresh after reconnect — avoid request storm.
  static readonly REFRESH_CONCURRENCY = 4

  // Perform refresh of content since connection established.
  // `lastReconnectGapMs` — ms since previous successful connection. When the
  // gap is large, drop idle queries instead of refreshing them.
  // Returns stats so the caller can log/track it.
  async refreshConnect (clean: boolean, lastReconnectGapMs: number = 0): Promise<RefreshConnectStats> {
    const dropIdle = lastReconnectGapMs > LiveQuery.IDLE_DROP_GAP_MS
    const sizeOf = (q: Query): number => (q.result instanceof Promise ? 0 : q.result.length)

    const stats: RefreshConnectStats = {
      gapMs: lastReconnectGapMs,
      dropIdle,
      droppedQueries: 0,
      droppedDocs: 0,
      activeQueries: 0,
      activeDocs: 0,
      droppedByClass: new Map(),
      activeByClass: new Map()
    }
    for (const q of [...this.queue.values()]) {
      if (q.callbacks.size === 0) {
        // No active callbacks. On long gap drop the cached result; otherwise
        // leave it — TTL eviction will clean it.
        if (dropIdle) {
          const docs = sizeOf(q)
          stats.droppedQueries++
          stats.droppedDocs += docs
          const key = q._class as string
          const prev = stats.droppedByClass.get(key) ?? { count: 0, docs: 0 }
          prev.count++
          prev.docs += docs
          stats.droppedByClass.set(key, prev)
          this.removeQueue(q)
        }
        continue
      }
      // Has callbacks but somehow ended up in queue — keep going to refresh below.
    }
    // Collect active subscriptions, refresh smallest first so quick queries
    // unblock UI before heavy ones.
    const active: Query[] = []
    for (const v of this.queries.values()) {
      for (const q of v.values()) {
        if (q.callbacks.size === 0) continue
        active.push(q)
        const docs = sizeOf(q)
        stats.activeQueries++
        stats.activeDocs += docs
        const key = q._class as string
        const prev = stats.activeByClass.get(key) ?? { count: 0, docs: 0 }
        prev.count++
        prev.docs += docs
        stats.activeByClass.set(key, prev)
      }
    }
    active.sort((a, b) => sizeOf(a) - sizeOf(b))

    const limiter = new RateLimiter(LiveQuery.REFRESH_CONCURRENCY)
    for (const q of active) {
      if (clean) {
        this.cleanQuery(q)
      }
      // q.refresh never rejects: reduceCalls catches and logs the error itself.
      void limiter.add(async () => {
        await this.refresh(q)
      })
    }
    await limiter.waitProcessing()
    return stats
  }

  private cleanQuery (q: Query): void {
    q.callbacks.forEach((callback) => {
      callback(toFindResult([], 0))
    })
    // doRefresh unregisters only the result it replaces, which is empty from here on.
    if (!(q.result instanceof Promise)) {
      this.refs.updateDocuments(q, q.result.getDocs(), true)
    }
    q.result = new ResultArray([], this.getHierarchy())
    q.refsRegistered = false
    q.total = -1
  }

  private match (q: Query, doc: Doc, skipLookup = false): boolean {
    if (this.getHierarchy().isMixin(q._class)) {
      if (this.getHierarchy().hasMixin(doc, q._class)) {
        doc = this.getHierarchy().as(doc, q._class)
      } else {
        return false
      }
    }
    if (!this.getHierarchy().isDerived(doc._class, q._class)) {
      // Check if it is not a mixin and not match class
      const mixinClass = Hierarchy.mixinClass(doc)
      if (mixinClass === undefined || !this.getHierarchy().isDerived(mixinClass, q._class)) {
        return false
      }
    }
    const query = q.query
    for (const key in query) {
      if (key === '$search') continue
      if (key === '$searchIn') continue
      if (skipLookup && key.startsWith('$lookup')) continue
      const value = (query as any)[key]
      const result = findProperty([doc], key, value)
      if (result.length === 0) {
        return false
      }
    }
    return true
  }

  private createDumpQuery<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Query {
    const q = this.createQuery(_class, query, undefined, options)
    this.queue.set(q.id, { ...q, lastUsed: platformNow() })
    if (!(q.result instanceof Promise)) {
      q.result.clean()
    }
    return q
  }

  async findAll<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Promise<FindResult<T>> {
    if (this.client.getHierarchy().getDomain(_class) === DOMAIN_MODEL) {
      return await this.client.findAll(_class, query, options)
    }
    const opt: FindOptions<T> = { ...(withLiveQueryOptions(options) ?? {}) }

    // Perform one document queries if applicable.
    const d = this.refs.findFromDocs(_class, query, opt)
    if (d !== null) {
      return d
    }

    const q = this.findQuery(_class, query, opt) ?? this.createDumpQuery(_class, query, opt)
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    if (this.removeFromQueue(q, false)) {
      this.queue.set(q.id, { ...q, lastUsed: platformNow() })
      q.result.clean()
    }
    return toFindResult(q.result.getClone(), q.total)
  }

  async domainRequest<T>(
    domain: OperationDomain,
    params: DomainParams,
    options?: DomainRequestOptions
  ): Promise<DomainResult<T>> {
    return await this.client.domainRequest(domain, params, options)
  }

  searchFulltext (query: SearchQuery, options: SearchOptions): Promise<SearchResult> {
    return this.client.searchFulltext(query, options)
  }

  async findOne<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Promise<WithLookup<T> | undefined> {
    if (this.client.getHierarchy().getDomain(_class) === DOMAIN_MODEL) {
      return await this.client.findOne(_class, query, options)
    }
    options = { ...withLiveQueryOptions(options), limit: 1 }

    const d = this.refs.findFromDocs(_class, query, options)
    if (d !== null) {
      return d[0]
    }

    const q = this.findQuery(_class, query, options) ?? this.createDumpQuery(_class, query, options)
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    if (this.removeFromQueue(q, false)) {
      this.queue.set(q.id, { ...q, lastUsed: platformNow() })
      q.result.clean()
    }
    return q.result.getClone<WithLookup<T>>().shift()
  }

  private optionsCompare (opt1?: FindOptions<Doc>, opt2?: FindOptions<Doc>): boolean {
    const { ctx: _1, ..._opt1 } = (opt1 ?? {}) as any
    const { ctx: _2, ..._opt2 } = (opt2 ?? {}) as any
    return deepEqual(_opt1, _opt2)
  }

  private queryCompare (q1: DocumentQuery<Doc>, q2: DocumentQuery<Doc>): boolean {
    if (Object.keys(q1).length !== Object.keys(q2).length) {
      return false
    }
    return deepEqual(q1, q2)
  }

  private findQuery<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Query | undefined {
    const queries = this.getQueueMap(_class)
    if (queries === undefined) return

    for (const q of queries.values()) {
      if (!this.queryCompare(query, q.query) || !this.optionsCompare(options, q.options)) continue
      return q
    }
  }

  private removeFromQueue (q: Query, update = true): boolean {
    if (q.callbacks.size === 0) {
      const removed = this.queue.delete(q.id)
      if (removed) {
        if (update) {
          if (!(q.result instanceof Promise)) {
            this.refs.updateDocuments(q, q.result.getDocs(), true)
            // Unregistered from Refs, so a revived query has to register the result again.
            q.refsRegistered = false
          }
        }
        return true
      }
    }
    return false
  }

  private pushCallback (
    q: Query,
    callback: {
      callback: (result: Doc[]) => void
      callbackId: string
    }
  ): void {
    q.callbacks.set(callback.callbackId, callback.callback)
    // A microtask delivers the cached result before the next render; setTimeout costs >= 1ms.
    queueMicrotask(() => {
      void (async () => {
        if (q.result instanceof Promise) {
          q.result = await q.result
        }
        if (!q.callbacks.has(callback.callbackId)) return
        if (q.refreshing || q.securityStale) {
          q.waitingCallbacks.add(callback.callbackId)
          if (!q.refreshing) void this.refresh(q)
          return
        }
        callback.callback(toFindResult(q.result.getResult(callback.callbackId), q.total))
      })()
    })
  }

  private getQuery<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    callback: {
      callback: (result: Doc[]) => void
      callbackId: string
    },
    options?: FindOptions<T>
  ): Query | undefined {
    const current = this.findQuery(_class, query, options)
    if (current !== undefined) {
      this.removeFromQueue(current, false)
      this.pushCallback(current, callback)

      return current
    }
  }

  private getQueueMap (_class: Ref<Class<Doc>>): Map<QueryId, Query> {
    let cq = this.queries.get(_class)
    if (cq === undefined) {
      cq = new Map()
      this.queries.set(_class, cq)
    }
    return cq
  }

  private createQuery<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    callback: { callback: (result: FindResult<T>) => void, callbackId: string } | undefined,
    options?: FindOptions<T>
  ): Query {
    const _query: DocumentQuery<T> = clone(query)
    const localResult = this.refs.findFromDocs(_class, query, options)
    const result = localResult != null ? Promise.resolve(localResult) : this.client.findAll(_class, query, options)
    const q: Query = {
      id: ++this.queryCounter,
      _class,
      query: _query,
      result: result.then((docs) => new ResultArray(docs, this.getHierarchy())),
      total: 0,
      options,
      callbacks: new Map(),
      refresh: reduceCalls(() => this.doRefresh(q)),
      refreshId: 0,
      refreshing: false,
      securityStale: false,
      waitingCallbacks: new Set(),
      refsRegistered: false
    }
    if (callback !== undefined) {
      q.callbacks.set(callback.callbackId, callback.callback as unknown as Callback)
    }
    this.getQueueMap(_class).set(q.id, q)
    result
      .then(async (result) => {
        q.total = result.total
        await this.callback(q)
      })
      .catch((err: any) => {
        Analytics.handleError(err)
        console.log('failed to update Live Query: ', err)
      })

    if (this.queue.size > CACHE_SIZE) {
      this.remove()
    }
    return q
  }

  private remove (): void {
    const used = Array.from(this.queue.values()).sort((a, b) => a.lastUsed - b.lastUsed)
    // Remove enough queries to bring the queue back down to 80% of CACHE_SIZE
    // This prevents constant cleanup cycles
    const targetSize = Math.floor(CACHE_SIZE * 0.8)
    const toRemove = Math.max(0, this.queue.size - targetSize)
    for (let i = 0; i < toRemove; i++) {
      const q = used.shift()
      if (q === undefined) return
      this.removeQueue(q)
    }
  }

  removeQueue (q: Query): void {
    const queries = this.getQueueMap(q._class)
    const removed = queries.delete(q.id)
    this.queue.delete(q.id)
    if (removed) {
      if (!(q.result instanceof Promise)) {
        this.refs.updateDocuments(q, q.result.getDocs(), true)
        q.refsRegistered = false
      }
    }
  }

  query<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    callback: (result: FindResult<T>) => void,
    options?: FindOptions<T>
  ): () => void {
    // A copy: callers compare options with their previous call; a mutated object never matches.
    options = withLiveQueryOptions(options)
    const callbackId = generateId()
    const q =
      this.getQuery(_class, query, { callback: callback as (result: Doc[]) => void, callbackId }, options) ??
      this.createQuery(_class, query, { callback, callbackId }, options)

    return () => {
      q.callbacks.delete(callbackId)
      q.waitingCallbacks.delete(callbackId)
      if (q.callbacks.size === 0) {
        if (!(q.result instanceof Promise)) {
          q.result.clean()
        }
        this.queue.set(q.id, { ...q, lastUsed: platformNow() })
        // Check if we need to clean up the queue after adding this query
        if (this.queue.size > CACHE_SIZE) {
          this.remove()
        }
      }
    }
  }

  async queryFind<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Promise<FindResult<T>> {
    options = withLiveQueryOptions(options)
    const current = this.findQuery(_class, query, options)
    if (current === undefined) {
      const q = this.createQuery(
        _class,
        query,
        undefined, // No need of callback
        options
      )
      if (q.result instanceof Promise) {
        q.result = await q.result
      }
      return toFindResult(q.result.getClone(), q.total)
    }
    if (current.result instanceof Promise) {
      current.result = await current.result
    }
    return toFindResult(current.result.getClone(), current.total)
  }

  private async checkSearch (q: Query, _id: Ref<Doc>): Promise<boolean> {
    const match = await this.client.findOne(
      q._class,
      { $search: q.query.$search, $searchIn: q.query.$searchIn, _id },
      q.options
    )
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    if (match === undefined) {
      if (q.options?.limit === q.result.length) {
        await this.refresh(q)
        return true
      } else {
        const doc = q.result.delete(_id)
        if (doc !== undefined) {
          this.refs.updateDocuments(q, [doc], true)
          if (q.options?.total === true) {
            q.total--
          }
        }
      }
    } else {
      const doc = q.result.findDoc(_id)
      if (doc !== undefined) {
        q.result.updateDoc(match, false)
        this.refs.updateDocuments(q, [match])
      }
    }
    return false
  }

  private async getDocFromCache (
    docCache: TxCache,
    _id: Ref<Doc>,
    _class: Ref<Class<Doc>>,
    space: Ref<Space>,
    q: Query
  ): Promise<Doc | undefined> {
    const options: any = {}
    if (q.options?.associations !== undefined) {
      options.associations = q.options?.associations
    }
    if (q.options?.lookup !== undefined) {
      options.lookup = q.options?.lookup
    }

    const showArchived = shouldShowArchived(q.query, q.options)

    options.showArchived = showArchived
    const docIdKey = _id + JSON.stringify(options ?? {}) + q._class

    const current = docCache.docs.get(docIdKey) ?? (await this.client.findOne<Doc>(q._class, { _id, space }, options))
    if (current !== undefined) {
      docCache.docs.set(docIdKey, current)
    } else {
      docCache.docs.delete(docIdKey)
    }
    return current
  }

  private asMixin (doc: Doc, mixin: Ref<Mixin<Doc>>): Doc {
    if (this.getHierarchy().isMixin(mixin)) {
      return this.getHierarchy().as(doc, mixin)
    }
    return doc
  }

  private async getCurrentDoc (q: Query, _id: Ref<Doc>, space: Ref<Space>, docCache: TxCache): Promise<boolean> {
    let current = await this.getDocFromCache(docCache, _id, q._class, space, q)
    if (q.result instanceof Promise) {
      q.result = await q.result
    }

    const pos = q.result.findDoc(_id)
    if (current !== undefined) {
      current = this.asMixin(current, q._class)
    }
    if (current !== undefined && this.match(q, current)) {
      // Clone: docCache hands the same object to every query in the batch, and later $inc txes
      // are applied per query - a shared object would be incremented once per subscriber.
      q.result.updateDoc(current)
      // The server copy may already hold an $inc still in flight; an equal-ts one must not reapply.
      q.result.setLoadedModifiedOn(_id, current.modifiedOn)
      this.refs.updateDocuments(q, [current])
    } else {
      if (q.options?.limit === q.result.length) {
        await this.refresh(q)
        return true
      } else if (pos !== undefined) {
        q.result.delete(_id)
        this.refs.updateDocuments(q, [pos], true)
        if (q.options?.total === true) {
          q.total--
        }
      }
    }
    return false
  }

  private async __updateMixinDoc (q: Query, updatedDoc: WithLookup<Doc>, tx: TxMixin<Doc, Doc>): Promise<void> {
    updatedDoc = TxProcessor.updateMixin4Doc(updatedDoc, tx)

    const ops = {
      ...tx.attributes,
      modifiedBy: tx.modifiedBy,
      modifiedOn: tx.modifiedOn
    }
    await this.__updateLookup(q, updatedDoc, ops)
  }

  private checkUpdatedDocMatch (q: Query, result: ResultArray, updatedDoc: WithLookup<Doc>): boolean {
    if (!this.match(q, updatedDoc)) {
      if (q.options?.limit === result.length) {
        void this.refresh(q)
        return true
      } else {
        result.delete(updatedDoc._id)
        this.refs.updateDocuments(q, [updatedDoc], true)
        if (q.options?.total === true) {
          q.total--
        }
      }
    } else {
      result.updateDoc(updatedDoc, false)
      this.refs.updateDocuments(q, [updatedDoc])
    }
    return false
  }

  protected async txMixin (tx: TxMixin<Doc, Doc>, docCache: TxCache): Promise<TxResult> {
    const hierarchy = this.client.getHierarchy()

    for (const queries of this.queries.entries()) {
      const isTx = hierarchy.isDerived(queries[0], core.class.Tx)

      for (const q of queries[1].values()) {
        if (isTx) {
          // handle add since Txes are immutable
          if (this.match(q, tx, q.options?.lookup !== undefined)) {
            await this.handleDocAdd(q, tx, true, docCache)
          }
          await this.handleDocAddLookup(q, tx)
          continue
        }
        if (q.result instanceof Promise) {
          q.result = await q.result
        }
        let updatedDoc = q.result.findDoc(tx.objectId)
        if (updatedDoc !== undefined) {
          // If query contains search we must check use fulltext
          if (q.query.$search != null && q.query.$search.length > 0) {
            const searchRefresh = await this.checkSearch(q, tx.objectId)
            if (searchRefresh) {
              continue
            }
          } else {
            if (updatedDoc.modifiedOn < tx.modifiedOn) {
              await this.__updateMixinDoc(q, updatedDoc, tx)
              updatedDoc = this.asMixin(updatedDoc, q._class)
              const updateRefresh = this.checkUpdatedDocMatch(q, q.result, updatedDoc)
              if (updateRefresh) {
                continue
              }
            } else {
              const currentRefresh = await this.getCurrentDoc(q, updatedDoc._id, updatedDoc.space, docCache)
              if (currentRefresh) {
                continue
              }
            }
          }
          await this.sort(q, tx)
          const udoc = q.result.findDoc(tx.objectId)
          await this.updatedDocCallback(q, q.result, udoc)
        } else if (queries[0] === tx.mixin) {
          // Mixin potentially added to object we doesn't have in out results
          const doc = await this.client.findOne(q._class, { ...q.query, _id: tx.objectId }, q.options)
          if (doc !== undefined) {
            if (this.match(q, doc, q.options?.lookup !== undefined)) {
              await this.handleDocAdd(q, doc, false, docCache)
            }
            await this.handleDocAddLookup(q, doc)
          }
        }
        await this.handleDocUpdateLookup(q, tx, docCache)
        await this.handleDocUpdateRelation(q, tx)
      }
    }
    return {}
  }

  async txUpdateDoc (tx: TxUpdateDoc<Doc>, docCache: TxCache): Promise<TxResult> {
    for (const queries of this.queries.entries()) {
      const isTx = this.client.getHierarchy().isDerived(queries[0], core.class.Tx)
      for (const q of queries[1].values()) {
        if (isTx) {
          // handle add since Txes are immutable
          // await this.handleDocAdd(q, tx, true, docCache)
          if (this.match(q, tx, q.options?.lookup !== undefined)) {
            await this.handleDocAdd(q, tx, true, docCache)
          }
          await this.handleDocAddLookup(q, tx)
          continue
        }
        await this.handleDocUpdate(q, tx, docCache)
      }
    }
    return {}
  }

  private async handleDocUpdate (q: Query, tx: TxUpdateDoc<Doc>, docCache: TxCache): Promise<void> {
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    const updatedDoc = q.result.findDoc(tx.objectId)
    if (updatedDoc !== undefined) {
      // If query contains search we must check use fulltext
      if (q.query.$search != null && q.query.$search.length > 0) {
        const searchRefresh = await this.checkSearch(q, tx.objectId)
        if (searchRefresh) return
      } else {
        // $inc is commutative, so an equal-timestamp $inc-only tx (derived counter
        // txes share the parent tx timestamp) is applied locally instead of
        // re-fetching the doc from the server — UNLESS the doc was freshly loaded
        // from the server at this exact modifiedOn timestamp (in which case it already
        // incorporates the $inc from the database).
        const isLoadedAtSameTs = q.result.isLoadedAtModifiedOn(tx.objectId, tx.modifiedOn)
        const isIncOnly = tx.operations.$inc != null && Object.keys(tx.operations).every((k) => k === '$inc')
        const incOnlyAtSameTime = !isLoadedAtSameTs && updatedDoc.modifiedOn === tx.modifiedOn && isIncOnly
        // A re-delivered tx (reconnect replay, double notify) must change nothing at all. Applying
        // it moves the doc to tx.modifiedOn, so the repeat arrives as an equal-timestamp $inc.
        if (incOnlyAtSameTime && q.result.isIncApplied(tx.objectId, tx._id, tx.modifiedOn)) {
          return
        }
        if (updatedDoc.modifiedOn < tx.modifiedOn || incOnlyAtSameTime || tx.meta?.forceApply === true) {
          await this.__updateDoc(q, updatedDoc, tx)
          if (isIncOnly) {
            q.result.markIncApplied(tx.objectId, tx._id, tx.modifiedOn)
          }
          const updateRefresh = this.checkUpdatedDocMatch(q, q.result, updatedDoc)
          if (updateRefresh) {
            return
          }
        } else {
          const currentRefresh = await this.getCurrentDoc(q, updatedDoc._id, updatedDoc.space, docCache)
          if (currentRefresh) {
            return
          }
        }
      }
      await this.sort(q, tx)
      const udoc = q.result.findDoc(tx.objectId)
      await this.updatedDocCallback(q, q.result, udoc)
    } else if (this.matchQuerySync(q, tx) && (await this.matchQuery(q, tx, docCache))) {
      // The document was pushed to the end: it is placed by the sort whatever the tx touched.
      await this.sort(q, tx, true)
      const udoc = q.result.findDoc(tx.objectId)
      await this.updatedDocCallback(q, q.result, udoc)
    } else if (
      this.client.getHierarchy().isDerived(tx.objectClass, q._class) &&
      q.options?.total === true &&
      q.options.limit === q.result.length
    ) {
      // we can make object is not matching criteria, but it can be in not limited results, total can be changed
      await this.refresh(q)
      return
    }
    await this.handleDocUpdateLookup(q, tx, docCache)
    await this.handleDocUpdateRelation(q, tx)
  }

  private isPossibleAssociationTx (tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>, association: Association): boolean {
    const h = this.getHierarchy()
    const byClass =
      h.isDerived(tx.objectClass, association.classA) ||
      h.isDerived(tx.objectClass, association.classB) ||
      h.isDerived(association.classA, tx.objectClass) ||
      h.isDerived(association.classB, tx.objectClass)
    if (byClass) {
      return true
    }
    if (tx._class === core.class.TxMixin) {
      const mixinTx = tx as TxMixin<Doc, Doc>
      return h.isDerived(mixinTx.mixin, association.classA) || h.isDerived(mixinTx.mixin, association.classB)
    }
    return false
  }

  private async handleDocUpdateRelation (q: Query, tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>): Promise<void> {
    if (q.options?.associations === undefined) return
    for (const assoc of q.options.associations) {
      const association = this.getModel().findObject(assoc[0])
      if (association === undefined) continue
      if (this.isPossibleAssociationTx(tx, association)) {
        if (q.result instanceof Promise) {
          q.result = await q.result
        }
        const docs = q.result.getDocs()
        for (const doc of docs) {
          const docToUpdate =
            doc.$associations?.[`${association._id}_a`]?.find((it) => it._id === tx.objectId) ??
            doc.$associations?.[`${association._id}_b`]?.find((it) => it._id === tx.objectId)
          if (docToUpdate !== undefined) {
            if (tx._class === core.class.TxMixin) {
              TxProcessor.updateMixin4Doc(docToUpdate, tx as TxMixin<Doc, Doc>)
            } else {
              TxProcessor.updateDoc2Doc(docToUpdate, tx as TxUpdateDoc<Doc>)
            }
            q.result.updateDoc(doc, false)
            this.queriesToUpdate.set(q.id, q)
          }
        }
      }
    }
  }

  private async handleDocUpdateLookup (
    q: Query,
    tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>,
    docCache: TxCache
  ): Promise<void> {
    if (q.options?.lookup === undefined) return
    const lookup = q.options.lookup
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    // A joined field the query filters by lets documents in or out: only the server knows which
    if (this.touchedLookupWays(Object.keys(q.query), lookup, tx).length > 0) {
      await this.refresh(q)
      return
    }
    const needCallback = await this.processLookupUpdateDoc(q.result, lookup, tx, q.options?.projection)

    if (needCallback) {
      if (q.options?.sort !== undefined) {
        q.result.sort(q._class, q.options.sort, this.getHierarchy(), this.client.getModel())
      }
      await this.callback(q, true)
    }
    await this.handleLookupWindowEntry(q, lookup, tx, docCache)
  }

  // A window (`limit`) sorted by a joined field: a change of that field on a document the window
  // does not hold may bring one of its documents in. The server is asked for them only when the new
  // value passes the edge of the window and the tx itself fails no `$lookup.` filter of the query.
  private async handleLookupWindowEntry (
    q: Query,
    lookup: Lookup<Doc>,
    tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>,
    docCache: TxCache
  ): Promise<void> {
    const { limit, sort } = q.options ?? {}
    if (limit == null || sort == null) return
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    if (q.result.length < limit) return
    const [sortKey] = Object.keys(sort)
    const docs = q.result.getDocs()
    for (const [objWay, key, reverseKey] of this.touchedLookupWays([sortKey], lookup, tx)) {
      // A reference of the document itself is the one the server can be asked by.
      if (objWay !== '' || reverseKey !== undefined) continue
      // A document of the window that joins it was patched in place and sorted already.
      if (docs.some((doc) => this.joins(doc, key, tx.objectId))) continue
      if (!this.mayEnterWindow(q, docs[docs.length - 1], sortKey, key, tx)) continue
      if (!this.mayMatchLookupFilters(q, key, tx)) continue
      for (const doc of await this.findByJoined(q, key, tx.objectId, docCache)) {
        if (this.match(q, doc)) {
          await this.handleDocAdd(q, doc, false, docCache, true)
        }
      }
    }
  }

  private joins (doc: Doc, key: string, id: Ref<Doc>): boolean {
    const value = (doc as any)[key]
    return Array.isArray(value) ? value.includes(id) : value === id
  }

  // The window is sorted: a value the tx sets that stays beyond its last document cannot enter.
  // Judged by the sort of the window itself, on a probe: its last document with that value. A value
  // the tx does not name (an operator, a mixin) may enter.
  private mayEnterWindow (
    q: Query,
    last: Doc,
    sortKey: string,
    key: string,
    tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>
  ): boolean {
    if (tx._class !== core.class.TxUpdateDoc || q.options?.sort === undefined) return true
    const value = ((tx as TxUpdateDoc<Doc>).operations as any)[sortKey.slice(`$lookup.${key}.`.length)]
    if (value === undefined) return true
    const probe = clone(last)
    setObjectValue(sortKey, probe, value)
    const pair = [last, probe]
    resultSort(pair, q.options.sort, q._class, this.getHierarchy(), this.client.getModel())
    return pair[0] === probe
  }

  // The tx names what it can of the joined document: its class, space and parent, the fields it sets.
  // A `$lookup.` filter of the query that fails on a named field rules the document out without a
  // request; one on a field the tx does not name may pass.
  private mayMatchLookupFilters (q: Query, key: string, tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>): boolean {
    const known = {
      _id: tx.objectId,
      _class: tx.objectClass,
      space: tx.objectSpace,
      attachedTo: tx.attachedTo,
      attachedToClass: tx.attachedToClass,
      collection: tx.collection
    } as unknown as Doc
    if (tx._class === core.class.TxUpdateDoc) {
      for (const [field, value] of Object.entries((tx as TxUpdateDoc<Doc>).operations)) {
        if (!field.startsWith('$')) (known as any)[field] = value
      }
    }
    const prefix = `$lookup.${key}.`
    for (const [queryKey, value] of Object.entries(q.query)) {
      if (!queryKey.startsWith(prefix)) continue
      const field = queryKey.slice(prefix.length)
      if (getObjectValue(field, known) === undefined) continue
      if (findProperty([known], field, value).length === 0) return false
    }
    return true
  }

  // The documents of the query that join the given one, with its lookups and projection: one request
  // per batch for every window that asks the same.
  private async findByJoined (q: Query, key: string, id: Ref<Doc>, docCache: TxCache): Promise<Doc[]> {
    const query = { ...q.query, [key]: id }
    const { lookup, projection, associations, showArchived } = q.options ?? {}
    const options = { lookup, projection, associations, showArchived }
    const cacheKey = q._class + JSON.stringify(query) + JSON.stringify(options)
    let found = docCache.found.get(cacheKey)
    if (found === undefined) {
      found = await this.client.findAll(q._class, query, options)
      docCache.found.set(cacheKey, found)
    }
    return found
  }

  // The lookup ways of the tx's class whose joined fields, among the `$lookup.` keys given, the tx touches.
  private touchedLookupWays (
    keys: string[],
    lookup: Lookup<Doc>,
    tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>
  ): Array<[string, string, string?]> {
    const lookupKeys = keys.filter((key) => key.includes('$lookup.'))
    if (lookupKeys.length === 0) return []
    const res: Array<[string, string, string?]> = []
    for (const way of this.getLookupWays(lookup, tx.objectClass)) {
      const [objWay, key] = way
      const prefix = `${objWay === '' ? '' : objWay + '.'}$lookup.${key}.`
      const fields = new Set(lookupKeys.filter((it) => it.startsWith(prefix)).map((it) => it.slice(prefix.length)))
      if (fields.size > 0 && txTouchesProjected({ fields, exclude: false }, tx)) res.push(way)
    }
    return res
  }

  private async processLookupUpdateDoc (
    docs: ResultArray,
    lookup: Lookup<Doc>,
    tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>,
    projection?: Record<string, any>
  ): Promise<boolean> {
    let needCallback = false
    const lookupWays = this.getLookupWays(lookup, tx.objectClass)
    for (const lookupWay of lookupWays) {
      const [objWay, key, reverseLookupKey] = lookupWay
      const fields = lookupFields(projection, objWay, key)
      const notify = fields == null || txTouchesProjected(fields, tx)
      for (const resDoc of docs.getDocs()) {
        const obj = getObjectValue(objWay, resDoc)
        if (obj === undefined) continue
        const value = getObjectValue('$lookup.' + key, obj)
        if (Array.isArray(value)) {
          let index = value.findIndex((p) => p._id === tx.objectId)
          if (this.client.getHierarchy().isDerived(tx.objectClass, core.class.AttachedDoc)) {
            if (reverseLookupKey !== undefined) {
              const reverseLookupValue = (
                tx._class === core.class.TxMixin
                  ? ((tx as TxMixin<Doc, Doc>).attributes as any)
                  : ((tx as TxUpdateDoc<Doc>).operations as any)
              )[reverseLookupKey]
              if (index !== -1 && reverseLookupValue !== undefined && reverseLookupValue !== obj._id) {
                value.splice(index, 1)
                index = -1
                needCallback = true
                docs.updateDoc(resDoc, false)
              } else if (index === -1 && reverseLookupValue === obj._id) {
                const sub = lookupProjection(projectionAt(projection, objWay), key)
                const doc = await this.findOne(
                  tx.objectClass,
                  { _id: tx.objectId },
                  sub !== undefined ? { projection: sub } : undefined
                )
                if (doc !== undefined) {
                  value.push(doc)
                  index = value.length - 1
                }
                needCallback = true
                docs.updateDoc(resDoc, false)
              }
            }
          }
          if (index !== -1) {
            if (tx._class === core.class.TxMixin) {
              TxProcessor.updateMixin4Doc(value[index], tx as TxMixin<Doc, Doc>)
            } else {
              TxProcessor.updateDoc2Doc(value[index], tx as TxUpdateDoc<Doc>)
            }
            if (notify) needCallback = true
            docs.updateDoc(resDoc, false)
          }
        } else {
          if (obj[key] === tx.objectId) {
            if (obj.$lookup[key] !== undefined) {
              if (tx._class === core.class.TxMixin) {
                TxProcessor.updateMixin4Doc(obj.$lookup[key], tx as TxMixin<Doc, Doc>)
              } else {
                TxProcessor.updateDoc2Doc(obj.$lookup[key], tx as TxUpdateDoc<Doc>)
              }
              if (notify) needCallback = true
              docs.updateDoc(resDoc, false)
            }
          }
        }
      }
    }
    return needCallback
  }

  private async refresh (q: Query): Promise<void> {
    if (this.queriesToUpdate.delete(q.id)) {
      q.notifyAfterRefresh = true
    }
    q.refreshing = true
    q.refreshId++
    await q.refresh()
  }

  private async doRefresh (q: Query): Promise<void> {
    const qid = q.refreshId
    try {
      const res = await this.client.findAll(q._class, q.query, q.options)
      const current = q.result instanceof Promise ? await q.result : q.result
      if (q.refreshId !== qid) return
      q.securityStale = false
      const pending = q.notifyAfterRefresh === true
      q.notifyAfterRefresh = false
      const changed = !deepEqual(res, current.getDocs()) || (res.total !== q.total && q.options?.total === true)
      if (changed) {
        // The callback registers only the new result: a document gone from it
        // would stay in Refs and keep serving findOne.
        this.refs.updateDocuments(q, current.getDocs(), true)
        q.result = new ResultArray(res, this.getHierarchy())
        q.refsRegistered = false
        q.total = res.total
      }
      q.refreshing = false
      if (changed || pending) {
        await this.callback(q)
      } else {
        for (const id of q.waitingCallbacks) {
          q.callbacks.get(id)?.(toFindResult(current.getResult(id), q.total))
        }
        q.waitingCallbacks.clear()
      }
    } finally {
      if (q.refreshId === qid) {
        q.refreshing = false
      }
    }
  }

  private matchQuerySync (q: Query, tx: TxUpdateDoc<Doc>): boolean {
    const clazz = this.getHierarchy().isMixin(q._class) ? this.getHierarchy().getBaseClass(q._class) : q._class
    const target = (tx.operations as any)._class ?? tx.objectClass
    if (!this.client.getHierarchy().isDerived(target, clazz)) {
      return false
    }
    return true
  }

  // Check if query is partially matched.
  private async matchQuery (q: Query, tx: TxUpdateDoc<Doc>, docCache: TxCache): Promise<boolean> {
    const doc: Doc = {
      _id: tx.objectId,
      _class: tx.objectClass,
      modifiedBy: tx.modifiedBy,
      modifiedOn: tx.modifiedOn,
      space: tx.objectSpace
    }

    // we cannot handle $inc correctly, skip it
    const { $inc, ...ops } = tx.operations
    const matchedByInc =
      $inc != null &&
      Object.keys(q.query).some((key) => checkMixinKey(key, q._class, this.client.getHierarchy()) in $inc)

    const emptyOps = Object.keys(ops).length === 0
    if (emptyOps && $inc != null) {
      // $inc-only tx (e.g. collection counters): the doc was not in the result, and a
      // counter change cannot start matching unless the query/sort references that field.
      const incTouchesQuery = Object.keys($inc).some(
        (k) => (q.query as any)[k] !== undefined || (q.options?.sort as any)?.[k] !== undefined
      )
      if (!incTouchesQuery) {
        return false
      }
    }
    let matched = emptyOps || Object.keys(q.query).length === 0 || matchedByInc
    if (!emptyOps && !matchedByInc) {
      const virtualTx = {
        ...tx,
        operations: ops
      }

      TxProcessor.updateDoc2Doc(doc, virtualTx)

      for (const key in q.query) {
        const value = (q.query as any)[key]
        const tkey = checkMixinKey(key, q._class, this.client.getHierarchy())
        if (getObjectValue(tkey, doc) === undefined) continue
        const res = findProperty([doc], tkey, value)
        if (res.length === 0) {
          return false
        } else {
          matched = true
        }
      }
    }

    if (matched) {
      const realDoc = await this.getDocFromCache(docCache, doc._id, Hierarchy.mixinOrClass(doc), doc.space, q)

      if (realDoc == null) return false

      if (this.getHierarchy().isMixin(q._class)) {
        if (!this.getHierarchy().hasMixin(realDoc, q._class)) {
          return false
        }
      }
      const res = matchQuery([realDoc], q.query, q._class, this.client.getHierarchy())
      if (res.length === 1) {
        if (q.result instanceof Promise) {
          q.result = await q.result
        }
        const doc = res[0]
        q.result.setLoadedModifiedOn(doc._id, doc.modifiedOn) // as in getCurrentDoc
        const pos = q.result.findDoc(doc._id)
        if (pos !== undefined) {
          this.refs.updateDocuments(q, [q.result.updateDoc(doc)])
        } else {
          this.refs.updateDocuments(q, [q.result.push(doc)])
          if (q.options?.total === true) {
            q.total++
          }
        }
        return true
      }
    }
    return false
  }

  private async getLookupValue<T extends Doc>(
    _class: Ref<Class<T>>,
    doc: T,
    lookup: Lookup<T>,
    result: LookupData<T>,
    projection?: Record<string, any>
  ): Promise<void> {
    for (const key in lookup) {
      if (key === '_id') {
        await this.getReverseLookupValue(doc, lookup, result, projection)
        continue
      }
      const value = (lookup as any)[key]
      const tkey = checkMixinKey(key, _class, this.client.getHierarchy())
      const refId = getObjectValue(tkey, doc)
      if (refId == null) continue

      const sub = lookupProjection(projection, key)
      const options = sub !== undefined ? { projection: sub } : undefined
      // An array of references joins every one, as the server does.
      const [lookupClass, nested] = Array.isArray(value) ? value : [value, undefined]
      const found: Doc[] = Array.isArray(refId)
        ? await this.findAll(lookupClass, { _id: { $in: refId } }, options)
        : [await this.findOne(lookupClass, { _id: refId }, options)].filter((it) => it !== undefined)
      if (nested !== undefined) {
        for (const parent of found) {
          const nestedResult = {}
          await this.getLookupValue(lookupClass, parent, nested, nestedResult, sub)
          Object.assign(parent, { $lookup: nestedResult })
        }
      }
      ;(result as any)[key] = Array.isArray(refId) ? found : found[0]
    }
  }

  private async getReverseLookupValue<T extends Doc>(
    doc: T,
    lookup: ReverseLookups,
    result: LookupData<T>,
    projection?: Record<string, any>
  ): Promise<void> {
    for (const key in lookup._id) {
      if ((doc as any)[key] === undefined || (doc as any)[key] === 0) {
        continue
      }

      const value = lookup._id[key]

      let _class: Ref<Class<Doc>>
      let attr = 'attachedTo'

      if (Array.isArray(value)) {
        _class = value[0]
        attr = value[1]
      } else {
        _class = value
      }
      const sub = lookupProjection(projection, key)
      ;(result as any)[key] = await this.findAll(
        _class,
        { [attr]: doc._id },
        sub !== undefined ? { projection: sub } : undefined
      )
    }
  }

  private async lookup<T extends Doc>(
    _class: Ref<Class<T>>,
    doc: T,
    lookup: Lookup<T>,
    projection?: Record<string, any>
  ): Promise<void> {
    const result: LookupData<Doc> = {}
    await this.getLookupValue(_class, doc, lookup, result, projection)
    ;(doc as WithLookup<Doc>).$lookup = result
  }

  protected async txCreateDoc (tx: TxCreateDoc<Doc>, docCache: TxCache): Promise<TxResult> {
    const docTx = TxProcessor.createDoc2Doc(tx)
    for (const queries of this.queries.entries()) {
      const doc = this.client.getHierarchy().isDerived(queries[0], core.class.Tx) ? tx : docTx
      for (const q of queries[1].values()) {
        if (this.match(q, doc, q.options?.lookup !== undefined)) {
          await this.handleDocAdd(q, doc, true, docCache)
        }

        await this.handleDocAddLookup(q, doc)
        await this.handleDocAddRelation(q, doc)
      }
    }
    return {}
  }

  // `counted`: the document matched the query before and is in `total`; only its place in the window is new.
  private async handleDocAdd (
    q: Query,
    doc: Doc,
    handleLookup = true,
    docCache: TxCache,
    counted = false
  ): Promise<void> {
    let needPush = true
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    if (q.options?.lookup !== undefined && handleLookup) {
      await this.lookup(q._class, doc, q.options.lookup, q.options.projection)
      const matched = this.match(q, doc)
      if (!matched) needPush = false
    }
    if (needPush) {
      // We could already have document inside results, if query is created during processing of document create transaction and not yet handled on client.
      const pos = q.result.findDoc(doc._id)
      if (pos !== undefined) {
        // No need to update, document already in results.
        needPush = false
      }
    }
    if (needPush) {
      // If query contains search we must check use fulltext
      if (q.query.$search != null && q.query.$search.length > 0) {
        const match = await this.client.findOne(
          q._class,
          {
            $search: q.query.$search,
            $searchIn: q.query.$searchIn,
            _id: doc._id
          },
          q.options
        )
        if (match === undefined) return
        // Copy: the tx doc is shared between queries
        const source = (match as WithLookup<Doc>).$source
        if (source != null) {
          doc = { ...doc, $source: source } as unknown as Doc
        }
      }

      const stored = q.result.push(doc)
      const total = q.options?.total === true && !counted
      if (total) {
        q.total++
      }

      if (q.options?.sort !== undefined) {
        q.result.sort(q._class, q.options.sort, this.getHierarchy(), this.client.getModel())
      }

      if (q.options?.limit !== undefined && q.result.length > q.options.limit) {
        // Whatever leaves the window is held by this query no longer, and the clean pass only
        // walks the result - unregister it here or it stays in Refs forever.
        const popped = q.result.pop()
        if (popped !== undefined) {
          this.refs.updateDocuments(q, [popped], true)
        }
        const kept = popped?._id !== doc._id
        if (kept) {
          this.refs.updateDocuments(q, [stored])
        }
        if (kept || total) {
          await this.callback(q, true)
        }
      } else {
        this.refs.updateDocuments(q, [stored])
        await this.callback(q, true)
      }
    }
  }

  private async callback (q: Query, bulkUpdate = false): Promise<void> {
    if (q.result instanceof Promise) {
      q.result = await q.result
    }

    const result = q.result

    if (!q.refsRegistered) {
      this.refs.updateDocuments(q, result.getDocs())
      q.refsRegistered = true
    }

    if (bulkUpdate) {
      this.queriesToUpdate.set(q.id, q)
    } else if (q.refreshing || q.securityStale) {
      q.notifyAfterRefresh = true
    } else {
      this.queriesToUpdate.delete(q.id)
      q.waitingCallbacks.clear()
      for (const [id, callback] of q.callbacks.entries()) {
        callback(toFindResult(result.getResult(id), q.total))
      }
    }
  }

  private async handleDocAddRelation (q: Query, doc: Doc): Promise<void> {
    if (q.options?.associations === undefined) return
    if (doc._class !== core.class.Relation) return
    const relation = doc as Relation
    const assoc = findAssociation(q.options.associations, relation.association)
    if (assoc !== undefined) {
      if (q.result instanceof Promise) {
        q.result = await q.result
      }
      const res = await this.fillRelationDoc(q.result, q.result.getDocs(), q.options.associations, relation)
      if (res) {
        this.queriesToUpdate.set(q.id, q)
      }
    }
  }

  async fillRelationDoc (
    qRes: ResultArray,
    docs: WithLookup<Doc>[],
    associations: AssociationQuery[] | undefined,
    relation: Relation
  ): Promise<boolean> {
    if (associations === undefined) return false
    let result = false
    for (const assoc of associations) {
      if (assoc[0] === relation.association) {
        const association = this.getModel().findObject(assoc[0])
        if (association === undefined) continue
        const sourceId = assoc[1] === 1 ? relation.docA : relation.docB
        const targetId = assoc[1] === 1 ? relation.docB : relation.docA
        const direct = assoc[1] === 1
        for (const doc of docs) {
          if (doc._id === sourceId) {
            const nestedAssoc = assoc[2]
            const options: FindOptions<Doc> | undefined =
              nestedAssoc !== undefined
                ? {
                    associations: nestedAssoc
                  }
                : undefined
            const docToPush = await this.findOne(
              direct ? association.classB : association.classA,
              {
                _id: targetId
              },
              options
            )
            if (docToPush === undefined) continue
            doc.$associations ??= {}
            const key = direct ? 'b' : 'a'
            const arr = doc.$associations?.[`${assoc[0]}_${key}`] ?? []
            const exists = arr.findIndex((p) => p._id === docToPush._id)
            if (exists !== -1) {
              arr[exists] = docToPush
            } else {
              arr.push(docToPush)
            }
            doc.$associations[`${assoc[0]}_${key}`] = arr
            if (qRes.findDoc(doc._id) !== undefined) {
              qRes.updateDoc(doc, false)
            }
            result = true
          }
        }
      }
    }
    for (const assoc of associations) {
      if (assoc[2] !== undefined) {
        const key = assoc[1] === 1 ? 'b' : 'a'
        for (const doc of docs) {
          const arr = doc.$associations?.[`${assoc[0]}_${key}`] ?? []
          if (arr.length > 0) {
            const res = await this.fillRelationDoc(qRes, arr, assoc[2], relation)
            if (res) {
              result = true
              if (qRes.findDoc(doc._id) !== undefined) {
                qRes.updateDoc(doc, false)
              }
            }
          }
        }
      }
    }
    return result
  }

  private async handleDocAddLookup (q: Query, doc: Doc): Promise<void> {
    if (q.options?.lookup === undefined) return
    const lookup = q.options.lookup
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    let needCallback = false
    needCallback = this.proccesLookupAddDoc(q.result, lookup, doc)

    if (needCallback) {
      if (q.options?.sort !== undefined) {
        q.result.sort(q._class, q.options.sort, this.getHierarchy(), this.client.getModel())
      }
      await this.callback(q, true)
    }
  }

  private proccesLookupAddDoc (docs: ResultArray, lookup: Lookup<Doc>, doc: Doc): boolean {
    let needCallback = false
    const lookupWays = this.getLookupWays(lookup, doc._class)
    for (const lookupWay of lookupWays) {
      const [objWay, key, reverseLookupKey] = lookupWay
      for (const resDoc of docs.getDocs()) {
        const obj = getObjectValue(objWay, resDoc)
        if (obj === undefined) continue
        let value = getObjectValue('$lookup.' + key, obj)
        const reverseCheck = reverseLookupKey !== undefined && (doc as any)[reverseLookupKey] === obj._id
        if (value == null && reverseCheck) {
          value = []
          obj.$lookup[key] = value
          needCallback = true
          docs.updateDoc(resDoc, false)
        }
        if (Array.isArray(value)) {
          if (this.client.getHierarchy().isDerived(doc._class, core.class.AttachedDoc) && reverseCheck) {
            const idx = (value as Doc[]).findIndex((p) => p._id === doc._id)
            if (idx === -1) {
              value.push(doc)
            } else {
              value[idx] = doc
            }
            needCallback = true
            docs.updateDoc(resDoc, false)
          }
        } else {
          if (obj[key] === doc._id) {
            obj.$lookup[key] = doc
            needCallback = true
            docs.updateDoc(resDoc, false)
          }
        }
      }
    }
    return needCallback
  }

  protected async txRemoveDoc (tx: TxRemoveDoc<Doc>, docCache: TxCache): Promise<TxResult> {
    for (const queries of this.queries.entries()) {
      const isTx = this.client.getHierarchy().isDerived(queries[0], core.class.Tx)
      for (const q of queries[1].values()) {
        if (isTx) {
          // handle add since Txes are immutable
          // await this.handleDocAdd(q, tx, true, docCache)
          if (this.match(q, tx, q.options?.lookup !== undefined)) {
            await this.handleDocAdd(q, tx, true, docCache)
          }

          await this.handleDocAddLookup(q, tx)
          continue
        }
        await this.handleDocRemove(q, tx, docCache)
      }
    }
    return {}
  }

  private async handleDocRemove (q: Query, tx: TxRemoveDoc<Doc>, docCache: TxCache): Promise<void> {
    const h = this.client.getHierarchy()
    // A mixin query holds docs of any base class; the removal names only that base class.
    if (
      q._class === tx.objectClass ||
      h.isDerived(q._class, tx.objectClass) ||
      h.isDerived(tx.objectClass, q._class) ||
      h.isMixin(q._class)
    ) {
      if (q.result instanceof Promise) {
        q.result = await q.result
      }
      const index = q.result.getDocs().find((p) => p._id === tx.objectId)
      if (index !== undefined) {
        if (q.options?.limit !== undefined && q.options.limit === q.result.length && q.query._id !== tx.objectId) {
          if (docCache.deferRefresh) docCache.refreshQueries.add(q)
          else await this.refresh(q)
          return
        }
        q.result.delete(index._id)
        this.refs.updateDocuments(q, [index], true)

        if (q.options?.total === true) {
          q.total--
        }
        await this.callback(q, true)
      } else if (q.options?.limit !== undefined && q.options.total === true && q.total > q.result.length) {
        if (docCache.deferRefresh) docCache.refreshQueries.add(q)
        else await this.refresh(q)
        return
      }
    }
    await this.handleDocRemoveLookup(q, tx)
    await this.handleDocRemoveRelation(q, tx)
  }

  private async handleDocRemoveRelation (q: Query, tx: TxRemoveDoc<Doc>): Promise<void> {
    if (q.options?.associations === undefined) return
    if (tx.objectClass !== core.class.Relation) return
    await this.refresh(q)
  }

  private async handleDocRemoveLookup (q: Query, tx: TxRemoveDoc<Doc>): Promise<void> {
    if (q.options?.lookup === undefined) return
    let needCallback = false
    const lookupWays = this.getLookupWays(q.options.lookup, tx.objectClass)
    if (lookupWays.length === 0) return
    if (q.result instanceof Promise) {
      q.result = await q.result
    }
    for (const lookupWay of lookupWays) {
      const [objWay, key] = lookupWay
      const docs = q.result
      for (const doc of docs.getDocs()) {
        const obj = getObjectValue(objWay, doc)
        if (obj === undefined) continue
        const value = getObjectValue('$lookup.' + key, obj)
        if (value === undefined) continue
        if (Array.isArray(value)) {
          const index = value.findIndex((p) => p._id === tx.objectId)
          if (index !== -1) {
            value.splice(index, 1)
            needCallback = true
            docs.updateDoc(doc, false)
          }
        } else {
          if (value._id === tx.objectId) {
            obj.$lookup[key] = undefined
            needCallback = true
            docs.updateDoc(doc, false)
          }
        }
      }
    }
    if (needCallback) {
      if (q.options?.sort !== undefined) {
        q.result.sort(q._class, q.options.sort, this.getHierarchy(), this.client.getModel())
      }
      await this.callback(q, true)
    }
  }

  private getLookupWays (
    lookup: Lookup<Doc>,
    _class: Ref<Class<Doc>>,
    parent: string = ''
  ): [string, string, string?][] {
    const result: [string, string, string?][] = []
    const hierarchy = this.client.getHierarchy()
    if (lookup._id !== undefined) {
      for (const key of Object.keys(lookup._id)) {
        const value = (lookup._id as any)[key]
        const [valueClass, reverseLookupKey] = Array.isArray(value) ? value : [value, 'attachedTo']
        const clazz = hierarchy.isMixin(valueClass) ? hierarchy.getBaseClass(valueClass) : valueClass
        if (hierarchy.isDerived(_class, clazz)) {
          result.push([parent, key, reverseLookupKey])
        }
      }
    }
    for (const key in lookup) {
      if (key === '_id') continue
      const value = (lookup as any)[key]
      if (Array.isArray(value)) {
        const clazz = hierarchy.isMixin(value[0]) ? hierarchy.getBaseClass(value[0]) : value[0]
        if (hierarchy.isDerived(_class, clazz)) {
          result.push([parent, key])
        }
        const lookupKey = '$lookup.' + key
        const newParent = parent.length > 0 ? parent + '.' + lookupKey : lookupKey
        const nested = this.getLookupWays(value[1], _class, newParent)
        if (nested.length > 0) {
          result.push(...nested)
        }
      } else {
        const clazz = hierarchy.isMixin(value) ? hierarchy.getBaseClass(value) : value
        if (hierarchy.isDerived(_class, clazz)) {
          result.push([parent, key])
        }
      }
    }
    return result
  }

  async _tx (tx: Tx, docCache: TxCache): Promise<TxResult> {
    switch (tx._class) {
      case core.class.TxCreateDoc:
        return await this.txCreateDoc(tx as TxCreateDoc<Doc>, docCache)
      case core.class.TxUpdateDoc:
        return await this.txUpdateDoc(tx as TxUpdateDoc<Doc>, docCache)
      case core.class.TxRemoveDoc:
        return await this.txRemoveDoc(tx as TxRemoveDoc<Doc>, docCache)
      case core.class.TxMixin:
        return await this.txMixin(tx as TxMixin<Doc, Doc>, docCache)
      case core.class.TxApplyIf:
        return await Promise.resolve([])
    }
    return {}
  }

  async tx (...txes: Tx[]): Promise<TxResult[]> {
    const result: TxResult[] = []
    const docCache = new TxCache(txes.length > 1)
    for (const tx of txes) {
      if (tx._class === core.class.TxWorkspaceEvent) {
        const evt = tx as TxWorkspaceEvent
        await this.checkUpdateEvents(evt)
        await this.changePrivateHandler(evt)
      }
      result.push(await this._tx(tx, docCache))
    }

    for (const q of docCache.refreshQueries) await this.refresh(q)

    if (this.queriesToUpdate.size > 0) {
      const copy = new Map(this.queriesToUpdate)
      this.queriesToUpdate.clear()

      for (const q of copy.values()) {
        if (q.refreshing || q.securityStale || q.notifyAfterRefresh === true || q.waitingCallbacks.size > 0) {
          q.notifyAfterRefresh = true
          await this.refresh(q)
        } else {
          if (q.result instanceof Promise) {
            q.result = await q.result
          }
          const qr = q.result
          for (const [id, callback] of q.callbacks.entries()) {
            callback(toFindResult(qr.getResult(id), q.total))
          }
        }
      }
    }
    return result
  }

  private async checkUpdateEvents (evt: TxWorkspaceEvent, trigger = true): Promise<void> {
    const h = this.client.getHierarchy()
    function hasClass (q: Query, classes: Ref<Class<Doc>>[]): boolean {
      return classes.includes(q._class) || classes.some((it) => h.isDerived(q._class, it) || h.isDerived(it, q._class))
    }
    if (evt.event === WorkspaceEvent.IndexingUpdate) {
      const indexingParam = evt.params as IndexingUpdateEvent
      for (const q of [...this.queue.values()]) {
        if (hasClass(q, indexingParam._class) && q.query.$search !== undefined) {
          if (!this.removeFromQueue(q)) {
            try {
              await this.refresh(q)
            } catch (err: any) {
              Analytics.handleError(err)
              console.error(err)
            }
          } else {
            this.removeQueue(q)
          }
        }
      }
      for (const v of this.queries.values()) {
        for (const q of v.values()) {
          if (hasClass(q, indexingParam._class) && q.query.$search !== undefined) {
            try {
              await this.refresh(q)
            } catch (err: any) {
              Analytics.handleError(err)
              console.error(err)
            }
          }
        }
      }
    }
    if (evt.event === WorkspaceEvent.BulkUpdate) {
      const params = evt.params as BulkUpdateEvent
      for (const q of [...this.queue.values()]) {
        if (hasClass(q, params._class)) {
          if (!this.removeFromQueue(q)) {
            try {
              await this.refresh(q)
            } catch (err: any) {
              Analytics.handleError(err)
              console.error(err)
            }
          } else {
            this.removeQueue(q)
          }
        }
      }
      for (const v of this.queries.values()) {
        for (const q of v.values()) {
          if (hasClass(q, params._class)) {
            try {
              await this.refresh(q)
            } catch (err: any) {
              Analytics.handleError(err)
              console.error(err)
            }
          }
        }
      }
    }
  }

  private async changePrivateHandler (evt: TxWorkspaceEvent): Promise<void> {
    if (evt.event === WorkspaceEvent.SecurityChange) {
      for (const q of [...this.queue.values()]) {
        if (typeof q.query.space !== 'string' || q.query.space === evt.objectSpace) {
          if (!this.removeFromQueue(q)) {
            try {
              q.securityStale = true
              await this.refresh(q)
            } catch (err: any) {
              Analytics.handleError(err)
              console.error(err)
            }
          } else {
            this.removeQueue(q)
          }
        }
      }
      for (const v of this.queries.values()) {
        for (const q of v.values()) {
          if (typeof q.query.space !== 'string' || q.query.space === evt.objectSpace) {
            try {
              q.securityStale = true
              await this.refresh(q)
            } catch (err: any) {
              Analytics.handleError(err)
              console.error(err)
            }
          }
        }
      }
    }
  }

  // No `projection` key without one: callers compare options by deep equality.
  private lookupOptions (
    lookup: Lookup<Doc> | undefined,
    projection: Record<string, any> | undefined
  ): FindOptions<Doc> {
    return projection !== undefined ? { lookup, projection } : { lookup }
  }

  private async __updateLookup (q: Query, updatedDoc: WithLookup<Doc>, ops: any): Promise<void> {
    for (const key in ops) {
      if (!key.startsWith('$')) {
        if (q.options !== undefined) {
          const lookup = (q.options.lookup as any)?.[key]
          if (lookup !== undefined) {
            const lookupClass = getLookupClass(lookup)
            const nestedLookup = getNestedLookup(lookup)
            if (Array.isArray(ops[key])) {
              ;(updatedDoc.$lookup as any)[key] = await this.findAll(
                lookupClass,
                { _id: { $in: ops[key] } },
                this.lookupOptions(nestedLookup, lookupProjection(q.options.projection, key))
              )
            } else {
              ;(updatedDoc.$lookup as any)[key] = await this.findOne(
                lookupClass,
                { _id: ops[key] },
                this.lookupOptions(nestedLookup, lookupProjection(q.options.projection, key))
              )
            }
          }
        }
      } else {
        if (key === '$push') {
          const pops = ops[key] ?? {}
          for (const pkey of Object.keys(pops)) {
            if (q.options !== undefined) {
              const lookup = (q.options.lookup as any)?.[pkey]
              if (lookup !== undefined) {
                const lookupClass = getLookupClass(lookup)
                const nestedLookup = getNestedLookup(lookup)
                const pp = updatedDoc.$lookup as any
                if (pp[pkey] === undefined) {
                  pp[pkey] = []
                }
                if (Array.isArray(pops[pkey])) {
                  const pushData = await this.findAll(
                    lookupClass,
                    { _id: { $in: pops[pkey] } },
                    this.lookupOptions(nestedLookup, lookupProjection(q.options.projection, pkey))
                  )
                  pp[pkey].push(...pushData)
                } else {
                  const d = await this.findOne(
                    lookupClass,
                    { _id: pops[pkey] },
                    this.lookupOptions(nestedLookup, lookupProjection(q.options.projection, pkey))
                  )
                  if (d !== undefined) {
                    pp[pkey].push(d)
                  }
                }
              }
            }
          }
        } else if (key === '$pull') {
          const pops = ops[key] ?? {}
          for (const pkey of Object.keys(pops)) {
            if (q.options !== undefined) {
              const lookup = (q.options.lookup as any)?.[pkey]
              if (lookup !== undefined) {
                const pid = pops[pkey]
                const pp = updatedDoc.$lookup as any
                if (pp[pkey] === undefined) {
                  pp[pkey] = []
                }
                if (Array.isArray(pid)) {
                  pp[pkey] = pp[pkey].filter((it: Doc) => !pid.includes(it._id))
                } else {
                  pp[pkey] = pp[pkey].filter((it: Doc) => it._id !== pid)
                }
              }
            }
          }
        }
      }
    }
  }

  private async __updateDoc (q: Query, updatedDoc: WithLookup<Doc>, tx: TxUpdateDoc<Doc>): Promise<void> {
    if (q.result instanceof ResultArray) {
      q.result.clearLoadedModifiedOn(tx.objectId)
    }
    TxProcessor.updateDoc2Doc(updatedDoc, tx)

    const ops = {
      ...tx.operations,
      modifiedBy: tx.modifiedBy,
      modifiedOn: tx.modifiedOn
    }
    await this.__updateLookup(q, updatedDoc, ops)
  }

  private async sort (q: Query, tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>, force = false): Promise<void> {
    const sort = q.options?.sort
    if (sort === undefined) return
    let needSort = force || sort.modifiedBy !== undefined || sort.modifiedOn !== undefined
    if (!needSort) needSort = this.checkNeedSort(sort, tx)

    if (needSort) {
      if (q.result instanceof Promise) {
        q.result = await q.result
      }
      q.result.sort(q._class, sort, this.getHierarchy(), this.client.getModel())
    }
  }

  private checkNeedSort (sort: SortingQuery<Doc>, tx: TxUpdateDoc<Doc> | TxMixin<Doc, Doc>): boolean {
    const ops =
      tx._class === core.class.TxMixin
        ? (tx as TxMixin<Doc, Doc>).attributes
        : ((tx as TxUpdateDoc<Doc>).operations as any)
    for (const key in ops) {
      if (key.startsWith('$')) {
        for (const opKey in ops[key]) {
          if (opKey in sort) return true
        }
      } else {
        if (key in sort) return true
      }
    }
    return false
  }

  private async updatedDocCallback (q: Query, res: ResultArray, updatedDoc: Doc | undefined): Promise<void> {
    if (q.options?.limit !== undefined && res.length > q.options.limit) {
      if (updatedDoc === undefined) {
        await this.refresh(q)
        return
      }
      if (res.getDocs()[q.options?.limit]._id === updatedDoc._id) {
        await this.refresh(q)
        return
      }
      const popped = res.pop()
      if (popped !== undefined) {
        this.refs.updateDocuments(q, [popped], true)
      }
      if (popped?._id !== updatedDoc._id) {
        await this.callback(q, true)
      }
    } else {
      await this.callback(q, true)
    }
  }
}

function getNestedLookup (lookup: Ref<Class<Doc>> | [Ref<Class<Doc>>, Lookup<Doc>]): Lookup<Doc> | undefined {
  return Array.isArray(lookup) ? lookup[1] : undefined
}

function getLookupClass (lookup: Ref<Class<Doc>> | [Ref<Class<Doc>>, Lookup<Doc>]): Ref<Class<Doc>> {
  return Array.isArray(lookup) ? lookup[0] : lookup
}

function findAssociation (
  associations: AssociationQuery[],
  association: Ref<Association>
): AssociationQuery | undefined {
  for (const assoc of associations) {
    if (assoc[0] === association) return assoc
  }
  for (const assoc of associations) {
    if (assoc[2] !== undefined) {
      const res = findAssociation(assoc[2], association)
      if (res !== undefined) {
        return assoc
      }
    }
  }
}
