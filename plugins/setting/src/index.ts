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

import type { TClassifierOrder as ClassifierOrder } from './model'
import type {
  Blob,
  Class,
  Configuration,
  Doc,
  Mixin,
  Ref,
  Space,
  AccountUuid,
  Domain,
  Timestamp
} from '@hcengineering/core'
import type { IntegrationType, SettingsCategory, NotificationGroup } from '@hcengineering/view/presentation'
import { type Metadata, type Plugin, Asset, IntlString, Resource, plugin } from '@hcengineering/platform'

import type { DocUpdateMessageViewlet } from '@hcengineering/activity'
import type { MessageNotificationType } from '@hcengineering/notification'
import type { Widget } from '@hcengineering/workbench'
import type { Action as ViewActionRef, ActionCategory, ViewAction } from '@hcengineering/view'
import { TemplateField, TemplateFieldCategory, type TemplateFieldFunc } from '@hcengineering/templates'
import type { AnyComponent } from '@hcengineering/platform/ui'

import { SpaceTypeCreator, SpaceTypeEditor } from './spaceTypeEditor'
import type { WebhookIncomingRule, WebhookMissHistory, WebhookMissSpace } from './webhookRules'

export type { Handler, IntegrationType, SettingsCategory } from '@hcengineering/view/presentation'
export type * from './spaceTypeEditor'
export * from './utils'
export * from './analytics'
export * from './webhookSecret'
export * from './webhookRules'

export const DOMAIN_SETTING = 'setting' as Domain

/**
 * @public
 */
export interface Integration extends Doc {
  type: Ref<IntegrationType>
  disabled: boolean
  value: string
  error?: IntlString | null
  shared?: AccountUuid[]
}

/**
 * @public
 */
export interface Editable extends Class<Doc> {
  value: boolean // true is editable, false is not
}

/**
 * @public
 *
 * Mixin to allow delete of Custom classes.
 */
export type UserMixin = Class<Doc>

/**
 * @public
 *
 * Mixin to keep ordering of classifiers (mixins) in the class editor.
 */
export type { TClassifierOrder as ClassifierOrder } from './model'

/**
 * @public
 *
 * Extends the attribute delete confirmation: `component` gets `attribute` and lists the documents
 * that refer to it and will be cleaned up along with it; renders nothing when there are none.
 */
export interface AttributeUsageProvider extends Doc {
  component: AnyComponent
}

/**
 * @public
 */
export interface InviteSettings extends Configuration {
  expirationTime: number
  limit: number
}

/**
 * @public
 */
export interface OfficeSettings extends Configuration {
  defaultStartWithTranscription: boolean
  defaultStartWithRecording: boolean
  defaultStartPrivate: boolean
}

/**
 * @public
 */
export interface WorkspaceSetting extends Doc {
  icon?: Ref<Blob> | null
}

export enum IntegrationError {
  EMAIL_IS_ALREADY_USED = 'EMAIL_IS_ALREADY_USED'
}

/**
 * @public
 * One signing secret. Up to two may be active on an endpoint at once, for rotation without downtime.
 */
export interface WebhookSecretEntry {
  id: string
  secret: string
  createdOn: Timestamp
}

/**
 * @public
 * A registered outgoing webhook recipient. Delivery worker reads/writes this via REST from the
 * transactor - it never loads the workspace model directly (see docs/memory/webhook_ingest_pod.md).
 */
export interface WebhookEndpoint extends Doc {
  url: string
  /** Shown instead of the raw URL wherever the endpoint is named - several endpoints on one host
   * are unreadable otherwise, and the auto-disable mail has nothing to call them by. */
  name?: string
  description?: string
  /** Domain event names this endpoint subscribes to, e.g. 'issue.created'. */
  events: string[]
  /** Oldest first; all active secrets sign each delivery, so a receiver can rotate without downtime. */
  secrets: WebhookSecretEntry[]
  enabled: boolean
  /** Whitelist. Empty means every non-private space: a private one is exported only when listed here,
   * so configuring an endpoint never hands out content its owner cannot read themselves. */
  spaces?: Ref<Space>[]
  /** Consecutive delivery failures since the last success; auto-disables the endpoint past a threshold. */
  failureCount: number
  lastDeliveryOn?: Timestamp
  lastError?: string
}

/**
 * @public
 * Domain event names outgoing webhooks can subscribe to - the single source of truth shared with
 * pod-webhook's eventTable.ts (its domainRules[].type is typed against this union, so the two
 * can't drift apart) and with the UI's event checkboxes.
 */
export const webhookEventTypes = [
  'issue.created',
  'issue.status_changed',
  'issue.assigned',
  'issue.commented',
  'issue.time_reported',
  'issue.time_report_updated',
  'message.posted',
  'document.created'
] as const

