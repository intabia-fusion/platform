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
  import contact, { type Person } from '@hcengineering/contact'
  import contactResources from '@hcengineering/contact-resources/src/plugin'
  import {
    employeeByIdStore,
    employeeRefByAccountUuidStore,
    EmployeePresenter,
    PersonPresenter,
    UsersPopup
  } from '@hcengineering/contact-resources'
  import type { AccountUuid, Doc } from '@hcengineering/core'
  import core, { notEmpty, systemAccountUuid } from '@hcengineering/core'
  import { getEmbeddedLabel } from '@hcengineering/platform'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import ui, { Label, Scroller, showPopup } from '@hcengineering/ui'
  import { Button, IconButton } from '@hcengineering/ui/kit'
  import { withOwners } from '../permanentMeetingSchedule'
  import love from '../plugin'

  export let members: AccountUuid[]
  export let owners: AccountUuid[]
  export let onChange: (members: AccountUuid[]) => void

  const hierarchy = getClient().getHierarchy()
  const peopleQuery = createQuery()
  let otherPeople: Person[] = []

  $: rows = withOwners(members, owners)
  $: missing = rows.filter((account) => !$employeeRefByAccountUuidStore.has(account))
  $: if (missing.length > 0) {
    peopleQuery.query(contact.class.Person, { personUuid: { $in: missing } }, (result) => {
      otherPeople = result
    })
  } else {
    peopleQuery.unsubscribe()
    otherPeople = []
  }
  $: peopleByAccount = new Map(otherPeople.map((person) => [person.personUuid, person]))

  function addParticipant (event: MouseEvent): void {
    const ignoreUsers = rows.map((account) => $employeeRefByAccountUuidStore.get(account)).filter(notEmpty)
    showPopup(
      UsersPopup,
      {
        _class: contact.mixin.Employee,
        selected: undefined,
        ignoreUsers,
        filter: (person: Doc) => hierarchy.as(person, contact.mixin.Employee).active
      },
      event.currentTarget as HTMLElement,
      (result) => {
        const account = result != null ? $employeeByIdStore.get(result._id)?.personUuid : undefined
        if (account != null && !rows.includes(account)) onChange([...rows, account])
      }
    )
  }
</script>

<div class="participants-head">
  <strong><Label label={contact.string.NumberMembers} params={{ count: rows.length }} /></strong>
  <Button
    kind="secondary"
    size="small"
    icon={ui.icon.Plus}
    label={love.string.AddParticipant}
    on:click={addParticipant}
  />
</div>
<div class="participants-table">
  <div class="participants-heading">
    <span><Label label={contact.string.Person} /></span><span class="role"><Label label={core.string.Role} /></span
    ><span class="action" />
  </div>
  <Scroller maxHeight={20} shrink noFade={false}>
    {#each rows as account (account)}
      {@const ref = $employeeRefByAccountUuidStore.get(account)}
      {@const person = peopleByAccount.get(account)}
      <div class="participant">
        <div class="person">
          {#if ref !== undefined}
            <EmployeePresenter value={ref} avatarSize="small" showPopup={false} showStatus />
          {:else if person !== undefined}
            <PersonPresenter value={person} avatarSize="small" clickable={false} />
          {:else}
            <Label label={account === systemAccountUuid ? core.string.System : getEmbeddedLabel(account)} />
          {/if}
        </div>
        <span class="role"
          ><Label label={owners.includes(account) ? love.string.MeetingOwner : contactResources.string.Member} /></span
        >
        <div class="action">
          {#if !owners.includes(account)}
            <IconButton
              icon={ui.icon.Cross}
              kind="ghost"
              size="small"
              tooltip={{ label: ui.string.Remove }}
              on:click={() => {
                onChange(rows.filter((item) => item !== account))
              }}
            />
          {/if}
        </div>
      </div>
    {/each}
  </Scroller>
</div>

<style lang="scss">
  .participants-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .participants-table {
    min-width: 0;
    border: 1px solid var(--theme-divider-color);
    border-radius: 0.5rem;
  }
  .participants-heading {
    display: flex;
    padding: 0.5rem 0.75rem;
    background: var(--theme-list-row-color);
    color: var(--theme-dark-color);
    font-size: 0.75rem;
  }
  .participants-heading > :first-child {
    flex: 1;
    min-width: 0;
  }
  .role {
    flex: 0 0 7rem;
    font-size: 0.75rem;
  }
  .participant {
    min-height: 2.75rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.375rem 0.75rem;
    border-top: 1px solid var(--theme-divider-color);
  }
  .action {
    flex: 0 0 2rem;
  }
  .person {
    flex: 1;
    min-width: 0;
  }
  @media (max-width: 600px) {
    .role {
      flex-basis: 5rem;
    }
  }
</style>
