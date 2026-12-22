//
// Copyright © 2020 Anticrm Platform Contributors.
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

import calendar from './index'
import { loadAssets, loadMetadata } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
loadAssets(calendar.icon, {
  Calendar: { asset: ui.icon.Calendar },
  CalendarView: { asset: ui.icon.Calendar },
  Reminder: `${icons}#alarm-clock`,
  Notifications: { asset: ui.icon.Bell },
  Location: { asset: ui.icon.MapPin },
  Watch: { asset: ui.icon.Clock },
  Description: { asset: ui.icon.TextLines },
  Participants: { asset: ui.icon.People },
  Repeat: { asset: ui.icon.ArrowsClockwise },
  Globe: { asset: ui.icon.Globe },
  Private: { asset: ui.icon.Lock },
  Public: { asset: ui.icon.Eye },
  Hidden: { asset: ui.icon.EyeSlash },
  Duration: `${icons}#circle-pie`,
  Timer: { asset: ui.icon.Clock }
})

const permission = require('../assets/permission.png') as string // eslint-disable-line

loadMetadata(calendar.image, {
  Permissions: permission
})
