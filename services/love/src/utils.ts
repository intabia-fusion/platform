import core, {
  AccountUuid,
  MeasureContext,
  Ref,
  systemAccountUuid,
  type Tx,
  type TxUpdateDoc,
  WorkspaceUuid
} from '@hcengineering/core'
import love, {
  MeetingLinkKind,
  MeetingMinutes,
  MeetingStatus,
  ParticipantMetadata,
  RoomMetadata
} from '@hcengineering/love'
import { decodeToken, Token } from '@hcengineering/server-token'
import { Request, Response } from 'express'
import { IncomingHttpHeaders } from 'http'
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk'
import config from './config'
import { type MeetingAccessPatch, type MeetingTarget, WorkspaceClient } from './workspaceClient'

export function extractToken (header: IncomingHttpHeaders): string | undefined {
  try {
    return header.authorization?.slice(7) ?? ''
  } catch {
    return undefined
  }
}

export function getWorkspaceId (req: Request): WorkspaceUuid | undefined {
  const token = extractToken(req.headers)
  if (token === undefined) {
    return undefined
  }

  let decodedToken: Token | undefined
  try {
    decodedToken = decodeToken(token)
  } catch (e) {
    return undefined
  }

  if (decodedToken === undefined || decodedToken.extra?.readonly === 'true' || decodedToken.extra?.guest === 'true') {
    return undefined
  }
  return decodedToken.workspace
}

function parseJson<T> (raw: string | null | undefined, fallback: T): T {
  if (raw === '' || raw == null) return fallback
  try {
    return JSON.parse(raw) as T
  } catch (e) {
    return fallback
  }
}

export const parseMetadata = (metadata?: string | null): RoomMetadata => parseJson<RoomMetadata>(metadata, {})

export const parseParticipantMetadata = (metadata?: string | null): ParticipantMetadata =>
  parseJson<ParticipantMetadata>(metadata, {})

export function getRoomName (workspaceId: WorkspaceUuid, meetingId: Ref<MeetingMinutes>): string {
  return `${workspaceId}_${meetingId}`
}

/**
 * The session a system-issued finish closed. A person's own update is an ordinary transaction
 * and must not end anyone's call.
 */
export function finishedSessionRoom (tx: Tx): Ref<MeetingMinutes> | undefined {
  if (tx._class !== core.class.TxUpdateDoc) return undefined
  const update = tx as TxUpdateDoc<MeetingMinutes>
  if (update.objectClass !== love.class.MeetingMinutes) return undefined
  if (update.modifiedBy !== core.account.System) return undefined
  return update.operations.status === MeetingStatus.Finished ? (update.objectId as Ref<MeetingMinutes>) : undefined
}

/**
 * Deletes a finished session's room. Only "already gone" is swallowed: anything else must
 * reach the dedicated consumer, which retries the message instead of acknowledging a timeout.
 */
export async function deleteFinishedRoom (
  ctx: MeasureContext,
  roomClient: RoomServiceClient,
  roomName: string
): Promise<void> {
  try {
    await roomClient.deleteRoom(roomName)
    ctx.info('[love] Closed the room of a finished session', { roomName })
  } catch (err: any) {
    if (err?.status === 404 || String(err?.message ?? '').includes('requested room does not exist')) {
      ctx.warn('[love] The room of a finished session is already gone', { roomName })
      return
    }
    throw err
  }
}

/**
 * Validates the body of /meetingAccess. Absent keys stay absent: a policy write must not touch
 * what the caller did not send. Undefined means 400.
 */
export function parseMeetingAccessPatch (body: Record<string, any>): MeetingAccessPatch | undefined {
  const patch: MeetingAccessPatch = {}
  if (body.start !== undefined) {
    if (body.start !== 'link' && body.start !== 'members') return undefined
    patch.start = body.start
  }
  if (body.past !== undefined) {
    if (body.past !== 'none' && body.past !== 'last') return undefined
    patch.past = body.past
  }
  if (body.afterTtl !== undefined) {
    if (body.afterTtl !== null && !(typeof body.afterTtl === 'number' && Number.isFinite(body.afterTtl))) {
      return undefined
    }
    patch.afterTtl = body.afterTtl
  }
  return patch
}

