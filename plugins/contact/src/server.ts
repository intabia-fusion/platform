//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2022 Hardcore Engineering Inc.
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
import type { SearchPresenterProvider } from '@hcengineering/core/server-model'

/**
 * @public
 */
export const serverContactId = 'server-contact' as Plugin

/**
 * @public
 */
export default plugin(serverContactId, {
  trigger: {
    OnContactDelete: '' as Resource<unknown>,
    OnChannelUpdate: '' as Resource<unknown>,
    OnEmployeeCreate: '' as Resource<unknown>,
    OnTypedSpaceCreate: '' as Resource<unknown>,
    OnPersonCreate: '' as Resource<unknown>,
    OnSpaceTypeMembers: '' as Resource<unknown>,
    ManageCollaboratorsTrigger: '' as Resource<unknown>
  },
  function: {
    PersonUrlPresenter: '' as Resource<unknown>,
    PersonTitlePresenter: '' as Resource<unknown>,
    OrganizationUrlPresenter: '' as Resource<unknown>,
    ContactIconPresenter: '' as Resource<unknown>,
    CollaboratorTitlePresenter: '' as Resource<unknown>,

    ContactNameProvider: '' as Resource<SearchPresenterProvider>,
    GetCurrentEmployeeName: '' as Resource<unknown>,
    GetCurrentEmployeeEmail: '' as Resource<unknown>,
    GetContactName: '' as Resource<unknown>,
    GetCurrentEmployeePosition: '' as Resource<unknown>,
    GetContactFirstName: '' as Resource<unknown>,
    GetContactLastName: '' as Resource<unknown>
  }
})
