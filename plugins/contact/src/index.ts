//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2023 Hardcore Engineering Inc.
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

import type {
  TChannel as Channel,
  TMember as Member,
  TOrganization as Organization,
  TEmployee as Employee,
  TPersonSpace as PersonSpace
} from './model'
import {
  AttachedDoc,
  Class,
  Client,
  Collection,
  Doc,
  type DocManager,
  PersonId,
  Ref,
  SocialId,
  Space,
  Timestamp,
  UXObject,
  type BasePerson,
  type Blob,
  type Data,
  type OperationDomain,
  type WithLookup,
  AccountUuid,
  type SocialIdType
} from '@hcengineering/core'
import { type Asset, type Metadata, type Plugin, type Resource, IntlString, plugin } from '@hcengineering/platform'

import { TemplateField, TemplateFieldCategory, type TemplateFieldFunc } from '@hcengineering/templates'
import type {
  AnyComponent,
  ResolvedLocation,
  Location,
  ComponentExtensionId,
  ColorDefinition,
  Readable,
  LabelAndProps
} from '@hcengineering/platform/ui'
import type { NotificationGroup, ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import type { LocationData } from '@hcengineering/workbench'
import {
  Action,
  FilterMode,
  Viewlet,
  type AttributeApplierFn,
  type ActionCategory,
  type ViewAction,
  type CreateAggregationManagerFunc,
  type GrouppingManagerResource,
  type FilterFunction,
  type SortFunc,
  type ViewActionAvailabilityFunction
} from '@hcengineering/view'
import { Card, MasterTag, Role } from '@hcengineering/card'
import { Preference } from '@hcengineering/preference'

import { PermissionsStore } from './types'

/**
 * @public
 */
export interface ChannelProvider extends Doc, UXObject {
  // Placeholder
  placeholder: IntlString

  // Presenter will be shown on click for channel
  presenter?: AnyComponent

  // Action to be performed if there is no presenter defined.
  action?: Ref<Action>

  // Integration type
  integrationType?: Ref<Doc>
}

export interface SocialIdentityProvider extends Doc, UXObject {
  type: SocialIdType
  creator?: AnyComponent // Component to verify the social identity
}

export interface SocialIdentity extends SocialId, AttachedDoc {
  _id: Ref<this> & PersonId
  attachedTo: Ref<Person>
  attachedToClass: Ref<Class<Person>>
}

export type SocialIdentityRef = SocialIdentity['_id']

/**
 * @public
 */
export type { TChannel as Channel } from './model'

/**
 * @public
 */
export interface ChannelItem extends AttachedDoc {
  attachedTo: Ref<Channel>
  attachedToClass: Ref<Class<Channel>>
  incoming: boolean
  sendOn: Timestamp
  attachments?: number
}

/**
 * @public
 */
export enum AvatarType {
  COLOR = 'color',
  IMAGE = 'image',
  GRAVATAR = 'gravatar',

  EXTERNAL = 'external'
}

/**
 * @public
 */
export type GetAvatarUrl = (
  uri: Data<WithLookup<AvatarInfo>>,
  name: string,
  width?: number
) => Promise<{ url?: string, srcSet?: string, color: ColorDefinition }>

/**
 * @public
 */
export interface AvatarProvider extends Doc {
  type: AvatarType
  getUrl: Resource<GetAvatarUrl>
}

export interface AvatarInfo extends Doc {
  avatarType: AvatarType
  avatar?: Ref<Blob> | null
  avatarProps?: {
    color?: string
    url?: string
  }
}

/**
 * @public
 */
export interface Contact extends Doc, AvatarInfo {
  name: string
  attachments?: number
  comments?: number
  channels?: number
  city?: string
}

/**
 * @public
 */
export interface Person extends Contact, BasePerson {
  birthday?: Timestamp | null
  socialIds?: Collection<SocialIdentity>
  profile?: Ref<Card>
}

export interface UserRole extends Doc {
  user: Ref<Employee>
  role: Ref<Role>
}

/**
 * @public
 */
export type { TMember as Member } from './model'
/**
 * @public
 */
export type { TOrganization as Organization } from './model'

/**
 * @public
 */
export interface Status extends AttachedDoc {
  attachedTo: Ref<Employee>
  attachedToClass: Ref<Class<Employee>>
  name: string
  dueDate: Timestamp
}

/**
 * @public
 */
export type { TEmployee as Employee } from './model'

/**
 * @public
 */
export interface ContactsTab extends Doc {
  label: IntlString
  component: AnyComponent
  index: number
}

/**
 * @public
 */
export const contactId = 'contact' as Plugin
export const ensureEmployeeDomain = `${contactId}:operation:ensureEmployee` as OperationDomain

export type { TPersonSpace as PersonSpace } from './model'

export interface Translation extends Preference {
  attachedTo: Ref<Employee>
  enabled: boolean
  translateTo?: string
  dontTranslate: string[]
}

export interface RecentlyUsedPersonsPreference extends Preference {
  attachedTo: AccountUuid
  assignees: Ref<Person>[]
}

/**
 * @public
 */
export const contactPlugin = plugin(contactId, {
  actionImpl: {
    KickEmployee: '' as ViewAction,
    OpenChannel: '' as ViewAction,
    ResendInvite: '' as ViewAction
  },
  action: {
    KickEmployee: '' as Ref<Action>,
    ResendInvite: '' as Ref<Action>,
    DeleteEmployee: '' as Ref<Action>,
    MergePersons: '' as Ref<Action<Doc, any>>,
    OpenChannel: '' as Ref<Action>,
    PublicLink: '' as Ref<Action<Doc, any>>
  },
  category: {
    Contact: '' as Ref<ActionCategory>,
    Channel: '' as Ref<ActionCategory>
  },
  completion: {
    PersonQuery: '' as Resource<ObjectSearchFactory>,
    EmployeeQuery: '' as Resource<ObjectSearchFactory>,
    OrganizationQuery: '' as Resource<ObjectSearchFactory>,
    EmployeeCategory: '' as Ref<ObjectSearchCategory>,
    PersonCategory: '' as Ref<ObjectSearchCategory>,
    OrganizationCategory: '' as Ref<ObjectSearchCategory>
  },
  activity: {
    NameChangedActivityMessage: '' as AnyComponent
  },
  aggregation: {
    CreatePersonAggregationManager: '' as CreateAggregationManagerFunc,
    GrouppingPersonManager: '' as GrouppingManagerResource
  },
  class: {
    AvatarProvider: '' as Ref<Class<AvatarProvider>>,
    ChannelProvider: '' as Ref<Class<ChannelProvider>>,
    SocialIdentityProvider: '' as Ref<Class<SocialIdentityProvider>>,
    Channel: '' as Ref<Class<Channel>>,
    Contact: '' as Ref<Class<Contact>>,
    Person: '' as Ref<Class<Person>>,
    Member: '' as Ref<Class<Member>>,
    Organization: '' as Ref<Class<Organization>>,
    Status: '' as Ref<Class<Status>>,
    ContactsTab: '' as Ref<Class<ContactsTab>>,
    PersonSpace: '' as Ref<Class<PersonSpace>>,
    SocialIdentity: '' as Ref<Class<SocialIdentity>>,
    UserProfile: '' as Ref<MasterTag>,
    UserRole: '' as Ref<Class<UserRole>>,
    Translation: '' as Ref<Class<Translation>>,
    RecentlyUsedPersonsPreference: '' as Ref<Class<RecentlyUsedPersonsPreference>>
  },
  mixin: {
    Employee: '' as Ref<Class<Employee>>
  },
  component: {
    SocialEditor: '' as AnyComponent,
    CreateOrganization: '' as AnyComponent,
    CreatePerson: '' as AnyComponent,
    ChannelsPresenter: '' as AnyComponent,
    MembersPresenter: '' as AnyComponent,
    Avatar: '' as AnyComponent,
    AvatarRef: '' as AnyComponent,
    UserBoxList: '' as AnyComponent,
    ChannelPresenter: '' as AnyComponent,
    SpaceMembers: '' as AnyComponent,
    DeleteConfirmationPopup: '' as AnyComponent,
    PersonIdArrayEditor: '' as AnyComponent,
    AccountArrayEditor: '' as AnyComponent,
    PersonIcon: '' as AnyComponent,
    EditOrganizationPanel: '' as AnyComponent,
    CollaborationUserAvatar: '' as AnyComponent,
    CreateGuest: '' as AnyComponent,
    SpaceMembersEditor: '' as AnyComponent,
    ContactNamePresenter: '' as AnyComponent,
    PersonFilterValuePresenter: '' as AnyComponent,
    PersonIdFilter: '' as AnyComponent,
    AssigneePopup: '' as AnyComponent,
    EmployeePresenter: '' as AnyComponent,
    CollaboratorEditor: '' as AnyComponent,
    PersonPresenter: '' as AnyComponent,
    SocialIdentityPresenter: '' as AnyComponent,
    ContactRefPresenter: '' as AnyComponent,
    ContactPresenter: '' as AnyComponent,
    EditPerson: '' as AnyComponent,
    PersonHeaderActions: '' as AnyComponent,
    EditOrganization: '' as AnyComponent,
    OrganizationPresenter: '' as AnyComponent,
    Contacts: '' as AnyComponent,
    ContactsTabs: '' as AnyComponent,
    OrganizationEditor: '' as AnyComponent,
    EmployeeRefPresenter: '' as AnyComponent,
    PersonRefPresenter: '' as AnyComponent,
    PersonEditor: '' as AnyComponent,
    Members: '' as AnyComponent,
    MemberPresenter: '' as AnyComponent,
    EditMember: '' as AnyComponent,
    EmployeeArrayEditor: '' as AnyComponent,
    ContactArrayEditor: '' as AnyComponent,
    EmployeeEditor: '' as AnyComponent,
    CreateEmployee: '' as AnyComponent,
    ChannelFilter: '' as AnyComponent,
    MergePersons: '' as AnyComponent,
    ChannelPanel: '' as AnyComponent,
    ActivityChannelPresenter: '' as AnyComponent,
    EmployeeFilter: '' as AnyComponent,
    EmployeeFilterValuePresenter: '' as AnyComponent,
    ChannelIcon: '' as AnyComponent,
    PersonPreviewPresenter: '' as AnyComponent,
    TranslationSettings: '' as AnyComponent,
    CollaboratorPresenter: '' as AnyComponent
  },
  channelProvider: {
    Email: '' as Ref<ChannelProvider>,
    Phone: '' as Ref<ChannelProvider>,
    LinkedIn: '' as Ref<ChannelProvider>,
    Twitter: '' as Ref<ChannelProvider>,
    Telegram: '' as Ref<ChannelProvider>,
    GitHub: '' as Ref<ChannelProvider>,
    Facebook: '' as Ref<ChannelProvider>,
    Homepage: '' as Ref<ChannelProvider>,
    Whatsapp: '' as Ref<ChannelProvider>,
    Profile: '' as Ref<ChannelProvider>,
    Viber: '' as Ref<ChannelProvider>
  },
  socialIdentityProvider: {
    Huly: '' as Ref<SocialIdentityProvider>,
    Email: '' as Ref<SocialIdentityProvider>,
    Phone: '' as Ref<SocialIdentityProvider>,
    Google: '' as Ref<SocialIdentityProvider>,
    GitHub: '' as Ref<SocialIdentityProvider>,
    Telegram: '' as Ref<SocialIdentityProvider>
  },
  avatarProvider: {
    Color: '' as Ref<AvatarProvider>,
    Image: '' as Ref<AvatarProvider>,
    Gravatar: '' as Ref<AvatarProvider>
  },
  function: {
    GetColorUrl: '' as Resource<GetAvatarUrl>,
    GetFileUrl: '' as Resource<GetAvatarUrl>,
    GetGravatarUrl: '' as Resource<GetAvatarUrl>,
    GetExternalUrl: '' as Resource<GetAvatarUrl>,
    CollaboratorsApplier: '' as Resource<AttributeApplierFn>,
    GetParticipantsName: '' as Resource<(client: Client, title: string, accounts: AccountUuid[]) => Promise<string>>,
    GetContactLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    EmployeeSort: '' as SortFunc,
    PersonSort: '' as SortFunc,
    PersonIdSort: '' as SortFunc,
    FilterChannelInResult: '' as FilterFunction,
    FilterChannelNinResult: '' as FilterFunction,
    FilterChannelHasMessagesResult: '' as FilterFunction,
    FilterChannelHasNewMessagesResult: '' as FilterFunction,
    PersonTooltipProvider: '' as Resource<(client: Client, doc?: Doc | null) => Promise<LabelAndProps | undefined>>,
    CanResendInvitation: '' as Resource<ViewActionAvailabilityFunction>,
    CanMergePersons: '' as Resource<ViewActionAvailabilityFunction>,
    PersonsSpecialVisibleIf: '' as Resource<() => Promise<boolean>>,
    CompaniesSpecialVisibleIf: '' as Resource<() => Promise<boolean>>,
    GetCurrentEmployeeName: '' as Resource<TemplateFieldFunc>,
    GetCurrentEmployeeEmail: '' as Resource<TemplateFieldFunc>,
    GetCurrentEmployeePosition: '' as Resource<TemplateFieldFunc>,
    GetContactName: '' as Resource<TemplateFieldFunc>,
    GetContactFirstName: '' as Resource<TemplateFieldFunc>,
    GetContactLastName: '' as Resource<TemplateFieldFunc>,
    ContactTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    ChannelTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    ChannelIdentifierProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    SetPersonStore: '' as Resource<(manager: DocManager<any>) => void>,
    PersonFilterFunction: '' as Resource<(doc: Doc, target: Doc) => boolean>
  },
  icon: {
    ContactApplication: '' as Asset,
    AddPerson: '' as Asset,
    Phone: '' as Asset,
    Email: '' as Asset,
    EmailLine: '' as Asset,
    Huly: '' as Asset,
    Facebook: '' as Asset,
    LinkedIn: '' as Asset,
    Telegram: '' as Asset,
    Google: '' as Asset,
    Twitter: '' as Asset,
    WhatsApp: '' as Asset,
    GitHub: '' as Asset,
    Edit: '' as Asset,
    Person: '' as Asset,
    Persona: '' as Asset,
    Company: '' as Asset,
    SocialEdit: '' as Asset,
    Homepage: '' as Asset,
    Whatsapp: '' as Asset,
    ComponentMembers: '' as Asset,
    Profile: '' as Asset,
    KickUser: '' as Asset,
    Contacts: '' as Asset,
    Viber: '' as Asset,
    Clock: '' as Asset,
    Chat: '' as Asset,
    User: '' as Asset
  },
  image: {
    ProfileBackground: '' as Asset,
    ProfileBackgroundLight: '' as Asset
  },
  space: {
    Contacts: '' as Ref<Space>
  },
  app: {
    Contacts: '' as Ref<Doc>
  },
  metadata: {
    LastNameFirst: '' as Metadata<boolean>
  },
  string: {
    Member: '' as IntlString,
    PersonAlreadyExists: '' as IntlString,
    SeatLimitReached: '' as IntlString,
    Person: '' as IntlString,
    Employee: '' as IntlString,
    CreateOrganization: '' as IntlString,
    UseImage: '' as IntlString,
    UseGravatar: '' as IntlString,
    UseColor: '' as IntlString,
    PersonFirstNamePlaceholder: '' as IntlString,
    PersonLastNamePlaceholder: '' as IntlString,
    NumberMembers: '' as IntlString,
    Position: '' as IntlString,
    For: '' as IntlString,
    SelectUsers: '' as IntlString,
    AddGuest: '' as IntlString,
    Members: '' as IntlString,
    MemberAdded: '' as IntlString,
    MemberRemoved: '' as IntlString,
    Contacts: '' as IntlString,
    Employees: '' as IntlString,
    Persons: '' as IntlString,
    ViewProfile: '' as IntlString,
    SocialId: '' as IntlString,
    SocialIds: '' as IntlString,
    Type: '' as IntlString,
    Confirmed: '' as IntlString,
    UserProfile: '' as IntlString,
    DeactivatedAccount: '' as IntlString,
    LocalTime: '' as IntlString,
    Timezone: '' as IntlString,
    Everyone: '' as IntlString,
    Here: '' as IntlString,
    EveryoneDescription: '' as IntlString,
    HereDescription: '' as IntlString,
    Guest: '' as IntlString,
    Deleted: '' as IntlString,
    Email: '' as IntlString,
    Apply: '' as IntlString,
    CreatePerson: '' as IntlString,
    OrganizationNamePlaceholder: '' as IntlString,
    OrganizationsNamePlaceholder: '' as IntlString,
    PersonLocationPlaceholder: '' as IntlString,
    PersonsNamePlaceholder: '' as IntlString,
    Organizations: '' as IntlString,
    Organization: '' as IntlString,
    SelectFolder: '' as IntlString,
    OrganizationsFolder: '' as IntlString,
    PersonsFolder: '' as IntlString,
    Name: '' as IntlString,
    ContactCreateLabel: '' as IntlString,
    SocialLinks: '' as IntlString,
    ViewActivity: '' as IntlString,
    Status: '' as IntlString,
    SetStatus: '' as IntlString,
    ClearStatus: '' as IntlString,
    SaveStatus: '' as IntlString,
    Location: '' as IntlString,
    Cancel: '' as IntlString,
    StatusDueDate: '' as IntlString,
    StatusName: '' as IntlString,
    NoExpire: '' as IntlString,
    StatusDueDateTooltip: '' as IntlString,
    CopyToClipboard: '' as IntlString,
    ViewFullProfile: '' as IntlString,
    NoMembers: '' as IntlString,
    AddMember: '' as IntlString,
    KickEmployee: '' as IntlString,
    KickEmployeeDescr: '' as IntlString,
    ResendInvite: '' as IntlString,
    ResendInviteDescr: '' as IntlString,
    CreateEmployee: '' as IntlString,
    Inactive: '' as IntlString,
    Active: '' as IntlString,
    Role: '' as IntlString,
    NotSpecified: '' as IntlString,
    MergePersons: '' as IntlString,
    MergePersonsFrom: '' as IntlString,
    MergePersonsTo: '' as IntlString,
    SelectAvatar: '' as IntlString,
    Avatar: '' as IntlString,
    GravatarsManaged: '' as IntlString,
    Through: '' as IntlString,
    AvatarProvider: '' as IntlString,

    AddMembersHeader: '' as IntlString,
    Assigned: '' as IntlString,
    Unassigned: '' as IntlString,
    CategoryCurrentUser: '' as IntlString,
    CategoryOther: '' as IntlString,
    DeleteEmployee: '' as IntlString,
    DeleteEmployeeDescr: '' as IntlString,
    HasMessagesIn: '' as IntlString,
    HasNewMessagesIn: '' as IntlString,
    CannotMerge: '' as IntlString,
    AutoTranslation: '' as IntlString,
    TranslateTo: '' as IntlString,
    DontTranslate: '' as IntlString,
    SelectLanguage: '' as IntlString,
    SelectLanguages: '' as IntlString,
    RecentlyUsed: '' as IntlString,
    SearchEmployee: '' as IntlString,
    SearchPerson: '' as IntlString,
    SearchOrganization: '' as IntlString,
    ContactInfo: '' as IntlString,
    Contact: '' as IntlString,
    Channel: '' as IntlString,
    ChannelProvider: '' as IntlString,
    Value: '' as IntlString,
    Phone: '' as IntlString,
    PhonePlaceholder: '' as IntlString,
    LinkedIn: '' as IntlString,
    LinkedInPlaceholder: '' as IntlString,
    AtPlaceHolder: '' as IntlString,
    FacebookPlaceholder: '' as IntlString,
    HomepagePlaceholder: '' as IntlString,
    Twitter: '' as IntlString,
    Google: '' as IntlString,
    Telegram: '' as IntlString,
    GitHub: '' as IntlString,
    Facebook: '' as IntlString,
    TypeLabel: '' as IntlString,
    Homepage: '' as IntlString,
    Birthday: '' as IntlString,
    CreatedDate: '' as IntlString,
    Whatsapp: '' as IntlString,
    WhatsappPlaceholder: '' as IntlString,
    Profile: '' as IntlString,
    ProfilePlaceholder: '' as IntlString,
    Viber: '' as IntlString,
    ViberPlaceholder: '' as IntlString,

    CurrentEmployee: '' as IntlString,

    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString,
    People: '' as IntlString
  },
  viewlet: {
    TableMember: '' as Ref<Viewlet>,
    TablePerson: '' as Ref<Viewlet>,
    TableEmployee: '' as Ref<Viewlet>,
    TableOrganization: '' as Ref<Viewlet>,
    TableUserProfile: '' as Ref<Viewlet>
  },
  filter: {
    FilterChannelIn: '' as Ref<FilterMode>,
    FilterChannelNin: '' as Ref<FilterMode>,
    FilterChannelHasMessages: '' as Ref<FilterMode>,
    FilterChannelHasNewMessages: '' as Ref<FilterMode>
  },
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>,
    LocationData: '' as Resource<(loc: Location) => Promise<LocationData>>
  },
  templateFieldCategory: {
    CurrentEmployee: '' as Ref<TemplateFieldCategory>,
    Contact: '' as Ref<TemplateFieldCategory>
  },
  templateField: {
    CurrentEmployeeName: '' as Ref<TemplateField>,
    CurrentEmployeePosition: '' as Ref<TemplateField>,
    CurrentEmployeeEmail: '' as Ref<TemplateField>,
    ContactName: '' as Ref<TemplateField>,
    ContactFirstName: '' as Ref<TemplateField>,
    ContactLastName: '' as Ref<TemplateField>
  },
  ids: {
    MentionCommonNotificationType: '' as Ref<Doc>,
    OrganizationNotificationGroup: '' as Ref<NotificationGroup>,
    PersonNotificationGroup: '' as Ref<NotificationGroup>,
    UserProfileNotificationGroup: '' as Ref<NotificationGroup>
  },
  mention: {
    Everyone: '' as Ref<Employee>,
    Here: '' as Ref<Employee>
  },
  extension: {
    EmployeePopupActions: '' as ComponentExtensionId,
    PersonAchievementsPresenter: '' as ComponentExtensionId
  },
  store: {
    Permissions: '' as Resource<Readable<PermissionsStore>>
  }
})

export default contactPlugin
export * from './types'
export * from './utils'
export * from './analytics'
export * from './avatar'
