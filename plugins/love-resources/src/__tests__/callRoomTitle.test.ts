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
import love, { type Room, type MeetingMinutes, type ParticipantInfo } from '@hcengineering/love'
import { callRoomTitle, getActiveMeetings, meetingTitle } from '../officeView'

it('uses the meeting title for the service room and preserves real room names', () => {
  const scheduled = { _id: love.ids.ScheduledRoom, name: 'Scheduled' } as unknown as Room
  const real = { _id: 'room', name: 'Meeting Room 1' } as unknown as Room
  expect(callRoomTitle(scheduled, 'Планирование')).toBe('Планирование')
  expect(callRoomTitle(scheduled, '')).toBeUndefined()
  expect(callRoomTitle(scheduled, undefined)).toBeUndefined()
  expect(callRoomTitle(real, 'Планирование')).toBe('Meeting Room 1')
})

it('separates concurrent meetings in the scheduled room', () => {
  const room = { _id: love.ids.ScheduledRoom, name: 'Scheduled' } as unknown as Room
  const meetings = [
    { _id: 'first', roomId: room._id, name: 'Первая' },
    { _id: 'second', roomId: room._id, name: 'Вторая' }
  ] as unknown as MeetingMinutes[]
  const infos = [
    { person: 'one', meeting: 'first', room: room._id },
    { person: 'two', meeting: 'second', room: room._id }
  ] as unknown as ParticipantInfo[]
  const active = getActiveMeetings([room], infos, meetings)
  expect(active.map((item) => [item.meeting, item.participants.map((p) => p.person)])).toEqual([
    ['first', ['one']],
    ['second', ['two']]
  ])
})

it('keeps participants together for a real room', () => {
  const room = { _id: 'room', name: 'Комната' } as unknown as Room
  const meetings = [
    { _id: 'first', roomId: room._id },
    { _id: 'second', roomId: room._id }
  ] as unknown as MeetingMinutes[]
  const infos = [
    { person: 'one', meeting: 'first' },
    { person: 'two', meeting: 'second' }
  ] as unknown as ParticipantInfo[]
  const active = getActiveMeetings([room], infos, meetings)
  expect(active).toHaveLength(1)
  expect(active[0].participants.map((p) => p.person)).toEqual(['one', 'two'])
})

it('treats blank meeting names as absent', () => {
  expect(meetingTitle(' \t ')).toBeUndefined()
  expect(meetingTitle(' Planning ')).toBe('Planning')
  expect(meetingTitle(undefined)).toBeUndefined()
})
