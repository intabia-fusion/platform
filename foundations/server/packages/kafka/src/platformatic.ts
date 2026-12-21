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

import { type MeasureContext, type WorkspaceUuid } from '@hcengineering/core'
import {
  type ConsumerControl,
  type ConsumerHandle,
  type ConsumerMessage,
  type PlatformQueue,
  type PlatformQueueProducer,
  QueueTopic,
  getRegionTopic
} from '@hcengineering/server-core'
import {
  Admin,
  Consumer,
  type BaseOptions,
  type ConsumeOptions,
  MessagesStreamFallbackModes,
  MessagesStreamModes,
  Producer,
  type Message,
  type MessagesBatch,
  type MessagesStream
} from '@platformatic/kafka'
import { TOPIC_PARTITIONS, type QueueConfig, intEnv, resolveSubscription } from './config'

const CRASH_RESTART_DELAY = 5000
const MAX_CRASH_RESTART_DELAY = 60000
const QUEUE_DEAD_TIMEOUT = 60000
const MAX_RETRY_DELAY_SECONDS = 10
const DEFAULT_SESSION_TIMEOUT = 30000
const DEFAULT_REBALANCE_TIMEOUT = 120000
const STREAM_START_TIMEOUT = 30000

function platformaticClientOptions (config: QueueConfig): BaseOptions {
  const initial = intEnv('QUEUE_INITIAL_RETRY_TIME', 300)
  const max = intEnv('QUEUE_MAX_RETRY_TIME', 30000)
  const opts: BaseOptions = {
    clientId: config.clientId,
    bootstrapBrokers: config.brokers,
    retries: intEnv('QUEUE_RETRIES', Number.MAX_SAFE_INTEGER),
    retryDelay: (_client: object, _operation: string, attempt: number) =>
      Math.min(max, initial * 2 ** Math.max(0, attempt - 1))
  }
  if (config.ssl !== undefined && config.ssl !== false) {
    opts.tls = config.ssl === true ? {} : config.ssl
  }
  return opts
}

