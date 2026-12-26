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
import type { Client, Class, Doc, Ref, Timestamp, IntegrationKind } from '@hcengineering/core'
import { MessageNotificationType, NotificationProvider, type NotificationGroup } from '@hcengineering/notification'
import type { IntlString, Metadata, Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { Action } from '@hcengineering/view'
import type { Handler, IntegrationType } from '@hcengineering/setting'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { Message, NewMessage, SharedMessages } from './model'

export type { Message, NewMessage, SharedMessages } from './model'

/**
 * @public
 */
export interface BaseMessage extends Doc {
  replyTo?: string
  to: string
  subject: string
  content: string
  copy?: string[]
  attachments?: number
}

export * from './analytics'

/**
 * @public
 */
export interface SharedMessage extends Doc {
  messageId: string
  subject: string
  content: string
  sender: string
  receiver: string
  incoming: boolean
  textContent: string
  attachments?: number
  copy?: string[]
  sendOn: Timestamp
}

/**
 * @public
 */
export const gmailIntegrationKind = 'gmail' as IntegrationKind

/**
 * @public
 */
export interface GmailSyncState {
  status: string
  email: string
  totalMessages: number | null | undefined
  lastSynchronization?: Date | null
  error?: string
  isConfigured?: boolean
}

/**
 * @public
 */
export const gmailId = 'gmail' as Plugin

export default plugin(gmailId, {
  function: {
    HasEmail: '' as Resource<(doc?: Doc | Doc[] | undefined) => Promise<boolean>>,
    MessageTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    IsEmailNotificationsAvailable: '' as Resource<() => boolean>
  },
  activity: {
    GmailSharedMessage: '' as AnyComponent,
    GmailWriteMessage: '' as AnyComponent
  },
  action: {
    WriteEmail: '' as Ref<Action<Doc, any>>
  },
  component: {
    Main: '' as AnyComponent,
    Connect: '' as AnyComponent,
    IconGmail: '' as AnyComponent,
    NewMessages: '' as AnyComponent,
    Configure: '' as AnyComponent,
    IntegrationState: '' as AnyComponent
  },
  string: {
    From: '' as IntlString,
    To: '' as IntlString,
    EmailNotificationsDescription: '' as IntlString,
    Copy: '' as IntlString,
    MessagesSelected: '' as IntlString,
    PublishSelected: '' as IntlString,
    CreateMessage: '' as IntlString,
    ShareMessages: '' as IntlString,
    Connect: '' as IntlString,
    RedirectGoogle: '' as IntlString,
    ConnectGmail: '' as IntlString,
    Reply: '' as IntlString,
    Subject: '' as IntlString,
    Send: '' as IntlString,
    Resend: '' as IntlString,
    NewMessage: '' as IntlString,
    NewMessageTo: '' as IntlString,
    Cancel: '' as IntlString,
    SubjectPlaceholder: '' as IntlString,
    CopyPlaceholder: '' as IntlString,
    WriteEmail: '' as IntlString,
    Shared: '' as IntlString,
    AvailableTo: '' as IntlString,
    Email: '' as IntlString,
    HaveWrittenEmail: '' as IntlString,
    NewIncomingMessage: '' as IntlString,
    GooglePrivacy: '' as IntlString,
    FailedToConnect: '' as IntlString,
    TotalMessages: '' as IntlString,
    Configure: '' as IntlString,
    GmailSpace: '' as IntlString,
    PersonSpaceInfo: '' as IntlString,
    SharedSpaceInfo: '' as IntlString,
    ConfigurationRequired: '' as IntlString,
    MessageID: '' as IntlString,
    IntegrationLabel: '' as IntlString,
    IntegrationDescription: '' as IntlString,
    SharedMessages: '' as IntlString,
    SharedMessage: '' as IntlString,
    ReplyTo: '' as IntlString,
    Message: '' as IntlString,
    Messages: '' as IntlString,
    Incoming: '' as IntlString,
    Status: '' as IntlString,
    EmailPlaceholder: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString
  },
  integrationType: {
    Gmail: '' as Ref<IntegrationType>
  },
  handler: {
    DisconnectHandler: '' as Handler,
    DisconnectAllHandler: '' as Handler
  },
  class: {
    Message: '' as Ref<Class<Message>>,
    NewMessage: '' as Ref<Class<NewMessage>>,
    SharedMessages: '' as Ref<Class<SharedMessages>>,
    SharedMessage: '' as Ref<Class<SharedMessage>>
  },
  ids: {
    EmailNotification: '' as Ref<MessageNotificationType>,
    EmailNotificationGroup: '' as Ref<NotificationGroup>,
    GmailSharedMessageActivityViewlet: '' as Ref<DocUpdateMessageViewlet>,
    GmailWriteMessageActivityViewlet: '' as Ref<DocUpdateMessageViewlet>
  },
  metadata: {
    GmailURL: '' as Metadata<string>
  },
  providers: {
    EmailNotificationProvider: '' as Ref<NotificationProvider>
  }
})
