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
<!--
  Floors as a list, the way the chat lists its conversations: a floor folds and unfolds, its rooms
  sit inside with the people who are in them, and dragging a floor moves it up or down. Picking a
  floor opens its grid in the centre; picking a room opens the room itself, where the call starts.
-->
<script lang="ts">
  import { AccountRole, getCurrentAccount, hasAccountRole, type Ref } from '@hcengineering/core'
  import love, { isOffice, isServiceRoom, type Floor, type Room } from '@hcengineering/love'
  import { getClient } from '@hcengineering/presentation'
  import ui, {
    eventToHTMLElement,
    getCurrentLocation,
    getCurrentResolvedLocation,
    Menu,
    navigate,
    NavGroup,
    NavItem,
    panelstore,
    location,
    showPopup,
    type Action
  } from '@hcengineering/ui'
  import { IconButton } from '@hcengineering/ui/kit'
  import view from '@hcengineering/view'
  import { officeDocumentLocation } from '../officeView'
  import plugin from '../plugin'
  import { reorderFloors } from '../floors'
  import { persistMovedRank } from '../order'
  import { currentFloor, infos, officeFloors, officeView, rooms, selectedFloor, selectedRoomPlace } from '../stores'
  import { getRoomName } from '../utils'
  import AddRoomPopup from './AddRoomPopup.svelte'
  import EditFloorPopup from './EditFloorPopup.svelte'

  export let search: string = ''
  export let deselect = false

  // Only the people who arrange the office see the plus and the room menu at all.
  const canManageRooms =
    hasAccountRole(getCurrentAccount(), AccountRole.Owner) ||
    hasAccountRole(getCurrentAccount(), AccountRole.Maintainer)

  let drag: Ref<Floor> | undefined
  let names = new Map<Ref<Room>, string>()

  $: void loadNames($rooms)

  async function loadNames (rooms: Room[]): Promise<void> {
    const missing = rooms.filter((it) => !names.has(it._id))
    if (missing.length === 0) return
    const next = new Map(names)
    for (const room of missing) {
      next.set(room._id, await getRoomName(room))
    }
    names = next
  }

  function roomsOf (floor: Ref<Floor>, search: string, rooms: Room[], names: Map<Ref<Room>, string>): Room[] {
    return rooms.filter(
      (it) =>
        it.floor === floor &&
        !isOffice(it) &&
        !isServiceRoom(it) &&
        (names.get(it._id) ?? it.name).toLowerCase().includes(search)
    )
  }

  function personsOf (room: Ref<Room>): string {
    return $infos
      .filter((it) => it.room === room)
      .map((it) => it.name)
      .join(', ')
  }

  function countOf (room: Ref<Room>): number | null {
    const count = $infos.filter((it) => it.room === room).length
    return count === 0 ? null : count
  }

  // Opening a floor puts its id into the URL, exactly like a floor link does: the centre then
  // renders the grid and the floor stays highlighted in the list.
  function openFloor (floor: Ref<Floor>): void {
    selectedFloor.set(floor)
    const loc = getCurrentLocation()
    loc.path[3] = floor
    loc.path.length = 4
    loc.fragment = undefined
    navigate(loc)
  }

  // The same as clicking the room on the grid: the room opens, with its join button.
  function openRoom (room: Room): void {
    selectedRoomPlace.set({ _id: room._id, x: 0, y: 0 })
    navigate(officeDocumentLocation(getCurrentResolvedLocation(), 'rooms', room._id))
  }

  function dropOnFloor (target: Ref<Floor>): void {
    const moved = drag
    drag = undefined
    if (moved === undefined || moved === target) return
    const floors = $officeFloors
    persistMovedRank(getClient(), floors, reorderFloors(floors, moved, target), moved).catch((err) => {
      console.error('[FloorsNav.drop] Failed to persist the floor order', err)
    })
  }

  // A new room belongs to this floor from the start: the popup takes the floor it was opened from.
  function addRoom (event: MouseEvent, floor: Ref<Floor>): void {
    event.stopPropagation()
    showPopup(AddRoomPopup, { floor }, eventToHTMLElement(event))
  }

  // The same menu a chat row has: open the room without leaving the list.
  function showRoomMenu (event: MouseEvent, room: Room): void {
    event.stopPropagation()
    const actions: Action[] = [
      {
        label: plugin.string.EnterRoom,
        icon: plugin.icon.EnterRoom,
        action: async () => {
          openRoom(room)
        }
      }
    ]
    showPopup(Menu, { actions }, eventToHTMLElement(event))
  }
