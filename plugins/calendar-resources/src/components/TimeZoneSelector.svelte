<!--
// Copyright © 2023 Hardcore Engineering Inc.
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
  import type { TimeZone } from '@hcengineering/ui'
  import ui, {
    Button,
    Icon,
    TimeZonesPopup,
    convertTimeZone,
    eventToHTMLElement,
    getTimeZoneName,
    showPopup
  } from '@hcengineering/ui'
  import calendar from '../plugin'

  export let timeZone: string
  export let disabled: boolean = false
  export let flex: string | undefined = undefined
  export let valueOnly = false

  function open (e: MouseEvent) {
    if (disabled) {
      return
    }
    const timeZones: TimeZone[] = []
    const tzs: string[] = []
    if (!Intl.supportedValuesOf) console.log('Your browser does not support Intl.supportedValuesOf().')
    else for (const timeZone of Intl.supportedValuesOf('timeZone')) tzs.push(timeZone)

    if (tzs.length > 0) tzs.forEach((tz) => timeZones.push(convertTimeZone(tz)))
    showPopup(
      TimeZonesPopup,
      {
        timeZones,
        withAdd: false,
        selected: timeZone,
        count: 1,
        reset: null
      },
      eventToHTMLElement(e),
      (result) => {
        if (result !== undefined) {
          timeZone = result
        }
      }
    )
  }
</script>

<Button
  {disabled}
  label={valueOnly ? undefined : calendar.string.TimeZone}
  icon={valueOnly ? undefined : calendar.icon.Globe}
  iconRight={valueOnly ? undefined : ui.icon.ChevronDown}
  kind="ghost"
  padding="0 .5rem"
  justify="left"
  {flex}
  on:click={open}
>
  <svelte:fragment slot="content">
    <span class:ml-2={!valueOnly} class:content-darker-color={!valueOnly}>
      {getTimeZoneName(timeZone)}
    </span>
  </svelte:fragment>
  <svelte:fragment slot="iconRight">
    {#if valueOnly}
      <span class="ml-2"><Icon icon={ui.icon.ChevronDown} size="x-small" /></span>
    {/if}
  </svelte:fragment>
</Button>
