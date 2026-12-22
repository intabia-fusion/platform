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
  AccountRole,
  type Class,
  type Client,
  type Doc,
  type DomainParams,
  type DomainResult,
  hasAccountRole,
  type MeasureContext,
  type OperationDomain,
  type Ref,
  type SessionData,
  type Status as DocStatus,
  systemAccount,
  systemAccountUuid,
  TxOperations,
  type Tx,
  type TxCreateDoc,
  type TxCUD,
  TxProcessor,
  type TxUpdateDoc
} from '@hcengineering/core'
import platform, { ForbiddenKind, forbiddenError, PlatformError, Severity, Status } from '@hcengineering/platform'
import {
  BaseMiddleware,
  SessionDataImpl,
  type Middleware,
  type PipelineContext,
  type TxMiddlewareResult
} from '@hcengineering/server-core'
import task, {
  type MergeStatusesParams,
  type MergeStatusesResult,
  type ProjectType,
  statusMergeDomain,
  statusRenameDomain,
  type StatusRenameRequest,
  skippedStatusTransfersKey,
  type StatusUsageParams,
  type StatusUsageResult,
  statusUsageDomain,
  type Task,
  type TaskType
} from '@hcengineering/task'
import {
  cancelPreparedRename,
  checkMergeParams,
  checkRenameRequest,
  checkUsageParams,
  countStatusUsage,
  mergeStatuses,
  prepareStatusRename
} from './statusMergeOps'

const badRequest = (message: string): PlatformError<any> =>
  new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, { message }))

function writesField (tx: TxCUD<Doc>, fieldName: string): boolean {
  const reserved = (key: string): boolean => key === fieldName || key.startsWith(`${fieldName}.`)
  if (tx._class === core.class.TxCreateDoc) return Object.keys((tx as TxCreateDoc<Doc>).attributes).some(reserved)
  if (tx._class !== core.class.TxUpdateDoc) return false
  return Object.entries((tx as TxUpdateDoc<Doc>).operations).some(([key, value]) => {
    if (reserved(key)) return true
    if (!key.startsWith('$') || value == null || typeof value !== 'object') return false
    return (
      Object.keys(value).some(reserved) ||
      (key === '$rename' && Object.values(value).some((field) => typeof field === 'string' && reserved(field)))
    )
  })
}

// The merge writes as the system account, below the guards that look at tx only, so the limits
// of the caller are checked here with the status the tx path uses for each of them.
function assertCanWrite (data: SessionData): void {
  if (data.readOnly === true) {
    throw new PlatformError(new Status(Severity.ERROR, platform.status.WorkspaceReadOnly, {}))
  }
  // As ApiKeyPermissionsMiddleware: the merge is raw CUD and reaches the model space
  const key = data.apiKey
  if (key !== undefined && (!key.canWrite || (key.opsOnly && data.opsApi !== true) || key.spaces.length > 0)) {
    throw forbiddenError(ForbiddenKind.ApiKey, 'The API key may not merge statuses', { account: data.account.uuid })
  }
  if (data.seatReadOnly === true) {
    throw forbiddenError(ForbiddenKind.SeatLimit, 'No seat on the plan: the account is read-only', {
      account: data.account.uuid
    })
  }
}

interface SystemContext {
  head: Middleware
  sctx: MeasureContext<SessionData>
  data: SessionDataImpl
}

type StatusOperation =
  | { kind: 'merge', params: MergeStatusesParams }
  | { kind: 'prepare', params: Exclude<StatusRenameRequest, { cancel: Ref<DocStatus> }> }
  | { kind: 'cancel', params: Extract<StatusRenameRequest, { cancel: Ref<DocStatus> }> }

/**
 * @public
 */
export class TaskMiddleware extends BaseMiddleware {
  private readonly statusOperations = new Set<Ref<ProjectType>>()
  private readonly pendingStatusAssignments = new Set<Promise<void>>()
  private readonly finalizingRemovals = new Set<{
    kinds: Array<Ref<TaskType>>
    statuses: Array<Ref<DocStatus>>
  }>()

  static async create (ctx: MeasureContext, context: PipelineContext, next?: Middleware): Promise<Middleware> {
    return new TaskMiddleware(context, next)
  }

