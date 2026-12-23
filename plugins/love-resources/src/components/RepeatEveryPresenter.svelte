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
  import calendar from '@hcengineering/calendar'
  import { Label } from '@hcengineering/ui'
  import { repeatEveryUnit } from '../period'

  export let value: number | undefined = undefined

  $: period = repeatEveryUnit(value ?? 0)
  $: label =
    period.unit === 'month'
      ? calendar.string.Month
      : period.unit === 'week'
        ? calendar.string.Week
        : calendar.string.Day
</script>

{#if value !== undefined}<span data-id="repeat-every-presenter"
    >{period.count} <Label {label} params={{ count: period.count }} /></span
  >{/if}
