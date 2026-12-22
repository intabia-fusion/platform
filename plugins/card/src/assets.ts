// Copyright © 2025 Hardcore Engineering Inc.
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

import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import card from './index'

// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(card.icon, {
  MasterTags: { asset: ui.icon.BulletList },
  MasterTag: { asset: ui.icon.Hash },
  Tags: { asset: ui.icon.BulletList },
  Tag: { asset: ui.icon.CheckCircle },
  Card: { asset: ui.icon.PanelRight },
  File: { asset: ui.icon.File },
  View: { asset: ui.icon.Table },
  Document: { asset: ui.icon.Document },
  Home: { asset: ui.icon.House },
  Space: { asset: ui.icon.Folder },
  Expand: { asset: ui.icon.OpenFile },
  Feed: { asset: ui.icon.TextAlignLeft },
  All: { asset: ui.icon.Layers },
  Duplicate: { asset: ui.icon.Copy },
  Lock: { asset: ui.icon.LockFill },
  Grid: { asset: ui.icon.Grid }
})
