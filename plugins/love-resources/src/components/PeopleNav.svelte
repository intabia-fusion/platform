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
  import { formatName, type Person } from '@hcengineering/contact'
  import { Avatar, getPersonsByPersonRefs } from '@hcengineering/contact-resources'
  import type { Ref } from '@hcengineering/core'
  import { isOffice, isServiceRoom, type Office } from '@hcengineering/love'
  import { getCurrentResolvedLocation, location, navigate, NavGroup, NavItem } from '@hcengineering/ui'
  import { officeDocumentLocation } from '../officeView'
  import love from '../plugin'
  import { officeView, rooms } from '../stores'

  export let search: string = ''

  let peopleOpen = true
  let persons = new Map<Ref<Person>, Person>()
  $: offices = $rooms.filter((room): room is Office => isOffice(room) && room.person !== null && !isServiceRoom(room))
  $: void loadPersons(offices)
  $: uniqueOffices = [...new Map(offices.map((office) => [office.person, office])).values()]
  $: selectedPerson = offices.find((office) => office._id === $location.path[4])?.person
  $: filteredOffices = uniqueOffices.filter((office) => {
    const person = office.person !== null ? persons.get(office.person) : undefined
    return person !== undefined && formatName(person.name).toLowerCase().includes(search)
  })

  async function loadPersons (offices: Office[]): Promise<void> {
    const refs = offices
      .map((office) => office.person)
      .filter((person): person is Ref<Person> => person !== null && !persons.has(person))
    if (refs.length === 0) return
    const found = await getPersonsByPersonRefs(refs)
    persons = new Map([...persons, ...found])
  }

  function open (office: Office): void {
    navigate(officeDocumentLocation(getCurrentResolvedLocation(), 'people', office._id))
  }
</script>

{#if search === '' || filteredOffices.length > 0}
  {#key search !== ''}
    <NavGroup
      label={love.string.OfficePeople}
      categoryName="love-people"
      defaultOpen={search === '' ? peopleOpen : true}
      isFold
      noDivider
      noPadding
      on:toggle={(event) => {
        if (search === '') peopleOpen = event.detail
      }}
    >
      {#each filteredOffices as office (office._id)}
        {@const person = office.person !== null ? persons.get(office.person) : undefined}
        {#if person !== undefined}
          <NavItem
            _id={office._id}
            title={formatName(person.name)}
            icon={Avatar}
            iconSize="x-small"
            iconProps={{ person, name: person.name, showStatus: true }}
            type="type-object"
            selected={$officeView === 'person' && selectedPerson === office.person}
            on:click={() => {
              open(office)
            }}
          />
        {/if}
      {/each}
    </NavGroup>
  {/key}
{/if}
