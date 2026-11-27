<!--
// Copyright © 2025 Hardcore Engineering Inc.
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
  import { onMount } from 'svelte'
  import { type IntlString, getMetadata } from '@hcengineering/platform'
  import presentation from '@hcengineering/presentation'
  import { Label } from '@hcengineering/ui'
  import { getAccountClient, installationName } from '../utils'
  import LimitsIndicator from './LimitsIndicator.svelte'
  import ReadOnlyBanner from './ReadOnlyBanner.svelte'
  let label: IntlString | undefined
  let paymentsEnabled = false

  onMount(() => {
    void (async () => {
      try {
        const license = await getAccountClient()?.getLicenseInfo()
        if (license == null) return
        label = license.canRunPayment ? undefined : installationName(license)
        const paymentUrl = getMetadata(presentation.metadata.PaymentUrl)
        paymentsEnabled = license.canRunPayment && paymentUrl != null && paymentUrl !== ''
      } catch (error) {
        console.error('Failed to load license:', error)
      }
    })()
  })
</script>

<div class="px-2 flex-row-center flex-gap-2">
  <ReadOnlyBanner showBilling={paymentsEnabled} />
  {#if label != null}<span data-id="installationEdition"><Label {label} /></span>{/if}
  {#if paymentsEnabled}<LimitsIndicator />{/if}
</div>
