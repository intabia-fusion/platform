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
import {
  getClient as getAccountClientRaw,
  isWorkspaceLoginInfo,
  type AccountClient,
  type WorkspaceLoginInfo
} from '@hcengineering/account-client'
import { createOpenTelemetryMetricsContext, SplitLogger } from '@hcengineering/analytics-service'
import {
  AccountRole,
  AccountUuid,
  type Doc,
  MeasureContext,
  newMetrics,
  type Ref,
  systemAccountUuid,
  type Tx,
  type TxCUD,
  type WorkspaceIds,
  WorkspaceUuid
} from '@hcengineering/core'
import { type Person } from '@hcengineering/contact'
import {
  loveId,
  MeetingMinutes,
  MeetingStatus,
  parseRoomName,
  ParticipantMetadata,
  queueEvents,
  QueueMeetingEvent,
  QueueMeetingMessage,
  QueueMeetingUpdateMetadataMessage,
  QueueWebhookMeetingMessage,
  RoomMetadata,
  TranscriptionState,
  callTraceParent
} from '@hcengineering/love'
import { setMetadata } from '@hcengineering/platform'
import serverClient from '@hcengineering/server-client'
import { trace } from '@opentelemetry/api'
import { getPlatformQueue } from '@hcengineering/kafka'
import {
  initStatisticsContext,
  QueueTopic,
  QueueWorkspaceEvent,
  type QueueWorkspaceMessage,
  StorageConfig,
  StorageConfiguration
} from '@hcengineering/server-core'
import { storageConfigFromEnv } from '@hcengineering/server-storage'
import serverToken, { decodeToken, generateToken } from '@hcengineering/server-token'
import cors from 'cors'
import express, { type Request } from 'express'
import {
  EgressClient,
  RoomAgentDispatch,
  RoomServiceClient,
  WebhookReceiver,
  type WebhookEvent
} from 'livekit-server-sdk'
import { join } from 'path'
import { updateLiveKitSessions } from './billing'
import config from './config'
import { LiveKitPollingService } from './polling'
import { claimSession, kickParticipant, liveSessionsOf } from './sessions'
import { LimitsState } from './limits'
import { BillingClient } from '@hcengineering/billing-client'
import { RecordingProcessor } from './recordings'
import { WebhookProcessor } from './webhook'
import { type ResolveSessionResult, WorkspaceClient } from './workspaceClient'
import { GuestManager } from './guests'
import {
  authorizeTarget,
  createToken,
  decodeMeetingToken,
  deleteFinishedRoom,
  extractToken,
  finishedSessionRoom,
  getRoomName,
  getWorkspaceId,
  parseMeetingAccessPatch,
  updateMetadata
} from './utils'
import { hashGuestPassword } from './passwords'
import { setBillingProducer, type BillingMessage } from './queue'
/**
 * Recursively converts all BigInt values in an object to strings.
 * This is needed because JSON.stringify cannot handle BigInt values.
 */
function convertBigIntToString (obj: unknown): unknown {
  if (obj === null || obj === undefined) {
    return obj
  }
  if (typeof obj === 'bigint') {
    return obj.toString()
  }
  if (Array.isArray(obj)) {
    return obj.map(convertBigIntToString)
  }
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(obj)) {
      result[key] = convertBigIntToString(value)
    }
    return result
  }
  return obj
}

const ACTIVE_WORKSPACES_SYNC_MS = 5 * 60 * 1000

// Prefix match covers every love class and mixin (loveId === 'love'), including future ones.
function isLoveTx (tx: Tx): boolean {
  return (tx as TxCUD<Doc>).objectClass?.startsWith(`${loveId}:`) ?? false
}

function workspaceIds (info: WorkspaceLoginInfo): WorkspaceIds {
  return { uuid: info.workspace, dataId: info.workspaceDataId, url: info.workspaceUrl }
}

function getAccountClient (token?: string): AccountClient {
  return getAccountClientRaw(config.AccountsURL, token)
}

export function getWebhookRoomName (event: WebhookEvent): string | undefined {
  if (event.egressInfo != null && typeof event.egressInfo.roomName === 'string') return event.egressInfo.roomName
  if (typeof (event as any).roomName === 'string') return (event as any).roomName
  if (event.room != null && typeof event.room.name === 'string') return event.room.name
  return undefined
}

