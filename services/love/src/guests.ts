import {
  type AccountUuid,
  MeasureContext,
  readOnlyGuestAccountUuid,
  Ref,
  systemAccountUuid,
  type WorkspaceUuid,
  concatLink
} from '@hcengineering/core'
import {
  buildMeetingLinkPayload,
  checkMeetingLink,
  defaultMeetingAccess,
  type MeetingLinkKind,
  MeetingMinutes,
  MeetingStatus,
  ParticipantMetadata,
  parseMeetingLinkPayload,
  type RoomMetadata
} from '@hcengineering/love'
import { RoomAgentDispatch, RoomServiceClient } from 'livekit-server-sdk'
import { type MeetingTarget, ResolveSessionResult, WorkspaceClient } from './workspaceClient'
import { isWorkspaceLoginInfo, WorkspaceLoginInfo } from '@hcengineering/account-client'
import { decodeToken, generateToken, Token } from '@hcengineering/server-token'
import config from './config'
import { Request, Response } from 'express'
import { createToken, decodeMeetingToken, deleteFinishedRoom, extractToken, getRoomName } from './utils'
import { getAccountClient } from '@hcengineering/server-client'
import { combineName } from '@hcengineering/contact'
import { createHash, createHmac } from 'crypto'
import { verifyGuestPassword } from './passwords'

// Guest links go to anyone. A key derived from the LiveKit secret never equals SECRET,
// so a link is no platform token even when both secrets are configured the same.
const guestTokenSecret = createHmac('sha256', config.ApiSecret).update('love-guest-token').digest('hex')

function closedWindowMode (nextOccurrence: number | undefined, now: number): 'before' | 'after' {
  return nextOccurrence !== undefined && nextOccurrence > now ? 'before' : 'after'
}

/**
 * Without our own `personToken` a guest gets a new Person on every join: this derives a stable
 * one from the link and the name - a name merges in one meeting, two meetings stay apart.
 */
function deriveGuestPersonToken (meetingId: string, firstName: string, lastName: string): string {
  const name = `${firstName.trim().toLowerCase()}:${lastName.trim().toLowerCase()}`
  const hash = createHash('sha256').update(`${meetingId}:${name}`).digest('hex').slice(0, 32)
  return `guest-link:${hash}`
}

function decodeGuestToken (token: string): Token {
  try {
    return decodeToken(token, true, guestTokenSecret)
  } catch {
    // Legacy links signed with the raw LiveKit secret carry no exp: drop this once they are retired.
    return decodeToken(token, true, config.ApiSecret)
  }
}

// Brute-force guard: 10 misses per link per IP lock it out for the rest of a 15min window.
const PASSWORD_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000
const PASSWORD_ATTEMPTS_MAX = 10

interface PasswordAttempts {
  count: number
  windowStart: number
}

export class GuestManager {
  // shortcut: keys never expire; fine at guest-link scale, add a sweep if links multiply.
  private readonly passwordAttempts = new Map<string, PasswordAttempts>()

  constructor (
    readonly ctx: MeasureContext,
    readonly roomClient: RoomServiceClient
  ) {}

  /**
   * Opens the LiveKit room of a session if nobody has opened it yet. A meeting started by a guest
   * gets the same metadata and agents as one started from the member path (`/roomToken`).
   */
  private async ensureRoom (workspace: WorkspaceUuid, meetingId: Ref<MeetingMinutes>, roomName: string): Promise<void> {
    try {
      const existing = await this.roomClient.listRooms([roomName])
      if (existing !== undefined && existing.length > 0) return
      const metadata: RoomMetadata = { projectKey: config.LiveKitProject, workspaceId: workspace, meetingId }
      await this.roomClient.createRoom({
        metadata: JSON.stringify(metadata),
        departureTimeout: config.DepartureTimeoutSec,
        name: roomName,
        agents: config.Agents.map((it) => new RoomAgentDispatch({ agentName: it }))
      })
    } catch (err: any) {
      // A room that cannot be created is reported by the caller's own check, as before.
      this.ctx.error('[guestJoin] Failed to ensure LiveKit room', { roomName, error: err?.message ?? String(err) })
    }
  }

