<script lang="ts">
  import type { IntlString, Status } from '@hcengineering/platform'
  import { OK, PlatformError, unknownError } from '@hcengineering/platform'

  import type { Field } from '../types'
  import Form from './Form.svelte'
  import login from '../plugin'
  import ConsentCheckboxes from './ConsentCheckboxes.svelte'

  export let proceedButton: IntlString = login.string.Proceed
  export let handleProceed: (firstName: string | undefined, lastName: string | undefined) => void | Promise<void>
  export let firstName: string | undefined = undefined
  export let lastName: string | undefined = undefined
  export let caption: IntlString | undefined = undefined
  export let proceedDisabled: boolean = false
  export let splitLayout: boolean = false
  export let combinedConsent: boolean = false
  export let requireLastName: boolean = false

  let status: Status = OK
  let agreedPersonalData: boolean
  let agreedRules: boolean
  let agreedGuest = false

  let fields: Field[]
  $: fields = [
    { id: 'first_name', name: 'firstName', i18n: login.string.FirstName },
    { id: 'last_name', name: 'lastName', i18n: login.string.LastName, optional: !requireLastName }
  ]
  $: formData = {
    firstName,
    lastName
  } satisfies { firstName: string | undefined, lastName: string | undefined }

  const action = {
    i18n: proceedButton,
    func: async () => {
      try {
        await handleProceed(formData.firstName, formData.lastName)
      } catch (err: any) {
        if (err instanceof PlatformError) {
          status = err.status
        } else {
          status = unknownError(err)
        }
      }
    }
  }
</script>

<slot name="before-form" />
<Form
  {caption}
  {status}
  proceedDisabled={proceedDisabled ||
    (requireLastName && (!formData.firstName?.trim() || !formData.lastName?.trim())) ||
    (combinedConsent ? !agreedGuest : !agreedPersonalData || !agreedRules)}
  {fields}
  bind:object={formData}
  {action}
  {splitLayout}
  deferInitialValidation={splitLayout}
  ignoreInitialValidation
>
  <svelte:fragment slot="after-caption"><slot name="after-caption" /></svelte:fragment>
  <svelte:fragment slot="side"><slot name="side" /></svelte:fragment>
  <div slot="after-fields" class="form-row" class:split-layout={splitLayout} let:submitAttempted>
    <slot name="before-consents" />
    <ConsentCheckboxes
      bind:agreedPersonalData
      bind:agreedRules
      bind:agreedGuest
      combined={combinedConsent}
      highlight={submitAttempted}
    />
  </div>
  <svelte:fragment slot="before-submit"><slot name="after-consents" /></svelte:fragment>
</Form>
<slot name="after-form" />

<style>
  .form-row {
    grid-column: 1 / -1;
  }
  .split-layout {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .split-layout :global(.check-label) {
    margin-bottom: 0;
  }
</style>
