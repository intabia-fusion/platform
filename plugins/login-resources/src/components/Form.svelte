<!--
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2022, 2023 Hardcore Engineering Inc.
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
  import { OK, Severity, Status, translate } from '@hcengineering/platform'
  import { deviceOptionsStore as deviceInfo, themeStore } from '@hcengineering/ui'
  import Label from './internal/Label.svelte'
  import StylishEdit from './internal/StylishEdit.svelte'
  import FormButton from './internal/FormButton.svelte'
  import StatusControl from './StatusControl.svelte'

  import { onMount } from 'svelte'
  import { Analytics } from '@hcengineering/analytics'
  import type { BottomAction } from '..'
  import { makeSequential } from '../mutex'
  import type { Field } from '../types'
  import login from '../plugin'
  import BottomActionComponent from './BottomAction.svelte'
  import ConsentCheckboxes from './ConsentCheckboxes.svelte'
  import Providers from './Providers.svelte'

  interface Action {
    i18n: IntlString
    func: () => Promise<void>
  }

  export let caption: IntlString | undefined
  export let status: Status
  export let fields: Field[]
  export let action: Action
  export let secondaryButtonLabel: IntlString | undefined = undefined
  export let secondaryButtonAction: (() => void) | undefined = undefined
  export let bottomActions: BottomAction[] = []
  export let object: any
  export let ignoreInitialValidation: boolean = false
  export let withProviders: boolean = false
  export let consentRequired: boolean = false
  export let agreedPersonalData: boolean = false
  export let agreedRules: boolean = false
  export let subtitle: string | undefined = undefined
  export let hint: IntlString | undefined = undefined
  export let compact = false
  export let consentCompact: boolean | undefined = undefined
  export let isLoading: boolean = false
  export let testId: string | undefined = undefined
  export let proceedDisabled: boolean = false
  export let splitLayout: boolean = false
  export let deferInitialValidation: boolean = false
  let validationStarted = false
  // Optional analytics event for every submit attempt; disabled-button clicks are caught on the wrapper.
  export let submitEvent: string | undefined = undefined
  export let submitEventParams: Record<string, any> = {}

  const validate = makeSequential(async function validateAsync (language: string): Promise<boolean> {
    if (ignoreInitialValidation || isLoading) return true

    for (const field of fields) {
      const v = object[field.name]
      const f = field
      if (!f.optional && (!v || v.trim() === '')) {
        status = new Status(Severity.INFO, login.status.RequiredField, {
          field: await translate(field.i18n, {}, language)
        })
        return false
      }
      if (f.maxLength !== undefined && typeof v === 'string' && v.length > f.maxLength) {
        status = new Status(Severity.INFO, login.status.FieldTooLong, {
          field: await translate(field.i18n, {}, language),
          count: f.maxLength
        })
        return false
      }
      if (f.id !== undefined) {
        const sameFields = fields.filter((f) => f.id === field.id)
        for (const field of sameFields) {
          const v = object[field.name]
          if (v !== object[f.name]) {
            status = new Status(Severity.INFO, login.status.FieldsDoNotMatch, {
              field: await translate(field.i18n, {}, language),
              field2: await translate(f.i18n, {}, language)
            })
            return false
          }
        }
      }
      if (f.rules !== undefined) {
        for (const rule of f.rules) {
          const isValid =
            typeof rule.rule === 'function' ? rule.rule(v) !== rule.notMatch : rule.rule.test(v) !== rule.notMatch

          if (!isValid) {
            status = new Status(Severity.INFO, rule.ruleDescr, rule.ruleDescrParams ?? {})
            return false
          }
        }
      }
    }
    status = OK
    return true
  })

  export function invalidate (): void {
    void validate($themeStore.language)
  }

  // A theme update with the same language would reset the status and wipe an action error
  // such as wrong credentials, so re-validate only on a language change.
  let validatedLanguage: string | undefined
  $: if ($themeStore.language != null && $themeStore.language !== '' && $themeStore.language !== validatedLanguage) {
    validatedLanguage = $themeStore.language
    if (!deferInitialValidation || validationStarted) void validate($themeStore.language)
  }

  let inAction = false
  let submitAttempted = false
  $: consentDisabled = consentRequired && (!agreedPersonalData || !agreedRules)

  // Mirrors the button's disabled condition so analytics and UI cannot drift apart.
  $: submitDisabled =
    proceedDisabled || consentDisabled || (status.severity !== Severity.OK && status.severity !== Severity.ERROR)

  function reportAttempt (via: 'click' | 'enter', reason?: 'consents' | 'invalid'): void {
    if (submitEvent === undefined) return
    const params: Record<string, any> = { ...submitEventParams, via }
    if (reason !== undefined) params.reason = reason
    Analytics.handleEvent(submitEvent, params)
  }

  // A press that cannot submit: Enter still submits while the button is disabled, so only a click is blocked by invalid fields.
  function reportBlockedPress (via: 'click' | 'enter'): void {
    // A press while the request is in flight is impatience, not a dead button.
    if (inAction) return
    if (deferInitialValidation && (proceedDisabled || consentDisabled)) submitAttempted = true
    const reason =
      proceedDisabled || consentDisabled ? 'consents' : via === 'click' && submitDisabled ? 'invalid' : undefined
    if (reason !== undefined) reportAttempt(via, reason)
  }

  function performAction (action: Action, via: 'click' | 'enter'): void {
    if (inAction) return
    // Enter submits the form even while the button is disabled.
    if (proceedDisabled || consentDisabled) {
      submitAttempted = true
      return
    }

    // Reported where the request is actually started, so every submit has its click goal.
    reportAttempt(via)

    for (const field of fields) {
      trim(field.name)
    }
    inAction = true
    void action.func().finally(() => {
      inAction = false
    })
  }

  function submit (via: 'click' | 'enter'): void {
    if (inAction) return
    validationStarted = true
    if (proceedDisabled || consentDisabled) {
      submitAttempted = true
      if (deferInitialValidation) void validate($themeStore.language)
      return
    }
    void validate($themeStore.language).then((res) => {
      if (res) {
        performAction(action, via)
      } else if (via === 'enter' && !proceedDisabled && !consentDisabled) {
        reportAttempt(via, 'invalid')
      }
    })
  }
  onMount(() => (ignoreInitialValidation = false))

  function trim (field: string): void {
    object[field] = (object[field] as string).trim()
  }

  /**
   * Функция для форматирования телефона к виду +7-XXX-XXX-XX-XX
   */
  function formatPhone (value: string): string {
    if (value == null || value === '' || value === '+7' || value === '+7-') {
      return ''
    }

    const digits = value.replace(/\D/g, '')

    if (digits.length === 0) {
      return ''
    }

    const clean = digits.replace(/^[87]/, '')
    let formatted = '+7'

    if (clean.length > 0) {
      formatted += `-${clean.slice(0, 3)}`
    }

    if (clean.length > 3) {
      formatted += `-${clean.slice(3, 6)}`
    }

    if (clean.length > 6) {
      formatted += `-${clean.slice(6, 8)}`
    }

    if (clean.length > 8) {
      formatted += `-${clean.slice(8, 10)}`
    }

    return formatted
  }
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<form
  class="container"
  class:compact
  style:padding={$deviceInfo.docWidth <= 480 ? '1.25rem 1rem' : '2rem 2rem'}
  on:keydown={(evt) => {
    if (evt.key === 'Enter') {
      if (evt.target instanceof Element && evt.target.closest('a') !== null) return
      if (evt.target instanceof Element && evt.target.closest('[data-form-side]') !== null) return
      evt.preventDefault()
      evt.stopPropagation()
      if (!evt.repeat) {
        reportBlockedPress('enter')
      }
      submit('enter')
    }
  }}
