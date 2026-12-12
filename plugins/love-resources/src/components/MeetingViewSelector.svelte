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
  import type { WithLookup } from '@hcengineering/core'
  import love from '@hcengineering/love'
  import view, { type Viewlet } from '@hcengineering/view'
  import { ViewletSelector } from '@hcengineering/view-resources'

  export let onSelect: (viewlet: WithLookup<Viewlet>) => void
  let viewlet: WithLookup<Viewlet> | undefined
  $: if (viewlet !== undefined) onSelect(viewlet)
</script>

<ViewletSelector
  bind:viewlet
  ignoreFragment
  defaultViewletDescriptor={view.viewlet.Table}
  viewletQuery={{
    _id: { $in: [love.viewlet.TablePermanentMeetings, love.viewlet.CalendarScheduledMeetings] }
  }}
/>
