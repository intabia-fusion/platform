<!--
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
-->
<script lang="ts">
  // GuestApp: full-screen application that handles guest join flow.
  // It watches location query params (meetingId, guestToken), requests `/guestInfo`
  // and attempts to auto-resolve/select the workspace (via login.function.SelectWorkspace).
  // If workspace can be selected and returns a token, we navigate to the workspace+meeting.
  // Otherwise we remain on the public Guest flow (GuestJoinPopup).

  import GuestMeetingAvailability from './GuestMeetingAvailability.svelte'
  import GuestJoinPopup from './GuestJoinPopup.svelte'
  import ScreenSharingView from '../meeting/ScreenSharingView.svelte'
  import GuestParticipantsListView from './GuestParticipantsListView.svelte'
  import { lkSessionConnected } from '../../liveKitClient'
  import { isFullScreen, liveKitClient } from '../../utils'
  import { onDestroy, onMount } from 'svelte'
  import type { Location } from '@hcengineering/ui'
  import ui, { location, navigate, Button, ticker } from '@hcengineering/ui'
  import type { IntlString } from '@hcengineering/platform'
  import { getMetadata, getResource } from '@hcengineering/platform'
  import login from '@hcengineering/login'

  import love from '../../plugin'
  import type { MeetingMinutes } from '@hcengineering/love'
  import { workbenchId } from '@hcengineering/workbench'
  import GuestControlBar from './GuestControlBar.svelte'
  import { reduceCalls, type Ref, type Timestamp, type WorkspaceUuid } from '@hcengineering/core'

  import { LoginAppBase, loginTheme, Label } from '@hcengineering/login-resources'
  import loginResources from '@hcengineering/login-resources/src/plugin'
  import { getWorkspaces, restoreSession } from '@hcengineering/login-resources/src/utils'

  import { type Room as LKRoom, RoomEvent, type RemoteParticipant } from 'livekit-client'

  // Timeout constants for guests-only check
  const GUEST_ONLY_CHECK_INTERVAL_MS = 5000 // Check every 5 seconds
  const GUEST_ONLY_TIMEOUT_MS = 30000 // 30 seconds timeout before leaving

  // Route params
  let guestToken: string | undefined = undefined
  // The short id the pointer was issued as: the love service rejects a pointer without it, and
  // only a link that came through the path has one - `?guestToken=` is the legacy JWT form.
  let shortId: string | undefined = undefined
  let errorMessage: IntlString | null = null
  // Set only when the link was copied together with its password (`?password=...`).
  let urlPassword: string | undefined = undefined

  export const lk: LKRoom = liveKitClient.liveKitRoom

  // Guest info / resolution state
  let guestInfo: {
    meetingId?: Ref<MeetingMinutes>
    workspace: WorkspaceUuid
    workspaceUrl: string
    now: Timestamp
    // What the link opens onto right now: waiting for the meeting, joining it, or looking back.
    mode?: 'before' | 'live' | 'after'
    nextOccurrence?: Timestamp
    meetingEnd?: Timestamp
    roomFound?: boolean
    title?: string
    // The link carries a guest password - nothing else here is populated until it checks out.
    passwordRequired?: boolean
  } | null = null
  let resolving = false
  let resolveError: string | null = null
  // When we fail to fetch guest info, surface the error to the UI
  // (resolveError will be displayed in the modal)

  // ref to GuestJoinPopup to trigger join programmatically
  let guestJoinRef: any = null

  // Guest-only detection
  let guestOnlyCheckInterval: number | undefined
  let guestOnlyTimeout: number | undefined
  let hostRequired = true

  // Live view state for guest presentation
  let withScreenSharing: boolean = false
  let gridStyle = ''
  let columns: number = 0
  let rows: number = 0
  const guestRoomPlaceholder: any = undefined

  function updateStyle (count: number, screenSharing: boolean): void {
    columns = screenSharing ? 1 : Math.min(Math.ceil(Math.sqrt(count)), 8)
    rows = Math.ceil(count / columns)
    gridStyle = `grid-template-columns: repeat(${columns}, 1fr); aspect-ratio: ${columns * 1280}/${rows * 720};`
  }

  let leaving = false

  async function leaveGuest (): Promise<void> {
    // FUSIO-1584: a rage click (or the guest-only timeout racing a manual leave) must run one
    // disconnect, not several.
    if (leaving) return
    leaving = true
    try {
      await liveKitClient.disconnect()
    } catch (err: any) {
      console.error('Failed to disconnect guest', err)
    } finally {
      leaving = false
    }
  }

  // Check if there are any non-guest participants in the room
  function checkForNonGuestParticipants (): void {
    if (!lk || !$lkSessionConnected || !hostRequired) return

    // Get all remote participants
    const remoteParticipants = Array.from(lk.remoteParticipants.values())

    // Filter out agents/bots (kind === 4 is agent) from remote participants
    const humanRemoteParticipants = remoteParticipants.filter((p) => p.kind !== 4 && p.permissions?.agent !== true)

    let nonGuestCount = 0
    let guestCount = 0

    // Check remote participants only (local is always a guest in this component)
    for (const p of humanRemoteParticipants) {
      try {
        const metadata = p.metadata ? JSON.parse(p.metadata) : null
        if (metadata?.isGuest === true) {
          guestCount++
        } else {
          nonGuestCount++
        }
      } catch {
        // If can't parse metadata, assume non-guest
        nonGuestCount++
      }
    }

    console.log('[GuestMeetingApp] Checking remote participants:', {
      totalRemote: remoteParticipants.length,
      humanRemoteParticipants: humanRemoteParticipants.length,
      nonGuestCount,
      guestCount
    })

    if (nonGuestCount === 0) {
      // Only guests present (any number, including just self), start timeout
      if (guestOnlyTimeout === undefined) {
        console.log('[GuestMeetingApp] Only guests detected (no regular users), starting leave timeout')
        guestOnlyTimeout = window.setTimeout(() => {
          console.log('[GuestMeetingApp] Guest-only timeout reached, leaving meeting')
          void leaveGuest()
        }, GUEST_ONLY_TIMEOUT_MS)
      }
    } else {
      // Found non-guest participant, clear timeout
      if (guestOnlyTimeout !== undefined) {
        console.log('[GuestMeetingApp] Non-guest participant found, clearing timeout')
        clearTimeout(guestOnlyTimeout)
        guestOnlyTimeout = undefined
      }
    }
  }

  function onParticipantConnected (_participant: RemoteParticipant): void {
    console.log('[GuestMeetingApp] Participant connected:', _participant.identity)
    // Recheck when someone joins
    checkForNonGuestParticipants()
  }

  function onParticipantDisconnected (_participant: RemoteParticipant): void {
    console.log('[GuestMeetingApp] Participant disconnected:', _participant.identity)
    // Recheck when someone leaves
    checkForNonGuestParticipants()
  }

  function startGuestOnlyCheck (): void {
    if (guestOnlyCheckInterval !== undefined) return

    console.log('[GuestMeetingApp] Starting guest-only check')
    // Initial check
    checkForNonGuestParticipants()

    // Set up interval to check periodically
    guestOnlyCheckInterval = window.setInterval(() => {
      checkForNonGuestParticipants()
    }, GUEST_ONLY_CHECK_INTERVAL_MS)
  }

  function stopGuestOnlyCheck (): void {
    console.log('[GuestMeetingApp] Stopping guest-only check')
    if (guestOnlyCheckInterval !== undefined) {
      clearInterval(guestOnlyCheckInterval)
      guestOnlyCheckInterval = undefined
    }
    if (guestOnlyTimeout !== undefined) {
      clearTimeout(guestOnlyTimeout)
      guestOnlyTimeout = undefined
    }
  }

  let resolvingShortLink = false
  // The link itself was refused (revoked, expired, unknown). Polling it again would only repeat the
  // same refusal, and the answer never changes for as long as this page lives.
  let linkRejected = false
  let infoAbort = new AbortController()

  function handleLocation (loc: Location): void {
    infoAbort.abort()
    infoAbort = new AbortController()
    guestInfo = null
    if (loc.path[0] !== 'meetings') {
      return
    }
    const q = loc.query ?? {}
    const pathShortId = loc.path[1] // /meetings/aB3kR9mXqW2p
    // A link copied together with its password carries it here; the join popup only prefills it.
    urlPassword = typeof q.password === 'string' && q.password !== '' ? q.password : undefined

    if (q.guestToken != null) {
      guestToken = q.guestToken
      shortId = undefined
      errorMessage = null
      linkRejected = false
      void refreshGuestInfo(infoAbort.signal, false)
    } else if (pathShortId != null && pathShortId !== '') {
      shortId = pathShortId
      errorMessage = null
      linkRejected = false
      resolvingShortLink = true
      const signal = infoAbort.signal
      void resolveShortLink(pathShortId).then((resolved) => {
        if (signal.aborted) return
        resolvingShortLink = false
        if (resolved == null) {
          errorMessage = love.string.InvalidOrExpiredLink
          guestInfo = null
        } else {
          guestToken = resolved
          void refreshGuestInfo(signal, false)
        }
      })
    } else {
      shortId = undefined
      errorMessage = love.string.InvalidOrExpiredLink
      guestInfo = null
    }
  }

  async function resolveShortLink (shortId: string): Promise<string | null> {
    try {
      const accountEndpoint = getMetadata(login.metadata.AccountsUrl)
      if (accountEndpoint == null || accountEndpoint === '') {
        console.error('[GuestMeetingApp] Accounts endpoint not configured')
        return null
      }

      const resp = await fetch(`${accountEndpoint}/api/v1/resolveShortLink/${shortId}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      })

      if (!resp.ok) {
        console.error('[GuestMeetingApp] Failed to resolve short link', resp.status)
        return null
      }

      const data = await resp.json()
      return data?.payload ?? null
    } catch (err: any) {
      console.error('[GuestMeetingApp] resolveShortLink error', err)
      return null
    }
  }

  const refreshGuestInfo = reduceCalls(async (signal: AbortSignal, polling: boolean): Promise<void> => {
    if (signal.aborted || guestToken == null || linkRejected) return
    if (polling && (guestInfo?.mode !== 'before' || $lkSessionConnected)) return

    const token = guestToken
    if (guestInfo == null) {
      resolving = true
    }
    resolveError = null

    try {
      const endpoint = getMetadata(love.metadata.ServiceEndpoint)
      if (endpoint == null || endpoint === '') {
        throw new Error('Love service endpoint not found')
      }

      // The pointer is checked against the short id it was issued as; a legacy token has none.
      const resp = await fetch(`${endpoint}/guestInfo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, shortId }),
        signal
      })

      if (signal.aborted) return

      if (!resp.ok) {
        const txt = await resp.text().catch(() => '')
        if (signal.aborted) return
        // 401/403/404 are the link's own verdicts: unknown, expired, or revoked. They are final, so the
        // lobby says the link is dead instead of polling a refusal forever behind a blank form.
        if (resp.status === 401 || resp.status === 403 || resp.status === 404) {
          linkRejected = true
          guestInfo = null
          errorMessage = love.string.InvalidOrExpiredLink
          return
        }
        throw new Error(`Failed to fetch guest info: ${resp.status} ${txt}`)
      }

      const data = await resp.json()
      if (signal.aborted) return
      guestInfo = data

      if (guestInfo === undefined) {
        return
      }

      // Attempt automatic workspace resolve/select if URL is present. Skipped while a password
      // is pending: no meetingId to deep-link into yet, and a member goes through it too.
      if (!polling && guestInfo?.workspace != null && guestInfo?.passwordRequired !== true) {
        try {
          const account = await restoreSession()
          if (account?.token == null || signal.aborted) return
          const wsUrl =
            guestInfo.workspaceUrl ?? (await getWorkspaces()).find((ws) => ws.uuid === guestInfo?.workspace)?.url
          if (wsUrl == null || signal.aborted) return
          const selectFn = await getResource(login.function.SelectWorkspace)
          if (signal.aborted) return
          const selectResult = await selectFn?.(wsUrl, null, false)
          if (signal.aborted) return
          const [, loginInfo, ok] = selectResult ?? [undefined, null, false]
          // If selection completed successfully and returned login token — perform login/navigation
          if (ok && loginInfo?.token != null && loginInfo.workspace === guestInfo.workspace) {
            const memberResponse = await fetch(`${endpoint}/guestInfo`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginInfo.token}` },
              body: JSON.stringify({ token, shortId }),
              signal
            })
            if (!memberResponse.ok || signal.aborted) return
            const memberInfo = await memberResponse.json()
            if (memberInfo.permanentMeetingId !== undefined) {
              navigate({ path: [workbenchId, wsUrl, 'love', 'meetings', memberInfo.permanentMeetingId] }, true)
            } else if (memberInfo.memberMeetingId !== undefined) {
              const fragment = `view:component:EditDoc|${memberInfo.memberMeetingId}|love:class:MeetingMinutes|content`
              navigate({ path: [workbenchId, wsUrl, 'love'], fragment }, true)
            }
          }
        } catch (err: any) {
          // Swallow error — we'll remain in Public Guest flow
          console.error('selectWorkspace failed', err)
        }
      }
    } catch (err: any) {
      if (signal.aborted) return
      console.error('Failed to fetch guest info', err)
      resolveError = err?.message ?? String(err)
    } finally {
      if (!signal.aborted) {
        resolving = false
      }
    }
  })

  onMount(() => {
    roomEl?.addEventListener('fullscreenchange', handleFullScreen)

    // Subscribe to LiveKit events for guest-only detection
    if (lk) {
      lk.on(RoomEvent.ParticipantConnected, onParticipantConnected)
      lk.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected)
    }

    // Start checking when connected
    const unsubscribe = lkSessionConnected.subscribe((connected) => {
      if (connected && hostRequired) {
        startGuestOnlyCheck()
      } else {
        stopGuestOnlyCheck()
      }
    })
    const unsubscribeTicker = ticker.subscribe(() => {
      if (guestInfo?.mode === 'before' && !$lkSessionConnected) void refreshGuestInfo(infoAbort.signal, true)
    })

    return () => {
      unsubscribe()
      unsubscribeTicker()
      stopGuestOnlyCheck()
      if (lk) {
        lk.off(RoomEvent.ParticipantConnected, onParticipantConnected)
        lk.off(RoomEvent.ParticipantDisconnected, onParticipantDisconnected)
      }
    }
  })

  // Subscribe to location and ensure subscription is cleaned up automatically
  onDestroy(
    location.subscribe((loc) => {
      handleLocation(loc)
    })
  )

  // Ensure LiveKit is disconnected when this component is destroyed (e.g., modal closed)
  onDestroy(() => {
    infoAbort.abort()
    stopGuestOnlyCheck()
    if ($lkSessionConnected) {
      void liveKitClient.disconnect().catch((err: any) => {
        console.error('Failed to disconnect LiveKit on destroy', err)
      })
    }
  })

  function goHome (): void {
    // Navigate to root (workbench) - adjust if you prefer a different location
    navigate({ path: [] })
  }

  let roomEl: HTMLDivElement

  const handleFullScreen = () => ($isFullScreen = document.fullscreenElement != null)

  function checkFullscreen (): void {
    const needFullScreen = $isFullScreen
    if (document.fullscreenElement && !needFullScreen) {
      document
        .exitFullscreen()
        .then(() => {
          $isFullScreen = false
        })
        .catch((err) => {
          console.log(`Error exiting fullscreen mode: ${err.message} (${err.name})`)
          $isFullScreen = false
        })
    } else if (!document.fullscreenElement && needFullScreen && roomEl != null) {
      roomEl
        .requestFullscreen()
        .then(() => {
          $isFullScreen = true
        })
        .catch((err) => {
          console.log(`Error attempting to enable fullscreen mode: ${err.message} (${err.name})`)
          $isFullScreen = false
        })
    }
  }

  function onFullScreen (): void {
    const needFullScreen = !$isFullScreen
    if (!document.fullscreenElement && needFullScreen && roomEl != null) {
      roomEl
        .requestFullscreen()
        .then(() => {
          $isFullScreen = true
        })
        .catch((err) => {
          console.log(`Error attempting to enable fullscreen mode: ${err.message} (${err.name})`)
          $isFullScreen = false
        })
    } else if (!needFullScreen) {
      document
        .exitFullscreen()
        .then(() => {
          $isFullScreen = false
        })
        .catch((err) => {
          console.log(`Error exiting fullscreen mode: ${err.message} (${err.name})`)
          $isFullScreen = false
        })
    }
  }
  $: if (((document.fullscreenElement && !$isFullScreen) || $isFullScreen) && roomEl) checkFullscreen()
  $: updateStyle(lk.numParticipants, withScreenSharing)
  $: showGuestForm =
    guestToken != null &&
    guestToken !== '' &&
    guestInfo != null &&
    guestInfo.mode !== 'before' &&
    guestInfo.mode !== 'after' &&
    errorMessage == null &&
    !resolving &&
    !$lkSessionConnected
</script>

<LoginAppBase wide={$lkSessionConnected ?? false} panelWidth={showGuestForm ? '850px' : undefined}>
  <svelte:fragment slot="form-content">
    {#if $loginTheme.showLoginTitle && ($loginTheme.name !== 'intabia' || !showGuestForm)}
      <div class="center main-heading mb-4">
        <Label
          className="login-label main-heading__label"
          variant="heading"
          label={loginResources.string.SignToProceed}
        />
      </div>
    {/if}
    {#if guestInfo?.mode === 'after' || guestInfo?.mode === 'before'}
      <GuestMeetingAvailability
        mode={guestInfo.mode}
        title={guestInfo.title}
        nextOccurrence={guestInfo.nextOccurrence}
      />
    {:else if errorMessage}
      <div class="center" role="alert">
        <div class="message"><Label label={errorMessage} /></div>
        <div class="actions">
          <Button on:click={goHome} label={ui.string.Back}></Button>
        </div>
      </div>
    {:else if guestToken}
      {#if resolving}
        <div class="center">
          <div class="message flex justify-center"><Label label={love.string.CheckingLink} /></div>
        </div>
      {:else if $lkSessionConnected}
        <div bind:this={roomEl} data-id="guest-connected" class="flex-col-center w-full h-full">
          <div class="room-container" class:sharing={withScreenSharing}>
            <div class="screenContainer">
              <ScreenSharingView bind:hasActiveTrack={withScreenSharing} />
            </div>
            <div class="videoGrid" style={withScreenSharing ? '' : gridStyle} class:scroll-m-0={withScreenSharing}>
              <GuestParticipantsListView
                room={guestRoomPlaceholder}
                on:participantsCount={(evt) => {
                  updateStyle(evt.detail, withScreenSharing)
                }}
              />
            </div>
          </div>
          <GuestControlBar {leaveGuest} {onFullScreen} />
        </div>
      {:else if guestInfo != null}
        <div class="guest-form" class:intabia={$loginTheme.name === 'intabia'}>
          <!-- Show join UI (handles name prompt and connecting to LiveKit).
                       We pass workspace info so GuestJoinPopup can persist guest-id / prefill name. -->
          <GuestJoinPopup
            bind:this={guestJoinRef}
            meetingId={guestInfo.meetingId}
            {guestToken}
            {shortId}
            workspaceId={guestInfo.workspace ?? undefined}
            workspaceName={guestInfo.workspaceUrl ?? undefined}
            passwordRequired={guestInfo.passwordRequired === true}
            initialPassword={urlPassword}
            on:unavailable={(event) => {
              if (guestInfo != null) guestInfo = { ...guestInfo, ...event.detail }
            }}
            bind:hostRequired
          >
            <svelte:fragment slot="meeting-info">
              {#if $loginTheme.name !== 'intabia' || (guestInfo.workspaceUrl != null && guestInfo.workspaceUrl !== '' && guestInfo.passwordRequired !== true) || (resolveError != null && resolveError !== '')}
                <div class="flex flex-col justify-center fs-title mb-2">
                  {#if guestInfo.workspaceUrl != null && guestInfo.workspaceUrl !== '' && guestInfo.passwordRequired !== true}
                    <div class="message flex flex-row-center justify-center">
                      <Label label={love.string.Meeting} />
                      <div class="p-1">{guestInfo.title ?? ''}</div>
                      -
                      <div class="p-1">{guestInfo.workspaceUrl}</div>
                    </div>
                  {/if}
                  {#if resolveError}
                    <div class="message" role="alert"><Label label={love.string.Error} />: {resolveError}</div>
                  {/if}
                </div>
              {/if}
            </svelte:fragment>
          </GuestJoinPopup>
        </div>
      {/if}
    {:else if resolvingShortLink}
      <div class="center">
        <div class="message"><Label label={love.string.ResolvingLink} /></div>
      </div>
    {:else}
      <!-- In case location hasn't been populated yet we show a small loader/placeholder -->
      <div class="center">
        <div class="message"><Label label={love.string.PreparingGuestConnection} /></div>
      </div>
    {/if}
  </svelte:fragment>
</LoginAppBase>

<style lang="scss">
  .guest-form.intabia :global(form.container) {
    padding-top: 1.25rem !important;
  }
  .error {
    font-weight: 500;
    font-size: 1.5rem;
    align-items: center;
  }
  .room-container {
    display: flex;
    justify-content: center;
    padding: 1rem;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;

    .screenContainer {
      position: relative;
      display: flex;
      justify-content: center;
      align-items: center;
      max-height: 100%;
      min-height: 0;
      width: 100%;
      border-radius: 0.75rem;

      .screen {
        object-fit: contain;
        max-width: 100%;
        max-height: 100%;
        height: 100%;
        width: 100%;
        border-radius: 0.75rem;
      }
    }
    &:not(.sharing) {
      gap: 0;

      .videoGrid {
        display: grid;
        grid-auto-rows: 1fr;
        justify-content: center;
        align-items: center;
        gap: 1rem;
        max-height: 100%;
        max-width: 100%;
      }
      .screenContainer {
        display: none;
      }
    }
    &.sharing {
      gap: 1rem;

      .videoGrid {
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        margin: 0.5rem 0;
        padding: 0 0.5rem;
        width: 15rem;
        min-width: 15rem;
        min-height: 0;
        max-width: 15rem;
      }
    }

    &.many {
      padding: 0.5rem;

      &:not(.sharing) .videoGrid,
      &.sharing {
        gap: 0.5rem;
      }
    }

    &.mobile {
      padding: var(--spacing-0_5);

      &:not(.sharing) .videoGrid,
      &.sharing {
        gap: var(--spacing-0_5);
      }
    }
  }
  .hidden {
    display: none;
  }
  /* Main heading (title above tabs/signup/login) */
  .main-heading {
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 28px;
    font-style: Bold;
  }
</style>
