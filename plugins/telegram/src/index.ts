//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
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

import type { DocUpdateMessageViewlet } from '@hcengineering/activity'
import { Class, Doc, IntegrationKind, Ref, Timestamp } from '@hcengineering/core'
import { MessageNotificationType, NotificationProvider, type NotificationGroup } from '@hcengineering/notification'
import type { Asset, IntlString, Metadata, Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { Handler, IntegrationType } from '@hcengineering/setting'
import { TemplateField, type TemplateFieldFunc } from '@hcengineering/templates'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { TelegramMessage, NewTelegramMessage, SharedTelegramMessages } from './model'

export type { TelegramMessage, NewTelegramMessage, SharedTelegramMessages } from './model'

/**
 * @public
 */
export interface BaseTelegramMessage extends Doc {
  content: string
  attachments?: number
}

/**
 * @public
 */
export interface SharedTelegramMessage extends BaseTelegramMessage {
  incoming: boolean
  sender: string
  sendOn: Timestamp
}

/**
 * @public
 */
export const telegramIntegrationKind = 'hulygram' as IntegrationKind

/**
 * @public
 */
export const telegramId = 'telegram' as Plugin

export default plugin(telegramId, {
  activity: {
    TelegramMessageCreated: '' as AnyComponent
  },
  function: {
    GetCurrentEmployeeTG: '' as Resource<TemplateFieldFunc>,
    GetIntegrationOwnerTG: '' as Resource<TemplateFieldFunc>,
    IsTelegramNotificationsAvailable: '' as Resource<() => boolean>
  },
  component: {
    Chat: '' as AnyComponent,
    Connect: '' as AnyComponent,
    Reconnect: '' as AnyComponent,
    Configure: '' as AnyComponent,
    IconTelegram: '' as AnyComponent,
    SharedMessages: '' as AnyComponent,
    StateComponent: '' as AnyComponent,
    MessagePresenter: '' as AnyComponent,
    NotificationProviderPresenter: '' as AnyComponent,
    TelegramIntegrationDescription: '' as AnyComponent
  },
  integrationType: {
    Telegram: '' as Ref<IntegrationType>
  },
  handler: {
    DisconnectHandler: '' as Handler,
    DisconnectAllHandler: '' as Handler
  },
  ids: {
    NewMessageNotification: '' as Ref<MessageNotificationType>,
    NotificationGroup: '' as Ref<NotificationGroup>,
    TelegramMessageSharedActivityViewlet: '' as Ref<DocUpdateMessageViewlet>,
    TelegramMessageCreatedActivityViewlet: '' as Ref<DocUpdateMessageViewlet>
  },
  class: {
    Message: '' as Ref<Class<TelegramMessage>>,
    NewMessage: '' as Ref<Class<NewTelegramMessage>>,
    SharedMessage: '' as Ref<Class<SharedTelegramMessage>>,
    SharedMessages: '' as Ref<Class<SharedTelegramMessages>>
  },
  templateField: {
    CurrentEmployeeTelegram: '' as Ref<TemplateField>,
    IntegrationOwnerTG: '' as Ref<TemplateField>
  },
  metadata: {
    TelegramURL: '' as Metadata<string>,
    BotUrl: '' as Metadata<string>
  },
  providers: {
    TelegramNotificationProvider: '' as Ref<NotificationProvider>
  },
  string: {
    BotDescription: '' as IntlString,
    BotShortDescription: '' as IntlString,
    WelcomeMessage: '' as IntlString,
    TestMessage: '' as IntlString,
    ConnectMessage: '' as IntlString,
    StopMessage: '' as IntlString,
    StartBot: '' as IntlString,
    ConnectAccount: '' as IntlString,
    ShowCommandsDetails: '' as IntlString,
    TurnNotificationsOff: '' as IntlString,
    ConnectedDescriptionHtml: '' as IntlString,
    AccountAlreadyConnectedHtml: '' as IntlString,
    AccountConnectedHtml: '' as IntlString,
    AccountAlreadyConnected: '' as IntlString,
    InvalidCode: '' as IntlString,
    SomethingWentWrong: '' as IntlString,
    Configure: '' as IntlString,
    ConnectTelegramBot: '' as IntlString,
    DisconnectMessage: '' as IntlString,
    SyncAllChannels: '' as IntlString,
    SyncStarredChannels: '' as IntlString,
    TelegramIntegrationDesc: '' as IntlString,
    TelegramIntegrationDesc2: '' as IntlString,
    ToSetupNotification: '' as IntlString,
    TelegramNotificationPath: '' as IntlString,
    Loading: '' as IntlString,
    IntegrationConnected: '' as IntlString,

    Disconnect: '' as IntlString,
    Next: '' as IntlString,
    Back: '' as IntlString,
    Connect: '' as IntlString,
    Connecting: '' as IntlString,
    ConnectFull: '' as IntlString,
    Password: '' as IntlString,
    Phone: '' as IntlString,
    PhonePlaceholder: '' as IntlString,
    PhoneDescr: '' as IntlString,
    PasswordDescr: '' as IntlString,
    CodeDescr: '' as IntlString,
    Cancel: '' as IntlString,
    Share: '' as IntlString,
    PublishSelected: '' as IntlString,
    MessagesSelected: '' as IntlString,
    ConnectBotInfoStart: '' as IntlString,
    ConnectBotInfoEnd: '' as IntlString,
    ConnectBotError: '' as IntlString,
    TestConnection: '' as IntlString,
    Connected: '' as IntlString,
    Public: '' as IntlString,
    Private: '' as IntlString,
    TotalChannels: '' as IntlString,
    SyncedChannels: '' as IntlString,
    SyncEnabled: '' as IntlString,
    SyncDisabled: '' as IntlString,
    SelectAll: '' as IntlString,
    Selected: '' as IntlString,
    EnableSync: '' as IntlString,
    DisableSync: '' as IntlString,
    SelectAccess: '' as IntlString,
    ConfigureIntegration: '' as IntlString,
    Apply: '' as IntlString,

    // Filter categories
    Type: '' as IntlString,
    SyncMode: '' as IntlString,
    Access: '' as IntlString,

    // Filter options
    User: '' as IntlString,
    Group: '' as IntlString,
    Channel: '' as IntlString,

    // Actions
    Actions: '' as IntlString,
    SelectAllAction: '' as IntlString,
    UnselectAllAction: '' as IntlString,
    EnableSynchronization: '' as IntlString,
    DisableSynchronization: '' as IntlString,
    SetPublicAccess: '' as IntlString,
    SetPrivateAccess: '' as IntlString,

    // Search and empty state messages
    NoChannelsFound: '' as IntlString,
    TryAdjustingSearch: '' as IntlString,
    ClearSearch: '' as IntlString,
    NoChannelsAvailable: '' as IntlString,
    EnableSyncToConfigure: '' as IntlString,
    ServiceIsUnavailable: '' as IntlString,
    AccessCannotBeChanged: '' as IntlString,
    IncorrectPhoneOrCode: '' as IntlString,
    UnknownError: '' as IntlString,
    SharedMessages: '' as IntlString,
    SharedMessage: '' as IntlString,
    Content: '' as IntlString,
    Incoming: '' as IntlString,
    Messages: '' as IntlString,
    Telegram: '' as IntlString,
    Status: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString,
    NewMessage: '' as IntlString,
    NewIncomingMessage: '' as IntlString,
    TelegramNotificationDescription: '' as IntlString
  },
  icon: {
    Shared: '' as Asset,
    Locked: '' as Asset,
    User: '' as Asset,
    Channel: '' as Asset,
    Group: '' as Asset
  }
})