function sleep (ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function getHeader (message: { headers?: Map<Buffer, Buffer> | Record<string, any> }, name: string): string | undefined {
  const headers = message.headers
  if (headers === undefined || headers === null) return undefined
  if (headers instanceof Map) {
    for (const [key, value] of headers.entries()) {
      if (key?.toString() === name) return value?.toString()
    }
    return undefined
  }
  const value = (headers as Record<string, any>)[name]
  return value === undefined || value === null ? undefined : value.toString()
}

async function ensureTopic (
  admin: Admin,
  kTopic: string,
  existing: Set<string>,
  partitions: number
): Promise<void> {
  if (existing.has(kTopic)) return
  console.info(`Creating topic ${kTopic} with ${partitions} partitions`)
  try {
    await admin.createTopics({ topics: [{ topic: kTopic, partitions }] })
    existing.add(kTopic)
    console.info(`Topic ${kTopic} created successfully`)
  } catch (err: any) {
    try {
      const current = new Set(await admin.listTopics())
      if (current.has(kTopic)) {
        console.info(`Topic ${kTopic} already exists (created by another service), skipping`)
        existing.add(kTopic)
        return
      }
    } catch {
      // Fall through to the generic creation failure below; the caller retries.
    }
    console.info(`Topic ${kTopic} creation failed (${String(err?.message ?? err)}), will retry on next startup`)
  }
}

async function ensureTopics (
  ctx: MeasureContext,
  config: QueueConfig,
  topics: string[],
  partitions: number,
  stopped: () => boolean
): Promise<void> {
  const admin = new Admin(platformaticClientOptions(config))
  let delay = 100
  try {
    while (!stopped()) {
      try {
        const existing = new Set(await admin.listTopics())
        for (const t of topics) {
          await ensureTopic(admin, t, existing, partitions)
        }
        const missing = topics.filter((t) => !existing.has(t))
        if (missing.length === 0) return
        ctx.warn('kafka topics are still missing, retrying', { missing, delay })
      } catch (err: any) {
        ctx.warn('failed to ensure kafka topics, retrying', { err })
      }
      await sleep(delay)
      delay = Math.min(delay * 2, 5000)
    }
  } finally {
    await admin.close().catch(() => {})
  }
}

class PlatformaticQueueProducerImpl implements PlatformQueueProducer<any> {
  private readonly producer: Producer<Buffer, Buffer, Buffer, Buffer>
  private closed = false

  constructor (
    readonly ctx: MeasureContext,
    config: QueueConfig,
    private readonly topic: string,
    private readonly queue: PlatformQueue
  ) {
    this.producer = new Producer<Buffer, Buffer, Buffer, Buffer>({
      ...platformaticClientOptions(config),
      autocreateTopics: true
    })
  }

  getQueue (): PlatformQueue {
    return this.queue
  }

  async send (ctx: MeasureContext, workspace: WorkspaceUuid, msgs: any[], partitionKey?: string): Promise<void> {
    if (msgs.length === 0) return
    await this.ctx.with('send', { topic: this.topic }, async () => {
      const meta = Buffer.from(JSON.stringify(ctx.extractMeta()))
      await this.producer.send({
        messages: msgs.map((m) => ({
          topic: this.topic,
          key: Buffer.from(`${partitionKey ?? workspace}`),
          value: Buffer.from(JSON.stringify(m)),
          headers: {
            workspace: Buffer.from(workspace),
            meta
          }
        })),
        compression: 'snappy'
      })
    })
  }

  isClosed (): boolean {
    return this.closed
  }

  async close (): Promise<void> {
    if (this.closed) return
    this.closed = true
    await this.ctx.with('disconnect', {}, () => this.producer.close())
  }
}

interface PlatformaticConsumerOptions {
  fromBegining?: boolean
  retryDelay?: number
  maxRetryDelay?: number
  sessionTimeout?: number
  regions?: string[]
  deleteGroupOnClose?: boolean
  deadTimeout?: number
  crashRestartDelay?: number
  onDead?: () => void
  batchBoundary?: (previous: ConsumerMessage<any>, next: ConsumerMessage<any>) => boolean
  batchSize?: number
  batchTimeout?: number
}

interface ParsedMessage {
  topic: string
  partition: number
  offset: bigint
  workspace: WorkspaceUuid
  value: any
  meta: any
}

class PlatformaticQueueConsumerImpl implements ConsumerHandle {
  private closed = false
  private currentConsumer: Consumer<Buffer, Buffer, Buffer, Buffer> | undefined
  private currentStream: MessagesStream<any, any, any, any, any> | undefined
  private readonly ready: Promise<void>
  private resolveReady: (() => void) | undefined
  private deadTimer: ReturnType<typeof setTimeout> | undefined
  private readonly deadTimeout: number
  private readonly batchSize: number

  constructor (
    private readonly ctx: MeasureContext,
    private readonly config: QueueConfig,
    private readonly topics: string[],
    private readonly partitions: number,
    private readonly groupId: string,
    private readonly onSingleMessage: (
      ctx: MeasureContext,
      msg: ConsumerMessage<any>,
      queue: ConsumerControl
    ) => Promise<void>,
    private readonly onBatchMessage: ((
      ctx: MeasureContext,
      msgs: ConsumerMessage<any>[],
      queue: ConsumerControl
    ) => Promise<void>) | undefined,
    private readonly options?: PlatformaticConsumerOptions
  ) {
    this.ready = new Promise<void>((resolve) => {
      this.resolveReady = resolve
    })
    this.deadTimeout = options?.deadTimeout ?? intEnv('QUEUE_DEAD_TIMEOUT', QUEUE_DEAD_TIMEOUT)
    const rawBatchSize = options?.batchSize
    this.batchSize = typeof rawBatchSize === 'number' && Number.isFinite(rawBatchSize) && rawBatchSize >= 1 ? Math.floor(rawBatchSize) : 1
    this.armDeadWatchdog()
    void this.runLoop()
  }

  private markReady (): void {
    const resolve = this.resolveReady
    this.resolveReady = undefined
    resolve?.()
  }

  private armDeadWatchdog (): void {
    if (this.deadTimeout <= 0 || this.closed || this.deadTimer !== undefined) return
    this.deadTimer = setTimeout(() => {
      this.deadTimer = undefined
      if (this.closed || this.currentConsumer?.isConnected() === true) return
      this.ctx.error('queue unreachable for too long, exiting to be restarted', { timeoutMs: this.deadTimeout })
      const onDead = this.options?.onDead ?? (() => process.exit(1))
      onDead()
    }, this.deadTimeout)
    this.deadTimer.unref?.()
  }

  private clearDeadWatchdog (): void {
    if (this.deadTimer !== undefined) clearTimeout(this.deadTimer)
    this.deadTimer = undefined
  }

  private watchConsumer (consumer: Consumer<Buffer, Buffer, Buffer, Buffer>): void {
    const onConnect = (): void => {
      if (this.closed) return
      if (consumer.isConnected()) this.clearDeadWatchdog()
    }
    const onDisconnect = (): void => {
      if (this.closed) return
      if (!consumer.isConnected()) this.armDeadWatchdog()
    }
    consumer.on('client:broker:connect', onConnect)
    consumer.on('client:broker:disconnect', onDisconnect)
    if (consumer.isConnected()) this.clearDeadWatchdog()
  }

  private hasPartition (topic: string, partition: number): boolean {
    const assignments = this.currentConsumer?.assignments
    if (assignments === null || assignments === undefined) return false
    return assignments.some((a) => a.topic === topic && a.partitions.includes(partition))
  }

  private restartDelayMs (): number {
    const value = this.options?.crashRestartDelay
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : CRASH_RESTART_DELAY
  }

  private async runLoop (): Promise<void> {
    const baseDelay = this.restartDelayMs()
    let delay = baseDelay
    while (!this.closed) {
      const startedAt = Date.now()
      try {
        await this.startOnce()
        if (this.closed) break
        this.ctx.error('consumer stream ended unexpectedly, restarting')
      } catch (err: any) {
        if (this.closed) break
        this.ctx.error('failed to consume, restarting', { err })
      }
      if (Date.now() - startedAt > 1000) {
        delay = baseDelay
      }
      if (this.closed) break
      await sleep(delay)
      delay = Math.min(delay * 2, MAX_CRASH_RESTART_DELAY)
    }
  }

  private async startOnce (): Promise<void> {
    await ensureTopics(this.ctx, this.config, this.topics, this.partitions, () => this.closed)
    if (this.closed) return

    const sessionTimeout = this.options?.sessionTimeout ?? DEFAULT_SESSION_TIMEOUT
    const consumer = new Consumer<Buffer, Buffer, Buffer, Buffer>({
      ...platformaticClientOptions(this.config),
      groupId: this.groupId,
      sessionTimeout,
      rebalanceTimeout: Math.max(DEFAULT_REBALANCE_TIMEOUT, sessionTimeout),
      groupLostRejoinDelay: CRASH_RESTART_DELAY
    })
    this.currentConsumer = consumer
    this.watchConsumer(consumer)

    let stream: MessagesStream<any, any, any, any, any> | undefined
    let startTimer: ReturnType<typeof setTimeout> | undefined
    let rejectStall: ((err: Error) => void) | undefined
    const stalled = new Promise<never>((_resolve, reject) => {
      rejectStall = reject
    })
    try {
      const fallbackMode =
        this.options?.fromBegining === true ? MessagesStreamFallbackModes.EARLIEST : MessagesStreamFallbackModes.LATEST
      const sanitizedBatchTimeout =
        typeof this.options?.batchTimeout === 'number' &&
        Number.isFinite(this.options.batchTimeout) &&
        this.options.batchTimeout >= 0
          ? this.options.batchTimeout
          : undefined
      const consumeOptions: ConsumeOptions<Buffer, Buffer, Buffer, Buffer> = {
        topics: this.topics,
        mode: MessagesStreamModes.COMMITTED,
        fallbackMode,
        autocommit: false,
        ...(sanitizedBatchTimeout !== undefined ? { maxWaitTime: sanitizedBatchTimeout } : {})
      }

      if (this.onBatchMessage !== undefined) {
        stream = await consumer.consume({ ...consumeOptions, batch: this.batchSize })
      } else {
        stream = await consumer.consume(consumeOptions)
      }
      this.currentStream = stream
      stream.once('offsets', () => {
        this.markReady()
      })
      stream.once('fetch', () => {
        if (startTimer !== undefined) clearTimeout(startTimer)
        startTimer = undefined
        this.markReady()
      })
      stream.on('error', (err: Error) => {
        if (!this.closed) this.ctx.warn('consumer stream error', { err })
      })
      // A stream that never completes its first fetch is silently dead: it joined the group and keeps
      // heartbeats, but no offsets are ever committed (seen when the topic was created during startup).
      startTimer = setTimeout(() => {
        startTimer = undefined
        if (this.closed || this.currentStream !== stream) return
        this.ctx.warn('consumer stream did not fetch, restarting', { timeoutMs: STREAM_START_TIMEOUT })
        void stream?.destroy(new Error('consumer stream did not start fetching'))
        // A stuck stream can hang before _construct finishes, where destroy() never rejects its reader.
        rejectStall?.(new Error('consumer stream did not start fetching'))
      }, STREAM_START_TIMEOUT)
      startTimer.unref?.()
      if (this.closed) return
      const processing = this.onBatchMessage !== undefined ? this.consumeBatch(stream) : this.consumeSingle(stream)
      await Promise.race([processing, stalled])
    } finally {
      if (startTimer !== undefined) clearTimeout(startTimer)
      if (this.currentStream === stream) this.currentStream = undefined
      if (this.currentConsumer === consumer) this.currentConsumer = undefined
      const cleanup = (async () => {
        if (stream !== undefined) {
          await stream.close().catch(() => {})
        }
        await consumer.close(true).catch(() => {})
      })()
      await Promise.race([cleanup, sleep(5000)])
    }
  }

  private consumeOptions (): any {
    return {
      retryDelay: this.options?.retryDelay ?? 1000,
      maxRetryDelay: this.options?.maxRetryDelay ?? MAX_RETRY_DELAY_SECONDS
    }
  }

  private async consumeSingle (stream: MessagesStream<any, any, any, any, any>): Promise<void> {
    const { retryDelay, maxRetryDelay } = this.consumeOptions()
    await stream.process(
      async (message: Message<Buffer, Buffer, Buffer, Buffer>) => {
        const msgKey = message.key?.toString() ?? ''
        const msgData = JSON.parse(message.value?.toString() ?? '{}')
        const meta = JSON.parse(getHeader(message, 'meta') ?? '{}')
        const workspace = (getHeader(message, 'workspace') ?? msgKey) as WorkspaceUuid
        let paused = false
        const control: ConsumerControl = {
          pause: () => {
            paused = true
            stream.pause()
          },
          heartbeat: async () => {}
        }
        try {
          let to = 1
          while (true) {
            if (this.closed) return
            try {
              await this.ctx.with(
                'handle-msg',
                {},
                (ctx) => this.onSingleMessage(ctx, { workspace, value: msgData }, control),
                {},
                { meta }
              )
              return
            } catch (err: any) {
              this.ctx.error('failed to process message', { err, msgKey, msgData, workspace })
              if (this.closed) return
              if (!this.hasPartition(message.topic, message.partition)) {
                this.ctx.warn('member evicted during message, bailing to rejoin')
                throw new Error('partition revoked while processing message')
              }
              await sleep(to * retryDelay)
              if (to < maxRetryDelay) to++
            }
          }
        } finally {
          if (paused && !this.closed) stream.resume()
        }
      },
      { concurrency: 1 }
    )
  }

  private async consumeBatch (stream: MessagesStream<any, any, any, any, any>): Promise<void> {
    for await (const batch of stream as AsyncIterable<MessagesBatch<Buffer, Buffer, Buffer, Buffer>>) {
      if (this.closed) break
      await this.processBatch(stream, batch)
    }
  }

  private async processBatch (
    stream: MessagesStream<any, any, any, any, any>,
    batch: MessagesBatch<Buffer, Buffer, Buffer, Buffer>
  ): Promise<void> {
    const parsed: ParsedMessage[] = []
    for (const message of batch.messages) {
      const msgKey = message.key?.toString() ?? ''
      let msgData: any
      let meta: any
      try {
        msgData = JSON.parse(message.value?.toString() ?? '{}')
        meta = JSON.parse(getHeader(message, 'meta') ?? '{}')
      } catch (err: any) {
        this.ctx.error('failed to parse message, skipping', {
          err,
          partition: batch.partition,
          offset: message.offset?.toString()
        })
        continue
      }
      const workspace = (getHeader(message, 'workspace') ?? msgKey) as WorkspaceUuid
      parsed.push({
        topic: message.topic ?? batch.topic,
        partition: message.partition ?? batch.partition,
        offset: message.offset,
        workspace,
        value: msgData,
        meta
      })
    }

    if (parsed.length === 0) {
      await this.commitBatch(batch)
      return
    }

    const { retryDelay, maxRetryDelay } = this.consumeOptions()
    let paused = false
    const control: ConsumerControl = {
      pause: () => {
        paused = true
        stream.pause()
      },
      heartbeat: async () => {}
    }

    try {
      for (let i = 0; i < parsed.length;) {
        if (this.closed) return
        if (!this.hasPartition(batch.topic, batch.partition)) return
        let end = i + 1
        while (
          end < parsed.length &&
          end - i < this.batchSize &&
          this.options?.batchBoundary?.(parsed[end - 1], parsed[end]) !== true
        ) {
          end++
        }
        const chunk = parsed.slice(i, end)
        i = end
        const msgs = chunk.map((m) => ({ workspace: m.workspace, value: m.value }))

        let to = 1
        while (true) {
          if (this.closed) return
          if (!this.hasPartition(batch.topic, batch.partition)) return
          try {
            await this.ctx.with(
              'handle-msg',
              {},
              (ctx) => this.onBatchMessage?.(ctx, msgs, control) ?? Promise.resolve(),
              {},
              { meta: { batchCount: chunk.length } }
            )
            break
          } catch (err: any) {
            this.ctx.error('failed to process message batch', {
              err,
              partition: batch.partition,
              size: chunk.length
            })
            if (this.closed) return
            if (!this.hasPartition(batch.topic, batch.partition)) return
            await sleep(to * retryDelay)
            if (to < maxRetryDelay) to++
          }
        }
      }
    } finally {
      if (paused && !this.closed) stream.resume()
    }

    await this.commitBatch(batch)
  }

  private async commitBatch (batch: MessagesBatch<Buffer, Buffer, Buffer, Buffer>): Promise<void> {
    if (this.closed || !this.hasPartition(batch.topic, batch.partition)) return
    try {
      await batch.commit()
    } catch (err: any) {
      this.ctx.warn('failed to commit batch offsets', { err, topic: batch.topic, partition: batch.partition })
    }
  }

  isConnected (): boolean {
    if (this.closed) return false
    return this.currentConsumer?.isConnected() === true
  }

  async waitReady (): Promise<void> {
    await this.ready
  }

  async close (): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.clearDeadWatchdog()
    const stream = this.currentStream
    const consumer = this.currentConsumer
    this.currentStream = undefined
    this.currentConsumer = undefined
    if (stream !== undefined) {
      await stream.close().catch((err: any) => {
        this.ctx.warn('failed to close consumer stream', { err })
      })
    }
    if (consumer !== undefined) {
      await consumer.close(true).catch((err: any) => {
        this.ctx.warn('failed to close consumer', { err })
      })
    }
    if (this.options?.deleteGroupOnClose === true) {
      const admin = new Admin(platformaticClientOptions(this.config))
      try {
        await admin.deleteGroups({ groups: [this.groupId] })
      } catch (err: any) {
        this.ctx.warn('failed to delete consumer group', { groupId: this.groupId, err })
      } finally {
        await admin.close().catch(() => {})
      }
    }
  }
}

