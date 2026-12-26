//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2022, 2023, 2024 Hardcore Engineering Inc.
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
import textEditor from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(textEditor.icon, {
  Header1: `${icons}#header1`,
  Header2: `${icons}#header2`,
  Header3: `${icons}#header3`,
  Underline: `${icons}#underline`,
  Strikethrough: `${icons}#strikethrough`,
  Bold: `${icons}#bold`,
  Italic: `${icons}#italic`,
  Link: { asset: ui.icon.Link },
  ListNumber: `${icons}#listNumber`,
  ListBullet: { asset: ui.icon.BulletList },
  ListTodo: `${icons}#listTodo`,
  Quote: `${icons}#quote`,
  Code: { asset: ui.icon.Code },
  CodeBlock: `${icons}#codeBlock`,
  TableProps: `${icons}#tableProps`,
  AlignLeft: `${icons}#alignLeft`,
  AlignCenter: `${icons}#alignCenter`,
  AlignRight: `${icons}#alignRight`,
  MoreH: { asset: ui.icon.DotsHorizontal },
  Expand: { asset: ui.icon.OpenFile },
  ScaleOut: { asset: ui.icon.ArrowsOut },
  Download: { asset: ui.icon.Download },
  Note: `${icons}#note`,
  Comment: { asset: ui.icon.Bubbles },
  SelectTable: { asset: ui.icon.ArrowsMove },
  MergeCells: `${icons}#union`,
  SplitCells: `${icons}#divide`,
  Brush: `${icons}#brush`,
  TextStyle: `${icons}#textStyle`,
  LinkPreview: { asset: ui.icon.Link },
  Refresh: { asset: ui.icon.ArrowsClockwise },
  ShowDiff: `${icons}#showDiff`,
  SeeOriginalData: { asset: ui.icon.Eye },
  EmbedPreview: `${icons}#linkEmbed`
})
