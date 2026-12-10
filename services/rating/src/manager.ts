/* eslint-disable @typescript-eslint/unbound-method */
import type {
  Class,
  Doc,
  Domain,
  MeasureContext,
  Ref,
  Tx,
  TxCreateDoc,
  TxCUD,
  Version,
  WorkspaceInfoWithStatus,
  WorkspaceUuid
} from '@hcengineering/core'
import core, { Hierarchy, ModelDb, systemAccountUuid, TxProcessor, versionToString } from '@hcengineering/core'
import { getAccountClient, getTransactorEndpoint } from '@hcengineering/server-client'
import {
  QueueTopic,
  QueueWorkspaceEvent,
  type ConsumerControl,
  type ConsumerHandle,
  type ConsumerMessage,
  type PlatformQueue,
  type PlatformQueueProducer,
  type QueueWorkspaceMessage
} from '@hcengineering/server-core'
import { sharedSystemModel } from '@hcengineering/middleware'
import { generateToken } from '@hcengineering/server-token'

import { RatingCalculator } from './calculator'
import { QueueRatingEvent, ratingEvents, type QueueCalculateMessage, type QueueRatingMessage } from './types'
import { fulltextModelFilter, getIgnoreDomains } from './utils'

const ratingTopic = 'rating'

const closeTimeout = 5 * 60 * 1000

function parseIntInRange (raw: string | undefined, def: number, min: number, max: number): number {
  const n = parseInt(raw ?? '', 10)
  if (!Number.isFinite(n) || n < min || n > max) return def
  return n
}

export class WorkspaceManager {
  calculators = new Map<string, RatingCalculator | Promise<RatingCalculator>>()

  restoring = new Set<WorkspaceUuid>()
  sysHierarchy = new Hierarchy()
  sysModel = new ModelDb(this.sysHierarchy)

  workspaceConsumer?: ConsumerHandle

  ratingConsumer?: ConsumerHandle

  txConsumer?: ConsumerHandle

  ignoreDomains!: Map<Domain, Set<Ref<Class<Doc>>>>

  constructor (
    readonly ctx: MeasureContext,
    readonly model: Tx[],
    private readonly opt: {
      queue: PlatformQueue
      dbURL: string
      serverSecret: string
      accountsUrl: string
    }
  ) {
    // The filter needs a complete hierarchy, so classes are applied before documents are dropped.
    for (const tx of model) {
      this.sysHierarchy.tx(tx)
    }
    // System model is the same for every workspace, so it is built (and filtered) once.
    this.sysModel.addTxes(ctx, fulltextModelFilter(this.sysHierarchy, model), true)
    if (sharedSystemModel) {
      // Shared with every calculator: frozen, a stray direct write throws instead of corrupting neighbours.
      this.sysModel.freeze()
    }

    this.supportedVersion = TxProcessor.createDoc2Doc(
      model.find(
        (it) => TxProcessor.isExtendsCUD(it._class) && (it as TxCUD<Doc>).objectClass === core.class.Version
      ) as TxCreateDoc<Version>
    )

    this.ignoreDomains = new Map(getIgnoreDomains(this.sysHierarchy, this.sysModel))
  }

  shutdownInterval: any

  ratingProducer!: PlatformQueueProducer<QueueRatingMessage>

  txInformer: any

  supportedVersion: Version

  async startRatingCalculator (): Promise<void> {
    this.shutdownInterval = setInterval(() => {
      for (const [k, v] of [...this.calculators.entries()]) {
        if (v instanceof Promise) {
          continue
        }
        if (Date.now() - v.lastUpdate > closeTimeout) {
          this.calculators.delete(k)
          void v.close()
        }
      }
    }, closeTimeout) // Every 5 minutes we should close unused indexes.

    // We need to check for topis are created properly

    await this.opt.queue.createTopic(ratingTopic, 10)

    this.ratingProducer = this.opt.queue.getProducer<QueueRatingMessage>(this.ctx, ratingTopic)

    // System model and system hierarchy, to filter out some of transactions not related to ratings at all

    this.workspaceConsumer = this.opt.queue.createConsumer<QueueWorkspaceMessage>(
      this.ctx,
      QueueTopic.Workspace,
      this.opt.queue.getClientId(),
      async (ctx, msg, control) => {
        await this.processWorkspaceEvent(ctx, msg, control)
      }
    )

    this.ratingConsumer = this.opt.queue.createBatchConsumer<QueueRatingMessage>(
      this.ctx,
      ratingTopic,
      this.opt.queue.getClientId(),
      async (ctx, msgs, control) => {
        await this.processRatingEvents(ctx, msgs, control)
      },
      {
        batchSize: parseIntInRange(process.env.RATING_EVENT_BATCH_SIZE, 100, 1, 500),
        batchTimeout: parseIntInRange(process.env.RATING_EVENT_BATCH_TIMEOUT, 100, 0, 5000)
      }
    )

    let txMessages: number = 0
    this.txConsumer = this.opt.queue.createBatchConsumer<TxCUD<Doc>>(
      this.ctx,
      QueueTopic.Tx,
      this.opt.queue.getClientId(),
      async (ctx, msgs) => {
        clearTimeout(this.txInformer)
        this.txInformer = setTimeout(() => {
          this.ctx.info('tx message', { count: txMessages })
          txMessages = 0
        }, 5000)

        txMessages += msgs.length

        await this.processTxTransactions(ctx, msgs)
      },
      {
        batchSize: parseIntInRange(process.env.RATING_TX_BATCH_SIZE, 100, 1, 500),
        batchTimeout: parseIntInRange(process.env.RATING_TX_BATCH_TIMEOUT, 100, 0, 5000)
      }
    )
  }

