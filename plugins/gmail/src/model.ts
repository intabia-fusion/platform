//
// Copyright © 2022 Hardcore Engineering Inc.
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

import activity from '@hcengineering/activity'
import attachment from '@hcengineering/attachment'
import contact, { type Channel, type ChannelItem } from '@hcengineering/contact'
import core, {
  type AttachedDoc,
  type Class,
  type Domain,
  IndexKind,
  type PersonId,
  type Ref,
  type Timestamp,
  type Type as CoreType
} from '@hcengineering/core'
import love from '@hcengineering/love'
import {
  ArrOf,
  type Builder,
  Collection,
  Index,
  Prop,
  Type,
  TypeBoolean,
  TypeString,
  TypeTimestamp,
  UX
} from '@hcengineering/model'
import notification, { type MessageNotificationType } from '@hcengineering/notification'
import setting from '@hcengineering/setting'
import view from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import gmail, { gmailIntegrationKind, type BaseMessage, type SharedMessage } from './index'

export const DOMAIN_GMAIL = 'gmail' as Domain

function TypeSharedMessage (): CoreType<SharedMessage> {
  return { _class: gmail.class.SharedMessage, label: gmail.string.SharedMessage }
}

/** @public */
export interface Message extends BaseMessage, ChannelItem {}
@Type(gmail.class.Message, core.class.AttachedDoc, DOMAIN_GMAIL)
export abstract class Message {
  declare attachedTo: Ref<Channel>
  declare attachedToClass: Ref<Class<Channel>>

  @Prop(TypeString(), gmail.string.MessageID)
  declare messageId: string

  @Prop(TypeString(), gmail.string.ReplyTo)
  @Index(IndexKind.FullText)
  declare replyTo?: string

  @Prop(TypeString(), gmail.string.From)
  @Index(IndexKind.FullText)
  declare from: string

  @Prop(TypeString(), gmail.string.To)
  @Index(IndexKind.FullText)
  declare to: string

  @Prop(TypeString(), gmail.string.Subject)
  @Index(IndexKind.FullText)
  declare subject: string

  @Prop(TypeString(), gmail.string.Message)
  @Index(IndexKind.FullText)
  declare content: string

  @Prop(TypeString(), gmail.string.Message)
  @Index(IndexKind.FullText)
  declare textContent: string

  @Prop(ArrOf(TypeString()), gmail.string.Copy)
  declare copy?: string[]

  @Prop(TypeBoolean(), gmail.string.Incoming)
  declare incoming: boolean

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(TypeTimestamp(), core.string.Modified)
  declare sendOn: Timestamp
}

/** @public */
export interface NewMessage extends BaseMessage {}
@Type(gmail.class.NewMessage, core.class.Doc, DOMAIN_GMAIL)
@UX(gmail.string.NewMessage)
export abstract class NewMessage {
  declare from?: PersonId

  @Prop(TypeString(), gmail.string.ReplyTo)
  @Index(IndexKind.FullText)
  declare replyTo?: string

  @Prop(TypeString(), gmail.string.To)
  @Index(IndexKind.FullText)
  declare to: string

  @Prop(TypeString(), gmail.string.Subject)
  @Index(IndexKind.FullText)
  declare subject: string

  @Prop(TypeString(), gmail.string.Message)
  @Index(IndexKind.FullText)
  declare content: string

  @Prop(TypeString(), gmail.string.Status)
  declare status: 'new' | 'sent' | 'error'

  @Prop(TypeString(), gmail.string.Status)
  declare error?: string

  @Prop(ArrOf(TypeString()), gmail.string.Copy)
  declare copy?: string[]

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number
}

/** @public */
export interface SharedMessages extends AttachedDoc {}
@Type(gmail.class.SharedMessages, core.class.AttachedDoc, DOMAIN_GMAIL)
export abstract class SharedMessages {
  @Prop(ArrOf(TypeSharedMessage()), gmail.string.Messages)
  declare messages: SharedMessage[]
}

