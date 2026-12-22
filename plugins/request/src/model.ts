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

import activity from '@hcengineering/activity'
import type { Person } from '@hcengineering/contact'
import contact from '@hcengineering/contact'
import core, {
  type AttachedDoc,
  type Class,
  type Doc,
  type Timestamp,
  type Domain,
  type Ref,
  type Tx
} from '@hcengineering/core'
import {
  ArrOf,
  type Builder,
  Collection,
  defineCollaborators,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'
import chunter, { type ChatMessage } from '@hcengineering/chunter'
import view from '@hcengineering/view'
import { generateClassNotificationTypes } from '@hcengineering/notification/model'
import notification from '@hcengineering/notification'
import { type AnyComponent } from '@hcengineering/platform/ui'
import request, { type RequestStatus } from './index'

export const DOMAIN_REQUEST = 'request' as Domain

/** @public */
export interface Request extends AttachedDoc {}
@Type(request.class.Request, core.class.AttachedDoc, DOMAIN_REQUEST)
@UX(request.string.Request, request.icon.Requests)
export abstract class Request {
  @Prop(ArrOf(TypeRef(contact.class.Person)), request.string.Requested)
  // @Index(IndexKind.Indexed)
  declare requested: Ref<Person>[]

  @Prop(ArrOf(TypeRef(contact.class.Person)), request.string.Approved)
  @ReadOnly()
  declare approved: Ref<Person>[]

  declare approvedDates?: Timestamp[]

  declare requiredApprovesCount: number

  @Prop(TypeString(), request.string.Status)
  // @Index(IndexKind.Indexed)
  declare status: RequestStatus

  declare tx: Tx
  declare rejectedTx?: Tx

  @Prop(TypeRef(contact.class.Person), request.string.Rejected)
  @ReadOnly()
  declare rejected?: Ref<Person>

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number
}

/** @public */
export interface RequestDecisionComment extends ChatMessage {}
@Mixin(request.mixin.RequestDecisionComment, chunter.class.ChatMessage)
export abstract class RequestDecisionComment {}

/** @public */
export interface RequestPresenter extends Class<Doc> {}
@Mixin(request.mixin.RequestPresenter, core.class.Class)
export abstract class RequestPresenter {
  declare presenter: AnyComponent
}

export function createModel (builder: Builder): void {
  builder.createModel(Request, RequestDecisionComment, RequestPresenter)

  builder.mixin(request.class.Request, core.class.Class, activity.mixin.IgnoreActivity, {})

  builder.mixin(request.class.Request, core.class.Class, view.mixin.ObjectEditor, {
    editor: request.component.EditRequest
  })

  builder.mixin(request.class.Request, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: request.component.RequestPresenter
  })

  builder.mixin(request.class.Request, core.class.Class, notification.mixin.NotificationObjectPresenter, {
    presenter: request.component.NotificationRequestView
  })

  builder.mixin(request.class.Request, core.class.Class, request.mixin.RequestPresenter, {
    presenter: request.component.RequestView
  })

  defineCollaborators(builder, request.class.Request, { fields: ['requested', 'createdBy'] })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: request.string.Requests,
      icon: request.icon.Requests,
      objectClass: request.class.Request
    },
    request.ids.RequestNotificationGroup
  )

  builder.createDoc(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      hidden: false,
      objectClass: request.class.Request,
      txClasses: [core.class.TxCreateDoc, core.class.TxUpdateDoc],
      field: 'requested',
      generated: false,
      group: request.ids.RequestNotificationGroup,
      label: request.string.NewRequest,
      notifyAuthor: true,
      defaultEnabled: true,
      templates: {
        text: request.emailTemplate.NewRequestNotificationText,
        html: request.emailTemplate.NewRequestNotificationHtml,
        subject: request.emailTemplate.NewRequestNotificationSubject
      }
    },
    request.ids.CreateRequestNotification
  )

  builder.createDoc(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      hidden: false,
      objectClass: request.class.Request,
      txClasses: [core.class.TxUpdateDoc],
      field: 'requested',
      generated: false,
      group: request.ids.RequestNotificationGroup,
      label: request.string.CancelRequest,
      notifyAuthor: true,
      defaultEnabled: true,
      templates: {
        text: request.emailTemplate.CancelRequestNotificationText,
        html: request.emailTemplate.CancelRequestNotificationHtml,
        subject: request.emailTemplate.CancelRequestNotificationSubject
      }
    },
    request.ids.RemoveRequestNotification
  )

  builder.createDoc(notification.class.ActivityNotificationViewlet, core.space.Model, {
    messageMatch: {
      _class: activity.class.DocUpdateMessage,
      objectClass: request.class.Request,
      action: 'update',
      'attributeUpdates.attrKey': 'requested'
    },
    presenter: request.component.RequestedChangedNotification
  })

  generateClassNotificationTypes(
    builder,
    request.class.Request,
    request.ids.RequestNotificationGroup,
    ['requested'],
    ['comments']
  )

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_REQUEST,
    disabled: [
      { _class: 1 },
      { space: 1 },
      { modifiedBy: 1 },
      { modifiedOn: 1 },
      { createdBy: 1 },
      { createdOn: 1 },
      { attachedTo: 1 },
      { attachedToClass: 1 },
      { status: 1 },
      { requested: 1 }
    ]
  })
}
