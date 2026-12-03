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
  import { onMount } from 'svelte'
  import type { Notification } from '@hcengineering/ui'
  import { Button, Toast } from '@hcengineering/ui/kit'
  import workbench from '../plugin'

  export let notification: Notification
  export let onRemove: () => void

  onMount(() => {
    notification.params?.shown()
  })

  function open (): void {
    notification.params?.open()
    onRemove()
  }
</script>

<Toast
  title={workbench.string.WhatsNewTitle}
  titleParams={{ version: notification.params?.version }}
  tone="info"
  closable
  on:close={onRemove}
>
  <svelte:fragment slot="actions">
    <Button label={workbench.string.WhatsNew} kind="tertiary" size="small" on:click={open} />
  </svelte:fragment>
</Toast>
