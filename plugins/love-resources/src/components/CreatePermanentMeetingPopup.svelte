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
  import PermanentMeetingForm from './PermanentMeetingForm.svelte'

  // The popup hosts the same form used to edit a meeting.
  export let space: Ref<Space> | undefined = undefined
  // Sent by the calendar grid: the moment clicked and whether that row was an hour or a whole day.
  export let date: Date | number | undefined = undefined
  export let withTime: boolean | undefined = undefined
</script>

<PermanentMeetingForm {space} {date} {withTime} on:close />
