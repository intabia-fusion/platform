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

import { Class, Doc, type Domain, Mixin, Ref } from '@hcengineering/core'
import type { Asset, IntlString, Metadata, Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { IntegrationType } from '@hcengineering/view/presentation'
import type { AnyComponent, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { Application, LocationData } from '@hcengineering/workbench'
import { Action, type ActionCategory, type ViewAction } from '@hcengineering/view'

import {
  ActivityNotificationViewlet,
  AppPushNotification,
  DocNotificationSetting,
  DocNotifyContext,
  MessageNotificationType,
  NotificationAppearancePreference,
  NotificationContextPresenter,
  NotificationGroup,
  NotificationObjectPresenter,
  NotificationPreferencesGroup,
  NotificationPreview,
  NotificationProvider,
  NotificationProviderDefaults,
  NotificationProviderSetting,
  NotificationsClientFactory,
  NotificationType,
  NotificationTypeSetting,
  NotifyFunc,
  PushSubscriptionSetting,
  ReadState,
  TxNotificationType,
  PushSubscription,
  ReadNotificationAction,
  ReadAllNotificationAction,
  ClearAllNotificationAction,
  InboxChangeEvent,
  CreateNotificationAction
} from './types'

export type * from './types'
export * from './utils'
export * from './pushDecision'
export * from './collapse'

export const DOMAIN_DOC_NOTIFY = 'notification-dnc' as Domain
export const DOMAIN_USER_NOTIFY = 'notification-user' as Domain
export const DOMAIN_READ_STATE = 'notification-read-state' as Domain

export const notificationId = 'notification' as Plugin

const notification = plugin(notificationId, {
  groups: {},
  actionImpl: {
    Unsubscribe: '' as ViewAction,
    ReadNotifyContext: '' as ViewAction,
    RemoveDocNotifyContext: '' as ViewAction,
    ClearAll: '' as ViewAction,
    ReadAll: '' as ViewAction,
    EditDocNotifications: '' as ViewAction
  },
  category: {
    Notification: '' as Ref<ActionCategory>
  },
  app: {
    Notification: '' as Ref<Application>,
    Inbox: '' as Ref<Application>
  },
  mixin: {
    NotificationObjectPresenter: '' as Ref<Mixin<NotificationObjectPresenter>>,
    NotificationPreview: '' as Ref<Mixin<NotificationPreview>>,
    NotificationContextPresenter: '' as Ref<Mixin<NotificationContextPresenter>>
  },
  class: {
    NotificationType: '' as Ref<Class<NotificationType>>,
    MessageNotificationType: '' as Ref<Class<MessageNotificationType>>,
    TxNotificationType: '' as Ref<Class<TxNotificationType>>,

    AppPushNotification: '' as Ref<Class<AppPushNotification>>,
    PushSubscription: '' as Ref<Class<PushSubscription>>,
    PushSubscriptionSetting: '' as Ref<Class<PushSubscriptionSetting>>,
    NotificationGroup: '' as Ref<Class<NotificationGroup>>,
    NotificationPreferencesGroup: '' as Ref<Class<NotificationPreferencesGroup>>,
    DocNotifyContext: '' as Ref<Class<DocNotifyContext>>,

    ActivityNotificationViewlet: '' as Ref<Class<ActivityNotificationViewlet>>,

    NotificationProvider: '' as Ref<Class<NotificationProvider>>,
    NotificationTypeSetting: '' as Ref<Class<NotificationTypeSetting>>,
    NotificationProviderSetting: '' as Ref<Class<NotificationProviderSetting>>,
    NotificationProviderDefaults: '' as Ref<Mixin<NotificationProviderDefaults>>,

    ReadState: '' as Ref<Class<ReadState>>,
    NotificationAppearancePreference: '' as Ref<Class<NotificationAppearancePreference>>,
    DocNotificationSetting: '' as Ref<Class<DocNotificationSetting>>,
    ReadNotificationAction: '' as Ref<Class<ReadNotificationAction>>,
    ReadAllNotificationAction: '' as Ref<Class<ReadAllNotificationAction>>,
    ClearAllNotificationAction: '' as Ref<Class<ClearAllNotificationAction>>,
    InboxChangeEvent: '' as Ref<Class<InboxChangeEvent>>,
    CreateNotificationAction: '' as Ref<Class<CreateNotificationAction>>
  },
  ids: {
    NotificationSettings: '' as Ref<Doc>,
    NotificationGroup: '' as Ref<NotificationGroup>,
    NotificationAppearancePreferencesGroup: '' as Ref<NotificationPreferencesGroup>,
    MeAddedInCollaboratorsNotification: '' as Ref<MessageNotificationType>,
    MeRemovedFromCollaboratorsNotification: '' as Ref<MessageNotificationType>,
    MentionNotificationType: '' as Ref<TxNotificationType>
  },
  metadata: {
    PushPublicKey: '' as Metadata<string>
  },
  providers: {
    InboxNotificationProvider: '' as Ref<NotificationProvider>,
    PushNotificationProvider: '' as Ref<NotificationProvider>,
    SoundNotificationProvider: '' as Ref<NotificationProvider>
  },
  integrationType: {
    MobileApp: '' as Ref<IntegrationType>
  },
  component: {
    Inbox: '' as AnyComponent,
    NotificationPresenter: '' as AnyComponent,
    CollaboratorsChanged: '' as AnyComponent,
    DocNotifyContextPresenter: '' as AnyComponent,
    GeneralPreferencesGroup: '' as AnyComponent,
    WebpushesPreferencesPresenter: '' as AnyComponent,
    ProviderHoldPreferences: '' as AnyComponent,
    ProviderEmailPreferences: '' as AnyComponent,
    EmailPreferencesPopup: '' as AnyComponent,
    MutePopup: '' as AnyComponent,
    NotificationAppearancePreferencesPresenter: '' as AnyComponent,
    NotificationSettings: '' as AnyComponent
  },
  action: {
    ReadNotifyContext: '' as Ref<Action>,
    RemoveDocNotifyContext: '' as Ref<Action>,
    Unsubscribe: '' as Ref<Action>,
    ClearAll: '' as Ref<Action>,
    ReadAll: '' as Ref<Action>
  },
  icon: {
    Notifications: '' as Asset,
    Inbox: '' as Asset,
    BellCrossed: '' as Asset,
    Appearance: '' as Asset,
    Webpushes: '' as Asset
  },
  sound: {
    InboxNotification: '' as Asset
  },
  string: {
    Appearance: '' as IntlString,
    Notification: '' as IntlString,
    Notifications: '' as IntlString,
    DontTrack: '' as IntlString,
    Inbox: '' as IntlString,
    CommonNotificationTitle: '' as IntlString,
    CommonNotificationTitleWithIdentifier: '' as IntlString,
    MessageNotificationBody: '' as IntlString,
    UpdateNotificationBody: '' as IntlString,
    ChangedCollaborators: '' as IntlString,
    NewCollaborators: '' as IntlString,
    RemovedCollaborators: '' as IntlString,
    Edited: '' as IntlString,
    Pinned: '' as IntlString,
    All: '' as IntlString,
    ClearAll: '' as IntlString,
    MarkReadAll: '' as IntlString,
    RemoveAllConfirmationTitle: '' as IntlString,
    RemoveAllConfirmationMessage: '' as IntlString,
    ReadAllConfirmationTitle: '' as IntlString,
    ReadAllConfirmationMessage: '' as IntlString,
    UnsubscribeConfirmationTitle: '' as IntlString,
    UnsubscribeConfirmationMessage: '' as IntlString,
    UnsubscribeSpaceConfirmationTitle: '' as IntlString,
    UnsubscribeSpaceConfirmationMessage: '' as IntlString,
    YouAddedCollaborators: '' as IntlString,
    YouRemovedCollaborators: '' as IntlString,
    Push: '' as IntlString,
    HasNewNotifications: '' as IntlString,
    UnreadNotificationsCount: '' as IntlString,
    General: '' as IntlString,
    InboxNotificationsDescription: '' as IntlString,
    PushNotificationsDescription: '' as IntlString,
    CommonNotificationCollectionAdded: '' as IntlString,
    CommonNotificationCollectionRemoved: '' as IntlString,
    SoundNotificationsDescription: '' as IntlString,
    Sound: '' as IntlString,
    NoAccessToObject: '' as IntlString,
    ViewIn: '' as IntlString,
    Clear: '' as IntlString,
    YouAddedAsCollaborator: '' as IntlString,
    YouRemovedFromCollaborators: '' as IntlString,
    Webpushes: '' as IntlString,
    HoldLabel: '' as IntlString,
    HoldMinutes: '' as IntlString,
    HoldHours: '' as IntlString,
    LettersGoTo: '' as IntlString,
    NoVerifiedEmail: '' as IntlString,
    Configure: '' as IntlString,
    EmailHoldHint: '' as IntlString,
    UnknownDevice: '' as IntlString,
    RemoveWebpush: '' as IntlString,
    WebpushRemoveConfirm: '' as IntlString,
    Value: '' as IntlString,
    Current: '' as IntlString,
    PushOnDesktop: '' as IntlString,
    AlreadySubscribed: '' as IntlString,
    PushNotConfigured: '' as IntlString,
    PushNotSupported: '' as IntlString,
    PushDenied: '' as IntlString,
    PushSubscribeError: '' as IntlString,
    PushSubscribeErrorPermissionDenied: '' as IntlString,
    PushSubscribeErrorNetwork: '' as IntlString,
    PushSubscribeErrorNotSupported: '' as IntlString,
    PushSubscribeErrorDefault: '' as IntlString,
    Subscribe: '' as IntlString,
    AllNotifications: '' as IntlString,
    JustMentions: '' as IntlString,
    Mute: '' as IntlString,
    EditNotifications: '' as IntlString,
    AddMeInCollaborators: '' as IntlString,
    RemoveMeFromCollaborators: '' as IntlString,
    ShowChatBadge: '' as IntlString,
    Clearing: '' as IntlString,
    Reading: '' as IntlString,
    NoNotifications: '' as IntlString,
    Track: '' as IntlString,
    Remove: '' as IntlString,
    RemoveAll: '' as IntlString,
    MarkAsRead: '' as IntlString,
    MarkAllAsRead: '' as IntlString,
    Change: '' as IntlString,
    AddedRemoved: '' as IntlString,
    YouHaveJoinedTheConversation: '' as IntlString,
    ChangeCollaborators: '' as IntlString,
    Activity: '' as IntlString,
    People: '' as IntlString,
    Read: '' as IntlString,
    Unread: '' as IntlString,
    Unreads: '' as IntlString,
    EnablePush: '' as IntlString,
    NotificationBlockedInBrowser: '' as IntlString,
    ReactedToYourMessage: '' as IntlString,
    PlatformNotification: '' as IntlString,
    EmailNotification: '' as IntlString,
    Archive: '' as IntlString,
    MarkAsUnread: '' as IntlString,
    Message: '' as IntlString,
    StarDocument: '' as IntlString,
    UnstarDocument: '' as IntlString,
    Unsubscribe: '' as IntlString
  },
  emailTemplate: {
    MeAddedInCollaboratorsNotificationText: '' as IntlString,
    MeAddedInCollaboratorsNotificationHtml: '' as IntlString,
    MeAddedInCollaboratorsNotificationSubject: '' as IntlString,
    MeRemovedFromCollaboratorsNotificationText: '' as IntlString,
    MeRemovedFromCollaboratorsNotificationHtml: '' as IntlString,
    MeRemovedFromCollaboratorsNotificationSubject: '' as IntlString,
    MentionNotificationText: '' as IntlString,
    MentionNotificationHtml: '' as IntlString,
    MentionNotificationSubject: '' as IntlString,
    GeneratedNotificationText: '' as IntlString,
    GeneratedNotificationHtml: '' as IntlString,
    GeneratedNotificationSubject: '' as IntlString
  },
  function: {
    Notify: '' as Resource<NotifyFunc>,
    CheckWebPushPermission: '' as Resource<(value: boolean) => Promise<boolean>>,
    GetNotificationsClient: '' as Resource<NotificationsClientFactory>,
    EditDocNotificationsVisibilityTester: '' as Resource<(doc: Doc | Doc[] | undefined) => Promise<boolean>>,
    CanReadNotifyContext: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    LocationDataResolver: '' as Resource<(loc: Location) => Promise<LocationData>>
  },
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>
  }
})

export default notification
