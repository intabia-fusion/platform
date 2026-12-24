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

import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import workflow from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
loadAssets(workflow.icon, {
  Workflows: `${icons}#tree-structure`,
  Workflow: { asset: ui.icon.TreeNodes },
  Transition: { asset: ui.icon.Path },
  Check: { asset: ui.icon.Check },
  Screens: { asset: ui.icon.Windows },
  Screen: { asset: ui.icon.WindowText },
  ScreenTab: { asset: ui.icon.FolderLine },
  Action: { asset: ui.icon.Lightning },
  Editor: { asset: ui.icon.TextLinesSquare },
  Chart: { asset: ui.icon.Graph }
})
