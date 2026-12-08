import { concatLink, type Ref } from '@hcengineering/core'
import love, {
  type MeetingLinkKind,
  type MeetingMinutes,
  type Room,
  callTraceParent,
  newCallTraceId
} from '@hcengineering/love'
import { getMetadata, Severity, Status } from '@hcengineering/platform'
import ui, { addStatusNotification } from '@hcengineering/ui'
import { getPlatformToken } from './utils'
import { getCurrentEmployee } from '@hcengineering/contact'
import { getPersonByPersonRef } from '@hcengineering/contact-resources'
import { Analytics } from '@hcengineering/analytics'
import { meetings, selectedRoomPlace } from './stores'
import { get } from 'svelte/store'
import { getClient } from '@hcengineering/presentation'

export function getLoveClient (): LoveClient {
  return new LoveClient()
}

export class LoveServiceError extends Error {
  constructor (
    readonly status: number,
    message: string,
    readonly body?: Record<string, any>
  ) {
    super(message)
    this.name = 'LoveServiceError'
  }
}

// Optional calls must never hold up joining a meeting; `fetch` has no timeout of its own.
const LOVE_HOUSEKEEPING_TIMEOUT_MS = 4000

export class LoveClient {
  async getRoomToken (meetingMinutes: MeetingMinutes): Promise<string> {
    return await this.refreshRoomToken(meetingMinutes)
  }

  /**
   * The shareable link of a meeting series. Assembled on demand, not stored: the account
   * service deduplicates short links by payload, so a meeting always yields the same URL.
   */
  async getMeetingLink (eventId: string, kind: MeetingLinkKind = 'event'): Promise<string> {
    const query = new URLSearchParams({ eventId, kind })
    const res = await this.request(`/meetingLink?${query.toString()}`, {
      headers: { Authorization: 'Bearer ' + getPlatformToken() }
    })
    const data = await res.json()
    return data?.shortId ?? ''
  }

