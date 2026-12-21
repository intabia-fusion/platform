<!--
// Copyright © 2026 Intabia Fusion.
// Licensed under the Eclipse Public License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may
// obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License, this file is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
//
// See the License for the specific language governing permissions and
// limitations under the License.
-->
<script lang="ts">
  // Asks the guest for a name, exchanges a guest invite token for a LiveKit token
  // (/guestJoin), then connects and shows a minimal video UI with mute/camera toggles.

  import { createEventDispatcher, onMount, onDestroy, tick } from 'svelte'
  import { get } from 'svelte/store'
  import type { IntlString } from '@hcengineering/platform'
  import { getEmbeddedLabel, getMetadata, translateCB } from '@hcengineering/platform'
  import love from '../../plugin'
  import { getLiveKitEndpoint, liveKitClient, lk } from '../../utils'
  import { lkSessionConnected } from '../../liveKitClient'
  import ui, { closePanel, themeStore } from '@hcengineering/ui'
  import type { RemoteTrack, RemoteTrackPublication } from 'livekit-client'
  import { RoomEvent } from 'livekit-client'
  import { AuthLikeForm, FormButton, Label, StylishEdit, loginTheme } from '@hcengineering/login-resources'
  import { generateId } from '@hcengineering/core'
  import { guestJoinWindow, type GuestJoinWindow } from '../../meetingClosed'
  import GuestMeetingAvailability from './GuestMeetingAvailability.svelte'

  export let meetingId: string | undefined
  export let guestToken: string | undefined
  // The short id the pointer was issued as, when the link came through the path: the love service
  // rejects a pointer without it. A legacy `?guestToken=` link has none.
  export let shortId: string | undefined = undefined
  export let workspaceId: string | undefined
  export let workspaceName: string | undefined
  // Set only when /guestInfo answered `passwordRequired: true` - the field stays hidden otherwise.
  export let passwordRequired: boolean = false
  // Prefilled when the guest opened a link copied together with its password.
  export let initialPassword: string | undefined = undefined
  export let hostRequired: boolean = true

  const identityKey = 'platform.love_uniq_person_identity'
  const dispatch = createEventDispatcher<{ unavailable: GuestJoinWindow }>()
  let protectedWindow: GuestJoinWindow | undefined

  let firstName: string = ''
  let lastName: string = ''
  let password: string = initialPassword ?? ''
  let error: string | null = null
  let errorLabel: IntlString | null = null
  let joinErrorElement: HTMLDivElement | undefined
  let videoContainer: HTMLDivElement | null = null

  // Local media state
  let micEnabled = true
  let camEnabled = true

  // Start-with options (controls whether we join with video/audio enabled)
  let startWithVideo: boolean = true
  let startWithAudio: boolean = true
  let acceptRecording: boolean = true

  // Local preview state (preview shown before join)
  let localStream: MediaStream | null = null
  let localVideoEl: HTMLVideoElement | null = null
  let previewError: IntlString | null = null
  let previewStarting: boolean = false
  let previewRequest = 0
  let guestJoinLabel = ''
  let startOptionsLabel = ''
  $: translateCB(love.string.GuestJoin, {}, $themeStore.language, (value) => {
    guestJoinLabel = value
  })
  $: translateCB(love.string.StartOptions, {}, $themeStore.language, (value) => {
    startOptionsLabel = value
  })

  // Guards double-click and pre-permission race with LiveKit signal: the
  // LiveKit signal websocket has a 20s timeout, and a hanging browser
  // permission dialog otherwise produces "could not establish signal
  // connection: Abort handler called".
  let joining: boolean = false

  // Pre-warm browser media permissions so LiveKit does not race the user's
  // permission decision against its signal websocket timeout. We immediately
  // stop the acquired tracks; LiveKit will request its own tracks after
  // connect. Denied permissions are fine — guest joins as a listener.
  async function ensureMediaPermissions (withAudio: boolean, withVideo: boolean): Promise<void> {
    if (!withAudio && !withVideo) return
    if (navigator?.mediaDevices?.getUserMedia == null) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: withAudio,
        video: withVideo
      })
      for (const t of stream.getTracks()) {
        try {
          t.stop()
        } catch (e) {
          /* noop */
        }
      }
    } catch (err: any) {
      // Permission denied / no device — proceed without media. LiveKit will
      // still establish the session and the guest joins as a listener.
      console.warn('[GuestJoinPopup] media permission unavailable, continuing without it', err)
    }
  }

  async function startLocalPreview (): Promise<void> {
    if (previewStarting || localStream != null || joining) return
    const request = ++previewRequest
    previewStarting = true
    previewError = null
    try {
      const stream = await navigator.mediaDevices?.getUserMedia({ video: true, audio: false })
      if (request !== previewRequest || protectedWindow !== undefined || localVideoEl == null) {
        stream?.getTracks().forEach((track) => {
          track.stop()
        })
        return
      }
      localStream = stream
      localVideoEl.srcObject = stream
      localVideoEl.muted = true
      try {
        await localVideoEl.play()
      } catch (e) {
        // Ignore autoplay/play errors
      }
    } catch (err: any) {
      console.error('Failed to start local preview', err)
      // Use localized message for camera permission if available
      if (request === previewRequest) {
        previewError = love.string.CamPermission ?? getEmbeddedLabel(err?.message ?? String(err))
      }
    } finally {
      if (request === previewRequest) previewStarting = false
    }
  }

  function stopLocalPreview (): void {
    previewRequest++
    if (localStream != null) {
      for (const t of localStream.getTracks()) {
        try {
          t.stop()
        } catch (e) {
          /* noop */
        }
      }
      localStream = null
    }
    if (localVideoEl != null) {
      localVideoEl.srcObject = null
    }
    previewError = null
    previewStarting = false
  }

  function setStartWithVideo (value: boolean): void {
    startWithVideo = value
    if (get(lkSessionConnected)) {
      void liveKitClient.setCameraEnabled(startWithVideo)
      if (!startWithVideo) stopLocalPreview()
    }
  }

  function setStartWithAudio (value: boolean): void {
    startWithAudio = value
    if (get(lkSessionConnected)) {
      void liveKitClient.setMicrophoneEnabled(startWithAudio)
    }
  }

  // Attach element for incoming tracks
  function handleTrackSubscribed (track: RemoteTrack, publication: RemoteTrackPublication): void {
    try {
      const el = track.attach()
      if (el == null) return
      // avoid duplicates
      if (videoContainer?.querySelector(`#${publication.trackSid}`) == null) {
        el.id = publication.trackSid
        el.classList.add('guest-track')
        videoContainer?.appendChild(el)
      }
    } catch (err) {
      console.error('Failed to attach track', err)
    }
  }

  function handleTrackUnsubscribed (_track: RemoteTrack, publication: RemoteTrackPublication): void {
    try {
      const el = document.getElementById(publication.trackSid)
      if (el?.parentElement === videoContainer) {
        videoContainer?.removeChild(el)
      }
    } catch (err) {
      console.error('Failed to remove track element', err)
    }
  }

  function attachExistingTracks (): void {
    try {
      // Attach already subscribed remote tracks
      for (const participant of lk.remoteParticipants.values()) {
        for (const pub of participant.trackPublications.values()) {
          if (pub.track != null && pub.isSubscribed) {
            // pub.track may be a local or remote track at compile time; treat as 'any'
            handleTrackSubscribed(pub.track as any, pub)
          }
        }
      }
      // Attach local camera preview if available (from LiveKit)
      for (const pub of lk.localParticipant.trackPublications.values()) {
        if (pub.track?.kind === 'video') {
          const attachable = pub.track as any
          const el = attachable.attach()
          if (el != null && videoContainer?.querySelector(`#${pub.trackSid}`) == null) {
            el.id = pub.trackSid
            el.classList.add('guest-track', 'local-preview')
            videoContainer?.appendChild(el)
          }
        }
      }
    } catch (err) {
      console.error('attachExistingTracks failed', err)
    }
  }

  async function join (firstName: string, lastName: string): Promise<void> {
    // The token alone is enough: the love service resolves the link itself. A protected
    // link never reveals a meetingId before the check, so requiring one blocked every guest.
    if (guestToken == null) {
      error = 'Missing invite information'
      return
    }
    if (firstName.trim() === '' || lastName.trim() === '') {
      error = 'Please enter your first and last name'
      return
    }
    if (joining) return
    error = null
    errorLabel = null
    joining = true
    if (localStream != null || previewStarting) stopLocalPreview()

    try {
      // Resolve mic/cam permissions BEFORE LiveKit connect — the browser
      // permission dialog can hang for many seconds while LiveKit's signal
      // websocket has a 20s timeout. We must not race the two.
      await ensureMediaPermissions(startWithAudio, startWithVideo)

      const endpoint = getMetadata(love.metadata.ServiceEndpoint)
      if (endpoint == null || endpoint === '') {
        throw new Error('Love service endpoint not found')
      }

      let personToken = localStorage.getItem(identityKey)
      if (personToken == null) {
        personToken = generateId()
        localStorage.setItem(identityKey, personToken)
      }

      const resp = await fetch(`${endpoint}/guestJoin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: guestToken,
          shortId,
          firstName,
          lastName,
          personToken,
          password: passwordRequired ? password : undefined
        })
      })

      if (!resp.ok) {
        const body = await resp.json().catch(() => null)
        if (resp.status === 401) {
          errorLabel = body?.error === 'Wrong password' ? love.string.WrongPassword : love.string.InvalidOrExpiredLink
          return
        }
        if (resp.status === 429) {
          errorLabel = love.string.TooManyAttempts
          return
        }
        const unavailable = resp.status === 403 ? guestJoinWindow(body) : undefined
        if (unavailable !== undefined) {
          if (passwordRequired) {
            // Only a deliberate join checks the password; polling guestInfo would return the same password gate.
            protectedWindow = unavailable
            stopLocalPreview()
          } else {
            dispatch('unavailable', unavailable)
          }
          return
        }
        errorLabel = resp.status === 403 || resp.status === 404 ? love.string.InvalidOrExpiredLink : love.string.Error
        return
      }

      const data = await resp.json()
      hostRequired = data.hostRequired !== false
      const roomToken = data.token as string
      const personRef = data.person as string | undefined

      // Persist guest identity locally (associate by workspaceId or meetingId)
      try {
        const keyId = workspaceId ?? meetingId
        if (keyId != null) {
          const obj = { personRef: personRef ?? null, firstName: firstName.trim(), lastName: lastName.trim() }
          localStorage.setItem('guest:meeting:' + keyId, JSON.stringify(obj))
        }
      } catch (err: any) {
        console.error('Failed to save guest info to localStorage', err)
      }

      // Connect to LiveKit with video allowed based on user's choice
      await liveKitClient.connect(getLiveKitEndpoint(), roomToken, startWithVideo)

      // Attach handlers and existing tracks
      lk.on(RoomEvent.TrackSubscribed, handleTrackSubscribed)
      lk.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed)
      // Attach already present tracks (if participants are already there)
      attachExistingTracks()

      // Stop pre-join preview (LiveKit will publish and attach local track)
      stopLocalPreview()

      // Apply microphone/camera choices
      await liveKitClient.setMicrophoneEnabled(startWithAudio)
      await liveKitClient.setCameraEnabled(startWithVideo)

      // Set local indicators
      micEnabled = startWithAudio
      camEnabled = startWithVideo

      // Close panel (hide pre-join panel after successful join)
      closePanel()
    } catch (err: any) {
      console.error('Guest join failed', err)
      error = err?.message ?? String(err)
    } finally {
      joining = false
      if (error != null || errorLabel != null) {
        await tick()
        joinErrorElement?.scrollIntoView({ block: 'nearest' })
      }
    }
  }

  let togglingMute: boolean = false
  let togglingCam: boolean = false
  let leaving: boolean = false

  async function toggleMute (): Promise<void> {
    if (togglingMute) return
    togglingMute = true
    try {
      await liveKitClient.setMicrophoneEnabled(!micEnabled)
      micEnabled = !micEnabled
    } catch (err) {
      console.error('Failed to toggle microphone', err)
    } finally {
      togglingMute = false
    }
  }

  async function toggleCam (): Promise<void> {
    if (togglingCam) return
    togglingCam = true
    try {
      await liveKitClient.setCameraEnabled(!camEnabled)
      camEnabled = !camEnabled
    } catch (err) {
      console.error('Failed to toggle camera', err)
    } finally {
      togglingCam = false
    }
  }

  async function leave (): Promise<void> {
    if (leaving) return
    leaving = true
    try {
      await liveKitClient.disconnect()
    } catch (err) {
      console.error('Failed to disconnect', err)
    } finally {
      leaving = false
      // Close popup/panel
      closePanel()
    }
  }

  onMount(() => {
    // If someone opened this popup already connected, attach tracks
    if ($lkSessionConnected) {
      lk.on(RoomEvent.TrackSubscribed, handleTrackSubscribed)
      lk.on(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed)
      attachExistingTracks()
    }

    // Prefill name from localStorage (per-workspace or per-meeting)
    try {
      const keyId = workspaceId ?? meetingId
      if (keyId != null) {
        const saved = localStorage.getItem('guest:meeting:' + keyId)
        if (saved != null && saved !== '') {
          const parsed = JSON.parse(saved)
          firstName = parsed.firstName ?? firstName
          lastName = parsed.lastName ?? lastName
        }
      }
    } catch (err) {
      console.error('Failed to load guest info from storage', err)
    }
  })

  onDestroy(() => {
    try {
      lk.off(RoomEvent.TrackSubscribed, handleTrackSubscribed)
      lk.off(RoomEvent.TrackUnsubscribed, handleTrackUnsubscribed)
    } catch (e) {
      // noop
    } finally {
      // Ensure pre-join preview is stopped and tracks cleaned up
      stopLocalPreview()
    }
  })
</script>

{#if $loginTheme.name !== 'intabia'}<slot name="meeting-info" />{/if}
{#if protectedWindow !== undefined}
  <GuestMeetingAvailability {...protectedWindow}>
    {#if protectedWindow.mode === 'before'}
      <FormButton
        label={ui.string.Retry}
        loading={joining}
        on:click={() => {
          protectedWindow = undefined
        }}
      />
    {/if}
  </GuestMeetingAvailability>
{:else if !$lkSessionConnected}
  <AuthLikeForm
    caption={$loginTheme.name === 'intabia' ? love.string.GuestJoinTitle : undefined}
    splitLayout
    combinedConsent
    handleProceed={async (f, l) => {
      firstName = f ?? ''
      lastName = l ?? ''
      await join(firstName, lastName)
    }}
    {firstName}
    {lastName}
    proceedDisabled={!acceptRecording || (passwordRequired && password === '')}
    proceedButton={love.string.JoinMeeting}
  >
    <svelte:fragment slot="after-caption">
      {#if $loginTheme.name === 'intabia'}<slot name="meeting-info" />{/if}
    </svelte:fragment>
    <svelte:fragment slot="before-consents">
      <label class="check-item recording" data-id="guest-recording">
        <input type="checkbox" bind:checked={acceptRecording} />
        <Label label={love.string.AcceptRecording} wrap />
      </label>
    </svelte:fragment>
    <svelte:fragment slot="after-consents">
      {#if passwordRequired}
        <!-- The login input, not the app one: `EditBox` takes its colors from the app theme, and on
             a dark screen its white text sits on the white login panel of the guest page. -->
        <div class="password-row" data-id="guest-password-row">
          <StylishEdit password label={love.string.GuestPassword} bind:value={password} />
        </div>
      {/if}
    </svelte:fragment>
    <svelte:fragment slot="side">
      <div class="media" data-id="guest-join-form" role="group" aria-label={guestJoinLabel}>
        <div class="preview" class:active={localStream != null} data-id="guest-preview">
          <video bind:this={localVideoEl} autoplay muted playsinline class="preview-video" />
          <div class="preview-controls">
            {#if localStream == null}
              <div class="preview-avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20a8 8 0 0 1 16 0z" />
                </svg>
              </div>
              <strong><Label label={love.string.CameraPreview} /></strong>
            {/if}
            {#if previewError != null}
              <div class="error" data-id="guest-preview-error" role="alert"><Label label={previewError} wrap /></div>
            {/if}
            <button
              type="button"
              class="preview-toggle"
              data-id="guest-preview-toggle"
              disabled={joining}
              on:click={() => {
                if (localStream != null || previewStarting) stopLocalPreview()
                else void startLocalPreview()
              }}
              ><Label
                label={localStream != null || previewStarting
                  ? love.string.DisableCameraPreview
                  : love.string.EnableCameraPreview}
              /></button
            >
          </div>
        </div>
        <div class="checks" role="group" aria-label={startOptionsLabel}>
          <label class="check-item" data-id="guest-start-video">
            <input
              type="checkbox"
              checked={startWithVideo}
              on:change={(event) => {
                setStartWithVideo(event.currentTarget.checked)
              }}
            />
            <Label label={love.string.StartWithVideo} />
          </label>
          <label class="check-item" data-id="guest-start-audio">
            <input
              type="checkbox"
              checked={startWithAudio}
              on:change={(event) => {
                setStartWithAudio(event.currentTarget.checked)
              }}
            />
            <Label label={love.string.StartWithAudio} />
          </label>
        </div>
      </div>
    </svelte:fragment>
    <svelte:fragment slot="after-form">
      {#if error != null || errorLabel != null}
        <div class="error join-error" data-id="guest-join-error" role="alert" bind:this={joinErrorElement}>
          {#if errorLabel != null}<Label label={errorLabel} wrap />{:else}{error}{/if}
        </div>
      {/if}
    </svelte:fragment>
  </AuthLikeForm>
{/if}
{#if $lkSessionConnected}
  <div class="guest-join" data-id="guest-join">
    <div data-id="guest-connected">
      <div class="controls">
        <button on:click={toggleMute} disabled={togglingMute}
          >{micEnabled ? love.string.Mute : love.string.UnMute}</button
        >
        <button on:click={toggleCam} disabled={togglingCam}
          >{camEnabled ? love.string.StopVideo : love.string.StartVideo}</button
        >
        <button class="secondary" data-id="guest-leave" on:click={leave} disabled={leaving}
          >{love.string.LeaveRoom}</button
        >
      </div>
      <div class="video-grid" bind:this={videoContainer} aria-live="polite" />
    </div>
  </div>
{/if}

<style>
  .media {
    height: 100%;
    display: grid;
    grid-template-rows: minmax(0, 1fr) 3.5rem;
    gap: 1rem;
    min-height: 0;
  }

  .media .preview {
    position: relative;
    width: 100%;
    height: auto;
    max-width: none;
    min-height: 0;
  }

  .media .preview-video {
    position: absolute;
    inset: 0;
  }

  .preview-controls {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 1rem;
    pointer-events: none;
  }

  .preview-toggle {
    pointer-events: auto;
    background: #33313a;
    border: 1px solid #ffffff80;
    color: white;
  }

  .preview-avatar {
    display: grid;
    place-items: center;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 50%;
    background: #655674;
    color: white;
  }
  .preview-controls strong :global(.login-label) {
    color: white;
  }
  .preview.active .preview-controls {
    justify-content: flex-end;
  }

  .preview-toggle :global(.login-label) {
    color: white;
  }
  .preview-controls .error {
    color: white;
    text-align: center;
  }
  .preview-controls .error :global(.login-label) {
    color: white;
  }

  .media .checks {
    width: 100%;
    justify-content: center;
    flex-wrap: wrap;
  }
  .check-item input {
    width: 18px;
    height: 18px;
    accent-color: var(--login-primary-button-default, #cf13a2);
    flex-shrink: 0;
  }
  .check-item.recording {
    align-items: flex-start;
  }
  .recording input {
    margin-top: 2px;
  }

  @media (max-width: 700px) {
    .media {
      height: auto;
      grid-template-rows: auto auto;
    }
    .media .preview {
      aspect-ratio: 16 / 9;
    }
  }

  .guest-join {
    padding: 12px;
    min-width: 320px;
    /*max-width: 720px;*/
  }

  .preview {
    width: 100%;
    max-width: 360px;
    height: 200px;
    background: black;
    border-radius: 6px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .preview-video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    background: black;
  }

  .checks {
    display: flex;
    gap: 16px;
    justify-content: space-between;
    align-items: center;
    width: 300px;
  }
  .check-item {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    cursor: pointer;
    user-select: none;
    gap: 0.5rem;
    font-size: 0.95rem;
    color: var(--login-content-color, var(--theme-content-color));
  }

  /* Using UI CheckBox component's built-in styling; custom .check-box rules removed */

  .password-row {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    max-width: 520px;
  }
  .password-row :global(.editbox) {
    width: 100%;
    box-sizing: border-box;
  }

  button {
    padding: 8px 12px;
    border-radius: 6px;
    border: none;
    background: var(--primary, #2d8cf0);
    color: white;
    cursor: pointer;
  }

  button.secondary {
    background: #f0f0f0;
    color: #333;
  }

  .error {
    color: var(--color-danger, #c0392b);
    font-size: 0.9rem;
    margin-top: 6px;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .join-error {
    text-align: center;
    font-weight: 600;
    color: var(--system-error-color, #b42318);
  }
  .join-error :global(.login-label) {
    color: var(--system-error-color, #b42318);
  }

  .controls {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 8px;
  }

  .video-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 8px;
    width: 100%;
    margin-top: 8px;
  }

  .video-grid video {
    width: 100%;
    height: auto;
    background: black;
    border-radius: 4px;
    display: block;
  }

  .local-preview {
    outline: 2px solid rgba(0, 0, 0, 0.2);
  }
</style>
