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

import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import setting from './index'

// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(setting.icon, {
  AccountSettings: { asset: ui.icon.Person },
  Members: { asset: ui.icon.People },
  Password: { asset: ui.icon.Key },
  Setting: { asset: ui.icon.Gear },
  Integrations: { asset: ui.icon.Cube },
  Support: { asset: ui.icon.QuestionCircle },
  Privacy: { asset: ui.icon.ShieldHalf },
  Terms: { asset: ui.icon.Document },
  Signout: { asset: ui.icon.ArrowOut },
  SelectWorkspace: { asset: ui.icon.ArrowIn },
  Clazz: { asset: ui.icon.Code },
  Enums: { asset: ui.icon.BulletList },
  InviteSettings: { asset: ui.icon.Envelope },
  InviteWorkspace: { asset: ui.icon.PersonPlus },
  Views: { asset: ui.icon.LayersFill },
  Relations: { asset: ui.icon.ArrowsHorizontal },
  Mailbox: { asset: ui.icon.Mailbox },
  OfficeSettings: { asset: ui.icon.Building },
  Reset: { asset: ui.icon.ArrowsClockwise }
})
