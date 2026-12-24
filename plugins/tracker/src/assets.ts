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

import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import tracker from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(tracker.icon, {
  TrackerApplication: { asset: ui.icon.CheckSquare },
  Component: { asset: ui.icon.Diamond },
  Issue: { asset: ui.icon.CheckSquare },
  Subissue: `${icons}#sub-issue`,
  Relations: { asset: ui.icon.ArrowsLeftRight },
  MyIssues: { asset: ui.icon.Crosshair },
  Views: { asset: ui.icon.LayersFill },
  Issues: { asset: ui.icon.CheckSquare },
  Components: { asset: ui.icon.Diamond },
  NewIssue: { asset: ui.icon.PencilLine },
  Home: { asset: ui.icon.HouseFill },
  // Unused in code, but projects may still store it: the project icon picker offered it in 2023-2025.
  RedCircle: `${icons}#red-circle`,
  Labels: { asset: ui.icon.Tags },
  DueDate: { asset: ui.icon.Clock },
  Parent: `${icons}#parent-issue`, // TODO: add icon
  UnsetParent: `${icons}#unset-parent-issue`,
  Milestone: { asset: ui.icon.Signpost },
  IssueTemplates: { asset: ui.icon.Layout },
  Start: { asset: ui.icon.PlayFill },
  Stop: { asset: ui.icon.SquareFill },

  CategoryBacklog: { asset: ui.icon.CircleQuarters },
  CategoryCompleted: { asset: ui.icon.CheckCircleFill },
  CategoryCanceled: { asset: ui.icon.CrossCircleFill },
  PriorityNoPriority: `${icons}#priority-nopriority`,
  PriorityUrgent: `${icons}#priority-urgent`,
  PriorityHigh: `${icons}#priority-high`,
  PriorityMedium: `${icons}#priority-medium`,
  PriorityLow: `${icons}#priority-low`,
  Priority: `${icons}#priority`,

  MilestoneStatusPlanned: `${icons}#component-status-planned`,
  MilestoneStatusInProgress: `${icons}#component-status-in-progress`,
  MilestoneStatusCompleted: `${icons}#component-status-completed`,
  MilestoneStatusCanceled: `${icons}#component-status-canceled`,

  CopyBranch: { asset: ui.icon.TextAaSquare },
  Duplicate: { asset: ui.icon.CopyPlus },
  TimeReport: { asset: ui.icon.Clock },
  Estimation: { asset: ui.icon.CircleHalfFill },
  Export: { asset: ui.icon.CloudDownload },
  More: { asset: ui.icon.DotsHorizontal },
  TimeReportDay: `${icons}#person-clock`
})
