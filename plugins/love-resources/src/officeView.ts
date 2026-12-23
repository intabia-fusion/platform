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

// The URL identifies either the meetings view, a person, or a floor grid.
import love, {
  isOffice,
  isServiceRoom,
  loveId,
  type Room,
  type ParticipantInfo,
  type MeetingMinutes
} from '@hcengineering/love'
import { toIdMap, type Ref } from '@hcengineering/core'
import type { Location, PopupAlignment } from '@hcengineering/ui'
import type { Viewlet } from '@hcengineering/view'
import lovePlugin from './plugin'

export function normalizeMeetingColumns (config: Viewlet['config'], viewlet: Pick<Viewlet, '_id'>): Viewlet['config'] {
  if (viewlet._id !== love.viewlet.TablePermanentMeetings) return config
  return config.map((column) => {
    if (column === '$lookup.event') {
      return {
        key: column,
        label: lovePlugin.string.MeetingScheduleSection,
        presenter: lovePlugin.component.PermanentMeetingSchedulePresenter
      }
    }
    if (typeof column !== 'string' && column.key === '$lookup.event') {
      return {
        ...column,
        label: column.label ?? lovePlugin.string.MeetingScheduleSection,
        presenter: lovePlugin.component.PermanentMeetingSchedulePresenter
      }
    }
    return column
  })
}

export type OfficeView = 'meetings' | 'person' | 'floor' | 'room' | 'meeting'

export function meetingSchedulePosition (anchor: HTMLElement | undefined): PopupAlignment | undefined {
  if (anchor === undefined) return undefined
  return {
    getBoundingClientRect: () => {
      const rect = anchor.getBoundingClientRect()
      const right = Math.min(rect.right, document.body.clientWidth - 16)
      const left = Math.min(rect.left, right)
      return DOMRect.fromRect({ x: left, y: rect.y, width: right - left, height: rect.height })
    }
  }
}

export function officeViewOf (segment: string | undefined, id?: string): OfficeView {
  if (segment === 'rooms' && id !== undefined) return 'room'
  if (segment === 'meetings' && id !== undefined) return 'meeting'
  if (segment === undefined || segment === 'meetings' || segment === 'groups' || segment === 'permanent') {
    return 'meetings'
  }
  if (segment === 'people') return 'person'
  return 'floor'
}

export function officeDocumentLocation (loc: Location, kind: 'rooms' | 'meetings' | 'people', id: string): Location {
  return { path: [loc.path[0], loc.path[1], loveId, kind, id] }
}

export function meetingTitle (name?: string): string | undefined {
  const title = name?.trim()
  return title === '' ? undefined : title
}

export function callRoomTitle (room: Room, meetingName?: string): string | undefined {
  if (!isServiceRoom(room)) return room.name
  return meetingTitle(meetingName)
}

export interface ActiveRoom extends Room {
  participants: ParticipantInfo[]
  meeting: Ref<MeetingMinutes>
  meetingName: string
}

export function getActiveMeetings (rooms: Room[], infos: ParticipantInfo[], meetings: MeetingMinutes[]): ActiveRoom[] {
  const active = new Map<string, ActiveRoom>()
  const roomMap = toIdMap(rooms)
  const meetingMap = toIdMap(meetings)
  for (const info of infos) {
    if (info.meeting === undefined) continue
    const meeting = meetingMap.get(info.meeting)
    if (meeting?.roomId === undefined || meeting.roomId === love.ids.Reception) continue
    const room = roomMap.get(meeting.roomId)
    if (room === undefined) continue
    const key = isServiceRoom(room) ? meeting._id : room._id
    const entry: ActiveRoom = active.get(key) ?? {
      ...room,
      _id: room._id as Ref<ActiveRoom>,
      participants: [],
      meeting: meeting._id,
      meetingName: meeting.name
    }
    entry.participants.push(info)
    active.set(key, entry)
  }
  return [...active.values()].filter(
    (room) => !isOffice(room) || room.participants.length > 1 || room.person !== room.participants[0]?.person
  )
}