class PlatformaticQueueImpl implements PlatformQueue {
  private readonly producers = new Map<string, PlatformaticQueueProducerImpl>()
  private readonly consumers: PlatformaticQueueConsumerImpl[] = []

  constructor (private readonly config: QueueConfig) {}

  getClientId (): string {
    return this.config.clientId
  }

  private topicId (topic: QueueTopic | string, region?: string): string {
    return `${getRegionTopic(topic, region ?? this.config.region)}${this.config.postfix}`
  }

  getProducer<T> (ctx: MeasureContext, topic: QueueTopic | string, region?: string): PlatformQueueProducer<T> {
    const kTopic = this.topicId(topic, region)
    const existing = this.producers.get(kTopic)
    if (existing !== undefined && !existing.isClosed()) return existing
    const created = new PlatformaticQueueProducerImpl(ctx, this.config, kTopic, this)
    this.producers.set(kTopic, created)
    return created
  }

  createConsumer<T> (
    ctx: MeasureContext,
    topic: QueueTopic | string,
    groupId: string,
    onMessage: (ctx: MeasureContext, msg: ConsumerMessage<T>, queue: ConsumerControl) => Promise<void>,
    options?: PlatformaticConsumerOptions
  ): ConsumerHandle {
    const sub = resolveSubscription(topic, groupId, this.config.postfix, this.config.region, options?.regions)
    const result = new PlatformaticQueueConsumerImpl(
      ctx,
      this.config,
      sub.topics,
      sub.partitions,
      sub.groupId,
      onMessage,
      undefined,
      options
    )
    this.consumers.push(result)
    return result
  }