</script>

{#each $officeFloors as floor (floor._id)}
  {@const floorRooms = roomsOf(floor._id, search, $rooms, names)}
  {#if search === '' || floorRooms.length > 0}
    {#key search !== ''}
      <!-- svelte-ignore a11y-no-static-element-interactions -->
      <div
        class="floor"
        on:dragover|preventDefault
        on:drop|preventDefault={() => {
          dropOnFloor(floor._id)
        }}
      >
        <NavGroup
          _id={search === '' ? floor._id : undefined}
          title={floor.name}
          categoryName={`love-floor-${floor._id}`}
          collapsedPrefix="love-floor"
          isFold
          type="selectable-header"
          selected={!deselect &&
            $officeView === 'floor' &&
            floor._id === $currentFloor &&
            $panelstore.panel?._class !== love.class.PermanentMeeting &&
            $panelstore.panel?._class !== love.class.Room}
          draggable
          on:click={() => {
            openFloor(floor._id)
          }}
          on:dragstart={() => (drag = floor._id)}
        >
          <!-- The header is a button of its own: without this the click would also pick the floor. -->
          <svelte:fragment slot="extra">
            {#if canManageRooms}
              <!-- svelte-ignore a11y-click-events-have-key-events -->
              <div class="flex" on:click|stopPropagation>
                <IconButton
                  icon={view.icon.Edit}
                  kind="ghost"
                  size="min"
                  tooltip={{ label: plugin.string.RenameAFloor }}
                  on:click={(e) => {
                    showPopup(EditFloorPopup, { id: floor._id }, eventToHTMLElement(e))
                  }}
                />
              </div>
              <!-- svelte-ignore a11y-click-events-have-key-events -->
              <div class="flex" on:click|stopPropagation>
                <IconButton
                  icon={ui.icon.Plus}
                  kind="ghost"
                  size="min"
                  tooltip={{ label: plugin.string.AddRoom }}
                  on:click={(e) => {
                    addRoom(e, floor._id)
                  }}
                />
              </div>
            {/if}
          </svelte:fragment>
          {#each floorRooms as room (room._id)}
            {@const roomName = names.get(room._id) ?? room.name}
            {@const live = countOf(room._id) !== null}
            <NavItem
              _id={room._id}
              icon={plugin.icon.Love}
              type="type-object"
              selected={($officeView === 'room' && $location.path[4] === room._id) ||
                ($panelstore.panel?._class === love.class.Room && $panelstore.panel._id === room._id)}
              label={roomName === '' ? plugin.string.Room : undefined}
              title={roomName === '' ? undefined : roomName}
              subTitle={personsOf(room._id)}
              count={countOf(room._id)}
              on:click={() => {
                openRoom(room)
              }}
            >
              <svelte:fragment slot="extra">
                {#if live}<span class="live" />{/if}
              </svelte:fragment>
              <svelte:fragment slot="actions">
                {#if canManageRooms}
                  <!-- svelte-ignore a11y-click-events-have-key-events -->
                  <div class="flex" on:click|stopPropagation>
                    <IconButton
                      icon={ui.icon.DotsVertical}
                      kind="ghost"
                      size="min"
                      tooltip={{ label: view.string.MoreActions }}
                      on:click={(e) => {
                        showRoomMenu(e, room)
                      }}
                    />
                  </div>
                {/if}
              </svelte:fragment>
            </NavItem>
          {/each}
        </NavGroup>
      </div>
    {/key}
  {/if}
{/each}

<style lang="scss">
  .floor {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  /* A call is in progress in this room - the same signal the grid gives by showing people. */
  .live {
    flex-shrink: 0;
    margin: 0 var(--spacing-1);
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background-color: var(--theme-status-online, #34c759);
  }
</style>
