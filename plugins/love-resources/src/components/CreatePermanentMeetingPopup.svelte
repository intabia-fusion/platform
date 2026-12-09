<!--
// Copyright © 2026 Intabia Fusion.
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
  import type { Ref, Space } from '@hcengineering/core'
  import type { PermanentMeeting } from '@hcengineering/love'
  import { showPopup } from '@hcengineering/ui'
  import { createEventDispatcher } from 'svelte'
  import PermanentMeetingForm from './PermanentMeetingForm.svelte'
  import MeetingLinkReadyPopup from './MeetingLinkReadyPopup.svelte'
  import { getEventMeetingLink } from '../utils'

  // The popup hosts the same form used to edit a meeting.
  const dispatch = createEventDispatcher()

  export let space: Ref<Space> | undefined = undefined
  // Sent by the calendar grid: the moment clicked and whether that row was an hour or a whole day.
  export let date: Date | number | undefined = undefined
  export let withTime: boolean | undefined = undefined

  async function created (event: CustomEvent<{ meeting: Ref<PermanentMeeting>, password?: string }>): Promise<void> {
    // Both kinds of meeting are addressed by their own id: the link is issued for the meeting.
    const link = await getEventMeetingLink(event.detail.meeting, 'meeting')
    if (link !== '') {
      // The password the meeting was just created with travels along, so the screen can offer the link
      // with it inside: the server keeps a hash and never gives the plaintext back.
      showPopup(MeetingLinkReadyPopup, { link, password: event.detail.password }, 'center')
    }
    dispatch('close')
  }
</script>

<PermanentMeetingForm {space} {date} {withTime} on:close={() => dispatch('close')} on:created={created} />
