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

import type { NotificationGroup, TxNotificationType } from '@hcengineering/notification'
import type { Class, Mixin, Ref } from '@hcengineering/core'
import type { Asset, IntlString, Plugin } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { Request, RequestDecisionComment, RequestPresenter } from './model'

export type { Request, RequestDecisionComment, RequestPresenter } from './model'

/**
 * @public
 */
export enum RequestStatus {
  Active = 'Active',
  Completed = 'Completed',
  Rejected = 'Rejected',
  Cancelled = 'Cancelled'
}

/**
 * @public
 */
export const requestId = 'request' as Plugin

/**
 * @public
 */
const request = plugin(requestId, {
  class: {
    Request: '' as Ref<Class<Request>>
  },
  mixin: {
    RequestDecisionComment: '' as Ref<Mixin<RequestDecisionComment>>,
    RequestPresenter: '' as Ref<Mixin<RequestPresenter>>
  },
  component: {
    RequestPresenter: '' as AnyComponent,
    RequestView: '' as AnyComponent,
    EditRequest: '' as AnyComponent,
    NotificationRequestView: '' as AnyComponent,
    RequestedChangedNotification: '' as AnyComponent
  },
  ids: {
    RequestNotificationGroup: '' as Ref<NotificationGroup>,
    CreateRequestNotification: '' as Ref<TxNotificationType>,
    RemoveRequestNotification: '' as Ref<TxNotificationType>
  },
  string: {
    Requests: '' as IntlString,
    Request: '' as IntlString,
    NewRequestNotification: '' as IntlString,
    CancelRequestNotification: '' as IntlString,
    Approve: '' as IntlString,
    Approved: '' as IntlString,
    CreatedRequest: '' as IntlString,
    Cancel: '' as IntlString,
    For: '' as IntlString,
    Change: '' as IntlString,
    Add: '' as IntlString,
    Remove: '' as IntlString,
    Completed: '' as IntlString,
    Reject: '' as IntlString,
    Rejected: '' as IntlString,
    Comment: '' as IntlString,
    PleaseTypeMessage: '' as IntlString,
    NoRequests: '' as IntlString,
    Cancelled: '' as IntlString,
    Status: '' as IntlString,
    Requested: '' as IntlString,
    NewRequest: '' as IntlString,
    CancelRequest: '' as IntlString
  },
  emailTemplate: {
    NewRequestNotificationText: '' as IntlString,
    NewRequestNotificationHtml: '' as IntlString,
    NewRequestNotificationSubject: '' as IntlString,
    CancelRequestNotificationText: '' as IntlString,
    CancelRequestNotificationHtml: '' as IntlString,
    CancelRequestNotificationSubject: '' as IntlString
  },
  icon: {
    Requests: '' as Asset,
    Approve: '' as Asset,
    Reject: '' as Asset
  }
})

export default request
