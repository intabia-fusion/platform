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

import activity from '@hcengineering/activity'
import contact, { type ChannelItem } from '@hcengineering/contact'
import core, {
  type AttachedDoc,
  type Domain,
  IndexKind,
  type Timestamp,
  type Type as CoreType
} from '@hcengineering/core'
import {
  ArrOf,
  type Builder,
  Collection,
  Index,
  Type,
  Prop,
  TypeBoolean,
  TypeString,
  TypeTimestamp,
  UX
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import setting from '@hcengineering/setting'
import telegram, { type SharedTelegramMessage, telegramIntegrationKind } from './index'
import templates from '@hcengineering/templates'
import view from '@hcengineering/view'

import notification, { type MessageNotificationType } from '@hcengineering/notification'
import chunter from '@hcengineering/chunter'
import love from '@hcengineering/love'

export const DOMAIN_TELEGRAM = 'telegram' as Domain

function TypeSharedMessage (): CoreType<SharedTelegramMessage> {
  return { _class: telegram.class.SharedMessage, label: telegram.string.SharedMessage }
}

export interface TelegramMessage extends ChannelItem {}
@Type(telegram.class.Message, core.class.AttachedDoc, DOMAIN_TELEGRAM)
export abstract class TelegramMessage {
  @Prop(TypeString(), telegram.string.Content)
  @Index(IndexKind.FullText)
  declare content: string

  @Prop(TypeBoolean(), telegram.string.Incoming)
  declare incoming: boolean

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(TypeTimestamp(), core.string.Modified)
  declare sendOn: Timestamp
}

export interface NewTelegramMessage extends AttachedDoc {}
@Type(telegram.class.NewMessage, core.class.AttachedDoc, DOMAIN_TELEGRAM)
@UX(telegram.string.NewMessage)
export abstract class NewTelegramMessage {
  @Prop(TypeString(), telegram.string.Content)
  @Index(IndexKind.FullText)
  declare content: string

  @Prop(TypeString(), telegram.string.Status)
  declare status: 'new' | 'sent'

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number
}

export interface SharedTelegramMessages extends AttachedDoc {}
@Type(telegram.class.SharedMessages, core.class.AttachedDoc, DOMAIN_TELEGRAM)
@UX(telegram.string.SharedMessages)
export abstract class SharedTelegramMessages {
  @Prop(ArrOf(TypeSharedMessage()), telegram.string.Messages)
  declare messages: SharedTelegramMessage[]
}

export function createModel (builder: Builder): void {
  builder.createModel(TelegramMessage, SharedTelegramMessages, NewTelegramMessage)

  builder.mixin(telegram.class.Message, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: telegram.component.MessagePresenter
  })

  builder.createDoc(
    templates.class.TemplateField,
    core.space.Model,
    {
      label: telegram.string.Telegram,
      category: contact.templateFieldCategory.CurrentEmployee,
      func: telegram.function.GetCurrentEmployeeTG
    },
    telegram.templateField.CurrentEmployeeTelegram
  )

  builder.createDoc(
    templates.class.TemplateField,
    core.space.Model,
    {
      label: telegram.string.Telegram,
      category: setting.templateFieldCategory.Integration,
      func: telegram.function.GetIntegrationOwnerTG
    },
    telegram.templateField.IntegrationOwnerTG
  )

  builder.createDoc(
    activity.class.DocUpdateMessageViewlet,
    core.space.Model,
    {
      objectClass: telegram.class.Message,
      action: 'create',
      icon: contact.icon.Telegram,
      component: telegram.activity.TelegramMessageCreated,
      label: telegram.string.SharedMessage
    },
    telegram.ids.TelegramMessageCreatedActivityViewlet
  )

  builder.createDoc(
    contact.class.ChannelProvider,
    core.space.Model,
    {
      label: telegram.string.Telegram,
      icon: contact.icon.Telegram,
      placeholder: contact.string.AtPlaceHolder,
      presenter: telegram.component.Chat,
      integrationType: telegram.integrationType.Telegram
    },
    contact.channelProvider.Telegram
  )

  builder.createDoc(
    setting.class.IntegrationType,
    core.space.Model,
    {
      label: telegram.string.Telegram,
      description: telegram.string.TelegramIntegrationDesc,
      descriptionComponent: telegram.component.TelegramIntegrationDescription,
      icon: telegram.component.IconTelegram,
      allowMultiple: true,
      createComponent: telegram.component.Connect,
      reconnectComponent: telegram.component.Reconnect,
      configureComponent: telegram.component.Configure,
      stateComponent: telegram.component.StateComponent,
      onDisconnect: telegram.handler.DisconnectHandler,
      onDisconnectAll: telegram.handler.DisconnectAllHandler,
      kind: telegramIntegrationKind
    },
    telegram.integrationType.Telegram
  )

  builder.createDoc(
    activity.class.DocUpdateMessageViewlet,
    core.space.Model,
    {
      objectClass: telegram.class.SharedMessages,
      action: 'create',
      icon: contact.icon.Telegram,
      component: telegram.component.SharedMessages,
      label: telegram.string.SharedMessages,
      hideIfRemoved: true
    },
    telegram.ids.TelegramMessageSharedActivityViewlet
  )

  builder.createDoc(core.class.FullTextSearchContext, core.space.Model, {
    toClass: telegram.class.Message
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_TELEGRAM,
    disabled: [
      { _class: 1 },
      { space: 1 },
      { modifiedBy: 1 },
      { attachedToClass: 1 },
      { createdBy: 1 },
      { createdOn: 1 },
      { createdOn: -1 }
    ]
  })

  defineNotifications(builder)
}

function defineNotifications (builder: Builder): void {
  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: telegram.string.Telegram,
      icon: contact.icon.Telegram
    },
    telegram.ids.NotificationGroup
  )

  builder.createDoc(
    notification.class.NotificationProvider,
    core.space.Model,
    {
      label: telegram.string.Telegram,
      icon: contact.icon.Telegram,
      depends: notification.providers.InboxNotificationProvider,
      defaultEnabled: false,
      canDisable: true,
      description: telegram.string.TelegramNotificationDescription,
      presenter: telegram.component.NotificationProviderPresenter,
      order: 400,
      isAvailableFn: telegram.function.IsTelegramNotificationsAvailable
    },
    telegram.providers.TelegramNotificationProvider
  )

  builder.createDoc<MessageNotificationType>(
    notification.class.MessageNotificationType,
    core.space.Model,
    {
      label: telegram.string.NewMessage,
      generated: false,
      notifyAuthor: true,
      hidden: false,
      messageClass: activity.class.DocUpdateMessage,
      objectClass: telegram.class.Message,
      attachedToClass: telegram.class.Message,
      group: telegram.ids.NotificationGroup,
      defaultEnabled: false
    },
    telegram.ids.NewMessageNotification
  )

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: notification.providers.InboxNotificationProvider,
    ignoredTypes: [],
    enabledTypes: [telegram.ids.NewMessageNotification]
  })

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: telegram.providers.TelegramNotificationProvider,
    ignoredTypes: [
      telegram.ids.NewMessageNotification,
      activity.ids.AddReactionNotification,
      love.ids.MeetingMinutesChatNotification
    ],
    enabledTypes: [chunter.ids.DMNotification, chunter.ids.ChannelNotification, chunter.ids.ThreadNotification]
  })
}
