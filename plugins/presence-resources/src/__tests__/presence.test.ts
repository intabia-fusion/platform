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

import { deletePresence, type PresenceInfo } from '../presence'

const mockFindOne = jest.fn()
const mockFreshFindOne = jest.fn()
const mockRemoveDoc = jest.fn()
jest.mock('@hcengineering/presentation', () => ({
  getClient: () => ({ findOne: mockFindOne, client: { findOne: mockFreshFindOne }, removeDoc: mockRemoveDoc })
}))

const info: PresenceInfo = {
  personId: 'person' as PresenceInfo['personId'],
  objectId: 'meeting',
  objectClass: 'meeting-class' as PresenceInfo['objectClass'],
  space: 'meeting' as PresenceInfo['space']
}

beforeEach(() => {
  mockFindOne.mockReset()
  mockFreshFindOne.mockReset()
  mockRemoveDoc.mockReset()
})

test('does not remove presence after its space was deleted', async () => {
  mockFindOne
    .mockResolvedValueOnce({ _id: 'presence:meeting:person', space: 'meeting' })
    .mockResolvedValueOnce({ _id: 'meeting' })
  mockFreshFindOne.mockResolvedValueOnce(undefined)
  await deletePresence(info)
  expect(mockRemoveDoc).not.toHaveBeenCalled()
})

test('removes presence when its space still exists', async () => {
  mockFindOne.mockResolvedValueOnce({ _id: 'presence:meeting:person', space: 'meeting' })
  mockFreshFindOne.mockResolvedValueOnce({ _id: 'meeting' })
  await deletePresence(info)
  expect(mockRemoveDoc).toHaveBeenCalledTimes(1)
})

test('removes presence for an ordinary document without checking its space', async () => {
  mockFindOne.mockResolvedValueOnce({ _id: 'presence:meeting:person', space: 'other-space' })
  await deletePresence(info)
  expect(mockFindOne).toHaveBeenCalledTimes(1)
  expect(mockFreshFindOne).not.toHaveBeenCalled()
  expect(mockRemoveDoc).toHaveBeenCalledTimes(1)
})