  async domainRequest (ctx: MeasureContext, domain: OperationDomain, params: DomainParams): Promise<DomainResult> {
    if (domain !== statusMergeDomain && domain !== statusUsageDomain && domain !== statusRenameDomain) {
      return await this.provideDomainRequest(ctx, domain, params)
    }

    const data = (ctx as MeasureContext<SessionData>).contextData
    if (!hasAccountRole(data.account, AccountRole.Maintainer)) {
      throw forbiddenError(ForbiddenKind.WorkspaceRole, 'Only Maintainer or higher can merge or count statuses', {
        account: data.account.uuid
      })
    }

    if (domain === statusUsageDomain) {
      const reason = checkUsageParams(params)
      if (reason !== undefined) throw badRequest(reason)
      return { domain, value: await this.statusUsage(ctx, params as unknown as StatusUsageParams) }
    }
    assertCanWrite(data)
    if (domain === statusRenameDomain) {
      if (!checkRenameRequest(params)) throw badRequest('Invalid status rename request')
      const operation: StatusOperation = 'cancel' in params ? { kind: 'cancel', params } : { kind: 'prepare', params }
      return { domain, value: await this.runStatusOperation(ctx, operation) }
    }
    const reason = checkMergeParams(params)
    if (reason !== undefined) throw badRequest(reason)
    return {
      domain,
      value: await this.runStatusOperation(ctx, { kind: 'merge', params: params as unknown as MergeStatusesParams })
    }
  }

  private async runStatusOperation (ctx: MeasureContext, operation: StatusOperation): Promise<unknown> {
    const { params } = operation
    if (this.statusOperations.has(params.projectType)) {
      throw badRequest('Another status operation is running. Retry shortly.')
    }
    this.statusOperations.add(params.projectType)
    try {
      return await this.runMerge(ctx, operation)
    } finally {
      this.statusOperations.delete(params.projectType)
    }
  }

  // The system account below the whole pipeline head: model docs are stored as txes and broadcast,
  // and the caller's spaces limit neither what is read nor what is moved.
  private systemContext (ctx: MeasureContext, name: string): SystemContext {
    const head = this.context.head
    if (head === undefined) throw new PlatformError(new Status(Severity.ERROR, platform.status.BadRequest, {}))
    const sctx = ctx.newChild(name, {}) as MeasureContext<SessionData>
    const data = new SessionDataImpl(
      systemAccount,
      (ctx as MeasureContext<SessionData>).contextData.sessionId,
      true,
      { targets: {}, txes: [], queue: [], sessions: {} },
      this.context.workspace,
      true,
      undefined,
      undefined,
      this.context.modelDb,
      new Map(),
      'transactor'
    )
    sctx.contextData = data
    return { head, sctx, data }
  }

  private async statusUsage (ctx: MeasureContext, params: StatusUsageParams): Promise<StatusUsageResult> {
    const projectType = this.context.modelDb.findAllSync<ProjectType>(task.class.ProjectType, {
      _id: params.projectType
    })[0]
    if (projectType === undefined) throw badRequest(`project type ${params.projectType} not found`)
    const { head, sctx } = this.systemContext(ctx, 'status-usage')
    // Whole workspace: the system account sees private spaces, archived ones are asked for
    const count = async (_class: Ref<Class<Doc>>, query: Record<string, unknown>): Promise<number> =>
      (await head.findAll(sctx, _class, query as any, { limit: 1, total: true, showArchived: true })).total
    return await countStatusUsage(count, projectType, params)
  }

