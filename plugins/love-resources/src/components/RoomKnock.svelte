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
  import { getCurrentEmployee } from '@hcengineering/contact'
  import { AccountRole, getCurrentAccount } from '@hcengineering/core'
  import { isServiceRoom, MeetingStatus, type Room } from '@hcengineering/love'
  import { Button } from '@hcengineering/ui/kit'
  import { cancelInvites, outgoingInvitesStore, sendKnockRequest } from '../invites'
  import love from '../plugin'
  import { aiBotPerson, infos, meetings } from '../stores'

  export let object: Room
  export let compact = false
  export let locked = false

  const me = getCurrentEmployee()
  // Agents (bot, egress recorder) outlive the meeting that finished: counting them as occupants left
  // the room locked with nobody to knock at - neither Connect nor Knock rendered.
  $: humanInfos = $infos.filter((p) => p.room === object._id && p.kind !== 'agent' && p.person !== $aiBotPerson)
  // Room is locked if participants are present but meeting is not in our accessible meetings store
  $: locked =
    !isServiceRoom(object) &&
    humanInfos.length > 0 &&
    !humanInfos.some((p) => p.person === me) &&
    !$meetings.some((m) => m.roomId === object._id && m.status !== MeetingStatus.Finished) &&
    getCurrentAccount().role !== AccountRole.Owner

  // Track whether we already sent a knock-request for this room. Knock requests belong to the room;
  // the server fans them out to owners.
  $: pendingKnock = $outgoingInvitesStore.find((it) => it.from === me && it.room === object._id)

  let busy = false

  async function knock (): Promise<void> {
    if (busy || isServiceRoom(object)) return
    busy = true
    try {
      await sendKnockRequest(object._id)
    } finally {
      busy = false
    }
  }

  async function cancelKnock (): Promise<void> {
    if (busy || pendingKnock === undefined) return
    busy = true
    try {
      await cancelInvites(undefined, [pendingKnock])
    } finally {
      busy = false
    }
  }
</script>

{#if locked && pendingKnock === undefined && humanInfos[0]?.person !== undefined}
  <div data-id="meeting-knock">
    <Button
      label={love.string.KnockAction}
      size={compact ? 'small' : 'large'}
      kind="primary"
      loading={busy}
      on:click={knock}
    />
  </div>
{:else if locked && pendingKnock !== undefined}
  <div data-id="meeting-knock-pending">
    <Button
      label={love.string.CancelKnock}
      size={compact ? 'small' : 'large'}
      kind="secondary"
      loading={busy}
      on:click={cancelKnock}
    />
  </div>
{/if}