  private async processTxTransactions (ctx: MeasureContext, msgs: ConsumerMessage<TxCUD<Doc>>[]): Promise<void> {
    try {
      const byWorkspace = new Map<WorkspaceUuid, Tx[]>()
      for (const m of msgs) {
        const tx = m.value
        if (tx.objectSpace === core.space.DerivedTx) {
          continue
        }
        if (!TxProcessor.isExtendsCUD(tx._class)) {
          continue
        }
        const cud = tx as TxCUD<Doc>
        const domain = this.sysHierarchy.findDomain(cud.objectClass)

        // If in ignore domains, skip
        const d = domain != null ? this.ignoreDomains.get(domain) : undefined
        if (d?.has(cud.objectClass) === true) {
          continue
        }

        let list = byWorkspace.get(m.workspace)
        if (list === undefined) {
          list = []
          byWorkspace.set(m.workspace, list)
        }
        list.push(tx)
      }

      for (const [ws, txes] of byWorkspace) {
        if (txes.length > 0) {
          await this.ratingProducer.send(
            ctx,
            ws,
            txes.map((tx) => ratingEvents.calculate(tx))
          )
        }
      }
    } catch (err: any) {
      this.ctx.error('Could not process transactions', { err, count: msgs.length })
    }
  }

  private async processWorkspaceEvent (
    ctx: MeasureContext,
    m: ConsumerMessage<QueueWorkspaceMessage>,
    control: ConsumerControl
  ): Promise<void> {
    const ws = m.workspace
    const mm = m.value

    this.ctx.info('workspace event', { type: mm.type, workspace: ws })

    if (mm.type === QueueWorkspaceEvent.Restoring) {
      this.restoring.add(ws)
      await this.closeWorkspace(ws)
    } else if (
      mm.type === QueueWorkspaceEvent.Created ||
      mm.type === QueueWorkspaceEvent.Restored ||
      mm.type === QueueWorkspaceEvent.FullReindex
    ) {
      if (mm.type === QueueWorkspaceEvent.Restored) {
        this.restoring.delete(ws)
      }

      if (this.restoring.has(ws)) {
        // Ignore rating in case of restoring
        return
      }
      await this.ratingProducer.send(ctx, ws, [ratingEvents.reindex()])
    } else if (mm.type === QueueWorkspaceEvent.Upgraded) {
      this.ctx.warn('Upgraded', this.supportedVersion)
      await this.closeWorkspace(ws)
    }
  }

  private async processRatingEvents (
    ctx: MeasureContext,
    msgs: ConsumerMessage<QueueRatingMessage>[],
    control: ConsumerControl
  ): Promise<void> {
    const byWorkspace = new Map<WorkspaceUuid, Tx[]>()
    for (const m of msgs) {
      const mm = m.value
      ctx.info('rating event', { type: mm.type, workspace: m.workspace })
      if (mm.type === QueueRatingEvent.Reindex) {
        await this.processRatingEvent(ctx, m, control)
        continue
      }
      if (mm.type !== QueueRatingEvent.Calculate) {
        continue
      }
      if (this.restoring.has(m.workspace)) {
        continue
      }
      let list = byWorkspace.get(m.workspace)
      if (list === undefined) {
        list = []
        byWorkspace.set(m.workspace, list)
      }
      list.push((mm as QueueCalculateMessage).tx)
    }

    for (const [ws, txes] of byWorkspace) {
      await control.heartbeat()
      await this.withRating(
        ctx,
        ws,
        true,
        async (indexer) => {
          try {
            await indexer.calculate(ctx, txes, control)
          } catch (err: any) {
            ctx.error('failed to reindex domain', { workspace: ws })
            throw err
          }
        },
        control
      )
    }
  }

