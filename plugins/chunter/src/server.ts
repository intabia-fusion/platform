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

import type { Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { SearchFacetsProvider, SearchPresenterProvider } from '@hcengineering/core/server-model'

export const serverChunterId = 'server-chunter' as Plugin

export default plugin(serverChunterId, {
  trigger: {
    ChunterTrigger: '' as Resource<unknown>,
    OnUserStatus: '' as Resource<unknown>,
    OnCollaboratorAdded: '' as Resource<unknown>,
    OnChatDocRemoved: '' as Resource<unknown>,
    OnCollaboratorRemoved: '' as Resource<unknown>,
    OnPersonNameChanged: '' as Resource<unknown>,
    OnChannelJoin: '' as Resource<unknown>,
    OnContentReport: '' as Resource<unknown>,
    OnReportedMessageRemoved: '' as Resource<unknown>
  },
  function: {
    CommentRemove: '' as Resource<unknown>,
    ChannelUrlPresenter: '' as Resource<unknown>,
    ChannelTitlePresenter: '' as Resource<unknown>,
    DirectTitlePresenter: '' as Resource<unknown>,
    DirectLabelPresenter: '' as Resource<unknown>,
    ChatSearchTitleProvider: '' as Resource<SearchPresenterProvider>,
    ChannelIconPresenter: '' as Resource<unknown>,
    DirectIconPresenter: '' as Resource<unknown>,
    DirectPropsPresenter: '' as Resource<unknown>,
    ChatMessageSearchTitleProvider: '' as Resource<SearchPresenterProvider>,
    ChatMessageSearchFacets: '' as Resource<SearchFacetsProvider>,
    JoinChannelTypeMatch: '' as Resource<unknown>
  }
})