  createBatchConsumer<T> (
    ctx: MeasureContext,
    topic: QueueTopic | string,
    groupId: string,
    onMessage: (ctx: MeasureContext, msgs: ConsumerMessage<T>[], queue: ConsumerControl) => Promise<void>,
    options?: PlatformaticConsumerOptions
  ): ConsumerHandle {
    const sub = resolveSubscription(topic, groupId, this.config.postfix, this.config.region, options?.regions)
    const result = new PlatformaticQueueConsumerImpl(
      ctx,
      this.config,
      sub.topics,
      sub.partitions,
      sub.groupId,
      async () => {},
      onMessage,
      options
    )
    this.consumers.push(result)
    return result
  }

  async createTopic (topics: string | string[], partitions: number, regions?: string[]): Promise<void> {
    const list = Array.isArray(topics) ? topics : [topics]
    const names =
      regions !== undefined
        ? regions.flatMap((r) => list.map((t) => this.topicId(t, r)))
        : list.map((t) => this.topicId(t))
    const admin = new Admin(platformaticClientOptions(this.config))
    try {
      const existing = new Set(await admin.listTopics())
      for (const name of names) {
        await ensureTopic(admin, name, existing, partitions)
      }
    } finally {
      await admin.close()
    }
  }

  async createTopics (tx: number): Promise<void> {
    const admin = new Admin(platformaticClientOptions(this.config))
    try {
      const existing = new Set(await admin.listTopics())
      for (const [topic, partitions] of Object.entries(TOPIC_PARTITIONS)) {
        const sized = topic === QueueTopic.Tx || topic === QueueTopic.OnlineUserTx
        await ensureTopic(admin, this.topicId(topic), existing, sized ? tx : partitions)
      }
    } finally {
      await admin.close()
    }
  }

