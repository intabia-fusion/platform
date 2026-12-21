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
  import { createQuery } from '@hcengineering/presentation'
  import setting, { type WebhookMissEntry } from '@hcengineering/setting'
  import { getCurrentLanguage } from '@hcengineering/theme'
  import { Label } from '@hcengineering/ui'
  import settingsRes from '../plugin'

  export let keyId: string

  const labels = {
    match: settingsRes.string.WebhookMissMatch,
    forEach: settingsRes.string.WebhookMissArray,
    where: settingsRes.string.WebhookMissFilter,
    forbidden: settingsRes.string.WebhookMissForbidden,
    not_found: settingsRes.string.WebhookMissTarget
  }
  let history: WebhookMissEntry[] = []
  const query = createQuery()
  $: query.query(
    setting.class.WebhookMissHistory,
    { space: setting.space.WebhookMissHistory, keyId },
    (res) => {
      history = res[0]?.entries ?? []
    },
    { limit: 1 }
  )
</script>

{#if history.length > 0}
  <section>
    <strong><Label label={settingsRes.string.WebhookMissHistory} /></strong>
    {#each history as entry (entry.id)}
      <details>
        <summary>
          {new Date(entry.receivedOn).toLocaleString(getCurrentLanguage())}
          {#if entry.reasons.length === 0}
            · <Label label={settingsRes.string.WebhookMissNoRules} />
          {/if}
        </summary>
        {#each entry.reasons as reason}
          <div>
            <strong>{reason.rule}</strong> · <Label label={labels[reason.reason]} />
            {#if reason.paths?.length}
              <code>{reason.paths.join(', ')}</code>
            {/if}
          </div>
        {/each}
        <pre class="select-text">{entry.body}</pre>
      </details>
    {/each}
  </section>
{/if}

<style lang="scss">
  section {
    padding: var(--spacing-2) 0;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  summary {
    cursor: pointer;
    padding: var(--spacing-1) 0;
  }
  pre {
    max-height: 16rem;
    overflow: auto;
    white-space: pre-wrap;
    padding: var(--spacing-2);
    background: var(--theme-button-hovered);
  }
</style>