  private async runMerge (ctx: MeasureContext, operation: StatusOperation): Promise<unknown> {
    const { params } = operation
    const { head, sctx, data } = this.systemContext(ctx, 'status-merge')
    const skippedTransfers = new Set<Ref<Doc>>()
    data.contextCache.set(skippedStatusTransfersKey, skippedTransfers)
    let buffer: Tx[] = []
    let written = false
    const clearBroadcast = (): void => {
      data.broadcast.txes = []
      data.broadcast.queue = []
      data.broadcast.sessions = {}
    }
    // One broadcast per flush: past 10000 txes a broadcast collapses into a bulk update that
    // lacks the model txes, and a failed merge would never announce what it saved.
    const announce = async (): Promise<void> => {
      // processAsyncTriggers swaps its own session data into the context it ran in
      sctx.contextData = data
      // Same sequence as a client request: broadcast, then the async triggers, then what they produced.
      await head.handleBroadcast(sctx)
      clearBroadcast()
      const asyncs = data.asyncRequests ?? []
      data.asyncRequests = []
      if (asyncs.length === 0) return
      for (const r of asyncs) await r(sctx)
      sctx.contextData = data
      await head.handleBroadcast(sctx)
      clearBroadcast()
    }
    const flush = async (): Promise<void> => {
      const batch = buffer
      buffer = []
      if (batch.length === 0) return
      // A pipeline that fails halfway through a batch may have stored a part of it
      written = true
      try {
        await head.tx(sctx, batch)
      } finally {
        sctx.contextData = data
      }
      await announce()
    }
    // The lookup middleware drops the query fields from the docs it returns; give them back like wrapPipeline does.
    const restoreQueryFields = <T extends Doc>(docs: T[], query: Record<string, any>): T[] => {
      for (const doc of docs) {
        for (const [k, v] of Object.entries(query)) {
          const scalar = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
          // A dotted key is a path into the doc, not a field of it
          if (scalar && !k.includes('.') && (doc as any)[k] == null) (doc as any)[k] = v
        }
      }
      return docs
    }
    const client: Client = {
      getHierarchy: () => this.context.hierarchy,
      getModel: () => this.context.modelDb,
      findAll: async (_class, query, options) => {
        const res = await head.findAll(sctx, _class, query, options)
        restoreQueryFields(res, query)
        return res
      },
      findOne: async (_class, query, options) => {
        const res = await head.findAll(sctx, _class, query, { ...options, limit: 1 })
        return restoreQueryFields(res, query)[0]
      },
      tx: async (tx) => {
        if (tx._class === core.class.TxApplyIf) {
          await flush()
          try {
            const result = await head.tx(sctx, [tx])
            await announce()
            return Array.isArray(result) ? result[0] : result
          } finally {
            sctx.contextData = data
          }
        }
        buffer.push(tx)
        if (buffer.length >= 100) await flush()
        return {}
      },
      close: async () => {},
      domainRequest: async (d) => ({ domain: d as any, value: null as any }),
      searchFulltext: async () => ({ docs: [] })
    }
    try {
      const operations = new TxOperations(client, core.account.System)
      if (operation.kind === 'cancel') {
        const { params } = operation
        const type = await operations.findOne(task.class.ProjectType, { _id: params.projectType })
        return await this.finalizeStatusRemoval(
          type?.tasks ?? [],
          [params.cancel],
          async () => await cancelPreparedRename(operations, params.projectType, params.cancel)
        )
      }
      if (operation.kind === 'prepare') return { operation: await prepareStatusRename(operations, operation.params) }
      return await mergeStatuses(
        {
          client: operations,
          derived: new TxOperations(client, core.account.System, true),
          skippedTransfers,
          flush,
          finalizeStatusRemoval: async (kinds, statuses, finalize) =>
            await this.finalizeStatusRemoval(kinds, statuses, finalize)
        },
        operation.params
      )
    } catch (err: any) {
      ctx.error('status merge failed', { err, projectType: params.projectType })
      // The pipeline may have stored a batch and failed after that: its txes still have to go out
      if (data.broadcast.txes.length > 0 || data.broadcast.queue.length > 0) {
        await announce().catch((e: any) => {
          ctx.error('status merge broadcast failed', { err: e })
        })
      }
      const reason = err?.status?.code ?? err?.message ?? String(err)
      if (operation.kind === 'cancel') return false
      if (operation.kind === 'prepare') return { error: String(reason) }
      const note = written
        ? ' Part of the changes is already saved; run the merge again to finish it.'
        : ' Nothing was changed.'
      return {
        ok: false,
        merged: [],
        tasksMoved: 0,
        removed: [],
        kept: [],
        conflicts: [{ kind: 'conflict', message: `merge failed: ${String(reason)}.${note}` }]
      } satisfies MergeStatusesResult
    }
  }

  private async finalizeStatusRemoval<T>(
    kinds: Array<Ref<TaskType>>,
    statuses: Array<Ref<DocStatus>>,
    finalize: () => Promise<T>
  ): Promise<T> {
    if ([...this.finalizingRemovals].some((removal) => removal.kinds.some((kind) => kinds.includes(kind)))) {
      throw new Error('Another status removal is finishing for this task type. Retry the operation')
    }
    const removal = { kinds, statuses }
    this.finalizingRemovals.add(removal)
    try {
      // New assignments to the source are refused from this point. Let writes already admitted finish
      // before checking the remaining tasks and removing the status from the model.
      await Promise.all(this.pendingStatusAssignments)
      return await finalize()
    } finally {
      this.finalizingRemovals.delete(removal)
    }
  }

