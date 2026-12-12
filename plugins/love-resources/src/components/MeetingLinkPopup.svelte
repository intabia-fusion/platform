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
  import calendar, { type Event } from '@hcengineering/calendar'
  import { copyTextToClipboard, getClient } from '@hcengineering/presentation'
  import love, {
    defaultMeetingAccess,
    meetingMasterQuery,
    type MeetingAccess,
    type MeetingEventLink,
    type MeetingLinkKind,
    type PermanentMeeting
  } from '@hcengineering/love'
  import { getEmbeddedLabel } from '@hcengineering/platform'
  import ui, { Label, type DropdownIntlItem } from '@hcengineering/ui'
  import { Button, Dropdown, IconButton, TextInput } from '@hcengineering/ui/kit'
  import { createEventDispatcher, onMount, tick } from 'svelte'
  import plugin from '../plugin'
  import {
    getEventMeetingLink,
    notifyCopied,
    revokeMeetingLink,
    revokePermanentMeetingLink,
    withPassword
  } from '../utils'
  import { getLoveClient } from '../loveClient'
  import { findMeetingLink } from '../meetingLink'

  // Exactly one of the two: a calendar series keeps its policy in a mixin, a permanent meeting
  // on the document itself.
  export let event: Event | undefined = undefined
  export let meeting: PermanentMeeting | undefined = undefined

  const client = getClient()
  const loveClient = getLoveClient()
  const dispatch = createEventDispatcher()

  const DAY = 24 * 60 * 60 * 1000

  const startItems: DropdownIntlItem[] = [
    { id: 'members', label: plugin.string.StartMembersOnly },
    { id: 'link', label: plugin.string.StartAnyoneWithLink }
  ]
  const pastItems: DropdownIntlItem[] = [
    { id: 'last', label: plugin.string.PastLast },
    { id: 'none', label: plugin.string.PastNone }
  ]
  // Days rather than a free-form duration: the value only decides how long a dead series stays
  // reachable, and an exact figure there means nothing to anyone.
  const ttlItems: DropdownIntlItem[] = [
    { id: `${DAY}`, label: plugin.string.Day },
    { id: `${7 * DAY}`, label: plugin.string.Week },
    { id: `${30 * DAY}`, label: plugin.string.Month },
    { id: 'forever', label: plugin.string.Forever }
  ]

  let master: Event | undefined
  // The mixin of the series, resolved once. The popup opens from the meeting card and from the
  // event card, the second carrying no hint of whether the series is a permanent meeting's.
  let link: MeetingEventLink | undefined
  let access: MeetingAccess = defaultMeetingAccess

  // A permanent meeting has no series to outlive, so `past` and `afterTtl` decide nothing there.
  $: isPermanent = meeting !== undefined
  // A series a permanent meeting built inherits that meeting's link: it never expires and
  // has no "after the series" behaviour, so neither setting is offered on its event card.
  $: isPermanentSeries = link?.permanentMeeting !== undefined
  $: offersSeriesSettings = !isPermanent && !isPermanentSeries
  // A series built by a permanent meeting is not a target of its own: the link, the password
  // and the revoke belong to the meeting, or a password set here never reaches its link.
  $: permanentMeetingId = meeting?._id ?? link?.permanentMeeting
  $: linkKind = (permanentMeetingId !== undefined ? 'meeting' : 'event') as MeetingLinkKind
  $: pointer = permanentMeetingId ?? master?.eventId

  // Kept only in this popup's memory after a successful save, to power "copy link + password" -
  // the server never returns the plaintext, so a freshly reopened popup has nothing to copy.
  let plainPassword: string | undefined
  // A password saved in an earlier session is a hash on the server: the popup has no plaintext
  // for the link, so the copy asks for it once instead of hiding the action.
  let askingPasswordToCopy = false
  // The hash is write-only: the server stores it and never sends it back, so "is there a password"
  // is kept as a flag instead of a fake hash in `access`.
  let passwordSet = false
  let passwordInput = ''
  let passwordField: TextInput | undefined

  // Loaded once per opened popup, not derived: a reactive `$:` block would depend on `access`
  // too and write it back, re-running `findOne` forever and locking the tab up.
  onMount(() => {
    if (meeting !== undefined) {
      access = { ...defaultMeetingAccess, ...meeting.meetingAccess }
      passwordSet = access.guestPassword != null
      return
    }
    const seriesEvent = event
    if (seriesEvent === undefined) return
    void client.findOne(calendar.class.Event, meetingMasterQuery(seriesEvent)).then(async (res) => {
      master = res
      if (res === undefined) return
      // Read through the mixin document: a master fetched by the event class arrives without
      // mixin fields, so its policy and `permanentMeeting` read as undefined.
      link = await findMeetingLink(client, res)
      const owned = await permanentMeetingOf(link)
      access = { ...defaultMeetingAccess, ...(owned?.meetingAccess ?? link?.meetingAccess) }
      passwordSet = access.guestPassword != null
    })
  })

  // The meeting behind a series, when there is one: its policy wins over the series' copy.
  async function permanentMeetingOf (seriesLink: MeetingEventLink | undefined): Promise<PermanentMeeting | undefined> {
    const id = seriesLink?.permanentMeeting
    if (id === undefined) return undefined
    return await client.findOne(love.class.PermanentMeeting, { _id: id })
  }

  // Only the change travels: the service merges it into the stored policy, so a password set in
  // another window survives. The snapshot stays the display, updated once the write landed.
  async function save (update: Partial<MeetingAccess>): Promise<void> {
    if (pointer === undefined) return
    await loveClient.setMeetingAccess(pointer, update, linkKind)
    access = { ...access, ...update }
  }

  // One write at a time: the password and the revoke are server calls, and a second click while the
  // first one is in flight would send the same request twice.
  let busy = false

  async function savePassword (): Promise<void> {
    if (busy) return
    if (pointer === undefined || passwordInput.trim() === '') return
    busy = true
    try {
      await loveClient.setGuestPassword(pointer, passwordInput, linkKind)
      plainPassword = passwordInput
      passwordSet = true
      passwordInput = ''
      askingPasswordToCopy = false
    } finally {
      busy = false
    }
  }

  async function removePassword (): Promise<void> {
    if (busy) return
    if (pointer === undefined) return
    busy = true
    try {
      await loveClient.setGuestPassword(pointer, null, linkKind)
      plainPassword = undefined
      passwordSet = false
      passwordInput = ''
      askingPasswordToCopy = false
    } finally {
      busy = false
    }
  }

  async function copyLink (): Promise<void> {
    if (pointer === undefined) return
    // The promise goes in as is: Safari drops the clipboard write once the user gesture is
    // awaited away.
    await copyTextToClipboard(getEventMeetingLink(pointer, linkKind))
    await notifyCopied(plugin.string.LinkCopied)
  }

  async function copyLinkWithPassword (password?: string): Promise<void> {
    if (pointer === undefined) return
    const plain = password ?? plainPassword
    if (plain === undefined || plain === '') {
      // Nothing to put into the link yet: ask for the password with the same field the form uses.
      askingPasswordToCopy = true
      passwordInput = ''
      await tick()
      passwordField?.focus()
      return
    }
    const copyPrompt = askingPasswordToCopy
    const link = await getEventMeetingLink(pointer, linkKind)
    if (link === '') return
    await copyTextToClipboard(withPassword(link, plain))
    if (copyPrompt && askingPasswordToCopy && passwordInput === password) {
      askingPasswordToCopy = false
      passwordInput = ''
    }
    await notifyCopied(plugin.string.LinkCopied)
  }

  async function revoke (): Promise<void> {
    if (busy) return
    busy = true
    try {
      if (meeting !== undefined) {
        await revokePermanentMeetingLink(meeting)
      } else if (permanentMeetingId !== undefined) {
        // Opened from the series: revoking the series link would leave the meeting's own link alive.
        const owned = await permanentMeetingOf(link)
        if (owned !== undefined) await revokePermanentMeetingLink(owned)
      } else if (event !== undefined) {
        await revokeMeetingLink(event)
      }
    } finally {
      busy = false
    }
    dispatch('close')
  }