/**
 * @public
 */
export type WebhookEventType = (typeof webhookEventTypes)[number]

/**
 * @public
 * One example delivery body per event, shown in the settings dialog so the receiver's author sees
 * the exact shape. `data` keys must match eventTable.ts's dataFields - a pod-webhook test asserts it.
 */
export const webhookEventSamples: Record<WebhookEventType, Record<string, unknown>> = {
  'issue.created': {
    action: 'create',
    type: 'issue.created',
    // Refs a receiver cannot use are sent as the tokens the ingest API accepts back: a person is an
    // email, a status and a priority are names, and every object carries its front link.
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/tracker/FUSIO-123',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c91',
      identifier: 'FUSIO-123',
      title: 'Payment webhook retries indefinitely',
      status: 'In Progress',
      assignee: 'assignee@example.com',
      priority: 'urgent'
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  // `data.identifier` is present only if pod-webhook still has this issue's create cached in-process
  // (see the cache note in txTranslator.ts) - unknown after a restart, same as `updatedFrom`. Without
  // it there is no issue link either: the front resolves an issue by its identifier.
  'issue.status_changed': {
    action: 'update',
    type: 'issue.status_changed',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/tracker/FUSIO-123',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c91',
      identifier: 'FUSIO-123',
      status: 'In Progress'
    },
    updatedFrom: {
      status: 'Todo'
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  'issue.assigned': {
    action: 'update',
    type: 'issue.assigned',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/tracker/FUSIO-123',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c91',
      identifier: 'FUSIO-123',
      assignee: 'assignee@example.com'
    },
    updatedFrom: {
      assignee: null
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  'issue.commented': {
    action: 'create',
    type: 'issue.commented',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/tracker/FUSIO-123',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c95',
      issue: 'FUSIO-123',
      message: 'Reproduced on staging, looking into the retry loop now.'
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  'issue.time_reported': {
    action: 'create',
    type: 'issue.time_reported',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/tracker/FUSIO-123',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c98',
      // The issue identifier `issue:time_report` takes as its `issue`, and the report id it takes as
      // `id` to update this very report later.
      issue: 'FUSIO-123',
      employee: 'assignee@example.com',
      date: 1789084800000,
      value: 2.5,
      description: 'Investigated the retry loop'
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  'issue.time_report_updated': {
    action: 'update',
    type: 'issue.time_report_updated',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/tracker/FUSIO-123',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c98',
      issue: 'FUSIO-123',
      value: 3.5
    },
    updatedFrom: {
      value: 2.5
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  'message.posted': {
    action: 'create',
    type: 'message.posted',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/chunter/64f10a1b2c3d4e5f6a7b8c90|chunter:class:Channel',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c96',
      // The id `chat:post` takes as its `space`, so an answer can go straight back to this channel.
      channel: '64f10a1b2c3d4e5f6a7b8c90',
      channelName: 'general',
      message: 'Deploy finished, all green.'
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  },
  'document.created': {
    action: 'create',
    type: 'document.created',
    actor: 'author@example.com',
    actorUrl: 'https://fusion.example.com/workbench/acme/contact/64f10a1b2c3d4e5f6a7b8c8f',
    url: 'https://fusion.example.com/workbench/acme/document/q3-roadmap-64f10a1b2c3d4e5f6a7b8c97',
    data: {
      id: '64f10a1b2c3d4e5f6a7b8c97',
      title: 'Q3 Roadmap'
    },
    organizationId: '9c858f36-6b1a-4d3a-8f2e-1a2b3c4d5e6f'
  }
}

/**
 * @public
 * One HTTP delivery attempt's outcome, kept for the endpoint's "recent deliveries" list. Bounded
 * per endpoint (oldest trimmed on write, see pod-webhook's delivery.ts) - a debugging aid, not the
 * source of truth for endpoint health (that's WebhookEndpoint.failureCount/lastError).
 */
export interface WebhookDelivery extends Doc {
  endpoint: Ref<WebhookEndpoint>
  deliveryId: string
  attempt: number
  /** HTTP status on a completed request; absent for a network/SSRF error (see `error`). */
  status?: number
  /** Set on failure only - either a transport error message or `http <status>` for a non-2xx. */
  error?: string
}

/**
 * @public
 * A message counter, one doc per (direction, target, type). Kept as its own satellite doc rather than
 * a `Record<type, number>` field on WebhookEndpoint/an API key - `$inc` only writes flat top-level
 * numeric properties (see docs/memory/webhook_outgoing_delivery.md), a map field would need a
 * read-modify-write and lose increments under concurrent deliveries.
 */
export interface WebhookStat extends Doc {
  direction: 'in' | 'out'
  /** keyId for an incoming stat, Ref<WebhookEndpoint> for an outgoing one. */
  target: string
  /** ApiKeyOperation for incoming, WebhookEventType for outgoing. */
  type: string
  count: number
  lastOn: Timestamp
}

/**
 * @public
 */
export const settingId = 'setting' as Plugin

export default plugin(settingId, {
  function: {
    GetValue: '' as Resource<TemplateFieldFunc>,
    GetOwnerFirstName: '' as Resource<TemplateFieldFunc>,
    GetOwnerLastName: '' as Resource<TemplateFieldFunc>,
    GetOwnerPosition: '' as Resource<TemplateFieldFunc>
  },
  actionImpl: {
    DeleteMixin: '' as ViewAction<Record<string, any>>
  },
  action: {
    CreateMixin: '' as Ref<ViewActionRef<Doc, any>>,
    DeleteMixin: '' as Ref<ViewActionRef>
  },
  category: {
    Settings: '' as Ref<ActionCategory>
  },
  space: {
    WebhookMissHistory: '' as Ref<WebhookMissSpace>
  },
  ids: {
    SettingApp: '' as Ref<Doc>,
    Profile: '' as Ref<Doc>,
    Password: '' as Ref<Doc>,
    Setting: '' as Ref<Doc>,
    Integrations: '' as Ref<Doc>,
    Relations: '' as Ref<Doc>,
    Support: '' as Ref<Doc>,
    Privacy: '' as Ref<Doc>,
    Terms: '' as Ref<Doc>,
    ClassSetting: '' as Ref<Doc>,
    General: '' as Ref<Doc>,
    Members: '' as Ref<Doc>,
    InviteSettings: '' as Ref<Doc>,
    WorkspaceSetting: '' as Ref<Doc>,
    ManageSpaces: '' as Ref<Doc>,
    Spaces: '' as Ref<Doc>,
    Backup: '' as Ref<Doc>,
    ApiKeys: '' as Ref<Doc>,
    Export: '' as Ref<Doc>,
    OfficeSettings: '' as Ref<Doc>,
    SidebarMenuSettings: '' as Ref<Doc>,
    DisablePermissionsConfiguration: '' as Ref<Configuration>,
    Mailboxes: '' as Ref<Doc>,
    SettingsWidget: '' as Ref<Widget>,
    EnumSetting: '' as Ref<Doc>,
    Configure: '' as Ref<Doc>,
    SettingNotificationGroup: '' as Ref<NotificationGroup>,
    IntegrationDisabledNotification: '' as Ref<MessageNotificationType>,
    UpdateIntegrationActivityViewlet: '' as Ref<DocUpdateMessageViewlet>
  },
  mixin: {
    Editable: '' as Ref<Mixin<Editable>>,
    UserMixin: '' as Ref<Mixin<UserMixin>>,
    ClassifierOrder: '' as Ref<Mixin<ClassifierOrder>>,
    SpaceTypeEditor: '' as Ref<Mixin<SpaceTypeEditor>>,
    SpaceTypeCreator: '' as Ref<Mixin<SpaceTypeCreator>>
  },
  class: {
    SettingsCategory: '' as Ref<Class<SettingsCategory>>,
    WorkspaceSettingCategory: '' as Ref<Class<SettingsCategory>>,
    Integration: '' as Ref<Class<Integration>>,
    IntegrationType: '' as Ref<Class<IntegrationType>>,
    InviteSettings: '' as Ref<Class<InviteSettings>>,
    OfficeSettings: '' as Ref<Class<OfficeSettings>>,
    WorkspaceSetting: '' as Ref<Class<WorkspaceSetting>>,
    WebhookEndpoint: '' as Ref<Class<WebhookEndpoint>>,
    WebhookDelivery: '' as Ref<Class<WebhookDelivery>>,
    WebhookStat: '' as Ref<Class<WebhookStat>>,
    WebhookMissHistory: '' as Ref<Class<WebhookMissHistory>>,
    WebhookMissSpace: '' as Ref<Class<WebhookMissSpace>>,
    WebhookIncomingRule: '' as Ref<Class<WebhookIncomingRule>>,
    AttributeUsageProvider: '' as Ref<Class<AttributeUsageProvider>>
  },
  component: {
    Settings: '' as AnyComponent,
    Profile: '' as AnyComponent,
    Password: '' as AnyComponent,
    WorkspaceSettings: '' as AnyComponent,
    Integrations: '' as AnyComponent,
    Support: '' as AnyComponent,
    Privacy: '' as AnyComponent,
    Terms: '' as AnyComponent,
    ClassSetting: '' as AnyComponent,
    PermissionPresenter: '' as AnyComponent,
    AttributePermissionPresenter: '' as AnyComponent,
    ClassPermissionPresenter: '' as AnyComponent,
    SpaceTypeDescriptorPresenter: '' as AnyComponent,
    SpaceTypeGeneralSectionEditor: '' as AnyComponent,
    SpaceTypePropertiesSectionEditor: '' as AnyComponent,
    SpaceTypeRolesSectionEditor: '' as AnyComponent,
    RoleEditor: '' as AnyComponent,
    RoleAssignmentEditor: '' as AnyComponent,
    RelationSetting: '' as AnyComponent,
    Backup: '' as AnyComponent,
    ApiKeys: '' as AnyComponent,
    CreateAttributePopup: '' as AnyComponent,
    CreateRelation: '' as AnyComponent,
    EditRelation: '' as AnyComponent,
    Mailboxes: '' as AnyComponent,
    AddEmailSocialId: '' as AnyComponent,
    OfficeSettings: '' as AnyComponent,
    SidebarMenuSettings: '' as AnyComponent,
    EditEnum: '' as AnyComponent,
    ManageSpaceTypes: '' as AnyComponent,
    ManageSpaceTypesTools: '' as AnyComponent,
    ManageSpaceTypeContent: '' as AnyComponent,
    Spaces: '' as AnyComponent,
    AddSocialId: '' as AnyComponent,
    EnumSetting: '' as AnyComponent,
    StringTypeEditor: '' as AnyComponent,
    HyperlinkTypeEditor: '' as AnyComponent,
    BooleanTypeEditor: '' as AnyComponent,
    NumberTypeEditor: '' as AnyComponent,
    IdentifierTypeEditor: '' as AnyComponent,
    EmployeeRefEditor: '' as AnyComponent,
    DateTypeEditor: '' as AnyComponent,
    MarkupTypeEditor: '' as AnyComponent,
    RefEditor: '' as AnyComponent,
    AssociationEditor: '' as AnyComponent,
    EnumTypeEditor: '' as AnyComponent,
    General: '' as AnyComponent,
    Members: '' as AnyComponent,
    CreateMixin: '' as AnyComponent,
    InviteSetting: '' as AnyComponent,
    ArrayEditor: '' as AnyComponent,
    Configure: '' as AnyComponent,
    SettingsWidget: '' as AnyComponent
  },
  string: {
    ConfirmOperation: '' as IntlString,
    Confirm: '' as IntlString,
    OtpCode: '' as IntlString,
    OtpSent: '' as IntlString,
    OtpSendFailed: '' as IntlString,
    SendCode: '' as IntlString,
    Settings: '' as IntlString,
    Setting: '' as IntlString,
    Spaces: '' as IntlString,
    WorkspaceSettings: '' as IntlString,
    Integrations: '' as IntlString,
    ApiAndWebhooks: '' as IntlString,
    Support: '' as IntlString,
    Privacy: '' as IntlString,
    Terms: '' as IntlString,
    Categories: '' as IntlString,
    Delete: '' as IntlString,
    Disconnect: '' as IntlString,
    DisconnectAll: '' as IntlString,
    Add: '' as IntlString,
    Proceed: '' as IntlString,
    SendConfirmation: '' as IntlString,
    NewEmail: '' as IntlString,
    AccountSettings: '' as IntlString,
    ChangePassword: '' as IntlString,
    Saving: '' as IntlString,
    Saved: '' as IntlString,
    Signout: '' as IntlString,
    InviteWorkspace: '' as IntlString,
    SelectWorkspace: '' as IntlString,
    Reconnect: '' as IntlString,
    ClassSetting: '' as IntlString,
    Classes: '' as IntlString,
    Members: '' as IntlString,
    Configure: '' as IntlString,
    InviteSettings: '' as IntlString,
    General: '' as IntlString,
    Properties: '' as IntlString,
    TaskTypes: '' as IntlString,
    Automations: '' as IntlString,
    Collections: '' as IntlString,
    SpaceTypes: '' as IntlString,
    Roles: '' as IntlString,
    OwnerOrMaintainerRequired: '' as IntlString,
    Backup: '' as IntlString,
    BackupLast: '' as IntlString,
    BackupTotalSnapshots: '' as IntlString,
    BackupTotalFiles: '' as IntlString,
    BackupSize: '' as IntlString,
    BackupLinkInfo: '' as IntlString,
    BackupBearerTokenInfo: '' as IntlString,
    BackupSnapshots: '' as IntlString,
    BackupFileDownload: '' as IntlString,
    BackupFiles: '' as IntlString,
    BackupNoBackup: '' as IntlString,
    NonBackupedBlobs: '' as IntlString,
    AddAttribute: '' as IntlString,
    Mailboxes: '' as IntlString,
    CreateMailbox: '' as IntlString,
    CreateMailboxPlaceholder: '' as IntlString,
    MailboxNoDomains: '' as IntlString,
    MailboxLimitReached: '' as IntlString,
    SeatLimitReached: '' as IntlString,
    SeatLimitReachedDescription: '' as IntlString,
    DocumentGuest: '' as IntlString,
    SystemAdministrator: '' as IntlString,
    OfficeSettings: '' as IntlString,
    SidebarMenuSettings: '' as IntlString,
    OfficeDefaultSettings: '' as IntlString,
    DefaultStartWithTranscription: '' as IntlString,
    DefaultStartWithRecording: '' as IntlString,
    DefaultStartPrivate: '' as IntlString,
    MailboxErrorInvalidName: '' as IntlString,
    MailboxErrorDomainNotFound: '' as IntlString,
    MailboxErrorNameRulesViolated: '' as IntlString,
    MailboxErrorMailboxExists: '' as IntlString,
    MailboxErrorMailboxCountLimit: '' as IntlString,
    DeleteMailbox: '' as IntlString,
    MailboxDeleteConfirmation: '' as IntlString,
    IntegrationFailed: '' as IntlString,
    IntegrationError: '' as IntlString,
    EmailIsUsed: '' as IntlString,
    Customize: '' as IntlString,
    CodeSent: '' as IntlString,
    SendAgain: '' as IntlString,
    SendAgainIn: '' as IntlString,
    AllIntegrations: '' as IntlString,
    ConnectedIntegrations: '' as IntlString,
    AvailableIntegrations: '' as IntlString,
    Connect: '' as IntlString,
    Integrate: '' as IntlString,
    FailedToLoadIntegrations: '' as IntlString,
    FailedToDisconnect: '' as IntlString,
    ServiceIsUnavailable: '' as IntlString,
    Integrated: '' as IntlString,
    Connected: '' as IntlString,
    Disconnected: '' as IntlString,
    Available: '' as IntlString,
    NotConnectedIntegration: '' as IntlString,
    IntegrationIsUnstable: '' as IntlString,
    IntegrationDisabled: '' as IntlString,
    IntegrationDisabledSetting: '' as IntlString,
    IntegrationDisabledDescr: '' as IntlString,
    IntegrationWith: '' as IntlString,
    DeleteStatus: '' as IntlString,
    DeleteStatusConfirm: '' as IntlString,
    DeleteAttribute: '' as IntlString,
    UnknownAttributeType: '' as IntlString,
    UnknownType: '' as IntlString,
    DeleteAttributeConfirm: '' as IntlString,
    DeleteAttributeExistConfirm: '' as IntlString,
    DeleteMixin: '' as IntlString,
    DeleteMixinConfirm: '' as IntlString,
    DeleteMixinExistConfirm: '' as IntlString,
    Attribute: '' as IntlString,
    Attributes: '' as IntlString,
    Custom: '' as IntlString,
    WithTime: '' as IntlString,
    DateMode: '' as IntlString,
    Type: '' as IntlString,
    CreatingAttribute: '' as IntlString,
    EditAttribute: '' as IntlString,
    CreateEnum: '' as IntlString,
    EditEnum: '' as IntlString,
    Enums: '' as IntlString,
    EnumsSettingHint: '' as IntlString,
    EnumTitle: '' as IntlString,
    EnumsCount: '' as IntlString,
    ProjectTypesCount: '' as IntlString,
    Options: '' as IntlString,
    EnterOptionTitle: '' as IntlString,
    NewEnumDialogClose: '' as IntlString,
    NewEnumDialogCloseNote: '' as IntlString,
    NewValue: '' as IntlString,
    Leave: '' as IntlString,
    LeaveDescr: '' as IntlString,
    Select: '' as IntlString,
    AddOwner: '' as IntlString,
    ReadonlyGuest: '' as IntlString,
    User: '' as IntlString,
    Maintainer: '' as IntlString,
    Guest: '' as IntlString,
    Owner: '' as IntlString,
    ApiKeyExpired: '' as IntlString,
    MinValue: '' as IntlString,
    MaxValue: '' as IntlString,
    IntegerOnly: '' as IntlString,
    OwnerFirstName: '' as IntlString,
    OwnerLastName: '' as IntlString,
    Role: '' as IntlString,
    FailedToSave: '' as IntlString,
    ImportEnum: '' as IntlString,
    ImportEnumCopy: '' as IntlString,
    CreateMixin: '' as IntlString,
    OldNames: '' as IntlString,
    NewClassName: '' as IntlString,
    HideAttribute: '' as IntlString,
    ShowAttribute: '' as IntlString,
    Visibility: '' as IntlString,
    Hidden: '' as IntlString,
    DefaultValue: '' as IntlString,
    SelectAValue: '' as IntlString,
    DateOnly: '' as IntlString,
    OnlyTime: '' as IntlString,
    DateAndTime: '' as IntlString,
    Configuration: '' as IntlString,
    ConfigurationEnabled: '' as IntlString,
    ConfigurationDisabled: '' as IntlString,
    ConfigDisable: '' as IntlString,
    ConfigEnable: '' as IntlString,
    ConfigBeta: '' as IntlString,
    ClassSettingHint: '' as IntlString,
    ClassProperties: '' as IntlString,
    Mixins: '' as IntlString,
    BaseClasses: '' as IntlString,
    ClassColon: '' as IntlString,
    MixinColon: '' as IntlString,
    NewSpaceType: '' as IntlString,
    SpaceTypeTitle: '' as IntlString,
    Description: '' as IntlString,
    CountSpaces: '' as IntlString,
    RoleName: '' as IntlString,
    Permissions: '' as IntlString,
    Assignees: '' as IntlString,
    DeleteRole: '' as IntlString,
    DeleteRoleConfirmation: '' as IntlString,
    DeleteWorkspace: '' as IntlString,
    DeleteWorkspaceConfirm: '' as IntlString<{ days: number, readonlyDays: number }>,
    DeleteSpaceType: '' as IntlString,
    DeleteSpaceTypeConfirm: '' as IntlString,
    WorkspaceName: '' as IntlString,
    Workspace: '' as IntlString,
    Calendar: '' as IntlString,
    StartOfTheWeek: '' as IntlString,
    SystemSetupString: '' as IntlString,
    DefaultString: '' as IntlString,
    WorkspaceNamePattern: '' as IntlString,
    DisablePermissions: '' as IntlString,
    EnablePermissions: '' as IntlString,
    DisablePermissionsConfirmation: '' as IntlString,
    EnablePermissionsConfirmation: '' as IntlString,
    BetaWarning: '' as IntlString,
    DangerZone: '' as IntlString,
    ContentReports: '' as IntlString,
    ContentReportsDescription: '' as IntlString,
    AccessControl: '' as IntlString,
    GuestAccess: '' as IntlString,
    GuestAccessDescription: '' as IntlString,
    GuestSignUpDescription: '' as IntlString,
    GuestChannelsDescription: '' as IntlString,
    GuestChannelsArrayLabel: '' as IntlString,
    ApiAccess: '' as IntlString,
    CreateApiKey: '' as IntlString,
    ApiKeyName: '' as IntlString,
    ApiKeyOperations: '' as IntlString,
    ApiKeyOperationsHint: '' as IntlString,
    ApiKeyExpiresOn: '' as IntlString,
    ApiKeyTokenTtl: '' as IntlString,
    ApiKeyTokenTtlHint: '' as IntlString,
    ApiKeyTokenTtlDays: '' as IntlString,
    ApiKeyCreatedOn: '' as IntlString,
    ApiKeyLastUsed: '' as IntlString,
    ApiKeyNeverUsed: '' as IntlString,
    ApiKeyRevoked: '' as IntlString,
    ApiKeyReadOnly: '' as IntlString,
    RevokeApiKey: '' as IntlString,
    RevokeApiKeyConfirm: '' as IntlString,
    ApiKeyCreated: '' as IntlString,
    ApiKeyShownOnceHint: '' as IntlString,
    NoApiKeys: '' as IntlString,
    ApiKeysUsage: '' as IntlString,
    ApiKeyLimitReachedError: '' as IntlString,
    PersonalApiKeys: '' as IntlString,
    IntegrationApiKeys: '' as IntlString,
    CreatePersonalApiKey: '' as IntlString,
    CreateIntegrationApiKey: '' as IntlString,
    PersonalApiKeyHint: '' as IntlString,
    PersonalApiKeyReadOnlyHint: '' as IntlString,
    ApiKeyFullRights: '' as IntlString,
    ApiKeySpaces: '' as IntlString,
    ApiKeyAddAll: '' as IntlString,
    ApiKeySpacesHint: '' as IntlString,
    ApiKeySpacesPlaceholder: '' as IntlString,
    ApiKeyAllSpaces: '' as IntlString,
    ApiKeyIncomingAllowed: '' as IntlString,
    ApiKeyIncomingNotAllowed: '' as IntlString,
    ApiKeyAllowIncoming: '' as IntlString,
    ApiKeyAllowIncomingHint: '' as IntlString,
    ApiKeyColumnKey: '' as IntlString,
    ApiKeyColumnIncoming: '' as IntlString,
    ApiKeyColumnRights: '' as IntlString,
    ApiKeyOpsCount: '' as IntlString,
    ImportDocumentPermission: '' as IntlString,
    ImportDocumentDescription: '' as IntlString,
    SelectUsers: '' as IntlString,
    ManageIdentities: '' as IntlString,
    AddNew: '' as IntlString,
    Release: '' as IntlString,
    ReleaseSocialId: '' as IntlString,
    ReleaseSocialIdConfirm: '' as IntlString,
    ReleasePrimarySocialId: '' as IntlString,
    ReleasePrimarySocialIdConfirm: '' as IntlString,
    Login: '' as IntlString,
    Primary: '' as IntlString,
    IdentifierExists: '' as IntlString,
    Reset: '' as IntlString,
    Restricted: '' as IntlString,
    RestrictedAttributeWarning: '' as IntlString,
    PasswordAgingRule: '' as IntlString,
    PasswordAgingRuleDescription: '' as IntlString,
    ShowInTitle: '' as IntlString,
    SpaceMembersOnly: '' as IntlString,
    LastOwnerLeaveTitle: '' as IntlString,
    LastOwnerLeaveMessage: '' as IntlString,
    DeleteAccount: '' as IntlString,
    DeleteAccountConfirm: '' as IntlString<{ days: number }>,
    DeleteAccountBlocked: '' as IntlString<{ workspaces: string }>,
    OverrideAttribute: '' as IntlString,
    Required: '' as IntlString,

    WebhookAccess: '' as IntlString,
    WebhookIncomingAccess: '' as IntlString,
    WebhookConstructHint: '' as IntlString,
    WebhookConstructOperation: '' as IntlString,
    WebhookConstructTarget: '' as IntlString,
    WebhookConstructPickTarget: '' as IntlString,
    WebhookIncomingPlaceholderProject: '' as IntlString,
    WebhookIncomingPlaceholderChannel: '' as IntlString,
    WebhookIncomingPlaceholderTeamspace: '' as IntlString,
    WebhookIncomingPlaceholderIssue: '' as IntlString,
    WebhookIncomingPlaceholderDocument: '' as IntlString,
    WebhookIncomingEndpoint: '' as IntlString,
    WebhookIncomingEndpointHeaderAuth: '' as IntlString,
    WebhookIncomingEndpointPathAuth: '' as IntlString,
    WebhookIncomingEndpointRules: '' as IntlString,
    AddWebhook: '' as IntlString,
    NoWebhooks: '' as IntlString,
    WebhookUrl: '' as IntlString,
    WebhookUrlPlaceholder: '' as IntlString,
    WebhookUrlHttpsOnly: '' as IntlString,
    WebhookEventsLabel: '' as IntlString,
    WebhookEventsHint: '' as IntlString,
    WebhookSpaces: '' as IntlString,
    WebhookSpacesHint: '' as IntlString,
    WebhookEventIssueCreated: '' as IntlString,
    WebhookEventIssueStatusChanged: '' as IntlString,
    WebhookEventIssueAssigned: '' as IntlString,
    WebhookEventIssueCommented: '' as IntlString,
    WebhookEventMessagePosted: '' as IntlString,
    WebhookEventDocumentCreated: '' as IntlString,
    WebhookExamplePayload: '' as IntlString,
    WebhookExampleTool: '' as IntlString,
    WebhookExamplePostmanHint: '' as IntlString,
    WebhookEnabled: '' as IntlString,
    WebhookDisabled: '' as IntlString,
    WebhookFailureCount: '' as IntlString,
    WebhookLastError: '' as IntlString,
    WebhookCreate: '' as IntlString,
    WebhookSecrets: '' as IntlString,
    WebhookSecretShownHint: '' as IntlString,
    WebhookSecretReveal: '' as IntlString,
    WebhookSecretHide: '' as IntlString,
    WebhookSecretAdd: '' as IntlString,
    WebhookSecretAddHint: '' as IntlString,
    WebhookSecretRevoke: '' as IntlString,
    WebhookSecretRevokeConfirm: '' as IntlString,
    WebhookSecretMinOne: '' as IntlString,
    WebhookSecretMaxTwo: '' as IntlString,
    WebhookSecretCreatedOn: '' as IntlString,
    WebhookDeliveries: '' as IntlString,
    WebhookDeliveriesEmpty: '' as IntlString,
    WebhookDeliverySuccess: '' as IntlString,
    WebhookDeliveryFailed: '' as IntlString,
    WebhookSendTest: '' as IntlString,
    WebhookTestSuccess: '' as IntlString,
    WebhookTestFailure: '' as IntlString,
    WebhookDelete: '' as IntlString,
    WebhookDeleteConfirm: '' as IntlString,
    WebhookEventDeliveredCount: '' as IntlString,
    WebhookEventIssueTimeReported: '' as IntlString,
    WebhookEventIssueTimeReportUpdated: '' as IntlString,
    WebhookExamples: '' as IntlString,
    WebhookExamplesIncoming: '' as IntlString,
    WebhookExamplesOutgoing: '' as IntlString,
    ApiKeyOperationCounts: '' as IntlString,

    WebhookRules: '' as IntlString,
    WebhookRulesCount: '' as IntlString,
    WebhookMissHistory: '' as IntlString,
    WebhookMissNoRules: '' as IntlString,
    WebhookMissMatch: '' as IntlString,
    WebhookMissArray: '' as IntlString,
    WebhookMissFilter: '' as IntlString,
    WebhookMissForbidden: '' as IntlString,
    WebhookMissTarget: '' as IntlString,
    NoWebhookRules: '' as IntlString,
    WebhookRuleMoveUp: '' as IntlString,
    WebhookRuleMoveDown: '' as IntlString,
    EditWebhookRule: '' as IntlString,
    WebhookRuleDelete: '' as IntlString,
    WebhookRuleDeleteConfirm: '' as IntlString,
    CreateWebhookRule: '' as IntlString,
    WebhookRuleFromTemplate: '' as IntlString,
    WebhookRuleFromTemplateTitle: '' as IntlString,
    WebhookRuleFromTemplateNoOps: '' as IntlString,
    WebhookRuleFromTemplateAuthHint: '' as IntlString,
    WebhookRuleSampleBody: '' as IntlString,
    WebhookRuleSampleBodyPlaceholder: '' as IntlString,
    WebhookRuleSampleBodyInvalid: '' as IntlString,
    WebhookRuleSendExample: '' as IntlString,
    WebhookRuleSource: '' as IntlString,
    WebhookRuleTemplateDocsLink: '' as IntlString,
    WebhookRulePickPath: '' as IntlString,
    WebhookRuleInsertValue: '' as IntlString,
    WebhookRuleNoSampleHint: '' as IntlString,
    WebhookRuleConditions: '' as IntlString,
    WebhookRulePathPlaceholder: '' as IntlString,
    WebhookRuleValuePlaceholder: '' as IntlString,
    WebhookRuleValuesPlaceholder: '' as IntlString,
    WebhookRuleOpEq: '' as IntlString,
    WebhookRuleOpNeq: '' as IntlString,
    WebhookRuleOpExists: '' as IntlString,
    WebhookRuleOpRegex: '' as IntlString,
    WebhookRuleOpIn: '' as IntlString,
    WebhookRuleForEach: '' as IntlString,
    WebhookRuleForEachPlaceholder: '' as IntlString,
    WebhookRuleForEachNone: '' as IntlString,
    WebhookRuleWhere: '' as IntlString,
    WebhookRuleFields: '' as IntlString,
    WebhookRuleFieldTemplatePlaceholder: '' as IntlString,
    WebhookRulePreview: '' as IntlString,
    WebhookRulePreviewNoSample: '' as IntlString,
    WebhookRulePreviewError: '' as IntlString,
    WebhookRulePreviewMatched: '' as IntlString,
    WebhookRulePreviewNotMatched: '' as IntlString,
    WebhookRulePreviewItems: '' as IntlString,
    WebhookRulePreviewTooMany: '' as IntlString,
    WebhookRuleConditionPassed: '' as IntlString,
    WebhookRuleConditionFailed: '' as IntlString,
    Value: '' as IntlString
  },
  emailTemplate: {
    IntegrationDisabledNotificationText: '' as IntlString,
    IntegrationDisabledNotificationHtml: '' as IntlString,
    IntegrationDisabledNotificationSubject: '' as IntlString
  },
  icon: {
    AccountSettings: '' as Asset,
    Members: '' as Asset,
    Password: '' as Asset,
    Setting: '' as Asset,
    Integrations: '' as Asset,
    Support: '' as Asset,
    Privacy: '' as Asset,
    Terms: '' as Asset,
    Signout: '' as Asset,
    SelectWorkspace: '' as Asset,
    Clazz: '' as Asset,
    Enums: '' as Asset,
    InviteSettings: '' as Asset,
    InviteWorkspace: '' as Asset,
    Views: '' as Asset,
    Relations: '' as Asset,
    Mailbox: '' as Asset,
    OfficeSettings: '' as Asset,
    Reset: '' as Asset
  },
  templateFieldCategory: {
    Integration: '' as Ref<TemplateFieldCategory>
  },
  templateField: {
    OwnerFirstName: '' as Ref<TemplateField>,
    OwnerLastName: '' as Ref<TemplateField>,
    OwnerPosition: '' as Ref<TemplateField>,
    Value: '' as Ref<TemplateField>
  },
  metadata: {
    BackupUrl: '' as Metadata<string>,
    WebhookServiceUrl: '' as Metadata<string>
  }
})
