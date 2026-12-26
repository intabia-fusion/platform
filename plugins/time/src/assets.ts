//
// Copyright © 2022 Hardcore Engineering Inc.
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
import time from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(time.icon, {
  Team: { asset: ui.icon.Sun },
  Hashtag: { asset: ui.icon.Hash },
  Inbox: { asset: ui.icon.Tray },
  Calendar: { asset: ui.icon.Calendar },
  Flag: `${icons}#flag`,
  FilledFlag: `${icons}#flag-fill`,
  Planned: { asset: ui.icon.CheckCircle },
  All: { asset: ui.icon.Layers }
})