export function createModel (builder: Builder): void {
  builder.createModel(Message, SharedMessages, NewMessage)

  builder.createDoc(
    contact.class.ChannelProvider,
    core.space.Model,
    {
      label: gmail.string.Email,
      icon: contact.icon.Email,
      placeholder: gmail.string.EmailPlaceholder,
      presenter: gmail.component.Main,
      integrationType: gmail.integrationType.Gmail
    },
    contact.channelProvider.Email
  )

  builder.createDoc(
    setting.class.IntegrationType,
    core.space.Model,
    {
      label: gmail.string.IntegrationLabel,
      description: gmail.string.IntegrationDescription,
      icon: gmail.component.IconGmail,
      allowMultiple: true,
      createComponent: gmail.component.Connect,
      onDisconnect: gmail.handler.DisconnectHandler,
      onDisconnectAll: gmail.handler.DisconnectAllHandler,
      reconnectComponent: gmail.component.Connect,
      configureComponent: gmail.component.Configure,
      stateComponent: gmail.component.IntegrationState,
      kind: gmailIntegrationKind
    },
    gmail.integrationType.Gmail
  )

  builder.createDoc(
    activity.class.DocUpdateMessageViewlet,
    core.space.Model,
    {
      objectClass: gmail.class.Message,
      icon: contact.icon.Email,
      action: 'create',
      component: gmail.activity.GmailWriteMessage,
      label: gmail.string.HaveWrittenEmail
    },
    gmail.ids.GmailWriteMessageActivityViewlet
  )

  builder.createDoc(
    activity.class.DocUpdateMessageViewlet,
    core.space.Model,
    {
      objectClass: gmail.class.SharedMessages,
      icon: contact.icon.Email,
      action: 'create',
      component: gmail.activity.GmailSharedMessage,
      label: gmail.string.SharedMessages,
      hideIfRemoved: true
    },
    gmail.ids.GmailSharedMessageActivityViewlet
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: gmail.component.NewMessages,
        element: 'float',
        fillProps: {
          _objects: 'value'
        }
      },
      label: gmail.string.WriteEmail,
      icon: contact.icon.Email,
      visibilityTester: gmail.function.HasEmail,
      input: 'any',
      category: contact.category.Contact,
      target: contact.class.Contact,
      context: {
        mode: ['context', 'browser']
      }
    },
    gmail.action.WriteEmail
  )

  builder.createDoc(core.class.FullTextSearchContext, core.space.Model, {
    toClass: gmail.class.Message
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_GMAIL,
    disabled: [
      { _class: 1 },
      { createdOn: -1 },
      { space: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { attachedToClass: 1 },
      { createdOn: -1 },
      { modifiedOn: 1 }
    ]
  })

  builder.mixin(gmail.class.Message, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: gmail.function.MessageTitleProvider
  })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: gmail.string.Email,
      icon: contact.icon.Email
    },
    gmail.ids.EmailNotificationGroup
  )

  builder.createDoc<MessageNotificationType>(
    notification.class.MessageNotificationType,
    core.space.Model,
    {
      label: gmail.string.NewMessage,
      generated: false,
      hidden: false,
      messageClass: activity.class.DocUpdateMessage,
      match: {
        action: 'create',
        objectClass: gmail.class.Message
      },
      objectClass: gmail.class.Message,
      attachedToClass: gmail.class.Message,
      group: gmail.ids.EmailNotificationGroup,
      notifyAuthor: true,
      defaultEnabled: false
    },
    gmail.ids.EmailNotification
  )

  builder.createDoc(
    notification.class.NotificationProvider,
    core.space.Model,
    {
      icon: contact.icon.EmailLine,
      label: gmail.string.Email,
      description: gmail.string.EmailNotificationsDescription,
      defaultEnabled: true,
      canDisable: true,
      depends: notification.providers.InboxNotificationProvider,
      order: 300,
      // A letter goes only for what is still unread an hour later; the person can change the hour.
      holdMs: 60 * 60 * 1000,
      presenter: notification.component.ProviderEmailPreferences,
      isAvailableFn: gmail.function.IsEmailNotificationsAvailable
    },
    gmail.providers.EmailNotificationProvider
  )

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: notification.providers.InboxNotificationProvider,
    ignoredTypes: [],
    enabledTypes: [gmail.ids.EmailNotification]
  })

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: gmail.providers.EmailNotificationProvider,
    ignoredTypes: [
      gmail.ids.EmailNotification,
      activity.ids.AddReactionNotification,
      love.ids.MeetingMinutesChatNotification
    ],
    enabledTypes: []
  })
}