  private async checkDeleteTopic (admin: Admin, topic: QueueTopic | string, existing: Set<string>): Promise<void> {
    const kTopic = this.topicId(topic)
    if (!existing.has(kTopic)) return
    try {
      await admin.deleteTopics({ topics: [kTopic] })
    } catch (err: any) {
      console.error('Failed to delete topic', kTopic, err)
    }
  }

  async deleteTopics (topics?: (QueueTopic | string)[]): Promise<void> {
    const admin = new Admin(platformaticClientOptions(this.config))
    try {
      const existing = new Set(await admin.listTopics())
      if (topics !== undefined) {
        for (const t of topics) {
          await this.checkDeleteTopic(admin, t, existing)
        }
      } else {
        for (const t of [
          QueueTopic.Tx,
          QueueTopic.OnlineUserTx,
          QueueTopic.Fulltext,
          QueueTopic.Workspace,
          QueueTopic.Users,
          QueueTopic.UserNotifications
        ]) {
          await this.checkDeleteTopic(admin, t, existing)
        }
      }
    } finally {
      await admin.close()
    }
  }

  async shutdown (): Promise<void> {
    for (const [, p] of this.producers) {
      try {
        await p.close()
      } catch (err: any) {
        console.error('failed to close producer', err)
      }
    }
    for (const c of this.consumers) {
      try {
        await c.close()
      } catch (err: any) {
        console.error('failed to close consumer', err)
      }
    }
  }
}

export function createPlatformaticQueue (config: QueueConfig): PlatformQueue {
  console.info({ message: 'Using queue (platformatic)', config })
  return new PlatformaticQueueImpl(config)
}
