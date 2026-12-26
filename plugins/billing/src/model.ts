//
// Copyright © 2024-2025 Hardcore Engineering Inc.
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

import { type Builder } from '@hcengineering/model'
import core, { AccountRole } from '@hcengineering/core'
import setting from '@hcengineering/setting'
import billing from './index'
import presentation from '@hcengineering/view/presentation'
import workbench from '@hcengineering/workbench'

export { billingId } from './index'
export { billing as default }

export function createModel (builder: Builder): void {
  builder.createDoc(setting.class.WorkspaceSettingCategory, core.space.Model, {
    name: 'billing',
    label: billing.string.Billing,
    icon: billing.icon.Billing,
    component: billing.component.Settings,
    group: 'settings-editor',
    role: AccountRole.Owner,
    feature: 'billing',
    order: 920
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: workbench.extensions.WorkbenchExtensions,
    component: billing.component.WorkbenchExtension
  })
}
