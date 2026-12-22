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
import task from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(task.icon, {
  Task: { asset: ui.icon.CheckSquare },
  Kanban: { asset: ui.icon.Kanban },
  TodoCheck: { asset: ui.icon.CheckCircle },
  TodoUnCheck: { asset: ui.icon.Circle },
  ManageTemplates: { asset: ui.icon.CircleGapDot },
  TaskState: { asset: ui.icon.CircleGapDot },
  Dashboard: `${icons}#chart-bar-square`,
  TypeHierarchy: { asset: ui.icon.Graph },
  Export: { asset: ui.icon.CubeArrowRight },
  Import: { asset: ui.icon.CubeArrowLeft }
})