  private async processRatingEvent (
    ctx: MeasureContext,
    m: ConsumerMessage<QueueRatingMessage>,
    control: ConsumerControl
  ): Promise<void> {
    const ws = m.workspace
    const mm = m.value

    if (mm.type === QueueRatingEvent.Reindex) {
      await this.withRating(
        ctx,
        ws,
        true,
        async (indexer) => {
          await indexer.dropWorkspace()
          ctx.info('reranking full', { workspace: ws })
          await ctx.with(
            'reindex-workspace',
            {},
            async (ctx) => {
              await indexer.recalculateAll(ctx, control)
            },
            { workspace: ws }
          )
          ctx.info('reindex full done', { workspace: ws })
        },
        control
      )
    }
  }

  public async getWorkspaceInfo (ctx: MeasureContext, token?: string): Promise<WorkspaceInfoWithStatus | undefined> {
    const accountClient = getAccountClient(token)
    try {
      return await accountClient.getWorkspaceInfo(false)
    } catch (err: any) {
      ctx.error('Workspace not available for token', { err })
      return undefined
    }
  }

  async getTransactorAPIEndpoint (token: string): Promise<string | undefined> {
    return (await getTransactorEndpoint(token, 'internal')).replace('wss://', 'https://').replace('ws://', 'http://')
  }

  async createCalculator (
    ctx: MeasureContext,
    workspace: WorkspaceUuid,
    token: string | undefined,
    control?: ConsumerControl
  ): Promise<RatingCalculator> {
    while (true) {
      const workspaceInfo = await this.getWorkspaceInfo(ctx, token)
      if (workspaceInfo === undefined) {
        throw new Error('Workspace not found')
      }
      if (
        workspaceInfo.versionMajor !== this.supportedVersion.major ||
        workspaceInfo.versionMinor !== this.supportedVersion.minor ||
        workspaceInfo.versionPatch !== this.supportedVersion.patch
      ) {
        ctx.warn('wrong version', {
          workspace,
          version: versionToString({
            major: workspaceInfo.versionMajor,
            minor: workspaceInfo.versionMinor,
            patch: workspaceInfo.versionPatch
          }),
          supportedVersion: this.supportedVersion
        })
        if (workspaceInfo.processingAttemps < 4) {
          await new Promise((resolve) => setTimeout(resolve, 10000))
          continue
        }
        throw new Error('Workspace limit reached')
      }
      ctx.warn('indexer created', { workspace })
      return await RatingCalculator.create(
        ctx,
        this.model,
        sharedSystemModel ? this.sysHierarchy : undefined,
        sharedSystemModel ? this.sysModel : undefined,
        {
          uuid: workspace,
          dataId: workspaceInfo.dataId,
          url: workspaceInfo.url
        },
        this.opt.dbURL,
        (token) => this.getTransactorAPIEndpoint(token),
        control
      )
    }
  }

  async withRating (
    ctx: MeasureContext,
    workspace: WorkspaceUuid,
    create: boolean = false,
    op: (indexer: RatingCalculator) => Promise<void>,
    control?: ConsumerControl
  ): Promise<boolean> {
    while (this.restoring.has(workspace)) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    let idx = this.calculators.get(workspace)
    if (idx === undefined && create) {
      let token: string
      try {
        token = generateToken(systemAccountUuid, workspace, { service: 'rating' })
      } catch (err: any) {
        this.ctx.error('Error generating token', { err, systemAccountUuid, workspace })
        return false
      }

      idx = this.createCalculator(ctx, workspace, token, control)
      this.calculators.set(workspace, idx)
    }
    if (idx === undefined) {
      return false
    }
    try {
      if (idx instanceof Promise) {
        idx = await idx
        this.calculators.set(workspace, idx)
      }
    } catch (err: any) {
      this.calculators.delete(workspace)
      return false
    }
    if (await idx.doOperation(op)) {
      this.calculators.delete(workspace)
    }
    return true
  }

  async shutdown (deleteTopics: boolean = false): Promise<void> {
    clearInterval(this.shutdownInterval)
    clearTimeout(this.txInformer)
    await this.txConsumer?.close()
    await this.workspaceConsumer?.close()
    await this.ratingConsumer?.close()
    await this.ratingProducer.close()

    for (const v of this.calculators.values()) {
      if (v instanceof Promise) {
        const d = await v
        await d.close()
      } else {
        await v.close()
      }
    }
    if (deleteTopics) {
      await this.opt.queue.deleteTopics()
    }
  }

  async closeWorkspace (workspace: WorkspaceUuid): Promise<void> {
    let idx = this.calculators.get(workspace)
    if (idx !== undefined) {
      if (idx instanceof Promise) {
        idx = await idx
      }
      if (await idx.close()) {
        this.calculators.delete(workspace)
      }
    }
  }
}
