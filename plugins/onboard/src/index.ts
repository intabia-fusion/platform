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

import type { Plugin, IntlString, StatusCode } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'

/** @public */
export const onboardId = 'onboard' as Plugin

export default plugin(onboardId, {
  status: {
    RequiredField: '' as StatusCode<{ field: string }>,
    FieldsDoNotMatch: '' as StatusCode<{ field: string, field2: string }>,
    ConnectingToServer: '' as StatusCode
  },
  string: {
    CreateWorkspace: '' as IntlString,
    LastName: '' as IntlString,
    FirstName: '' as IntlString,
    Workspace: '' as IntlString,
    FillInProfile: '' as IntlString,
    SetUpPassword: '' as IntlString,
    Next: '' as IntlString,
    Skip: '' as IntlString,
    SignUpCompleted: '' as IntlString,
    StartUsingHuly: '' as IntlString
  },
  component: {
    OnboardApp: '' as AnyComponent
  }
})
