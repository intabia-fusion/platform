// Copyright © 2025 Hardcore Engineering Inc.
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

import type {
  TMasterTag as MasterTag,
  TTag as Tag,
  TCardSpace as CardSpace,
  TCardSection as CardSection,
  TCardViewDefaults as CardViewDefaults,
  TRole as Role,
  TFavoriteCard as FavoriteCard,
  TFavoriteType as FavoriteType,
  TPermissionObjectClass as PermissionObjectClass,
  TCreateCardExtension as CreateCardExtension,
  TExportExtension as ExportExtension,
  TDuplicateSetting as DuplicateSetting
} from './model'
import {
  Blobs,
  Class,
  type Client,
  type DocumentQuery,
  type Permission,
  Data,
  Doc,
  Domain,
  MarkupBlobRef,
  Mixin,
  Rank,
  Ref,
  Space,
  SpaceType,
  VersionableDoc
} from '@hcengineering/core'
import { Asset, IntlString, plugin, Plugin, Resource } from '@hcengineering/platform'

import type { AnyComponent, ComponentExtensionId, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { TagCategory } from '@hcengineering/tags'
import type { LocationData } from '@hcengineering/workbench'
import type { ValueFormatter } from '@hcengineering/converter'
import type { NotificationGroup, ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import {
  IconProps,
  type Action,
  type ActionCategory,
  type ViewAction,
  type ViewletViewAction,
  type Viewlet,
  type ViewletDescriptor
} from '@hcengineering/view'

export * from './analytics'

export type { TMasterTag as MasterTag } from './model'

export type { TTag as Tag } from './model'

export type { TRole as Role } from './model'

export type { TDuplicateSetting as DuplicateSetting } from './model'

export interface Card extends Doc, IconProps, VersionableDoc {
  _class: Ref<MasterTag>
  title: string
  content: MarkupBlobRef
  blobs: Blobs
  children?: number
  attachments?: number
  parentInfo: ParentInfo[]
  parent?: Ref<Card> | null
  rank: Rank

  peerId?: string

  readonlySections?: Ref<MasterTag>[]
  readonlyFields?: string[]
}

export type { TCardSpace as CardSpace } from './model'

export interface ParentInfo {
  _id: Ref<Card>
  _class: Ref<MasterTag>
  title: string
}

export interface MasterTagEditorSection extends Doc {
  id: string
  label: IntlString
  component: AnyComponent
  masterOnly?: boolean
}

export interface CardNavigation {
  id: string
  label: IntlString
}

export type { TCardSection as CardSection } from './model'

export type { TCardViewDefaults as CardViewDefaults } from './model'

export type { TFavoriteCard as FavoriteCard } from './model'

export type { TFavoriteType as FavoriteType } from './model'

export type { TCreateCardExtension as CreateCardExtension } from './model'

export type { TPermissionObjectClass as PermissionObjectClass } from './model'

export type CanCreateCardFn = (space: Ref<Space>, data: Partial<Data<Card>>) => Promise<boolean | Ref<Card>>
export type CanCreateCardResource = Resource<CanCreateCardFn>

export type { TExportExtension as ExportExtension } from './model'

export type ExportFunc = (id: Ref<MasterTag>) => {
  docs: Doc[]
  required: Ref<Class<Doc>>[]
}

/**
 * @public
 */
export const cardId = 'card' as Plugin

export const DOMAIN_CARD = 'card' as Domain

/**
 * @public
 */
const cardPlugin = plugin(cardId, {
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>,
    LocationData: '' as Resource<(loc: Location) => Promise<LocationData>>
  },
  specialViewAction: {
    CardRelationshipTable: '' as Ref<ViewletViewAction>,
    CardTable: '' as Ref<ViewletViewAction>,
    CopyAsMarkdownTable: '' as Ref<ViewletViewAction>,
    CopyAsMarkdownRelationshipTable: '' as Ref<ViewletViewAction>
  },
  category: {
    Card: '' as Ref<ActionCategory>,
    Labels: '' as Ref<TagCategory>
  },
  action: {
    DeleteMasterTag: '' as Ref<Action>,
    SetParent: '' as Ref<Action<Doc, any>>,
    UnsetParent: '' as Ref<Action<Doc, any>>,
    PublicLink: '' as Ref<Action<Doc, any>>,
    Duplicate: '' as Ref<Action<Doc, any>>,
    CreateChild: '' as Ref<Action>
  },
  actionImpl: {
    DeleteMasterTag: '' as ViewAction,
    EditSpace: '' as ViewAction,
    CreateChild: '' as ViewAction
  },
  app: {
    Card: '' as Ref<Doc>
  },
  viewlet: {
    CardTable: '' as Ref<Viewlet>,
    CardList: '' as Ref<Viewlet>,
    CardChildList: '' as Ref<Viewlet>,
    CardFeedDescriptor: '' as Ref<ViewletDescriptor>,
    CardFeed: '' as Ref<Viewlet>,
    CardGridDescriptor: '' as Ref<ViewletDescriptor>,
    CardGrid: '' as Ref<Viewlet>,
    CardRelationshipTable: '' as Ref<Viewlet>
  },
  completion: {
    CardQuery: '' as Resource<ObjectSearchFactory>,
    CardCategory: '' as Ref<ObjectSearchCategory>
  },
  sectionComponent: {
    AttachmentsSection: '' as AnyComponent,
    ChildrenSection: '' as AnyComponent,
    ContentSection: '' as AnyComponent,
    PropertiesSection: '' as AnyComponent,
    RelationsSection: '' as AnyComponent,
    OldMessagesSection: '' as AnyComponent
  },
  permission: {
    CreateCard: '' as Ref<Permission>,
    RemoveCard: '' as Ref<Permission>,
    UpdateCard: '' as Ref<Permission>,
    AddTag: '' as Ref<Permission>,
    RemoveTag: '' as Ref<Permission>,
    ForbidCreateCard: '' as Ref<Permission>,
    ForbidRemoveCard: '' as Ref<Permission>,
    ForbidUpdateCard: '' as Ref<Permission>,
    ForbidAddTag: '' as Ref<Permission>,
    ForbidRemoveTag: '' as Ref<Permission>,
    LockSection: '' as Ref<Permission>,
    UnlockSection: '' as Ref<Permission>
  },
  class: {
    Card: '' as Ref<Class<Card>>,
    MasterTag: '' as Ref<Class<MasterTag>>,
    Tag: '' as Ref<Class<Tag>>,
    MasterTagEditorSection: '' as Ref<Class<MasterTagEditorSection>>,
    CardSpace: '' as Ref<Class<CardSpace>>,
    Role: '' as Ref<Class<Role>>,
    CardSection: '' as Ref<Class<CardSection>>,
    FavoriteCard: '' as Ref<Class<FavoriteCard>>,
    FavoriteType: '' as Ref<Class<FavoriteType>>,
    PermissionObjectClass: '' as Ref<Class<PermissionObjectClass>>,
    ExportExtension: '' as Ref<Class<ExportExtension>>
  },
  mixin: {
    CardViewDefaults: '' as Ref<Mixin<CardViewDefaults>>,
    CreateCardExtension: '' as Ref<Mixin<CreateCardExtension>>,
    DuplicateSetting: '' as Ref<Mixin<DuplicateSetting>>
  },
  space: {
    Default: '' as Ref<CardSpace>
  },
  spaceType: {
    SpaceType: '' as Ref<SpaceType>
  },
  types: {
    File: '' as Ref<MasterTag>,
    Document: '' as Ref<MasterTag>
  },
  icon: {
    MasterTags: '' as Asset,
    MasterTag: '' as Asset,
    Tag: '' as Asset,
    Tags: '' as Asset,
    Card: '' as Asset,
    File: '' as Asset,
    View: '' as Asset,
    Document: '' as Asset,
    Home: '' as Asset,
    Space: '' as Asset,
    Expand: '' as Asset,
    Feed: '' as Asset,
    All: '' as Asset,
    Duplicate: '' as Asset,
    Grid: '' as Asset,
    Lock: '' as Asset
  },
  extensions: {
    EditCardExtension: '' as ComponentExtensionId,
    EditCardHeaderExtension: '' as ComponentExtensionId
  },
  string: {
    MasterTag: '' as IntlString,
    MasterTags: '' as IntlString,
    Tags: '' as IntlString,
    Tag: '' as IntlString,
    Card: '' as IntlString,
    Cards: '' as IntlString,
    CardApplication: '' as IntlString,
    Views: '' as IntlString,
    Labels: '' as IntlString,
    GetIndividualPublicLink: '' as IntlString,
    AddTag: '' as IntlString,
    Feed: '' as IntlString,
    AllCards: '' as IntlString,
    Grid: '' as IntlString,
    Favorites: '' as IntlString,
    CreateCard: '' as IntlString,
    Version: '' as IntlString,
    Versions: '' as IntlString,
    LockSection: '' as IntlString,
    UnLockSection: '' as IntlString,
    SectionLocked: '' as IntlString,
    SectionUnlocked: '' as IntlString,
    ShowAllVersions: '' as IntlString,
    Default: '' as IntlString,
    CreateMasterTag: '' as IntlString,
    CreateTag: '' as IntlString,
    Content: '' as IntlString,
    Parent: '' as IntlString,
    CardLibrary: '' as IntlString,
    ConfigDescription: '' as IntlString,
    SearchCard: '' as IntlString,
    MinimizeAll: '' as IntlString,
    ExpandAll: '' as IntlString,
    DeleteTag: '' as IntlString,
    DeleteTagConfirm: '' as IntlString,
    DeleteMasterTag: '' as IntlString,
    DeleteMasterTagConfirm: '' as IntlString,
    TagRelations: '' as IntlString,
    UnsetParent: '' as IntlString,
    SetParent: '' as IntlString,
    CreateChild: '' as IntlString,
    Children: '' as IntlString,
    CreateView: '' as IntlString,
    EditView: '' as IntlString,
    SelectViewType: '' as IntlString,
    Document: '' as IntlString,
    Documents: '' as IntlString,
    ChangeType: '' as IntlString,
    ChangeTypeWarning: '' as IntlString,
    MasterDetailViews: '' as IntlString,
    SelectType: '' as IntlString,
    CreateSpace: '' as IntlString,
    NumberTypes: '' as IntlString,
    Properties: '' as IntlString,
    RichtextProperties: '' as IntlString,
    NoChildren: '' as IntlString,
    AddCollaborators: '' as IntlString,
    CardTitle: '' as IntlString,
    CardContent: '' as IntlString,
    Post: '' as IntlString,
    ShowLess: '' as IntlString,
    Duplicate: '' as IntlString,
    Export: '' as IntlString,
    Import: '' as IntlString,
    NewVersion: '' as IntlString,
    Versioning: '' as IntlString,
    EnableVersioning: '' as IntlString,
    EnableVersioningConfirm: '' as IntlString,
    NewVersionConfirmation: '' as IntlString,
    RelationCopyDescr: '' as IntlString,
    CreateCardPersmissionDescription: '' as IntlString,
    UpdateCardPersmissionDescription: '' as IntlString,
    RemoveCardPersmissionDescription: '' as IntlString,
    AddTagPersmissionDescription: '' as IntlString,
    RemoveTagPersmissionDescription: '' as IntlString,
    RemoveCard: '' as IntlString,
    UpdateCard: '' as IntlString,
    CreateCardPermission: '' as IntlString,
    AddTagPermission: '' as IntlString,
    RemoveTag: '' as IntlString,
    ForbidCreateCardPersmissionDescription: '' as IntlString,
    ForbidUpdateCardPersmissionDescription: '' as IntlString,
    ForbidRemoveCardPersmissionDescription: '' as IntlString,
    ForbidAddTagPersmissionDescription: '' as IntlString,
    ForbidRemoveTagPersmissionDescription: '' as IntlString,
    ForbidRemoveCard: '' as IntlString,
    ForbidUpdateCard: '' as IntlString,
    ForbidCreateCardPermission: '' as IntlString,
    ForbidAddTagPermission: '' as IntlString,
    ForbidRemoveTag: '' as IntlString,
    CardUpdated: '' as IntlString,
    CardCreated: '' as IntlString,
    MyCards: '' as IntlString,
    GotoMyCards: '' as IntlString,
    SingleColumn: '' as IntlString,
    BaseType: '' as IntlString,
    BaseTypeDescription: '' as IntlString,
    TwoColumns: '' as IntlString,
    LayoutAuto: '' as IntlString,
    TableOfContents: '' as IntlString
  },
  section: {
    Attachments: '' as Ref<CardSection>,
    Children: '' as Ref<CardSection>,
    Content: '' as Ref<CardSection>,
    Properties: '' as Ref<CardSection>,
    Relations: '' as Ref<CardSection>,
    OldMessages: '' as Ref<CardSection>
  },
  ids: {
    CardWidget: '' as Ref<Doc>,
    CardNotificationGroup: '' as Ref<Doc>,
    MasterTags: '' as Ref<Doc>,
    ManageMasterTags: '' as Ref<Doc>,
    TagRelations: '' as Ref<Doc>,
    FileNotificationGroup: '' as Ref<NotificationGroup>,
    DocumentNotificationGroup: '' as Ref<NotificationGroup>
  },
  component: {
    CardTagColored: '' as AnyComponent,
    CardTagsColored: '' as AnyComponent,
    CardIcon: '' as AnyComponent,
    CardArrayEditor: '' as AnyComponent,
    CardFeedView: '' as AnyComponent,
    ManageMasterTags: '' as AnyComponent,
    ManageMasterTagsContent: '' as AnyComponent,
    ManageMasterTagsTools: '' as AnyComponent,
    MasterTags: '' as AnyComponent,
    CreateTag: '' as AnyComponent,
    DuplicateCard: '' as AnyComponent,
    CardPresenter: '' as AnyComponent,
    CardsPresenter: '' as AnyComponent,
    FavoriteCardPresenter: '' as AnyComponent,
    EditCard: '' as AnyComponent,
    Main: '' as AnyComponent,
    GeneralSection: '' as AnyComponent,
    ProperitiesSection: '' as AnyComponent,
    TagsSection: '' as AnyComponent,
    ChildsSection: '' as AnyComponent,
    RelationsSection: '' as AnyComponent,
    SetParentActionPopup: '' as AnyComponent,
    RelationSetting: '' as AnyComponent,
    ViewsSection: '' as AnyComponent,
    EditView: '' as AnyComponent,
    CardEditor: '' as AnyComponent,
    CardRefPresenter: '' as AnyComponent,
    ChangeType: '' as AnyComponent,
    CreateCardButton: '' as AnyComponent,
    CreateSpace: '' as AnyComponent,
    SpacePresenter: '' as AnyComponent,
    TypesNavigator: '' as AnyComponent,
    RolesSection: '' as AnyComponent,
    EditRole: '' as AnyComponent,
    CardWidget: '' as AnyComponent,
    CardWidgetTab: '' as AnyComponent,
    CreateCard: '' as AnyComponent,
    CardHeaderButton: '' as AnyComponent,
    CreateRolePopup: '' as AnyComponent,
    MyCards: '' as AnyComponent,
    CardGridView: '' as AnyComponent
  },
  function: {
    OpenCardInSidebar: '' as Resource<(_id: Ref<Card>, card?: Card) => Promise<void>>,
    GetSpaceAccessPublicLink: '' as Resource<(doc?: Doc | Doc[]) => Promise<string>>,
    CanGetSpaceAccessPublicLink: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CardFactory: '' as Resource<(props?: Record<string, any>) => Promise<Ref<Doc> | undefined>>,
    CardReferenceObjectProvider: '' as Resource<
      <T extends Doc>(client: Client, ref: Ref<T>, doc?: T) => Promise<Doc | undefined>
    >,
    FormatCardMarkdownValue: '' as Resource<ValueFormatter>,
    CheckChildrenSectionVisibility: '' as Resource<(doc: Card) => Promise<boolean>>,
    CardTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    GetCardLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    CardCustomLinkMatch: '' as Resource<(doc: Doc) => boolean>,
    CardCustomLinkEncode: '' as Resource<(doc: Doc) => Location>,
    CheckRelationsSectionVisibility: '' as Resource<(doc: Card) => Promise<boolean>>,
    CheckOldMessagesSectionVisibility: '' as Resource<(doc: Card) => Promise<boolean>>,
    ShowAllVersions: '' as Resource<(value: any, query: DocumentQuery<Doc>) => DocumentQuery<Doc>>
  },
  label: {
    Subscribed: '' as Ref<Doc>,
    NewMessages: '' as Ref<Doc>
  }
})

export default cardPlugin
