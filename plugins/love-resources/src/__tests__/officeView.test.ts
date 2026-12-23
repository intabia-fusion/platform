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

import love from '../plugin'
import { officeDocumentLocation, officeViewOf, normalizeMeetingColumns } from '../officeView'

it('uses the meeting schedule presenter for saved and newly selected lookup columns', () => {
  const viewlet = { _id: love.viewlet.TablePermanentMeetings }
  const expected = {
    key: '$lookup.event',
    label: love.string.MeetingScheduleSection,
    presenter: love.component.PermanentMeetingSchedulePresenter
  }
  expect(normalizeMeetingColumns(['name', '$lookup.event'], viewlet)).toEqual(['name', expected])
  expect(normalizeMeetingColumns([{ key: '$lookup.event' }], viewlet)).toEqual([expected])
  expect(normalizeMeetingColumns(['$lookup.event'], { _id: love.viewlet.TableMeetingMinutes })).toEqual([
    '$lookup.event'
  ])
})

describe('officeViewOf', () => {
  it('opens meetings for the root and old meeting links', () => {
    for (const segment of [undefined, 'meetings', 'groups', 'permanent']) {
      expect(officeViewOf(segment)).toBe('meetings')
    }
  })

  it('opens a person or a floor', () => {
    expect(officeViewOf('people')).toBe('person')
    expect(officeViewOf('abc123')).toBe('floor')
  })

  it('opens a room or a meeting only when an id is present', () => {
    expect(officeViewOf('rooms', 'room-id')).toBe('room')
    expect(officeViewOf('meetings', 'meeting-id')).toBe('meeting')
    expect(officeViewOf('meetings')).toBe('meetings')
  })
})

it('creates a short document location without changing the source', () => {
  const source = { path: ['workbench', 'workspace', 'love', 'floor'], query: { filter: 'value' }, fragment: 'panel' }
  expect(officeDocumentLocation(source, 'rooms', 'room-id')).toEqual({
    path: ['workbench', 'workspace', 'love', 'rooms', 'room-id']
  })
  expect(officeDocumentLocation(source, 'people', 'office-id')).toEqual({
    path: ['workbench', 'workspace', 'love', 'people', 'office-id']
  })
  expect(source).toEqual({
    path: ['workbench', 'workspace', 'love', 'floor'],
    query: { filter: 'value' },
    fragment: 'panel'
  })
})
