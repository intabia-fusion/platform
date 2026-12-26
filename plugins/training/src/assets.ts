//
// Copyright © 2023 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//

import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import training from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(training.icon, {
  Cancel: { asset: ui.icon.CrossCircle },
  Duplicate: { asset: ui.icon.Copy },
  Release: { asset: ui.icon.CheckCircleFill },
  Retry: { asset: ui.icon.ArrowClockwise },
  Training: { asset: ui.icon.NotebookQuestion },
  TrainingApplication: { asset: ui.icon.GraduationCap },
  TrainingRequest: { asset: ui.icon.NotebookArrows },
  TrainingAttempt: { asset: ui.icon.ListCheck },
  ViewAllTrainings: { asset: ui.icon.NotebookQuestion },
  ViewIncomingRequests: { asset: ui.icon.Tray },
  ViewMyResults: `${icons}#chart-line-up`,
  ViewMyTrainings: { asset: ui.icon.GraduationCap },
  ViewSentRequests: { asset: ui.icon.PaperPlaneRight },
  ViewTraineesResults: { asset: ui.icon.ListCheck }
})
