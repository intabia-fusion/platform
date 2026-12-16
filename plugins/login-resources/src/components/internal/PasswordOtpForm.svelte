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
  import type { IntlString } from '@hcengineering/platform'
  import { Dialog } from '@hcengineering/ui/kit'

  export let dialogTitle: IntlString | undefined
  export let submitLabel: IntlString
  export let canSubmit: boolean
  export let busy: boolean
  export let footer: boolean
</script>

{#if dialogTitle !== undefined}
  <Dialog
    label={dialogTitle}
    width="small"
    {footer}
    {submitLabel}
    {canSubmit}
    submitOnEnter
    loading={busy}
    on:submit
    on:cancel={(event) => {
      if (busy) event.preventDefault()
    }}
    on:close
  >
    <div class="fields"><slot /></div>
  </Dialog>
{:else}
  <form class="fields" on:submit|preventDefault>
    <slot />
  </form>
{/if}

<style lang="scss">
  .fields {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-4);
    overflow-wrap: anywhere;
  }
</style>