  async tx (ctx: MeasureContext, txes: Tx[]): Promise<TxMiddlewareResult> {
    let assignsStatus = false
    for (const _tx of txes) {
      if (!TxProcessor.isExtendsCUD(_tx._class)) continue
      const tx = _tx as TxCUD<Doc>
      const system = (ctx as MeasureContext<SessionData>).contextData?.account?.uuid === systemAccountUuid
      if (!system && writesField(tx, 'statusRenames')) {
        throw badRequest('Status rename reservations are managed by the server')
      }
      if (!system && this.context.hierarchy.isDerived(tx.objectClass, core.class.Status)) {
        this.checkStatusRenameEdit(tx)
      }
      if (writesField(tx, 'statuses')) this.checkReservedStatusPlacement(tx, system)
      if (tx._class === core.class.TxCreateDoc && this.context.hierarchy.isDerived(tx.objectClass, task.class.Task)) {
        const createTx = tx as TxCreateDoc<Task>
        const kind = createTx.attributes.kind
        assignsStatus = true
        this.checkStatusAssignment(kind, createTx.attributes.status)
        if (kind != null) {
          const taskType = this.context.modelDb.findAllSync<TaskType>(task.class.TaskType, { _id: kind })[0]
          if (taskType == null) {
            throw new PlatformError(
              new Status(Severity.ERROR, platform.status.BadRequest, {
                message: `TaskType '${kind}' not found`
              })
            )
          }
          if (!this.context.hierarchy.isDerived(tx.objectClass, taskType.targetClass)) {
            createTx.objectClass = taskType.targetClass
          }
        }
      } else if (
        tx._class === core.class.TxUpdateDoc &&
        this.context.hierarchy.isDerived(tx.objectClass, task.class.Task)
      ) {
        const updateTx = tx as TxUpdateDoc<Task>
        const changes = updateTx.operations as typeof updateTx.operations & {
          $set?: Partial<Pick<Task, 'status' | 'kind'>>
          $rename?: Record<string, string>
        }
        const kind = changes.kind ?? changes.$set?.kind
        const status = changes.status ?? changes.$set?.status
        const rename = Object.values(changes.$rename ?? {}).some((field) => field === 'status' || field === 'kind')
        if (kind != null || status != null || rename) {
          assignsStatus = true
          this.checkStatusAssignment(kind, status, rename)
        }
        const newKind = updateTx.operations.kind
        if (newKind != null) {
          const taskType = this.context.modelDb.findAllSync<TaskType>(task.class.TaskType, { _id: newKind })[0]
          if (taskType == null) {
            throw new PlatformError(
              new Status(Severity.ERROR, platform.status.BadRequest, {
                message: `TaskType '${newKind}' not found`
              })
            )
          }
          ;(updateTx.operations as any)._class = taskType.targetClass
        }
      }
    }
    if (!assignsStatus) return await this.provideTx(ctx, txes)
    let release = (): void => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    this.pendingStatusAssignments.add(pending)
    try {
      return await this.provideTx(ctx, txes)
    } finally {
      this.pendingStatusAssignments.delete(pending)
      release()
    }
  }

  private checkStatusRenameEdit (tx: TxCUD<Doc>): void {
    const removing = tx._class === core.class.TxRemoveDoc
    const changingCategory = tx._class === core.class.TxUpdateDoc && writesField(tx, 'category')
    if (!removing && !changingCategory) return
    const reserved = this.context.modelDb
      .findAllSync<ProjectType>(task.class.ProjectType, {})
      .some(
        (type) =>
          type.statusRenames?.some(
            (op) => op.target === tx.objectId || (changingCategory && op.source === tx.objectId)
          ) === true
      )
    if (reserved) {
      throw badRequest(
        removing
          ? 'Finish renaming this status before deleting it'
          : 'Finish renaming this status before changing its category'
      )
    }
  }

  private checkReservedStatusPlacement (tx: TxCUD<Doc>, system: boolean): void {
    const taskTypeId = tx.objectId as Ref<TaskType>
    let before: Ref<DocStatus>[] = []
    let after: Ref<DocStatus>[]
    if (tx._class === core.class.TxCreateDoc && this.context.hierarchy.isDerived(tx.objectClass, task.class.TaskType)) {
      after = (tx as TxCreateDoc<TaskType>).attributes.statuses ?? []
    } else if (tx._class === core.class.TxUpdateDoc) {
      const current = this.context.modelDb.findAllSync<TaskType>(task.class.TaskType, { _id: taskTypeId })[0]
      if (current === undefined) return
      before = current.statuses
      const updated = TxProcessor.updateDoc2Doc(structuredClone(current), tx as TxUpdateDoc<TaskType>)
      after = updated.statuses ?? []
    } else {
      return
    }
    const added = new Set(after.filter((id) => !before.includes(id)))
    const removed = system ? [] : before.filter((id) => !after.includes(id))
    if (added.size === 0 && removed.length === 0) return
    const types = this.context.modelDb.findAllSync<ProjectType>(task.class.ProjectType, {})
    if (types.some((type) => type.statusRenames?.some((op) => removed.includes(op.target)) === true)) {
      throw badRequest('Finish renaming this status before removing it from the task type')
    }
    if (
      types.some(
        (type) => type.statusRenames?.some((op) => added.has(op.target) && !op.taskTypes.includes(taskTypeId)) === true
      )
    ) {
      throw badRequest('Finish renaming this status before adding it to another task type')
    }
  }

  private checkStatusAssignment (kind?: Ref<TaskType>, status?: Ref<DocStatus>, rename = false): void {
    for (const removal of this.finalizingRemovals) {
      if (removal.kinds.length === 0) continue
      if (
        rename ||
        ((kind == null || removal.kinds.includes(kind)) && (status == null || removal.statuses.includes(status)))
      ) {
        throw badRequest('The status is being removed. Retry the task change after the removal finishes')
      }
    }
  }
}
