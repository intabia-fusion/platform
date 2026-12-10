//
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
//

import calendar, { AccessLevel, type ReccuringInstance } from '@hcengineering/calendar'
import { generateId, type PersonId } from '@hcengineering/core'
import { showPopup } from '@hcengineering/ui'
import { updateReccuringInstance } from '../utils'

let client: { update?: jest.Mock, addCollection?: jest.Mock }

jest.mock('@hcengineering/presentation', () => ({
  __esModule: true,
  default: { metadata: {} },
  createQuery: () => ({ query: jest.fn() }),
  getClient: () => client,
  onClient: jest.fn()
}))

jest.mock('@hcengineering/ui', () => ({
  DAY: 24 * 60 * 60 * 1000,
  showPopup: jest.fn(),
  closePopup: jest.fn()
}))

jest.mock('svelte/store', () => {
  const writable = (value: unknown): unknown => {
    let current = value
    const subscribers = new Set<(v: unknown) => void>()
    return {
      set: (v: unknown) => {
        current = v
        subscribers.forEach((fn): void => {
          fn(current)
        })
      },
      update: (fn: (v: unknown) => unknown) => {
        current = fn(current)
        subscribers.forEach((s): void => {
          s(current)
        })
      },
      subscribe: (fn: (v: unknown) => void) => {
        subscribers.add(fn)
        fn(current)
        return () => subscribers.delete(fn)
      }
    }
  }
  return { writable }
})

// `utils.ts` re-exports calendar helpers that pull svelte components; the test needs only the
// recurring-update path, so the components are stubbed out.
jest.mock('../components/CalDavAccess.svelte', () => ({}), { virtual: true })
jest.mock('../components/UpdateRecInstancePopup.svelte', () => ({}), { virtual: true })

const showPopupMock = jest.mocked(showPopup)

function occurrence (): ReccuringInstance {
  const item: ReccuringInstance = {
    _id: generateId(),
    _class: calendar.class.ReccuringInstance,
    space: generateId(),
    attachedTo: generateId(),
    attachedToClass: calendar.class.Event,
    collection: 'events',
    modifiedOn: 0,
    modifiedBy: 'person:1' as PersonId,
    recurringEventId: 'series:1',
    calendar: generateId(),
    virtual: true,
    date: 5000,
    dueDate: 6000,
    title: 'occurrence',
    description: '',
    eventId: 'event:1',
    allDay: false,
    participants: [],
    access: AccessLevel.Owner,
    user: 'person:1' as PersonId,
    blockTime: false,
    rules: [],
    exdate: [],
    rdate: [],
    originalStartTime: 5000,
    timeZone: 'UTC'
  }
  return item
}

describe('updateReccuringInstance', () => {
  beforeEach(() => jest.clearAllMocks())

  it('asks for the scope and leaves the event unchanged on cancellation', async () => {
    const update = jest.fn()
    client = { update }
    const result = updateReccuringInstance({ title: 'renamed' }, occurrence())
    expect(showPopupMock).toHaveBeenCalledTimes(1)
    await showPopupMock.mock.calls[0][3]?.(null)
    expect(await result).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it('creates only the selected occurrence when that scope is chosen', async () => {
    const addCollection = jest.fn()
    client = { addCollection }
    const item = occurrence()
    const result = updateReccuringInstance({ title: 'renamed' }, item)
    await showPopupMock.mock.calls[0][3]?.({ mode: 'current' })
    expect(await result).toBe(true)
    expect(addCollection).toHaveBeenCalledWith(
      item._class,
      item.space,
      item.attachedTo,
      item.attachedToClass,
      item.collection,
      expect.objectContaining({ title: 'renamed', recurringEventId: item.recurringEventId }),
      item._id
    )
  })
})
