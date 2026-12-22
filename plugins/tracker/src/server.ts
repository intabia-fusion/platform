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

import { plugin, type Plugin, type Resource } from '@hcengineering/platform'

export const serverTrackerId = 'server-tracker' as Plugin

export default plugin(serverTrackerId, {
  function: {
    IssueIdentifierPresenter: '' as Resource<unknown>,
    IssueUrlPresenter: '' as Resource<unknown>,
    IssueNotificationContentProvider: '' as Resource<unknown>,
    IssueLinkIdProvider: '' as Resource<unknown>,
    IssueIconPresenter: '' as Resource<unknown>,
    IssueStatusPresenter: '' as Resource<unknown>,
    IssuePriorityPresenter: '' as Resource<unknown>,
    EstimationPresenter: '' as Resource<unknown>,
    TimeSpendReportTitlePresenter: '' as Resource<unknown>
  },
  trigger: {
    OnProjectTypeStatusesChanged: '' as Resource<unknown>,
    OnIssueUpdate: '' as Resource<unknown>,
    OnComponentRemove: '' as Resource<unknown>,
    OnProjectRemove: '' as Resource<unknown>
  }
})
