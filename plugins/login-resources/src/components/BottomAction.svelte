<!--
// Copyright © 2024 Hardcore Engineering Inc.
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
  import Label from './internal/Label.svelte'

  import { getHref } from '../utils'
  import type { BottomAction } from '../index'
  import { goTo } from '../index'

  export let action: BottomAction
  export let disabled = false
</script>

<div class="bottom-action">
  {#if action.caption}
    <span><Label label={action.caption} /></span>
  {/if}
  {#if action.page}
    <a
      href={getHref(action.page)}
      on:click|preventDefault|stopPropagation={() => {
        if (action.func !== undefined) {
          action.func()
        } else if (action.page !== undefined) {
          goTo(action.page)
        }
      }}><Label label={action.i18n} className="bottom-action-link-label" /></a
    >
  {:else}
    <a
      href={disabled ? undefined : '.'}
      aria-disabled={disabled}
      tabindex={disabled ? -1 : undefined}
      on:click|preventDefault={() => {
        if (!disabled) action.func()
      }}><Label label={action.i18n} className="bottom-action-link-label" /></a
    >
  {/if}
</div>

<style lang="scss">
  .bottom-action {
    line-height: 1.5;
  }

  span {
    color: var(--login-darker-color, var(--theme-darker-color));
  }
  a[href] {
    font-weight: 500;
    color: var(--login-label-link-color, var(--login-navlink-color, var(--theme-content-color)));
    text-decoration: underline;
    text-underline-offset: 0.18em;
  }

  a[href]:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
    border-radius: 2px;
  }
</style>
