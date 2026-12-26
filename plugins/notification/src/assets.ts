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

import notification from './index'
import { loadAssets, loadMetadata } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
loadAssets(notification.icon, {
  Notifications: { asset: ui.icon.Bell },
  Inbox: { asset: ui.icon.Tray },
  BellCrossed: { asset: ui.icon.BellSlash },
  Appearance: { asset: ui.icon.Palette },
  Webpushes: `${icons}#browser-badge`
})
loadMetadata(notification.sound, {
  InboxNotification: require('../assets/inbox-notification.wav')
})
