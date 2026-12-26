//
// Copyright @ 2024 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//

import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import questions from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(questions.icon, {
  ArrowDown: { asset: ui.icon.ArrowDown },
  ArrowUp: { asset: ui.icon.ArrowUp },
  Assessment: { asset: ui.icon.CheckCircle },
  Drag: { asset: ui.icon.GripVertical },
  Duplicate: { asset: ui.icon.Copy },
  Failed: { asset: ui.icon.CrossCircleFill },
  MiniDrag: { asset: ui.icon.DotsSixVertical },
  Passed: { asset: ui.icon.CheckCircleFill },
  Question: { asset: ui.icon.QuestionCircle },
  RadioButton: `${icons}#dot`
})