</script>

<div class="antiPopup link-popup p-4 flex-col flex-gap-3">
  <div class="text-sm content-color"><Label label={plugin.string.MeetingLinkSettings} /></div>

  <div class="fields">
    <div class="field">
      <span id="meeting-link-start"><Label label={plugin.string.WhoCanStart} /></span>
      <Dropdown
        items={startItems}
        selected={access.start}
        size="small"
        fullWidth
        aria-labelledby="meeting-link-start"
        on:selected={(e) => {
          void save({ start: e.detail })
        }}
      />
    </div>
    {#if offersSeriesSettings}
      <div class="field">
        <span id="meeting-link-past"><Label label={plugin.string.AfterTheSeries} /></span>
        <Dropdown
          items={pastItems}
          selected={access.past}
          size="small"
          fullWidth
          aria-labelledby="meeting-link-past"
          on:selected={(e) => {
            void save({ past: e.detail })
          }}
        />
      </div>
      <div class="field">
        <span id="meeting-link-lifetime"><Label label={plugin.string.LinkLifetime} /></span>
        <Dropdown
          items={ttlItems}
          selected={access.afterTtl === null ? 'forever' : `${access.afterTtl}`}
          size="small"
          fullWidth
          aria-labelledby="meeting-link-lifetime"
          on:selected={(e) => {
            void save({ afterTtl: e.detail === 'forever' ? null : Number(e.detail) })
          }}
        />
      </div>
    {/if}
  </div>

  <div class="password-row">
    <TextInput
      bind:this={passwordField}
      bind:value={passwordInput}
      label={askingPasswordToCopy ? plugin.string.CopyLinkWithPassword : plugin.string.GuestPassword}
      placeholder={askingPasswordToCopy || !passwordSet ? plugin.string.EnterPassword : getEmbeddedLabel('********')}
      type="password"
      size="small"
      fullWidth
      disabled={busy}
      on:keydown={(event) => {
        if (event.key !== 'Enter' || passwordInput.trim() === '' || busy) return
        event.preventDefault()
        if (askingPasswordToCopy) void copyLinkWithPassword(passwordInput)
        else void savePassword()
      }}
    >
      <svelte:fragment slot="after">
        {#if askingPasswordToCopy}
          <IconButton
            icon={ui.icon.CopyPlus}
            size="extra-small"
            kind="ghost"
            tooltip={{ label: plugin.string.CopyLinkWithPassword }}
            disabled={passwordInput.trim() === '' || busy}
            on:click={() => {
              void copyLinkWithPassword(passwordInput)
            }}
          />
        {:else if passwordInput !== ''}
          <Button
            size="extra-small"
            label={plugin.string.SetPassword}
            disabled={busy || passwordInput.trim() === ''}
            loading={busy}
            on:click={savePassword}
          />
        {:else if passwordSet}
          <IconButton
            icon={ui.icon.Cross}
            size="extra-small"
            kind="negative-ghost"
            tooltip={{ label: plugin.string.RemovePassword }}
            disabled={busy}
            loading={busy}
            on:click={removePassword}
          />
          <IconButton
            icon={ui.icon.CopyPlus}
            size="extra-small"
            kind="ghost"
            tooltip={{ label: plugin.string.CopyLinkWithPassword }}
            disabled={busy || passwordInput !== ''}
            on:click={() => {
              void copyLinkWithPassword()
            }}
          />
        {/if}
      </svelte:fragment>
    </TextInput>
    {#if askingPasswordToCopy}
      <div class="password-actions">
        <Button
          size="small"
          kind="ghost"
          label={ui.string.Cancel}
          on:click={() => {
            askingPasswordToCopy = false
            passwordInput = ''
          }}
        />
      </div>
    {/if}
  </div>

  <div class="footer flex-gap-2">
    <IconButton size="small" icon={ui.icon.Copy} tooltip={{ label: plugin.string.CopyGuestLink }} on:click={copyLink} />

    <Button
      kind="negative-ghost"
      size="small"
      label={plugin.string.RevokeLink}
      tooltip={{ label: plugin.string.RevokeLinkTooltip }}
      disabled={busy}
      loading={busy}
      on:click={revoke}
    />
  </div>
</div>

<style lang="scss">
  .link-popup {
    width: 20rem;
    max-width: calc(100vw - 2rem);
  }

  .fields,
  .field,
  .password-row {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: var(--spacing-1);
  }

  .fields {
    gap: var(--spacing-3);
  }

  .field {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--theme-content-color);
  }

  .password-actions,
  .footer {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .footer {
    justify-content: space-between;
    border-top: 1px solid var(--theme-divider-color);
    padding-top: var(--spacing-2);
  }
</style>