export function decodeMeetingToken (
  req: Request<any>,
  res: Response<any>
): { workspaceId?: WorkspaceUuid, meetingId?: Ref<MeetingMinutes> } {
  const meetingId: Ref<MeetingMinutes> = req.body.meetingId
  if (typeof meetingId !== 'string') {
    res.status(400).send()
    return {}
  }

  const workspaceId = getWorkspaceId(req)
  if (workspaceId === undefined) {
    res.status(401).send()
    return {}
  }
  return { meetingId, workspaceId }
}

/**
 * Shared gate of /meetingLink, /meetingPassword and /resolveSession: sends the error and returns
 * undefined unless the caller holds `right`.
 */
export async function authorizeTarget (
  ctx: MeasureContext,
  req: Request,
  res: Response,
  eventId: string,
  kind: MeetingLinkKind,
  right: 'participant' | 'manager' = 'participant'
): Promise<{ workspaceId: WorkspaceUuid, wsClient: WorkspaceClient, target: MeetingTarget } | undefined> {
  const token = extractToken(req.headers)
  const workspaceId = getWorkspaceId(req)
  if (token === undefined || workspaceId === undefined) {
    res.status(401).send()
    return undefined
  }

  let account: AccountUuid
  try {
    account = decodeToken(token).account
  } catch {
    res.status(401).send()
    return undefined
  }
  const wsClient = await WorkspaceClient.create(workspaceId, ctx)
  const target = await wsClient.findMeetingTarget(eventId, kind)
  if (target === undefined) {
    res.status(404).send({ error: 'Meeting not found' })
    return undefined
  }
  if (account !== systemAccountUuid) {
    // Rewriting the guest policy is the owner's act: the participant list is not enough for it.
    const allowed =
      right === 'manager'
        ? await wsClient.mayManageMeeting(target, account)
        : await wsClient.isMeetingParticipant(target, account)
    if (!allowed) {
      res
        .status(403)
        .send({ error: right === 'manager' ? 'Not a manager of this meeting' : 'Not a participant of this meeting' })
      return undefined
    }
  }
  return { workspaceId, wsClient, target }
}

export async function createToken (
  roomName: string,
  _id: string,
  participantName: string,
  metadata?: string
): Promise<string> {
  const at = new AccessToken(config.ApiKey, config.ApiSecret, {
    identity: _id,
    name: participantName,
    metadata,
    // token to expire after 10 minutes
    ttl: '10m'
  })
  at.addGrant({
    roomJoin: true,
    room: roomName
  })

  return await at.toJwt()
}

const UPDATE_METADATA_ATTEMPTS = 3
const UPDATE_METADATA_RETRY_MS = 200

// `updateRoomMetadata` replaces the whole blob: read it back every time, a local cache
// would let one replica merge over a snapshot another has moved past and drop a flag.
//
// Never throws. A room LiveKit lost the node for answers "no response from servers" forever, and
// the queue consumer retries a failing message without limit - one such room used to block every
// later webhook of the whole topic (stand run 20260915-152705: 636 webhooks delivered, 0 processed).
export async function updateMetadata (
  ctx: MeasureContext,
  roomClient: RoomServiceClient,
  roomName: string,
  metadata: Partial<RoomMetadata>
): Promise<void> {
  // Bounded, not endless: a blip must not cost the `recording` flag, a dead room must not cost the queue.
  for (let attempt = 1; attempt <= UPDATE_METADATA_ATTEMPTS; attempt++) {
    try {
      const room = (await roomClient.listRooms([roomName]))[0]
      if (room === undefined) {
        ctx.warn(`Cannot update metadata: room "${roomName}" does not exist`)
        return
      }
      const currentMetadata = parseMetadata(room.metadata)

      await roomClient.updateRoomMetadata(roomName, JSON.stringify({ ...currentMetadata, ...metadata }))
      return
    } catch (err: any) {
      if (attempt === UPDATE_METADATA_ATTEMPTS) {
        ctx.warn('Failed to update room metadata', { roomName, attempts: attempt, error: err?.message ?? String(err) })
        return
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * UPDATE_METADATA_RETRY_MS))
    }
  }
}
