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

import hr from './index'
import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
loadAssets(hr.icon, {
  HR: { asset: ui.icon.PersonRefresh },
  Department: { asset: ui.icon.Hierarchy },
  Structure: { asset: ui.icon.Hierarchy },
  Members: { asset: ui.icon.PeopleGroup },
  Vacation: `${icons}#palm`,
  Sick: `${icons}#pill`,
  PTO: `${icons}#sun-fill`,
  PTO2: `${icons}#sun-half`,
  Overtime: `${icons}#clock-fill-ring`,
  Overtime2: `${icons}#clock-fill`,
  Remote: `${icons}#person-tie`
})
