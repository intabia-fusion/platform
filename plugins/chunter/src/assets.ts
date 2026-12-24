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

import chunter from './index'
import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(chunter.icon, {
  Chunter: { asset: ui.icon.Bubble },
  Hashtag: { asset: ui.icon.Hash },
  Thread: { asset: ui.icon.Bubbles },
  Lock: { asset: ui.icon.Lock },
  ChannelBrowser: `${icons}#hash-search`,
  ChunterBrowser: { asset: ui.icon.DatabaseSearch },
  Copy: { asset: ui.icon.Copy },
  Messages: { asset: ui.icon.Bubbles },
  Bookmarks: { asset: ui.icon.Bookmarks },
  Report: { asset: ui.icon.ExclamationCircle },
  Download: { asset: ui.icon.Download }
})
