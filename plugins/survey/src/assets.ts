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
import survey from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(survey.icon, {
  Application: { asset: ui.icon.PencilLine },
  Info: { asset: ui.icon.InfoCircle },
  Poll: `${icons}#poll`,
  Question: `${icons}#question`,
  QuestionKindString: `${icons}#textbox`,
  QuestionKindOption: { asset: ui.icon.CircleDot },
  QuestionKindOptions: { asset: ui.icon.CheckSquare },
  Survey: { asset: ui.icon.ListSquares },
  Submit: { asset: ui.icon.CheckSquare },
  QuestionIsMandatory: `${icons}#asterisk`,
  QuestionHasCustomOption: { asset: ui.icon.Star },
  ValidateFail: { asset: ui.icon.ExclamationCircle }
})
