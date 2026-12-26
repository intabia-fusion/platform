//
// Copyright © 2023 Hardcore Engineering Inc.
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

import type { Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'

/**
 * @public
 */
export const serverDocumentsId = 'server-documents' as Plugin

/**
 * @public
 */
export default plugin(serverDocumentsId, {
  trigger: {
    OnDocEnteredNonActionableState: '' as Resource<unknown>,
    OnDocPlannedEffectiveDateChanged: '' as Resource<unknown>,
    OnDocApprovalRequestApproved: '' as Resource<unknown>,
    OnDocHasBecomeEffective: '' as Resource<unknown>,
    OnDocTitleChanged: '' as Resource<unknown>
  },
  function: {
    ControlledDocumentUrlPresenter: '' as Resource<unknown>,
    DocumentIdentifierPresenter: '' as Resource<unknown>,
    CoAuthorsTypeMatch: '' as Resource<unknown>
  }
})