  /**
   * The session to join for a scheduled meeting, opened if this occurrence has come. Sessions
   * of a series are created by the service alone: a client doing it left two writers racing.
   */
  async resolveSession (
    eventId: string,
    kind: MeetingLinkKind = 'event'
  ): Promise<{ meetingId: Ref<MeetingMinutes>, occurrence?: number }> {
    const res = await this.request('/resolveSession', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + getPlatformToken(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ eventId, kind })
    })
    return await res.json()
  }

  /**
   * Sets or clears (`password: null`) the guest password of a meeting link. The plaintext never
   * touches a document - love hashes it server-side and never sends the hash back either.
   */
  async setGuestPassword (
    eventId: string,
    password: string | null,
    kind: 'event' | 'meeting' = 'event',
    start?: 'link' | 'members'
  ): Promise<void> {
    await this.request('/meetingPassword', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + getPlatformToken(),
        'Content-Type': 'application/json'
      },
      // The policy goes with the password: the service writes both at once, so nothing rewrites the
      // access the password write just produced.
      body: JSON.stringify({ eventId, kind, password, ...(start !== undefined ? { start } : {}) })
    })
  }

  /**
   * Changes the guest policy of a link. The service merges the patch into what it stores, so the
   * hash written elsewhere - the password - survives the write.
   */
  async setMeetingAccess (
    eventId: string,
    patch: { start?: 'link' | 'members', past?: 'none' | 'last', afterTtl?: number | null },
    kind: MeetingLinkKind = 'event'
  ): Promise<void> {
    await this.request('/meetingAccess', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + getPlatformToken(),
        'Content-Type': 'application/json'
      },
      // `JSON.stringify` drops undefined fields, so only what the caller wrote travels.
      body: JSON.stringify({ eventId, kind, ...patch })
    })
  }

  async revokeMeetingLink (eventId: string, kind: MeetingLinkKind): Promise<void> {
    await this.request('/revokeMeetingLink', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + getPlatformToken(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ eventId, kind })
    })
  }

  async updateSessionLanguage (mm: MeetingMinutes, room: Room): Promise<void> {
    try {
      const endpoint = this.getLoveEndpoint()
      const token = getPlatformToken()

      await fetch(concatLink(endpoint, '/language'), {
        method: 'POST',
        headers: await this.buildHeaders(mm.traceId, token),
        body: JSON.stringify({
          meetingId: mm._id,
          language: room.language
        })
      })
    } catch (err: any) {
      Analytics.handleError(err)
      console.error(err)
    }
  }

  // `isRecording` comes from the caller: the server treats a live PendingRecording as running
  // long before `recordingState` flips, so deciding on the flag alone sends start into a 409.
  async record (mm: MeetingMinutes, isRecording: boolean): Promise<void> {
    try {
      const endpoint = this.getLoveEndpoint()
      const token = getPlatformToken()
      const path = isRecording ? '/stopRecord' : '/startRecord'
      const res = await fetch(concatLink(endpoint, path), {
        method: 'POST',
        headers: await this.buildHeaders(mm.traceId, token),
        body: JSON.stringify({
          meetingId: mm._id,
          title: mm.name
        })
      })
      // 409 means somebody else already flipped it, or the flip is still settling - the
      // document carries the real state, so surface it instead of failing silently.
      if (!res.ok) {
        if (res.status === 413) {
          await addStatusNotification(new Status(Severity.WARNING, ui.string.WorkspaceLimitsExhausted, {}))
        }
        throw new LoveServiceError(res.status, `${path} failed: ${res.status}`)
      }
    } catch (err: any) {
      Analytics.handleError(err)
      console.error(err)
      throw err
    }
  }

  private async request (path: string, init: RequestInit): Promise<Response> {
    const res = await fetch(concatLink(this.getLoveEndpoint(), path), init)
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      let body: Record<string, any> | undefined
      try {
        body = text !== '' ? JSON.parse(text) : undefined
      } catch {
        // Not JSON: the message still carries the text, the body stays empty.
      }
      throw new LoveServiceError(res.status, `${path.split('?')[0].slice(1)} failed: ${res.status} ${text}`, body)
    }
    return res
  }

  private getLoveEndpoint (): string {
    const endpoint = getMetadata(love.metadata.ServiceEndpoint)
    if (endpoint === undefined) {
      throw new Error('Love service endpoint not found')
    }

    return endpoint
  }

  /**
   * Tells love this session is the live one, so it can drop my sessions in other meetings. Call it
   * only after LiveKit is connected: a failed connect must not cost the meeting I am still in.
   * The person is taken from the bearer token server-side, never from the body.
   */
  async claimSession (meetingMinutes: MeetingMinutes): Promise<void> {
    try {
      await fetch(concatLink(this.getLoveEndpoint(), '/claimSession'), {
        method: 'POST',
        headers: await this.buildHeaders(meetingMinutes.traceId, getPlatformToken()),
        body: JSON.stringify({ meetingId: meetingMinutes._id }),
        signal: AbortSignal.timeout(LOVE_HOUSEKEEPING_TIMEOUT_MS)
      })
    } catch (err: any) {
      // Housekeeping only - polling still closes an abandoned room on its own schedule.
      console.warn('Failed to claim the session', err)
    }
  }

  /**
   * Of `candidates`, the meetings LiveKit still has me in. A ParticipantInfo row outlives a closed
   * tab by `departureTimeout`, so only the server can tell a live second session from a leftover.
   */
  async liveSessions (candidates: Array<Ref<MeetingMinutes>>): Promise<Array<Ref<MeetingMinutes>>> {
    try {
      const token = getPlatformToken()
      const headers =
        candidates.length === 1
          ? await this.buildHeaders(this.getTraceId(candidates[0]), token)
          : this.authHeaders(token)

      const res = await fetch(concatLink(this.getLoveEndpoint(), '/liveSessions'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ meetings: candidates }),
        signal: AbortSignal.timeout(LOVE_HOUSEKEEPING_TIMEOUT_MS)
      })
      if (!res.ok) return []
      return (await res.json()).meetings ?? []
    } catch (err: any) {
      // Unknown means "do not bother the user": a wrong prompt is worse than a missing one.
      console.warn('Failed to list live sessions', err)
      return []
    }
  }

  async kickParticipant (meetingId: Ref<MeetingMinutes>, targetAccount: string): Promise<void> {
    try {
      const endpoint = this.getLoveEndpoint()
      const token = getPlatformToken()

      const res = await fetch(concatLink(endpoint, '/kickParticipant'), {
        method: 'POST',
        headers: await this.buildHeaders(this.getTraceId(meetingId), token),
        body: JSON.stringify({
          meetingId,
          targetAccount
        }),
        signal: AbortSignal.timeout(LOVE_HOUSEKEEPING_TIMEOUT_MS)
      })

      if (!res.ok) {
        const text = await res.text().catch(() => '')
        console.warn(`[LoveClient] Failed to kick participant: ${res.status} ${text}`)
      }
    } catch (err: any) {
      console.warn('[LoveClient] Error calling kickParticipant', err)
    }
  }

  async requestFinishMeeting (meetingId: Ref<MeetingMinutes>): Promise<void> {
    try {
      await fetch(concatLink(this.getLoveEndpoint(), '/finishMeeting'), {
        method: 'POST',
        headers: await this.buildHeaders(this.getTraceId(meetingId), getPlatformToken()),
        body: JSON.stringify({ meetingId }),
        signal: AbortSignal.timeout(LOVE_HOUSEKEEPING_TIMEOUT_MS)
      })
    } catch (err: any) {
      console.warn('Failed to request meeting finish', err)
    }
  }

  private async refreshRoomToken (meetingMinutes: MeetingMinutes): Promise<string> {
    const endpoint = this.getLoveEndpoint()
    if (endpoint === undefined) {
      throw new Error('Love service endpoint not found')
    }
    const myPerson = await getPersonByPersonRef(getCurrentEmployee())
    if (myPerson == null) {
      throw new Error('Cannot find current person')
    }
    const platformToken = getPlatformToken()

    const place = get(selectedRoomPlace)

    let x: number | undefined
    let y: number | undefined

    if (meetingMinutes.roomId === place?._id && place != null) {
      x = place.x
      y = place.y
    }

    if (meetingMinutes.traceId === undefined) {
      const traceId = newCallTraceId()
      try {
        await getClient().update(meetingMinutes, { traceId })
        meetingMinutes.traceId = traceId
      } catch (err: any) {
        console.warn('[loveClient] failed to persist traceId', err?.message ?? err)
      }
    }

    // Failures carry the status: callers (auto-join after knock-accept) tell a transient 403
    // (membership propagation race) from a permanent denial.
    const res = await this.request('/getToken', {
      method: 'POST',
      headers: await this.buildHeaders(meetingMinutes.traceId, platformToken),
      body: JSON.stringify({
        meetingId: meetingMinutes._id,
        _id: myPerson._id,
        participantName: myPerson.name,
        x,
        y
      })
    })
    return await res.text()
  }

  async getGuestToken (mm: MeetingMinutes): Promise<string> {
    const res = await fetch(concatLink(this.getLoveEndpoint(), '/guestToken'), {
      method: 'POST',
      headers: await this.buildHeaders(mm.traceId, getPlatformToken()),
      body: JSON.stringify({ meetingId: mm._id })
    })

    if (!res.ok) {
      console.error('Failed to create guest token', { status: res.status })
      return ''
    }

    const data = await res.json()
    return data?.token ?? data
  }

  private getTraceId (meetingId: Ref<MeetingMinutes>): string | undefined {
    return get(meetings).find((m) => m._id === meetingId)?.traceId
  }

  private authHeaders (token: string): Record<string, string> {
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  }

  private async buildHeaders (traceId: string | undefined, token: string): Promise<Record<string, string>> {
    const headers = this.authHeaders(token)
    const traceParent = traceId !== undefined ? callTraceParent(traceId) : undefined
    if (traceParent !== undefined) {
      headers.traceparent = traceParent
    }
    headers['x-participant-id'] = getCurrentEmployee()

    return headers
  }
}
