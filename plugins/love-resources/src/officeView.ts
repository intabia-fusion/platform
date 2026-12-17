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
import { loveId } from '@hcengineering/love'
import type { Location, PopupAlignment } from '@hcengineering/ui'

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
