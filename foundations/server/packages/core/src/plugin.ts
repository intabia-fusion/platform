//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import serverCore from '@hcengineering/core/server-model'
import type { Class, Mixin, Ref } from '@hcengineering/core'
import type { ObjectDDParticipant, SearchPresenter, Trigger } from './types'

export { serverCoreId } from '@hcengineering/core/server-model'

export default serverCore as Omit<typeof serverCore, 'class' | 'mixin'> & {
  class: { Trigger: Ref<Class<Trigger>> }
  mixin: {
    ObjectDDParticipant: Ref<ObjectDDParticipant>
    SearchPresenter: Ref<Mixin<SearchPresenter>>
  }
}