  private isRateLimited (key: string): boolean {
    const state = this.passwordAttempts.get(key)
    if (state === undefined) return false
    if (Date.now() - state.windowStart >= PASSWORD_ATTEMPTS_WINDOW_MS) {
      this.passwordAttempts.delete(key)
      return false
    }
    return state.count >= PASSWORD_ATTEMPTS_MAX
  }

  private recordFailedAttempt (key: string): void {
    const now = Date.now()
    const state = this.passwordAttempts.get(key)
    if (state === undefined || now - state.windowStart >= PASSWORD_ATTEMPTS_WINDOW_MS) {
      this.passwordAttempts.set(key, { count: 1, windowStart: now })
    } else {
      state.count++
    }
  }

  private async createShortLink (guestToken: string, workspaceId: string): Promise<string | null> {
    try {
      const sysToken = generateToken(systemAccountUuid, workspaceId as WorkspaceUuid, { service: 'love' })
      const res = await fetch(concatLink(config.AccountsURL, '/api/v1/createShortLink'), {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + sysToken,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ payload: guestToken, workspaceId })
      })

      if (!res.ok) {
        this.ctx.error('[createShortLink] account-service returned error', { status: res.status })
        return null
      }

      const data = await res.json()
      return data?.shortId ?? null
    } catch (err: any) {
      this.ctx.error('[createShortLink] failed', { err })
      return null
    }
  }

  /** The payload of a short id, or `undefined` when the account service cannot resolve it. */
  private async resolveShortLinkPayload (shortId: string): Promise<string | undefined> {
    try {
      const res = await fetch(concatLink(config.AccountsURL, `/api/v1/resolveShortLink/${encodeURIComponent(shortId)}`))
      if (!res.ok) return undefined
      const data = await res.json()
      return typeof data?.payload === 'string' ? data.payload : undefined
    } catch (err: any) {
      this.ctx.error('[resolveShortLink] failed', { err })
      return undefined
    }
  }

  async handleGuestToken (req: Request, res: Response): Promise<void> {
    const { meetingId, workspaceId } = decodeMeetingToken(req, res)
    if (meetingId == null || workspaceId == null) {
      return
    }

    try {
      // We also need workspace info to generate guest token with proper workspace claims, so validate token and workspace access first
      const token = extractToken(req.headers)
      const wsLoginInfo = await getAccountClient(token).getLoginInfoByToken()
      if (!isWorkspaceLoginInfo(wsLoginInfo)) {
        res.status(401).send()
        return
      }
      // Handing out a link is an invitation, as in /meetingLink: without this any member could
      // mint a guest link to a meeting they were never part of.
      const account = wsLoginInfo.account
      if (account !== systemAccountUuid && !(await this.mayInviteTo(workspaceId, meetingId, account))) {
        res.status(403).send({ error: 'Not a participant of this meeting' })
        return
      }
      // A session of a series or a permanent meeting has a link of its own: a JWT carries no
      // linkVersion, so a revoke would leave every one of them a dead link.
      const wsClient = await WorkspaceClient.create(workspaceId, this.ctx)
      const parent = await this.parentTarget(wsClient, meetingId)
      if (parent !== undefined) {
        const link = await this.createMeetingLink(parent, wsLoginInfo.workspace)
        if (link === null) {
          res.status(502).send({ error: 'Failed to create link' })
          return
        }
        res.status(200).send({ token: link })
        return
      }
      res.status(200).send({
        token: await this.createGuestToken(meetingId, wsLoginInfo)
      })
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  }

  /** What a session belongs to: its series, or a permanent meeting it was opened for. */
  private async parentTarget (
    wsClient: WorkspaceClient,
    meetingId: Ref<MeetingMinutes>
  ): Promise<MeetingTarget | undefined> {
    const meeting = await wsClient.findMeetingById(meetingId)
    // The meeting is the parent the session names; an eventId beside it can be a series it rebuilt.
    if (meeting?.meeting !== undefined) return await wsClient.findMeetingTarget(meeting.meeting, 'meeting')
    if (meeting?.eventId !== undefined) return await wsClient.findMeetingTarget(meeting.eventId)
    return undefined
  }

  /** Whether `account` is on the meeting itself, or on the series the meeting belongs to. */
  private async mayInviteTo (
    workspace: WorkspaceUuid,
    meetingId: Ref<MeetingMinutes>,
    account: AccountUuid
  ): Promise<boolean> {
    const wsClient = await WorkspaceClient.create(workspace, this.ctx)
    const meeting = await wsClient.findMeetingById(meetingId)
    if (meeting === undefined) return false
    // A session of a series or a permanent meeting may still name somebody the parent has
    // dropped, so the parent's current list is what the link is issued against.
    if (meeting.meeting !== undefined) {
      const target = await wsClient.findMeetingTarget(meeting.meeting, 'meeting')
      return target !== undefined && (await wsClient.isMeetingParticipant(target, account))
    }
    if (meeting.eventId !== undefined) {
      const target = await wsClient.findMeetingTarget(meeting.eventId)
      return target !== undefined && (await wsClient.isMeetingParticipant(target, account))
    }
    // An ad-hoc call has nobody but its own member list.
    return meeting.members.includes(account)
  }

  async createGuestToken (meetingId: Ref<MeetingMinutes>, wsLoginInfo: WorkspaceLoginInfo): Promise<string> {
    const wsClient = await WorkspaceClient.create(wsLoginInfo.workspace, this.ctx)
    const meetingDoc = await wsClient.findMeetingById(meetingId)
    if (meetingDoc === undefined) {
      throw new Error('Meeting not found')
    }

    const workspaceUrl = wsLoginInfo.workspaceUrl ?? ''
    const guestToken = generateToken(
      readOnlyGuestAccountUuid,
      wsLoginInfo.workspace,
      { meetingId, workspaceUrl, guest: 'true' },
      guestTokenSecret
    )

    const shortId = await this.createShortLink(guestToken, wsLoginInfo.workspace)
    if (shortId === null) {
      this.ctx.error('[createGuestToken] failed to create short link, falling back to raw token', { meetingId })
      return guestToken
    }

    return shortId
  }

  /**
   * Resolves whatever a guest link carries into a workspace and a session. New links carry a
   * pointer, old ones a signed JWT - unbounded in lifetime, so that path cannot be removed (§11).
   */
  private async resolveGuestLink (
    raw: string,
    create: boolean,
    password?: string,
    shortId?: string
  ): Promise<
    | {
      workspace: WorkspaceUuid
      workspaceUrl: string | null
      wsClient: WorkspaceClient
      session: ResolveSessionResult
      eventId?: string
      kind?: MeetingLinkKind
      /** The target the gate resolved, so a lobby reads the policy without asking again. */
      target?: MeetingTarget
    }
    // The link needs a password and this call did not carry a verified one - used by /guestInfo,
    // which must never resolve the session (or anything else) before the password is checked.
    | { workspace: WorkspaceUuid, workspaceUrl: string | null, guestPasswordRequired: true }
    | { status: number, error: string }
  > {
    const pointer = parseMeetingLinkPayload(raw)
    let workspace: WorkspaceUuid
    let workspaceUrl: string | null = null
    let decoded: Token | undefined
    if (pointer !== undefined) {
      // A pointer is not a credential: only an issued short id proves the link was actually handed
      // out, and the whole payload is compared so an edited `linkVersion` fails too.
      if (shortId === undefined || (await this.resolveShortLinkPayload(shortId)) !== raw) {
        return { status: 401, error: 'Invalid or expired token' }
      }
      workspace = pointer.workspace as WorkspaceUuid
    } else {
      try {
        decoded = decodeGuestToken(raw)
      } catch (err) {
        return { status: 401, error: 'Invalid or expired token' }
      }
      if (typeof decoded.workspace !== 'string') return { status: 400, error: 'Invalid token payload' }
      workspace = decoded.workspace
      workspaceUrl = decoded.extra?.workspaceUrl ?? null
    }

    const wsClient = await WorkspaceClient.create(workspace, this.ctx)
    // A legacy token names a session: the policy is read from its series or permanent meeting. Read
    // once, and fail closed - a swallowed read error used to skip the gate altogether.
    let meeting: MeetingMinutes | undefined
    if (pointer === undefined && decoded !== undefined) {
      const meetingId = decoded.extra?.meetingId
      if (typeof meetingId === 'string') {
        try {
          meeting = await wsClient.readMeetingById(meetingId as Ref<MeetingMinutes>)
        } catch (err: any) {
          this.ctx.error('[resolveGuestLink] Failed to read the session', {
            error: err?.message ?? String(err),
            meetingId
          })
          return { status: 503, error: 'Meeting is unavailable' }
        }
      }
    }
    const legacy = pointer === undefined && decoded !== undefined ? this.legacyTarget(decoded, meeting) : undefined
    const kind: MeetingLinkKind = pointer?.kind ?? legacy?.kind ?? 'event'
    const eventId = pointer?.eventId ?? legacy?.id

    // One gate for both link forms: a legacy token has no linkVersion, so a revoke rejects it
    // as stale.
    let mayCreate = create
    let target: MeetingTarget | undefined
    if (eventId !== undefined) {
      target = await wsClient.findMeetingTarget(eventId, kind)
      if (target === undefined) return { status: 404, error: 'Meeting not found' }

      const rejection = checkMeetingLink(target.link ?? {}, pointer ?? {}, target)
      if (rejection !== undefined) {
        return {
          status: 403,
          error: rejection === 'revoked' ? 'Link has been revoked.' : 'Link has expired.'
        }
      }

      // Gate goes before anything else is resolved: a wrong guess must not learn about the
      // meeting, and `create: false` (the lobby) must never verify or peek past the flag itself.
      const guestPassword = target.link?.meetingAccess?.guestPassword
      if (guestPassword != null) {
        if (!create) return { workspace, workspaceUrl, guestPasswordRequired: true }
        if (password === undefined || !(await verifyGuestPassword(password, guestPassword))) {
          return { status: 401, error: 'Wrong password' }
        }
      }

      // A password the client has not applied yet holds the link shut: `start: 'members'` alone
      // still lets a guest into a session a member opened.
      if (target.link?.meetingAccess?.guestAccess === 'closed') {
        return { status: 403, error: 'Guest access is closed' }
      }

      // `start: 'link'` makes the meeting a permanent room - whoever holds the link may open a
      // session outside an occurrence. With `members` only participants can, so a guest waits.
      const openOnLink = (target.link?.meetingAccess?.start ?? defaultMeetingAccess.start) === 'link'

      if (pointer !== undefined) {
        // workspaceUrl is not in the pointer - the client falls back to the workspace uuid.
        return {
          workspace,
          workspaceUrl,
          wsClient,
          session: await wsClient.resolveSession(eventId, Date.now(), create && openOnLink, kind, target),
          eventId,
          kind,
          target
        }
      }
      // A legacy token's session is opened through the same parent, so the same policy applies.
      mayCreate = create && openOnLink
    }

    if (decoded === undefined) return { status: 400, error: 'Invalid token payload' }
    return {
      workspace,
      workspaceUrl,
      wsClient,
      session: await this.resolveGuestSession(wsClient, mayCreate, legacy, meeting, target),
      eventId,
      kind,
      target
    }
  }

  /**
   * A session that belongs to neither a series nor a permanent meeting is an ad-hoc call;
   * it has no link policy and keeps working without the gate.
   */
  private legacyTarget (
    decoded: Token,
    meeting: MeetingMinutes | undefined
  ): { id: string, kind: MeetingLinkKind } | undefined {
    const eventId = decoded.extra?.eventId
    // The permanent meeting is the parent the session itself names: an eventId beside it can be a
    // series the meeting has rebuilt since, so it is used only when there is no meeting.
    if (meeting?.meeting !== undefined) return { id: meeting.meeting, kind: 'meeting' }
    if (typeof eventId === 'string' && eventId !== '') return { id: eventId, kind: 'event' }
    if (meeting?.eventId !== undefined) return { id: meeting.eventId, kind: 'event' }
    return undefined
  }

  /**
   * The shareable link of a target. Account service deduplicates by payload, so one meeting always
   * yields one URL and nothing is stored here; bumping `linkVersion` mints a different one.
   */
  async createMeetingLink (target: MeetingTarget, workspace: WorkspaceUuid): Promise<string | null> {
    return await this.createShortLink(
      buildMeetingLinkPayload({
        eventId: target.pointer,
        workspace,
        linkVersion: target.link?.linkVersion ?? 1,
        kind: target.kind
      }),
      workspace
    )
  }

  /**
   * The session a guest token points at. An old token names one session; if it belongs to a
   * series, the guest moves onto the series so the link outlives the first occurrence (§11).
   */
  private async resolveGuestSession (
    wsClient: WorkspaceClient,
    create: boolean,
    parent: { id: string, kind: MeetingLinkKind } | undefined,
    // The session read before the gate: reading it again here was the second, unguarded read.
    meeting: MeetingMinutes | undefined,
    // The target the gate judged, so an unlink since then cannot swap the policy under the guest.
    target: MeetingTarget | undefined
  ): Promise<ResolveSessionResult> {
    // A session with a parent belongs to a series or a permanent meeting, so what is open now is
    // decided by the parent - the document the old token names may be a finished one.
    if (parent !== undefined) {
      return await wsClient.resolveSession(parent.id, Date.now(), create, parent.kind, target)
    }

    // No parent: an ad-hoc call has no link policy, and its own session is the answer.
    return meeting === undefined ? { error: 'not-found' } : { meeting }
  }

  async handleGuestInfo (req: Request, res: Response): Promise<void> {
    const guestToken = req.body.token
    const shortId = typeof req.body.shortId === 'string' ? req.body.shortId : undefined

    if (typeof guestToken !== 'string') {
      res.status(400).send()
      return
    }

    try {
      // `create: false` - a lobby must never start the meeting just by being opened.
      const link = await this.resolveGuestLink(guestToken, false, undefined, shortId)
      if ('status' in link) {
        res.status(link.status).send({ error: link.error })
        return
      }
      if ('guestPasswordRequired' in link) {
        // Nothing else - no title, no mode, no meetingId: the link's content stays behind the password.
        res.status(200).send({
          passwordRequired: true,
          workspace: link.workspace,
          workspaceUrl: link.workspaceUrl,
          now: Date.now()
        })
        return
      }
      const { workspace, workspaceUrl } = link
      let permanentMeetingId: string | undefined
      let memberMeetingId: string | undefined
      if (req.headers.authorization !== undefined) {
        try {
          const loginInfo = await getAccountClient(extractToken(req.headers)).getLoginInfoByToken()
          if (isWorkspaceLoginInfo(loginInfo) && loginInfo.workspace === workspace) {
            const participant =
              link.target !== undefined
                ? await link.wsClient.isMeetingParticipant(link.target, loginInfo.account)
                : 'meeting' in link.session && link.session.meeting.members.includes(loginInfo.account)
            if (participant && link.target?.kind === 'meeting') permanentMeetingId = link.target.meeting._id
            if (participant && 'meeting' in link.session) memberMeetingId = link.session.meeting._id
          }
        } catch {
          // An invalid workspace token leaves the visitor in the guest flow.
        }
      }
      const resolved = link.session
      if (!('meeting' in resolved)) {
        if (resolved.error === 'not-found') {
          res.status(404).send({ error: 'Meeting not found' })
        } else {
          // No session between occurrences - the lobby shows the meeting's name and when to return.
          const occurrence =
            resolved.error === 'not-started'
              ? resolved.occurrence
              : resolved.error === 'no-occurrence'
                ? resolved.nextOccurrence
                : undefined
          const target = link.target
          // `past: 'none'` gives the link nothing but the fact that a meeting was here - for a
          // recurring series with outside guests, even a name is a leak once it is over.
          const past = target?.link?.meetingAccess?.past ?? defaultMeetingAccess.past
          // A one-off meeting answers `no-occurrence` before and after its window, so the date
          // alone picks the screen; a link-started permanent meeting can be opened by a guest.
          const now = Date.now()
          const mode =
            resolved.error !== 'no-occurrence'
              ? target?.kind === 'meeting' &&
                (target.link?.meetingAccess?.start ?? defaultMeetingAccess.start) === 'link'
                ? 'live'
                : 'before'
              : closedWindowMode(resolved.nextOccurrence, now)
          const isOver = mode === 'after'
          res.status(200).send({
            workspace,
            workspaceUrl,
            permanentMeetingId,
            now,
            mode,
            nextOccurrence: occurrence,
            title: isOver && past === 'none' ? undefined : target?.title,
            roomFound: false
          })
        }
        return
      }
      const meetingDoc = resolved.meeting
      const meetingId = meetingDoc._id
      const meetingStatus = meetingDoc.status
      const roomName = getRoomName(workspace, meetingId)
      let roomFound = false
      try {
        const rooms = await this.roomClient.listRooms([roomName])
        roomFound = !(rooms === undefined || rooms.length === 0)
      } catch (e) {
        this.ctx.warn('[guestInfo] Failed to check LiveKit room, assuming not found', { roomName })
        roomFound = false
      }

      res.status(200).send({
        meetingId,
        permanentMeetingId,
        memberMeetingId,
        workspace,
        workspaceUrl,
        now: Date.now(),
        // A permanent meeting outlives its sessions: a finished one means the room is free,
        // not that the meeting is over, so the lobby shows "before" there, not "after".
        mode:
          meetingStatus === MeetingStatus.Finished && meetingDoc.meeting === undefined
            ? 'after'
            : roomFound
              ? 'live'
              : 'before',
        meetingEnd: meetingDoc.meetingEnd,
        title: meetingDoc.name,
        meetingStatus,
        roomFound
      })
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  }

  async handleGuestJoin (req: Request, res: Response): Promise<void> {
    const guestToken = req.body.token
    const shortId = typeof req.body.shortId === 'string' ? req.body.shortId : undefined
    const firstName = req.body.firstName
    const lastName = req.body.lastName
    const personToken = req.body.personToken
    const password = typeof req.body.password === 'string' ? req.body.password : undefined

    if (typeof guestToken !== 'string') {
      res.status(400).send()
      return
    }

    // A guest is shown to others by this name, so it may not be empty - a nameless person would
    // also make the derived identity below the same for every anonymous visitor.
    if (
      typeof firstName !== 'string' ||
      firstName.trim() === '' ||
      typeof lastName !== 'string' ||
      lastName.trim() === ''
    ) {
      res.status(400).send({ error: 'Please enter your first and last name' })
      return
    }

    // Keyed by the link, not the token, whose linkVersion changes on revoke, plus the caller's
    // IP: behind a proxy guests share one address, so the count is per link and not spoofable.
    const pointer = parseMeetingLinkPayload(guestToken)
    const attemptsKey =
      pointer !== undefined ? `${pointer.workspace}:${pointer.eventId}:${req.ip}` : `legacy:${guestToken}:${req.ip}`
    if (this.isRateLimited(attemptsKey)) {
      res.status(429).send({ error: 'Too many attempts' })
      return
    }

    try {
      // Whether joining may open a session is the meeting's policy: `start: 'link'` makes it a
      // permanent room, `members` keeps the guest waiting for a participant to start it.
      const link = await this.resolveGuestLink(guestToken, true, password, shortId)
      if (!('session' in link)) {
        // create: true never yields guestPasswordRequired (lobby only), so this is a failure either way.
        const { status, error } = 'status' in link ? link : { status: 401, error: 'Wrong password' }
        if ('status' in link && status === 401) {
          this.recordFailedAttempt(attemptsKey)
        }
        res.status(status).send({ error })
        return
      }
      this.passwordAttempts.delete(attemptsKey)
      const { workspace, wsClient } = link
      const resolved = link.session
      if (!('meeting' in resolved)) {
        if (resolved.error === 'not-found') {
          res.status(404).send({ error: 'Meeting not found' })
        } else if (resolved.error === 'no-occurrence') {
          const before = closedWindowMode(resolved.nextOccurrence, Date.now()) === 'before'
          res.status(403).send({
            error: before ? 'Meeting has not started yet.' : 'Meeting is over.',
            nextOccurrence: before ? resolved.nextOccurrence : undefined
          })
        } else if (resolved.error === 'not-started') {
          res.status(403).send({ error: 'Meeting has not started yet.', nextOccurrence: resolved.occurrence })
        } else {
          res.status(403).send({ error: 'Meeting has not started yet.' })
        }
        return
      }
      const meetingDoc = resolved.meeting
      const meetingId = meetingDoc._id

      const roomName = getRoomName(workspace, meetingId)

      if (meetingDoc.status === MeetingStatus.Finished) {
        res.status(403).send({
          error: 'Meeting has already finished.'
        })
        return
      }

      // Ensure LiveKit room exists. With `start: 'link'` the first person through the door may be
      // the guest, so the room is created here the same way `/roomToken` does it for a member.
      await this.ensureRoom(workspace, meetingId, roomName)
      let current: MeetingMinutes | undefined
      try {
        current = await wsClient.readMeetingById(meetingId)
      } catch (err) {
        this.ctx.error('[guestJoin] Failed to recheck the session', { meetingId, error: String(err) })
        res.status(503).send({ error: 'Meeting is unavailable' })
        return
      }
      if (current === undefined || current.status === MeetingStatus.Finished) {
        try {
          await deleteFinishedRoom(this.ctx, this.roomClient, roomName)
        } catch (err) {
          this.ctx.error('[guestJoin] Failed to close the session room', { meetingId, error: String(err) })
          res.status(503).send({ error: 'Meeting is unavailable' })
          return
        }
        res.status(403).send({ error: 'Meeting has already finished.' })
        return
      }
      const room = await this.roomClient.listRooms([roomName])
      if (room === undefined || room.length === 0) {
        this.ctx.info('No room found guest join, not possible to join', { roomName })
        res.status(404).send({
          error: 'Meeting room not found.'
        })
        return
      }
      // Try finding an existing person by name to avoid duplicates
      const resolvedPersonToken =
        typeof personToken === 'string' && personToken !== ''
          ? personToken
          : deriveGuestPersonToken(meetingId, firstName, lastName)
      const personRef = await wsClient.ensurePersonByName(resolvedPersonToken, firstName, lastName)

      if (personRef === undefined) {
        // Repeated failures while creating a Person - do not fallback to ephemeral identity.
        this.ctx.error('[guestJoin] Failed to create Person for guest join after retries', { firstName, lastName })
        res.status(500).send({ error: 'Failed to create guest identity' })
        return
      }

      // Use the person's document id as LiveKit identity so webhooks can resolve the person
      this.ctx.info('[guestJoin] Using identity', { identity: personRef })
      // Mark this participant as a guest in the token metadata
      const guestMetadata = JSON.stringify({ isGuest: true } satisfies ParticipantMetadata)
      const roomToken = await createToken(roomName, personRef, combineName(firstName, lastName), guestMetadata)

      res.status(200).send({
        token: roomToken,
        roomName,
        person: personRef,
        hostRequired: (link.target?.link?.meetingAccess?.start ?? defaultMeetingAccess.start) !== 'link'
      })
    } catch (e) {
      console.error(e)
      res.status(500).send()
    }
  }
}
