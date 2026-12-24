//
// Copyright © 2024 Hardcore Engineering Inc.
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
import { testManagementPlugin as testManagement } from './plugin'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(testManagement.icon, {
  TestCase: { asset: ui.icon.Document },
  TestManagementApplication: { asset: ui.icon.Hierarchy },
  TestManagement: { asset: ui.icon.Document },
  TestManagementVersion: { asset: ui.icon.Document },
  TestCases: { asset: ui.icon.Document },
  Home: { asset: ui.icon.HouseFill },
  Estimation: { asset: ui.icon.Document },
  TestSuite: { asset: ui.icon.FolderTab },
  TestProject: { asset: ui.icon.Briefcase },
  TestSuites: { asset: ui.icon.FolderTab },
  TestRuns: { asset: ui.icon.BriefcasePlay },
  RedCircle: `${icons}#red-circle`,
  Document: { asset: ui.icon.Document },
  StatusDraft: `${icons}#status-draft`,
  StatusReview: `${icons}#status-review`,
  StatusReviewComments: `${icons}#status-review-comments`,
  StatusApproved: `${icons}#status-approved`,
  StatusRejected: `${icons}#status-canceled`,
  TestLibrary: { asset: ui.icon.Books },
  TestResult: { asset: ui.icon.ListCheck },
  StatusNonTested: `${icons}#status-untested`,
  StatusBlocked: `${icons}#status-blocked`,
  StatusPassed: { asset: ui.icon.CheckCircleFill },
  StatusFailed: { asset: ui.icon.CrossCircleFill },
  Run: { asset: ui.icon.PlayFill },
  TestPlans: { asset: ui.icon.Clipboard }
})