export const main = async (): Promise<void> => {
  setMetadata(serverClient.metadata.Endpoint, config.AccountsURL)
  setMetadata(serverClient.metadata.UserAgent, config.ServiceID)
  setMetadata(serverToken.metadata.Secret, config.Secret)
  setMetadata(serverToken.metadata.Service, 'love')

  const storageConfigs: StorageConfiguration = storageConfigFromEnv()
  const s3StorageConfigs: StorageConfiguration | undefined =
    config.S3StorageConfig !== undefined ? storageConfigFromEnv(config.S3StorageConfig) : undefined

  const queue = getPlatformQueue('love-client')

  const ctx = initStatisticsContext('love', {
    factory: () =>
      createOpenTelemetryMetricsContext(
        'love',
        {},
        {},
        newMetrics(),
        new SplitLogger('love', {
          root: join(process.cwd(), 'logs'),
          enableConsole: (process.env.ENABLE_CONSOLE ?? 'true') === 'true'
        })
      )
  })

  const storageConfig = storageConfigs.storages.find((it) => ['datalake', 's3'].includes(it.kind))
  const s3storageConfig = s3StorageConfigs?.storages.findLast((p) => p.kind === 's3')

  const port = config.Port

  const app = express()
  app.disable('x-powered-by')
  app.use(cors())
  app.use(express.raw({ type: 'application/webhook+json' }))
  app.use(express.json())

  app.use((req, res, next) => {
    const span = trace.getActiveSpan()
    if (span !== undefined) {
      const meetingId = extractMeetingId(req)
      if (meetingId !== undefined) span.setAttribute('meeting.id', meetingId)

      const participantId = req.headers['x-participant-id']
      if (typeof participantId === 'string' && participantId !== '') {
        span.setAttribute('participant.id', participantId)
      }
    }
    next()
  })

  function extractMeetingId (req: Request): string | undefined {
    if (Buffer.isBuffer(req.body)) {
      try {
        const event = JSON.parse(req.body.toString()) as WebhookEvent
        const room = getWebhookRoomName(event)
        return room !== undefined ? parseRoomName(room)?.meetingId : undefined
      } catch {
        return undefined
      }
    }

    const body = req.body as { meetingId?: unknown } | undefined
    if (typeof body?.meetingId === 'string' && body.meetingId !== '') return body.meetingId
    return undefined
  }

  const roomClient = new RoomServiceClient(config.LiveKitHost, config.ApiKey, config.ApiSecret)
  const egressClient = new EgressClient(config.LiveKitHost, config.ApiKey, config.ApiSecret, {
    requestTimeout: config.EgressRequestTimeoutSec
  })

  const eventProducer = queue.getProducer<QueueMeetingMessage>(ctx, QueueTopic.LoveQueue)
  const billingProducer = queue.getProducer<BillingMessage>(ctx, QueueTopic.BillingUsage)
  setBillingProducer(billingProducer)

  // Disk/payment-exhausted workspaces (LimitsChanged consumer) — gate for starting recordings.
  const limitsState = new LimitsState(
    ctx,
    queue,
    config.BillingUrl === ''
      ? undefined
      : new BillingClient(config.BillingUrl, generateToken(systemAccountUuid, undefined, { service: 'love' }))
  )

  const recordingProcessor = new RecordingProcessor(
    ctx.newChild('recordings', {}),
    roomClient,
    eventProducer,
    egressClient,
    storageConfig,
    s3storageConfig,
    limitsState
  )

  const webhookProcessor = new WebhookProcessor(
    ctx,
    roomClient,
    eventProducer,
    egressClient,
    storageConfig,
    s3storageConfig,
    async (room, workspace, meetingId) =>
      await recordingProcessor.startWithBuiltInLayout(room, workspace, meetingId, 'page-load-failed')
  )

  const guestManager = new GuestManager(ctx, roomClient)

  const receivers = [new WebhookReceiver(config.ApiKey, config.ApiSecret)]

  if (config.LiveKitWebhookKey !== '' && config.LiveKitWebhookSecret !== '') {
    receivers.push(new WebhookReceiver(config.LiveKitWebhookKey, config.LiveKitWebhookSecret))
  }

  async function decodeEvent (req: Request): Promise<WebhookEvent> {
    for (const r of receivers) {
      try {
        return await r.receive(req.body, req.get('Authorization'))
      } catch (e) {
        // Ignore
      }
    }
    throw new Error('Failed to decode webhook event with all receivers')
  }

  const eventConsumer = queue.createConsumer(ctx, QueueTopic.LoveQueue, 'love-webhook-producer', async (ctx, msg) => {
    const queueMsg = msg.value as QueueMeetingMessage
    switch (queueMsg.type) {
      case QueueMeetingEvent.webhook: {
        const event = (queueMsg as QueueWebhookMeetingMessage).webhook
        // A deleted workspace never resolves; throwing would redeliver forever and stall the whole topic.
        let wsClient: WorkspaceClient
        try {
          wsClient = await WorkspaceClient.create(msg.workspace, ctx)
        } catch (err: any) {
          ctx.warn('Skipping webhook: no workspace client', {
            workspace: msg.workspace,
            meetingId: queueMsg.meetingId,
            event: event.event,
            error: err?.message ?? String(err)
          })
          break
        }
        const meetingDoc = await wsClient.findMeetingById(queueMsg.meetingId)
        const traceParent = meetingDoc?.traceId !== undefined ? callTraceParent(meetingDoc.traceId) : undefined

        await ctx.with(
          'handle-webhook',
          { event: event.event },
          () =>
            webhookProcessor.processEvent(event, {
              meetingId: queueMsg.meetingId,
              workspace: msg.workspace
            }),
          {
            meetingId: queueMsg.meetingId,
            'participant.id': event.participant?.identity ?? '',
            'participant.name': event.participant?.name ?? ''
          },
          traceParent !== undefined ? { meta: { traceparent: traceParent } } : undefined
        )
        break
      }
      case QueueMeetingEvent.updateMetadata: {
        const metadataMsg = queueMsg as QueueMeetingUpdateMetadataMessage
        await updateMetadata(ctx, roomClient, metadataMsg.roomName, metadataMsg.metadata)
        break
      }
      case QueueMeetingEvent.started: {
        // A failed auto-start costs one recording; a throw here costs the whole topic, because
        // the consumer redelivers a failing message without limit.
        try {
          const wsClient = await WorkspaceClient.create(msg.workspace, ctx)
          const mm = await wsClient.findMeetingById(queueMsg.meetingId)
          if (mm?.startWithRecording === true) {
            const sysToken = generateToken(systemAccountUuid, msg.workspace, { service: 'love' })
            const wsLoginInfo = await getAccountClient(sysToken).getLoginInfoByToken()
            if (!isWorkspaceLoginInfo(wsLoginInfo)) {
              break
            }
            await recordingProcessor.startRecording(
              getRoomName(msg.workspace, queueMsg.meetingId),
              msg.workspace,
              queueMsg.meetingId,
              workspaceIds(wsLoginInfo),
              mm.name
            )
          }
        } catch (err: any) {
          ctx.error('Failed to auto-start recording for a started meeting', {
            meetingId: queueMsg.meetingId,
            workspace: msg.workspace,
            error: err?.message ?? String(err)
          })
        }
        break
      }
    }
  })

  const closeRoomConsumer = queue.createConsumer<QueueMeetingMessage>(
    ctx,
    QueueTopic.LoveQueue,
    'love-close-room',
    async (ctx, msg) => {
      if (msg.value.type !== QueueMeetingEvent.closeRoom) return
      await deleteFinishedRoom(ctx, roomClient, getRoomName(msg.workspace, msg.value.meetingId))
    },
    { fromBegining: true }
  )

  // Recording template for egress. Public: the recorder has no session, and the page joins only the
  // room its egress token names.
  app.use('/egress-template', express.static(config.RecordingTemplateDir, { index: 'index.html', maxAge: '1h' }))

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/webhook', async (req, res) => {
    try {
      const rawEvent: WebhookEvent = await decodeEvent(req)
      // Convert all BigInt values to strings to prevent serialization errors throughout the handler
      const event = convertBigIntToString(rawEvent) as typeof rawEvent

      if (event.room?.metadata != null && event.room?.metadata !== '') {
        try {
          const metadata = JSON.parse(event.room.metadata) as RoomMetadata
          if (metadata.projectKey != null && metadata.projectKey !== config.LiveKitProject) {
            ctx.info('Ignoring event from different project', { eventProjectKey: metadata.projectKey })
            return
          }
        } catch (err: any) {
          ctx.error('Failed to parse room metadata', { error: err, room: JSON.stringify(event?.room, null, 2) })
        }
      }

      const roomStr = getWebhookRoomName(event)
      if (roomStr === undefined) {
        console.warn('No roomName available in event', { event: event.event })
        return
      }

      const roomName = parseRoomName(roomStr)
      if (roomName === undefined) {
        ctx.info('Skipping event: invalid room name format', { roomName: roomStr, event: event.event })

        return
      }

      // A webhook means the stand is not idle any more - drop the polling back-off.
      pollingService.wakeUp()
      await eventProducer.send(ctx, roomName.workspace, [queueEvents.webhook(roomName.meetingId, event)])
    } catch (e) {
      ctx.error('Failed to process webhook event', { error: e })
    } finally {
      res.status(200).send() // We should always say event is received
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/getToken', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }

    // Check access to private meetings
    try {
      const token = extractToken(req.headers)
      if (token === undefined) {
        res.status(401).send()
        return
      }
      const decoded = decodeToken(token)
      const accountUuid = decoded.account

      // System accounts always have access
      if (accountUuid !== systemAccountUuid) {
        const wsClient = await WorkspaceClient.create(workspaceId, ctx)
        const meetingDoc = await wsClient.findMeetingById(meetingId)
        const needsOwnerRole =
          meetingDoc !== undefined && meetingDoc.private && !meetingDoc.members.includes(accountUuid)
        let isWorkspaceOwner = false
        if (needsOwnerRole) {
          // Owners bypass private-meeting membership and may start a meeting outside its window;
          // rechecked here in case the client's self-add races or fails.
          try {
            const wsLoginInfo = await getAccountClient(token).getLoginInfoByToken()
            isWorkspaceOwner = isWorkspaceLoginInfo(wsLoginInfo) && wsLoginInfo.role === AccountRole.Owner
          } catch (err: any) {
            ctx.warn('Failed to resolve role for owner-bypass check', {
              error: err?.message ?? String(err),
              account: accountUuid
            })
          }
        }
        // A token for a Finished meeting recreates its LiveKit room, and the client ends up
        // connected to a room the `meetings` store filters out - no UI state at all.
        if (meetingDoc?.status === MeetingStatus.Finished) {
          ctx.warn('Token requested for a finished meeting', { meetingId, account: accountUuid })
          res.status(409).send({ error: 'Meeting is finished' })
          return
        }
        if (meetingDoc !== undefined && meetingDoc.private && !meetingDoc.members.includes(accountUuid)) {
          if (!isWorkspaceOwner) {
            ctx.warn('Access denied to private meeting', { meetingId, account: accountUuid })
            res.status(403).send({ error: 'Access denied to private meeting' })
            return
          }
        }
      }
    } catch (err: any) {
      ctx.error('Failed to check meeting access', { error: err?.message ?? String(err) })
      res.status(401).send()
      return
    }

    const _id = req.body._id
    if (typeof _id !== 'string' || _id === '') {
      res.status(400).send({ error: 'Missing participant id' })
      return
    }
    const participantName = req.body.participantName
    // No sentinel: a numeric fallback reaches getFreeRoomPlace as a real seat preference.
    const x = typeof req.body.x === 'number' ? req.body.x : undefined
    const y = typeof req.body.y === 'number' ? req.body.y : undefined
    const roomName = getRoomName(workspaceId, meetingId)

    const room = await roomClient.listRooms([roomName])
    // TODO: Retry creation
    if (room === undefined || room.length === 0) {
      ctx.info('Creating room', { roomName })
      const roomMetadata: RoomMetadata = {
        projectKey: config.LiveKitProject,
        workspaceId,
        meetingId
      }
      try {
        await roomClient.createRoom({
          metadata: JSON.stringify(roomMetadata),
          // A page refresh or a short network drop must not read as leaving the meeting.
          departureTimeout: config.DepartureTimeoutSec,
          name: roomName,
          agents: config.Agents.map((it) => new RoomAgentDispatch({ agentName: it }))
        })
      } catch (err: any) {
        console.error('Error creating room:', err)
      }
    }

    try {
      const wsClient = await WorkspaceClient.create(workspaceId, ctx)
      const current = await wsClient.readMeetingById(meetingId)
      if (current === undefined || current.status === MeetingStatus.Finished) {
        await deleteFinishedRoom(ctx, roomClient, roomName)
        res.status(409).send({ error: 'Meeting is finished' })
        return
      }
    } catch (err: any) {
      ctx.error('Failed to recheck meeting status', { error: err?.message ?? String(err), meetingId })
      res.status(503).send({ error: 'Meeting is unavailable' })
      return
    }

    res.send(
      await createToken(
        roomName,
        _id,
        participantName,
        JSON.stringify({
          x,
          y
        } satisfies ParticipantMetadata)
      )
    )
  })

  /** The Person of whoever holds the bearer token, so a request can never act as someone else. */
  async function resolveCaller (req: Request, workspaceId: WorkspaceUuid): Promise<Ref<Person> | undefined> {
    const token = extractToken(req.headers)
    if (token === undefined) return undefined
    const account = decodeToken(token).account
    const wsClient = await WorkspaceClient.create(workspaceId, ctx)
    return await wsClient.findPersonByAccount(account)
  }

  // Only a participant may ask: the link is a pointer, but handing it out is an invitation.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.get('/meetingLink', async (req, res) => {
    const eventId = req.query.eventId
    if (typeof eventId !== 'string' || eventId === '') {
      res.status(400).send({ error: 'Missing eventId' })
      return
    }
    const kind = req.query.kind === 'meeting' ? 'meeting' : 'event'
    const authorized = await authorizeTarget(ctx, req, res, eventId, kind)
    if (authorized === undefined) return
    const { workspaceId, wsClient, target } = authorized

    const shortId = await guestManager.createMeetingLink(target, workspaceId)
    if (shortId === null) {
      res.status(502).send({ error: 'Failed to create link' })
      return
    }
    try {
      await wsClient.setMeetingLinkId(target, shortId)
    } catch (err: any) {
      // The link exists already - a failed bookkeeping write must not turn the handout into an error.
      ctx.warn('[meetingLink] Failed to remember the shortId on the meeting', {
        error: err?.message ?? String(err),
        eventId: target.pointer
      })
    }
    res.status(200).send({ shortId })
  })

  // Only love computes the hash: the plaintext never reaches a document, nor does the hash.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/meetingPassword', async (req, res) => {
    const eventId = req.body.eventId
    if (typeof eventId !== 'string' || eventId === '') {
      res.status(400).send({ error: 'Missing eventId' })
      return
    }
    const kind = req.body.kind === 'meeting' ? 'meeting' : 'event'
    // The service writes only the password and requested policy fields.
    const start = req.body.start === 'link' || req.body.start === 'members' ? req.body.start : undefined
    const password = req.body.password
    if (password !== null && typeof password !== 'string') {
      res.status(400).send({ error: 'Invalid password' })
      return
    }
    // Hashing '' would let anyone in by sending '' - removing a password is `null`.
    if (typeof password === 'string' && password.trim() === '') {
      res.status(400).send({ error: 'Password must not be empty' })
      return
    }
    // Rewriting the policy is the meeting owner's act, not any participant's.
    const authorized = await authorizeTarget(ctx, req, res, eventId, kind, 'manager')
    if (authorized === undefined) return
    const { wsClient, target } = authorized

    try {
      await wsClient.setGuestPassword(target, password === null ? undefined : await hashGuestPassword(password), start)
      res.status(200).send()
    } catch (err: any) {
      ctx.error('Failed to set guest password', { error: err?.message ?? String(err), eventId })
      res.status(500).send({ error: 'Failed to set guest password' })
    }
  })

  // The policy half of /meetingPassword: directives only, so a stale client snapshot never lands.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/meetingAccess', async (req, res) => {
    const eventId = req.body.eventId
    if (typeof eventId !== 'string' || eventId === '') {
      res.status(400).send({ error: 'Missing eventId' })
      return
    }
    const kind = req.body.kind
    if (kind !== undefined && kind !== 'event' && kind !== 'meeting') {
      res.status(400).send({ error: 'Invalid kind' })
      return
    }
    const patch = parseMeetingAccessPatch(req.body)
    if (patch === undefined) {
      res.status(400).send({ error: 'Invalid meeting access' })
      return
    }
    // Rewriting the policy is the meeting owner's act, the same right /meetingPassword asks for.
    const authorized = await authorizeTarget(
      ctx,
      req,
      res,
      eventId,
      kind === 'meeting' ? 'meeting' : 'event',
      'manager'
    )
    if (authorized === undefined) return
    const { wsClient, target } = authorized

    try {
      await wsClient.setMeetingAccess(target, patch)
      res.status(200).send()
    } catch (err: any) {
      ctx.error('Failed to set meeting access', { error: err?.message ?? String(err), eventId })
      res.status(500).send({ error: 'Failed to set meeting access' })
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/revokeMeetingLink', async (req, res) => {
    const { eventId, kind } = req.body
    if (typeof eventId !== 'string' || eventId === '' || (kind !== 'meeting' && kind !== 'event')) {
      res.status(400).send({ error: 'Invalid meeting target' })
      return
    }
    const authorized = await authorizeTarget(ctx, req, res, eventId, kind, 'manager')
    if (authorized === undefined) return
    try {
      await authorized.wsClient.revokeMeetingLink(authorized.target)
      res.status(200).send()
    } catch (err: any) {
      ctx.error('Failed to revoke meeting link', { error: err?.message ?? String(err), eventId })
      res.status(500).send({ error: 'Failed to revoke meeting link' })
    }
  })

  // Addressed by series, not session id: the current occurrence's session may not exist yet.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/resolveSession', async (req, res) => {
    const eventId = req.body.eventId
    if (typeof eventId !== 'string' || eventId === '') {
      res.status(400).send({ error: 'Missing eventId' })
      return
    }
    const kind = req.body.kind === 'meeting' ? 'meeting' : 'event'
    let resolved: ResolveSessionResult
    try {
      // Opening a session materializes a MeetingMinutes, so it needs the same gate as /meetingLink.
      const authorized = await authorizeTarget(ctx, req, res, eventId, kind)
      if (authorized === undefined) return
      const { wsClient, target } = authorized
      resolved = await wsClient.resolveSession(eventId, Date.now(), 'early', kind, target)
    } catch (err: any) {
      // Without this the caller waits for a response that never comes.
      ctx.error('Failed to resolve a meeting session', { error: err?.message ?? String(err), eventId })
      res.status(500).send({ error: 'Failed to resolve meeting session' })
      return
    }

    if ('meeting' in resolved) {
      res.status(200).send({ meetingId: resolved.meeting._id, occurrence: resolved.meeting.occurrence })
      return
    }
    if (resolved.error === 'no-occurrence') {
      // Too early, or the series is over - the client shows a lobby with this date.
      res.status(403).send({ error: 'Meeting is not open', nextOccurrence: resolved.nextOccurrence })
    } else if (resolved.error === 'not-found') {
      res.status(404).send({ error: 'Meeting not found' })
    } else {
      res.status(409).send({ error: 'Meeting session is being created' })
    }
  })

  // Answers "am I really still in these meetings?" - a ParticipantInfo row outlives a closed tab,
  // so the client cannot tell a live second session from a leftover on its own.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/liveSessions', async (req, res) => {
    const workspaceId = getWorkspaceId(req)
    const candidates = req.body.meetings
    if (workspaceId === undefined) {
      res.status(401).send()
      return
    }
    if (!Array.isArray(candidates)) {
      res.status(400).send({ error: 'Missing meetings' })
      return
    }
    try {
      const person = await resolveCaller(req, workspaceId)
      if (person === undefined) {
        res.status(403).send({ error: 'No person for this account' })
        return
      }
      const meetings = await liveSessionsOf(ctx, roomClient, workspaceId, person, candidates)
      res.send({ meetings })
    } catch (err: any) {
      // Fail closed: an unknown answer must not pop a dialog about a meeting nobody is in.
      ctx.warn('Failed to list live sessions', { error: err?.message ?? String(err) })
      res.send({ meetings: [] })
    }
  })

  // Called once the client is really connected: only then is it safe to drop the person's other
  // sessions, which are what keeps an abandoned room occupied (see `claimSession`).
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/claimSession', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }
    try {
      // Never the `_id` the client sends: that would let anyone evict anybody else's sessions.
      const person = await resolveCaller(req, workspaceId)
      if (person === undefined) {
        res.status(403).send({ error: 'No person for this account' })
        return
      }
      const wsClient = await WorkspaceClient.create(workspaceId, ctx)
      const evicted = await claimSession(ctx, roomClient, wsClient, workspaceId, person, meetingId)
      res.send({ evicted })
    } catch (err: any) {
      // Never fail the join over housekeeping.
      ctx.warn('Failed to claim a session', { error: err?.message ?? String(err), meetingId })
      res.send({ evicted: 0 })
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/guestToken', async (req, res) => {
    await guestManager.handleGuestToken(req, res)
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/guestInfo', async (req, res) => {
    await guestManager.handleGuestInfo(req, res)
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/guestJoin', async (req, res) => {
    await guestManager.handleGuestJoin(req, res)
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.get('/checkRecordAvailable', async (_req, res) => {
    res.send(await checkRecordAvailable(ctx, storageConfig, s3storageConfig))
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/startRecord', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }

    const roomName = getRoomName(workspaceId, meetingId)

    try {
      const token = extractToken(req.headers)
      const wsLoginInfo = await getAccountClient(token).getLoginInfoByToken()
      if (!isWorkspaceLoginInfo(wsLoginInfo)) {
        console.error('No workspace found for the token')
        res.status(401).send()
        return
      }

      const verdict = await recordingProcessor.startRecording(
        roomName,
        workspaceId,
        meetingId,
        workspaceIds(wsLoginInfo),
        // The client sends `title`; `name` stays for older callers and the sanity tests.
        req.body.title ?? req.body.name ?? 'recording'
      )
      if (!verdict.started) {
        // 409 so the second person to press the button sees the refusal instead of a fake success.
        // No disk left (or unpaid) — reject with a clear status instead of silently skipping.
        res
          .status(verdict.reason === 'limits-exhausted' ? 413 : verdict.reason === 'no-room' ? 404 : 409)
          .send({ error: verdict.reason })
        return
      }
      res.send()
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/stopRecord', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }

    const roomName = getRoomName(workspaceId, meetingId)

    try {
      const verdict = await recordingProcessor.stopRecording(roomName, workspaceId, meetingId)
      if (!verdict.stopped) {
        res.status(verdict.reason === 'no-room' ? 404 : 409).send({ error: verdict.reason })
        return
      }
      res.send()
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/transcription', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }

    const roomName = getRoomName(workspaceId, meetingId)

    const language = req.body.language
    const transcription = req.body.transcription ?? false

    if (typeof roomName !== 'string') {
      res.status(400).send()
      return
    }

    try {
      // Check if LiveKit room exists before updating transcription
      const existingRooms = await roomClient.listRooms([roomName])
      if (existingRooms === undefined || existingRooms.length === 0) {
        ctx.warn('Cannot update transcription: LiveKit room does not exist', { roomName })
        res.status(404).send({ error: 'Room does not exist. Please ensure participants have joined the meeting.' })
        return
      }

      const wsClient = await WorkspaceClient.create(workspaceId, ctx)
      const meeting = await wsClient.findMeetingById(meetingId)
      const active = meeting?.transcriptionState === TranscriptionState.Transcribing
      if (transcription === true && !active) {
        await limitsState.refresh(workspaceId)
        if (limitsState.isTranscriptionExhausted(workspaceId)) {
          res.status(413).send({ error: 'Transcription limit exceeded' })
          return
        }
      }
      const metadata = language != null ? { transcription, language } : { transcription }
      await eventProducer.send(ctx, workspaceId, [queueEvents.updateMetadata(meetingId, roomName, metadata)])

      // The UI reads this document; without a deployed ai-bot nothing else would flip it.
      await wsClient.updateMeetingTranscriptionState(
        meetingId,
        transcription === true ? TranscriptionState.Transcribing : TranscriptionState.Finished
      )

      // Start/stop audio recording alongside transcription
      if (transcription === true) {
        const sysToken = generateToken(systemAccountUuid, workspaceId, { service: 'love' })
        const wsLoginInfo = await getAccountClient(sysToken).getLoginInfoByToken()
        if (isWorkspaceLoginInfo(wsLoginInfo)) {
          await recordingProcessor.startAudioRecording(roomName, workspaceId, meetingId, wsLoginInfo, true)
        }
      } else if (transcription !== true) {
        void recordingProcessor.stopAudioRecording(roomName, workspaceId, meetingId)
      }

      res.status(200).send()
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/language', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }

    const roomName = getRoomName(workspaceId, meetingId)

    const language = req.body.language

    try {
      await eventProducer.send(ctx, workspaceId, [
        queueEvents.updateMetadata(meetingId, roomName, {
          language
        })
      ])
      res.send()
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  })

  // Initialize polling service if enabled
  const pollingService = new LiveKitPollingService(
    ctx,
    roomClient,
    {
      intervalMs: config.PollingIntervalMs,
      projectKey: config.LiveKitProject,
      ownerRejoinGraceMs: config.OwnerRejoinGraceSec * 1000
    },
    billingProducer,
    egressClient
  )
  pollingService.start()

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/finishMeeting', async (req, res) => {
    const workspace = getWorkspaceId(req)
    if (workspace === undefined) {
      res.status(401).send()
      return
    }

    const meetingId = req.body?.meetingId
    if (typeof meetingId !== 'string' || meetingId === '') {
      res.status(400).send()
      return
    }

    try {
      const wsClient = await WorkspaceClient.create(workspace, ctx)
      const meeting = await wsClient.findMeetingById(meetingId as Ref<MeetingMinutes>)

      if (
        meeting === undefined ||
        (meeting.status !== MeetingStatus.Active && meeting.status !== MeetingStatus.Pending)
      ) {
        res.status(200).send()
        return
      }

      let callerAccount: AccountUuid | undefined
      try {
        callerAccount = decodeToken(extractToken(req.headers) ?? '').account
      } catch {
        callerAccount = undefined
      }
      const isMemberOrOwner =
        callerAccount !== undefined &&
        (meeting.members.includes(callerAccount) || (meeting.owners ?? []).includes(callerAccount))

      if (!isMemberOrOwner) {
        res.status(403).send()
        return
      }

      const roomName = getRoomName(workspace, meetingId as Ref<MeetingMinutes>)
      const participants = await roomClient.listParticipants(roomName)
      const humans = participants.filter((p) => p.permission?.agent !== true && p.kind !== 4)
      if (humans.length > 0) {
        res.status(200).send()
        return
      }

      await wsClient.finishMeeting(meetingId as Ref<MeetingMinutes>, Date.now())
      pollingService.wakeUp()
      res.status(200).send()
    } catch (err: any) {
      ctx.error('[finishMeeting] failed', {
        workspace,
        meetingId,
        error: err?.message ?? String(err)
      })
      res.status(500).send()
    }
  })

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  app.post('/kickParticipant', async (req, res) => {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId === undefined || workspaceId === undefined) {
      return
    }

    const targetAccount = req.body?.targetAccount
    if (typeof targetAccount !== 'string' || targetAccount === '') {
      res.status(400).send({ error: 'Missing targetAccount' })
      return
    }

    const callerToken = extractToken(req.headers)
    if (callerToken === undefined) {
      res.status(401).send({ error: 'Unauthorized' })
      return
    }

    try {
      const wsClient = await WorkspaceClient.create(workspaceId, ctx)
      const meeting = await wsClient.findMeetingById(meetingId)
      if (meeting === undefined) {
        res.status(404).send({ error: 'Meeting not found' })
        return
      }

      const callerAccount = decodeToken(callerToken).account
      const isMeetingOwner = (meeting.owners ?? []).includes(callerAccount)

      let isWorkspaceOwner = false
      if (!isMeetingOwner) {
        try {
          const wsLoginInfo = await getAccountClient(callerToken).getLoginInfoByToken()
          isWorkspaceOwner = isWorkspaceLoginInfo(wsLoginInfo) && wsLoginInfo.role === AccountRole.Owner
        } catch (err: any) {
          ctx.warn('Failed to resolve caller role', { error: err?.message ?? String(err) })
        }
      }

      if (!isMeetingOwner && !isWorkspaceOwner) {
        res.status(403).send({ error: 'Forbidden: only owners can kick participants' })
        return
      }

      res
        .status(await kickParticipant(ctx, roomClient, wsClient, workspaceId, meeting, targetAccount as AccountUuid))
        .send()
    } catch (err: any) {
      ctx.error('[kickParticipant] failed', {
        workspaceId,
        meetingId,
        targetAccount,
        error: err?.message ?? String(err)
      })
      res.status(500).send({ error: 'Internal server error' })
    }
  })

  const workspaceConsumer = queue.createConsumer<QueueWorkspaceMessage>(
    ctx,
    QueueTopic.Workspace,
    'love-client',
    async (ctx, msg, queue) => {
      // Checking back on 'down' reopens the workspace, which closes and re-sends 'down' - endless loop.
      if (msg.value?.type === QueueWorkspaceEvent.Down) return
      pollingService.addWorkspaceToCheck(msg.workspace)
    }
  )

  const workspaceTxConsumer = queue.createBatchConsumer<Tx>(
    ctx,
    QueueTopic.Tx,
    'love-client',
    async (ctx, msgs, queue) => {
      const workspaces = new Set<WorkspaceUuid>()
      for (const msg of msgs) {
        // Without the filter any tx in any workspace makes the transactor build a full pipeline.
        if (!isLoveTx(msg.value)) continue
        workspaces.add(msg.workspace)
        const finished = finishedSessionRoom(msg.value)
        if (finished !== undefined) {
          await eventProducer.send(ctx, msg.workspace, [queueEvents.closeRoom(finished)])
        }
      }
      for (const ws of workspaces) {
        pollingService.addWorkspaceToCheck(ws)
      }
    },
    { batchSize: 500, batchTimeout: 200 }
  )

  // Workspace events only fire on open/close, so a meeting hung before a love restart in an
  // already-open workspace would never be seen. These workspaces are open anyway - no extra pipelines.
  const syncActiveWorkspaces = async (): Promise<void> => {
    try {
      const token = generateToken(systemAccountUuid, undefined, { service: 'love' })
      const visitedDays = ACTIVE_WORKSPACES_SYNC_MS / (24 * 60 * 60 * 1000)
      const list = await getAccountClient(token).listWorkspaces(null, 'active', visitedDays)
      for (const ws of list) {
        pollingService.addWorkspaceToCheck(ws.uuid)
      }
    } catch (err: any) {
      ctx.error('[love] failed to list recently visited workspaces', { error: err?.message ?? String(err) })
    }
  }
  void syncActiveWorkspaces()
  const activeWorkspacesSyncHandle = setInterval(() => {
    void syncActiveWorkspaces()
  }, ACTIVE_WORKSPACES_SYNC_MS)

  ctx.info('LiveKit polling service started', {
    intervalMs: config.PollingIntervalMs,
    projectKey: config.LiveKitProject
  })

  const server = app.listen(port, () => {
    console.log(`Server listening on port ${port}`)
  })

  const shutdown = (): void => {
    clearInterval(activeWorkspacesSyncHandle)
    void workspaceConsumer.close()
    void workspaceTxConsumer.close()
    void closeRoomConsumer.close()
    void eventConsumer.close()
    void eventProducer.close()
    void billingProducer.close()
    void limitsState.close()
    void queue.shutdown()
    pollingService.stop()
    void WorkspaceClient.closeAll()
    server.close(() => process.exit())
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  process.on('uncaughtException', (e) => {
    console.error(e)
  })
  process.on('unhandledRejection', (e) => {
    console.error(e)
  })

  if (config.BillingUrl !== '' && config.UseGlobalLiveKit) {
    setInterval(
      () => {
        void updateLiveKitSessions(ctx).catch((error) => {
          ctx.error('failed to update livekit sessions', { error })
        })
      },
      config.BillingPollInterval * 60 * 1000
    )
    try {
      void updateLiveKitSessions(ctx)
    } catch {}
  }
}

const checkRecordAvailable = async (
  ctx: MeasureContext,
  storageConfig: StorageConfig | undefined,
  s3storageConfig: StorageConfig | undefined
): Promise<boolean> => {
  if (storageConfig?.kind === 's3') return true
  if (storageConfig?.kind === 'datalake' && s3storageConfig !== undefined) return true
  ctx.error('NO S3 storage config storage:', {
    storageConfig: storageConfig?.kind,
    s3storageConfig: s3storageConfig?.kind
  })
  return false
}