>
  <slot name="context" />
  {#if subtitle !== undefined}
    <div class="fs-title">
      {subtitle}
    </div>
  {/if}
  <div class="flex-row-center">
    {#if caption !== undefined}
      <div class="title" class:split-caption={splitLayout}><Label label={caption} wrap={splitLayout} /></div>
    {/if}
    <slot name="region-selector" />
  </div>
  <slot name="after-caption" />
  {#if hint !== undefined}
    <div class="intro"><Label label={hint} /></div>
  {/if}
  <div class="form" class:split-layout={splitLayout} class:with-caption={caption !== undefined}>
    {#if splitLayout}<div class="side" data-form-side><slot name="side" /></div>{/if}
    <div class="form-fields">
      {#each fields as field (field.name)}
        <div
          class={field.short !== undefined && !($deviceInfo.docWidth <= 600) ? 'form-col' : 'form-row'}
          data-testid={field.testId}
        >
          <StylishEdit
            label={field.i18n}
            name={field.idOverride ?? field.id}
            password={field.password}
            inputmode={field.inputmode}
            maxLength={field.maxLength}
            disabled={inAction || field.disabled}
            bind:value={object[field.name]}
            on:input={() => {
              validationStarted = true
              if (field.name === 'phone') {
                object[field.name] = formatPhone(object[field.name] ?? '')
              }

              void validate($themeStore.language)
            }}
            on:blur={() => {
              trim(field.name)
            }}
          />
        </div>
      {/each}
      <slot name="after-fields" {submitAttempted} />
      {#if consentRequired}
        <div class="form-row">
          <ConsentCheckboxes
            bind:agreedPersonalData
            bind:agreedRules
            highlight={submitAttempted}
            compact={consentCompact ?? compact}
          />
        </div>
      {/if}
      {#if !splitLayout || status.severity !== Severity.OK}
        <div class="status">
          <StatusControl {status} />
        </div>
      {/if}
      <slot name="before-submit" />

      <!-- |capture: read the form state at press time, before the button handler starts the request. -->
      <!-- svelte-ignore a11y-click-events-have-key-events -->
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div
        class="form-row send"
        data-testid={testId}
        on:click|capture={() => {
          reportBlockedPress('click')
        }}
      >
        <FormButton
          label={action.i18n}
          kind="contrast"
          shape="round"
          size="x-large"
          width="100%"
          loading={inAction}
          disabled={submitDisabled}
          on:click={(e) => {
            e.preventDefault()
            submit('click')
          }}
        />
      </div>
      {#if secondaryButtonLabel !== undefined && secondaryButtonAction}
        <slot name="before-secondary" />
        <div class="form-row">
          <FormButton
            label={secondaryButtonLabel}
            width="100%"
            on:click={(e) => {
              e.preventDefault()
              secondaryButtonAction?.()
            }}
          />
        </div>
      {/if}
    </div>
  </div>
  {#if withProviders}
    <Providers />
  {/if}
  {#if bottomActions.length}
    <div class="footer">
      {#each bottomActions as action}
        <BottomActionComponent {action} />
      {/each}
    </div>
  {/if}
</form>

<style lang="scss">
  .container {
    overflow: hidden;
    display: flex;
    flex-direction: column;
    max-width: 100%;

    .fs-title {
      color: var(--login-content-color, var(--theme-content-color));
    }

    .title {
      font-weight: var(--login-title-font-weight, 500);
      font-size: var(--login-title-font-size, 1.25rem);
      color: var(--login-caption-color, var(--theme-caption-color));
    }

    .title.split-caption {
      min-width: 0;
    }

    .intro {
      margin-top: 1.25rem;
      color: var(--login-label-color, var(--theme-caption-color));
      font-size: 0.875rem;
      line-height: 1.3125rem;
    }

    .status {
      padding-top: 1rem;
      grid-column-start: 1;
      grid-column-end: 3;
    }

    .form-fields {
      background: var(--login-form-bg, transparent);
      padding: var(--login-form-padding, 0);
      border-radius: var(--login-form-border-radius, 0);
      box-shadow: var(--login-form-box-shadow, none);
      color: var(--login-content-color, var(--theme-content-color));
      display: grid;
      column-gap: var(--login-form-column-gap, 0.75rem);
      row-gap: var(--login-form-row-gap, 1.5rem);
      margin-top: var(--login-form-margin-top, 1.5rem);
      grid-template-columns: var(--login-form-grid-template, 1fr 1fr);

      .form-row {
        grid-column-start: 1;
        grid-column-end: 3;
      }

      .hint {
        margin-top: 1rem;
        font-size: 0.8rem;
        color: var(--login-label-color, var(--login-content-color, var(--theme-content-color)));
      }

      .send {
        margin-top: 0rem;
      }
    }
    .grow-separator {
      flex-grow: 1;
    }
    .footer {
      margin-top: 1.75rem;
      font-size: 0.8rem;
      text-align: center;
      color: var(--login-label-color, var(--login-content-color, var(--theme-content-color)));
      span {
        color: var(--login-darker-color, var(--theme-darker-color));
      }
      a {
        font-weight: 500;
        text-decoration: underline;
        color: var(--login-label-color, var(--login-content-color, var(--theme-content-color)));
      }
    }
  }

  .compact {
    .form-fields {
      row-gap: 1.25rem;
      margin-top: 1.25rem;
    }

    .status:empty {
      display: none;
    }
  }

  .container .form.split-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    column-gap: 2rem;

    .form-fields {
      grid-column: 1;
      grid-row: 1;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      row-gap: 1rem;
      margin-top: 0;
    }
    .status:empty {
      display: none;
    }
    .side {
      grid-column: 2;
      grid-row: 1;
      min-height: 0;
    }
  }

  .container .form.split-layout.with-caption {
    margin-top: var(--login-form-margin-top, 1.5rem);
  }

  @media (max-width: 700px) {
    .container .form.split-layout {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      .side {
        order: -1;
      }
    }
  }

  @media (max-width: 600px) {
    .container {
      // The page scrolls as a whole; clipping here would hide tall forms.
      overflow: visible;

      /* Grid stays 2-column: slotted content elsewhere hardcodes a 1/3 span. */
      .form-fields {
        row-gap: 1rem;
        margin-top: 1rem;
      }

      .status {
        padding-top: 0.5rem;
      }

      .footer {
        margin-top: 1.25rem;
      }
    }
  }
</style>
