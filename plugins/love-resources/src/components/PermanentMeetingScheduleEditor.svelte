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
  import { getCurrentAccount } from '@hcengineering/core'
  import type { PermanentMeeting } from '@hcengineering/love'
  import { Button, showPopup, type ButtonKind, type ButtonSize } from '@hcengineering/ui'
  import { isPermanentMeetingCreator } from '../permissions'
  import PermanentMeetingForm from './PermanentMeetingForm.svelte'
  import love from '../plugin'

  export let object: PermanentMeeting | undefined = undefined
  export let readonly = false
  export let disabled = false
  export let kind: ButtonKind = 'no-border'
  export let size: ButtonSize = 'small'
  export let justify: 'left' | 'center' = 'left'
  export let width: string | undefined = undefined

  $: canEdit = object !== undefined && !readonly && !disabled && isPermanentMeetingCreator(object, getCurrentAccount())
</script>

<Button
  label={love.string.MeetingScheduleSection}
  {kind}
  {size}
  {justify}
  {width}
  disabled={!canEdit}
  on:click={() => {
    if (canEdit && object !== undefined) showPopup(PermanentMeetingForm, { object, scheduleOnly: true }, 'content')
  }}
/>
