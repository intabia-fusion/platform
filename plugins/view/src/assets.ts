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
import core from '@hcengineering/core'
import view from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(view.icon, {
  Table: { asset: ui.icon.Table },
  List: { asset: ui.icon.BulletList },
  Delete: { asset: ui.icon.Trash },
  Move: { asset: ui.icon.ArrowsMove },
  MoreH: { asset: ui.icon.DotsHorizontal },
  Archive: { asset: ui.icon.Archive },
  Statuses: { asset: ui.icon.CircleGapDot },
  Open: { asset: ui.icon.OpenFile },
  Edit: { asset: ui.icon.PencilLine },
  CopyId: { asset: ui.icon.Clipboard },
  CopyLink: { asset: ui.icon.Link },
  Setting: { asset: ui.icon.Gear },
  ArrowRight: { asset: ui.icon.ArrowRight },
  Views: { asset: ui.icon.LayersFill },
  Pin: { asset: ui.icon.PushPin },
  Model: { asset: ui.icon.Hierarchy },
  DevModel: { asset: ui.icon.Code },
  Filter: { asset: ui.icon.Funnel },
  Configure: { asset: ui.icon.SlidersHorizontal },
  Star: { asset: ui.icon.Star },
  Eye: { asset: ui.icon.Eye },
  EyeCrossed: { asset: ui.icon.EyeSlash },
  Bubble: { asset: ui.icon.Bubble },
  CheckCircle: { asset: ui.icon.CheckCircle },
  Add: { asset: ui.icon.Plus },
  Image: { asset: ui.icon.Image },
  Table2: { asset: ui.icon.TableCells },
  CodeBlock: `${icons}#code-square`,
  MarkdownSource: `${icons}#code-slash`,
  SeparatorLine: { asset: ui.icon.Separator },
  TodoList: { asset: ui.icon.CheckSquare },
  Circle: { asset: ui.icon.Circle },
  Join: { asset: ui.icon.ArrowIn },
  Leave: { asset: ui.icon.ArrowOut },
  Copy: { asset: ui.icon.Copy },
  DetailsFilled: { asset: ui.icon.PanelRightFill },
  OpenInNewTab: { asset: ui.icon.ArrowSquareOut },
  Sidebar: { asset: ui.icon.ArrowInSquare },
  Translate: { asset: ui.icon.Translate },
  Undo: { asset: ui.icon.ArrowUturnLeft },
  Video: { asset: ui.icon.FilePlay },
  Audio: { asset: ui.icon.FilePlay },
  File: { asset: ui.icon.Document },
  PinTack: { asset: ui.icon.PushPinFill },
  Feather: { asset: ui.icon.Feather },
  MasterDetail: { asset: ui.icon.PanelLeft },
  Tree: `${icons}#tree`,
  Document: `${icons}#document`,
  Print: { asset: ui.icon.Document },
  AiStar: { asset: ui.icon.Sparkle }
})
loadAssets(core.icon, {
  TypeString: { asset: ui.icon.Separator },
  TypeBlob: { asset: ui.icon.File },
  TypeHyperlink: { asset: ui.icon.Link },
  TypeNumber: { asset: ui.icon.Hash },
  TypeMarkup: { asset: ui.icon.Document },
  TypeRank: { asset: ui.icon.ArrowUpLines },
  TypeRecord: { asset: ui.icon.Hierarchy },
  TypeBoolean: { asset: ui.icon.CheckCircle },
  TypeDate: { asset: ui.icon.Calendar },
  TypeRef: { asset: ui.icon.Link },
  TypeArray: { asset: ui.icon.BulletList },
  TypeEnumOf: { asset: ui.icon.BulletList },
  TypeCollection: { asset: ui.icon.Copy },
  TypePersonId: { asset: ui.icon.PersonCircle },
  Status: { asset: ui.icon.CircleQuarters },
  Time: { asset: ui.icon.Clock }
})
