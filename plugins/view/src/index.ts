//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2023 Hardcore Engineering Inc.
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

import { Class, Doc, DocumentQuery, FindOptions, Mixin, Ref, type Blob, type BlobMetadata } from '@hcengineering/core'
import { Asset, IntlString, Plugin, Resource, plugin } from '@hcengineering/platform'
import type { PopupAlignment, PopupPosAlignment, AnyComponent, ComponentExtensionId } from '@hcengineering/platform/ui'
import type {
  FileOrBlob,
  FilePreviewExtension,
  PresentationMiddlewareFactory,
  PresentationMiddlewareCreator
} from './presentation'
import {
  type FilterFunction,
  type ViewOptionsAction,
  Action,
  ActionCategory,
  ActivityAttributePresenter,
  Aggregation,
  AllValuesFunc,
  ArrayEditor,
  AttrApplier,
  AttrPresenter,
  AttributeEditor,
  AttributeFilter,
  AttributeFilterPresenter,
  AttributePresenter,
  BaseQuery,
  ClassFilters,
  ClassSortFuncs,
  CollectionEditor,
  CollectionPresenter,
  CustomObjectLinkProvider,
  FilterMode,
  FilteredView,
  FilteredViewPreference,
  Groupping,
  IgnoreActions,
  InlineAttributEditor,
  LinkIdProvider,
  LinkPresenter,
  LinkProvider,
  ListHeaderExtra,
  ListItemPresenter,
  ObjectEditor,
  ObjectEditorFooter,
  ObjectEditorHeader,
  ObjectFactory,
  ObjectIcon,
  ObjectIdentifier,
  ObjectPanel,
  ActionMenu,
  ObjectPresenter,
  SidebarObjectPreview,
  ObjectTitle,
  ObjectTooltip,
  ObjectValidator,
  OpenDocumentFunction,
  PreviewPresenter,
  ReferenceObjectProvider,
  ReferenceVersionsProvider,
  SpaceHeader,
  SpaceName,
  SpacePresenter,
  TypeEditor,
  ViewAction,
  ViewCategoryAction,
  Viewlet,
  ViewletDescriptor,
  ViewletPreference,
  ViewletViewAction,
  ObjectLabel
} from './types'

export * from './content'
export * from './types'
export * from './utils'

/**
 * @public
 */
export const viewId = 'view' as Plugin

/**
 * @public
 */
const view = plugin(viewId, {
  extension: {
    Audio: '' as Ref<FilePreviewExtension>,
    Image: '' as Ref<FilePreviewExtension>,
    Video: '' as Ref<FilePreviewExtension>,
    PDF: '' as Ref<FilePreviewExtension>,
    Text: '' as Ref<FilePreviewExtension>
  },
  pipeline: {
    PresentationMiddleware: '' as Ref<PresentationMiddlewareFactory>,
    AnalyticsMiddleware: '' as Ref<PresentationMiddlewareFactory>,
    ReadOnlyAccessMiddleware: '' as Ref<PresentationMiddlewareFactory>
  },
  mixin: {
    ClassFilters: '' as Ref<Mixin<ClassFilters>>,
    AttributeFilter: '' as Ref<Mixin<AttributeFilter>>,
    AttributeEditor: '' as Ref<Mixin<AttributeEditor>>,
    CollectionPresenter: '' as Ref<Mixin<CollectionPresenter>>,
    CollectionEditor: '' as Ref<Mixin<CollectionEditor>>,
    InlineAttributEditor: '' as Ref<Mixin<InlineAttributEditor>>,
    ArrayEditor: '' as Ref<Mixin<ArrayEditor>>,
    AttributePresenter: '' as Ref<Mixin<AttributePresenter>>,
    ActivityAttributePresenter: '' as Ref<Mixin<ActivityAttributePresenter>>,
    ListItemPresenter: '' as Ref<Mixin<ListItemPresenter>>,
    ObjectEditor: '' as Ref<Mixin<ObjectEditor>>,
    ObjectPresenter: '' as Ref<Mixin<ObjectPresenter>>,
    ObjectEditorHeader: '' as Ref<Mixin<ObjectEditorHeader>>,
    ObjectEditorFooter: '' as Ref<Mixin<ObjectEditorFooter>>,
    ObjectPanelFooter: '' as Ref<Mixin<ObjectEditorFooter>>,
    ObjectValidator: '' as Ref<Mixin<ObjectValidator>>,
    ObjectFactory: '' as Ref<Mixin<ObjectFactory>>,
    ObjectTitle: '' as Ref<Mixin<ObjectTitle>>,
    ObjectLabel: '' as Ref<Mixin<ObjectLabel>>,
    ObjectIdentifier: '' as Ref<Mixin<ObjectIdentifier>>,
    ReferenceObjectProvider: '' as Ref<Mixin<ReferenceObjectProvider>>,
    ReferenceVersionsProvider: '' as Ref<Mixin<ReferenceVersionsProvider>>,
    ObjectTooltip: '' as Ref<Mixin<ObjectTooltip>>,
    SpaceHeader: '' as Ref<Mixin<SpaceHeader>>,
    SpaceName: '' as Ref<Mixin<SpaceName>>,
    IgnoreActions: '' as Ref<Mixin<IgnoreActions>>,
    PreviewPresenter: '' as Ref<Mixin<PreviewPresenter>>,
    ListHeaderExtra: '' as Ref<Mixin<ListHeaderExtra>>,
    SortFuncs: '' as Ref<Mixin<ClassSortFuncs>>,
    AllValuesFunc: '' as Ref<Mixin<AllValuesFunc>>,
    ObjectPanel: '' as Ref<Mixin<ObjectPanel>>,
    ActionMenu: '' as Ref<Mixin<ActionMenu>>,
    SidebarObjectPreview: '' as Ref<Mixin<SidebarObjectPreview>>,
    LinkProvider: '' as Ref<Mixin<LinkProvider>>,
    LinkIdProvider: '' as Ref<Mixin<LinkIdProvider>>,
    SpacePresenter: '' as Ref<Mixin<SpacePresenter>>,
    AttributeFilterPresenter: '' as Ref<Mixin<AttributeFilterPresenter>>,
    Aggregation: '' as Ref<Mixin<Aggregation>>,
    Groupping: '' as Ref<Mixin<Groupping>>,
    ObjectIcon: '' as Ref<Mixin<ObjectIcon>>,
    CustomObjectLinkProvider: '' as Ref<Mixin<CustomObjectLinkProvider>>,
    BaseQuery: '' as Ref<Mixin<BaseQuery<Doc>>>,
    TypeEditor: '' as Ref<Mixin<TypeEditor>>
  },
  class: {
    ViewletPreference: '' as Ref<Class<ViewletPreference>>,
    ViewletDescriptor: '' as Ref<Class<ViewletDescriptor>>,
    Viewlet: '' as Ref<Class<Viewlet>>,
    ViewletViewAction: '' as Ref<Class<ViewletViewAction>>,
    Action: '' as Ref<Class<Action>>,
    ActionCategory: '' as Ref<Class<ActionCategory>>,
    LinkPresenter: '' as Ref<Class<LinkPresenter>>,
    FilterMode: '' as Ref<Class<FilterMode>>,
    FilteredView: '' as Ref<Class<FilteredView>>,
    FilteredViewPreference: '' as Ref<Class<FilteredViewPreference>>,
    AttrPresenter: '' as Ref<Class<AttrPresenter>>,
    AttrApplier: '' as Ref<Class<AttrApplier>>
  },
  action: {
    Delete: '' as Ref<Action>,
    Archive: '' as Ref<Action>,
    UnArchive: '' as Ref<Action>,
    Join: '' as Ref<Action>,
    Leave: '' as Ref<Action>,
    Move: '' as Ref<Action>,
    MoveLeft: '' as Ref<Action>,
    MoveRight: '' as Ref<Action>,
    MoveUp: '' as Ref<Action>,
    MoveDown: '' as Ref<Action>,

    SelectItem: '' as Ref<Action>,
    SelectItemAll: '' as Ref<Action>,
    SelectItemNone: '' as Ref<Action>,
    SelectUp: '' as Ref<Action>,
    SelectDown: '' as Ref<Action>,

    ShowPreview: '' as Ref<Action>,
    ShowActions: '' as Ref<Action>,
    Preview: '' as Ref<Action>,

    // Edit document
    Open: '' as Ref<Action>,
    OpenInNewTab: '' as Ref<Action>,
    OpenInSidebar: '' as Ref<Action>,
    RemoveRelation: '' as Ref<Action>,

    CopyLink: '' as Ref<Action<Doc, any>>,
    CopyDocumentMarkdown: '' as Ref<Action<Doc, any>>
  },
  viewlet: {
    Table: '' as Ref<ViewletDescriptor>,
    List: '' as Ref<ViewletDescriptor>,
    MasterDetail: '' as Ref<ViewletDescriptor>,
    Tree: '' as Ref<ViewletDescriptor>,
    Document: '' as Ref<ViewletDescriptor>,
    RelationshipTable: '' as Ref<ViewletDescriptor>
  },
  component: {
    ValueFilter: '' as AnyComponent,
    ActionsPopup: '' as AnyComponent,
    ObjectPresenter: '' as AnyComponent,
    EditDoc: '' as AnyComponent,
    SpacePresenter: '' as AnyComponent,
    BooleanTruePresenter: '' as AnyComponent,
    ValueSelector: '' as AnyComponent,
    GrowPresenter: '' as AnyComponent,
    DividerPresenter: '' as AnyComponent,
    IconWithEmoji: '' as AnyComponent,
    AttachedDocPanel: '' as AnyComponent,
    ObjectMention: '' as AnyComponent,
    SearchSelector: '' as AnyComponent,
    FoldersBrowser: '' as AnyComponent,
    PersonIdPresenter: '' as AnyComponent,
    AccountUuidPresenter: '' as AnyComponent,
    PersonIdFilter: '' as AnyComponent,
    RolePresenter: '' as AnyComponent,
    ReadOnlyNotification: '' as AnyComponent,
    ForbiddenNotification: '' as AnyComponent,
    DatePresenter: '' as AnyComponent,
    DateEditor: '' as AnyComponent,
    TimestampLabel: '' as AnyComponent,
    SidebarPreviewWidget: '' as AnyComponent,
    ObjectFilter: '' as AnyComponent,
    DateFilter: '' as AnyComponent,
    ArrayFilter: '' as AnyComponent,
    StringFilter: '' as AnyComponent,
    TimestampFilter: '' as AnyComponent,
    FilterTypePopup: '' as AnyComponent,
    ProxyPresenter: '' as AnyComponent,
    ArrayEditor: '' as AnyComponent,
    SpaceTypeSelector: '' as AnyComponent,
    MasterDetailBrowser: '' as AnyComponent,
    NumberEditor: '' as AnyComponent,
    NumberPresenter: '' as AnyComponent,
    IdPresenter: '' as AnyComponent,
    StringEditor: '' as AnyComponent,
    StringEditorPopup: '' as AnyComponent,
    StringPresenter: '' as AnyComponent,
    HyperlinkPresenter: '' as AnyComponent,
    HyperlinkEditor: '' as AnyComponent,
    HyperlinkEditorPopup: '' as AnyComponent,
    IntlStringPresenter: '' as AnyComponent,
    FileSizePresenter: '' as AnyComponent,
    MarkupDiffPresenter: '' as AnyComponent,
    MarkupPresenter: '' as AnyComponent,
    BooleanPresenter: '' as AnyComponent,
    BooleanEditor: '' as AnyComponent,
    BinaryBooleanEditor: '' as AnyComponent,
    TimestampPresenter: '' as AnyComponent,
    DateTimePresenter: '' as AnyComponent,
    TableBrowser: '' as AnyComponent,
    RelationshipTableBrowser: '' as AnyComponent,
    YoutubePresenter: '' as AnyComponent,
    GithubPresenter: '' as AnyComponent,
    ClassPresenter: '' as AnyComponent,
    ClassRefPresenter: '' as AnyComponent,
    EnumEditor: '' as AnyComponent,
    EnumArrayEditor: '' as AnyComponent,
    HTMLEditor: '' as AnyComponent,
    CollaborativeHTMLEditor: '' as AnyComponent,
    CollaborativeDocEditor: '' as AnyComponent,
    MarkupEditor: '' as AnyComponent,
    MarkupEditorPopup: '' as AnyComponent,
    ListView: '' as AnyComponent,
    SpaceRefPresenter: '' as AnyComponent,
    EnumPresenter: '' as AnyComponent,
    StatusPresenter: '' as AnyComponent,
    StatusRefPresenter: '' as AnyComponent,
    PersonArrayEditor: '' as AnyComponent,
    PersonIdFilterValuePresenter: '' as AnyComponent,
    DateFilterPresenter: '' as AnyComponent,
    StringFilterPresenter: '' as AnyComponent,
    AudioViewer: '' as AnyComponent,
    ImageViewer: '' as AnyComponent,
    VideoViewer: '' as AnyComponent,
    PDFViewer: '' as AnyComponent,
    TextViewer: '' as AnyComponent,
    BaseDocPresenter: '' as AnyComponent,
    MasterDetailView: '' as AnyComponent,
    AssociationPresenter: '' as AnyComponent,
    TreeView: '' as AnyComponent,
    AddRelationPopup: '' as AnyComponent
  },
  ids: {
    IconWithEmoji: '' as Asset,
    PreviewWidget: '' as Ref<Doc>
  },
  string: {
    ShowEmptyGroups: '' as IntlString,
    CustomizeView: '' as IntlString,
    CustomAttributes: '' as IntlString,
    LabelNA: '' as IntlString,
    View: '' as IntlString,
    FilteredViews: '' as IntlString,
    NewFilteredView: '' as IntlString,
    FilteredViewName: '' as IntlString,
    Move: '' as IntlString,
    MoveClass: '' as IntlString,
    SelectToMove: '' as IntlString,
    Cancel: '' as IntlString,
    List: '' as IntlString,
    Grid: '' as IntlString,
    AddSavedView: '' as IntlString,
    Timeline: '' as IntlString,
    Public: '' as IntlString,
    Hide: '' as IntlString,
    Rename: '' as IntlString,
    Assigned: '' as IntlString,
    Open: '' as IntlString,
    OpenInNewTab: '' as IntlString,
    OpenInSidebar: '' as IntlString,
    Created: '' as IntlString,
    Delete: '' as IntlString,
    Then: '' as IntlString,
    Or: '' as IntlString,
    Subscribed: '' as IntlString,
    HyperlinkPlaceholder: '' as IntlString,
    CopyToClipboard: '' as IntlString,
    CopyAll: '' as IntlString,
    NoGrouping: '' as IntlString,
    Type: '' as IntlString,
    ViewletViewAction: '' as IntlString,
    UnArchive: '' as IntlString,
    Archive: '' as IntlString,
    Save: '' as IntlString,
    PublicView: '' as IntlString,
    Archived: '' as IntlString,
    MoreActions: '' as IntlString,
    Pin: '' as IntlString,
    Unpin: '' as IntlString,
    Join: '' as IntlString,
    Leave: '' as IntlString,
    Copied: '' as IntlString,
    MarkdownCopiedToClipboard: '' as IntlString,
    MarkdownCopyFailed: '' as IntlString,
    TableCopiedToClipboard: '' as IntlString,
    TableCopyFailed: '' as IntlString,
    And: '' as IntlString,
    Title: '' as IntlString,
    DeleteObject: '' as IntlString,
    DeleteObjectConfirm: '' as IntlString,
    RemoveRelationConfirmation: '' as IntlString,
    RemoveRelation: '' as IntlString,
    MasterDetail: '' as IntlString,
    Tree: '' as IntlString,
    Document: '' as IntlString,
    Loading: '' as IntlString,
    ReadOnlyWarningTitle: '' as IntlString,
    ReadOnlyWarningMessage: '' as IntlString,
    ReadOnlySignUp: '' as IntlString,
    ReadOnlyJoinWorkspace: '' as IntlString,
    ReadOnlyWorkspaceWarningTitle: '' as IntlString,
    ReadOnlyWorkspaceWarningMessage: '' as IntlString,
    PermissionWarningTitle: '' as IntlString,
    PermissionWarningMessage: '' as IntlString,
    AccessDeniedTitle: '' as IntlString,
    AccessDeniedMessage: '' as IntlString,
    NotSpaceMemberMessage: '' as IntlString,
    SpaceOwnerOnlyMessage: '' as IntlString,
    LastSpaceOwnerMessage: '' as IntlString,
    SpaceRoleMessage: '' as IntlString,
    WorkspaceOwnerOnlyMessage: '' as IntlString,
    SeatLimitMessage: '' as IntlString,
    PlanLimitWarningTitle: '' as IntlString,
    PlanLimitWarningMessage: '' as IntlString,
    Icon: '' as IntlString,
    Select: '' as IntlString,
    Color: '' as IntlString,
    AutomationOnly: '' as IntlString,
    CopyDocumentMarkdown: '' as IntlString,
    RoleLabel: '' as IntlString,
    ForbidAttributeChanges: '' as IntlString,
    AllowAttributeChanges: '' as IntlString,
    NoCreatePermissionTitle: '' as IntlString,
    CopyAsMarkdownTable: '' as IntlString,
    GroupAndSort: '' as IntlString,
    Table: '' as IntlString,
    TextShownFirst: '' as IntlString,
    MarkdownPreview: '' as IntlString,
    MarkdownSource: '' as IntlString,
    MarkdownTooLarge: '' as IntlString,
    TextShownLast: '' as IntlString,
    Contains: '' as IntlString,
    NotContains: '' as IntlString,
    ValueIsSet: '' as IntlString,
    LabelYes: '' as IntlString,
    LabelNo: '' as IntlString,
    ChooseAColor: '' as IntlString,

    DeletePopupNoPermissionTitle: '' as IntlString,
    DeletePopupNoPermissionLabel: '' as IntlString,
    DeletePopupCreatorLabel: '' as IntlString,
    DeletePopupOwnerLabel: '' as IntlString,
    ArchiveConfirm: '' as IntlString,
    UnArchiveConfirm: '' as IntlString,
    Assignees: '' as IntlString,
    Labels: '' as IntlString,
    ActionPlaceholder: '' as IntlString,
    RestoreDefaults: '' as IntlString,
    Filter: '' as IntlString,
    ClearFilters: '' as IntlString,
    FilterIsNot: '' as IntlString,
    FilterIsEither: '' as IntlString,
    FilterIsEitherPlural: '' as IntlString,
    FilterArrayAll: '' as IntlString,
    FilterArrayAny: '' as IntlString,
    FilterStatesCount: '' as IntlString,
    FilterRemoved: '' as IntlString,
    FilterUpdated: '' as IntlString,
    FilterLessThan: '' as IntlString,
    FilterGreaterThan: '' as IntlString,
    Before: '' as IntlString,
    After: '' as IntlString,
    Apply: '' as IntlString,
    IncludeItemsThatMatch: '' as IntlString,
    AnyFilter: '' as IntlString,
    AllFilters: '' as IntlString,
    MatchCriteria: '' as IntlString,
    DontMatchCriteria: '' as IntlString,
    MarkupEditor: '' as IntlString,
    Grouping: '' as IntlString,
    Ordering: '' as IntlString,
    Manual: '' as IntlString,
    ShowPreviewOnClick: '' as IntlString,
    Shown: '' as IntlString,
    Total: '' as IntlString,
    Overdue: '' as IntlString,
    Today: '' as IntlString,
    Yesterday: '' as IntlString,
    ThisWeek: '' as IntlString,
    NextWeek: '' as IntlString,
    ThisMonth: '' as IntlString,
    NextMonth: '' as IntlString,
    NotSpecified: '' as IntlString,
    ExactDate: '' as IntlString,
    BeforeDate: '' as IntlString,
    AfterDate: '' as IntlString,
    BetweenDates: '' as IntlString,
    SaveAs: '' as IntlString,
    Between: '' as IntlString,
    ShowColors: '' as IntlString,
    ShowDays: '' as IntlString,
    Show: '' as IntlString,
    ChooseIcon: '' as IntlString,
    IconColor: '' as IntlString,
    IconCategory: '' as IntlString,
    EmojiCategory: '' as IntlString,
    NumberItems: '' as IntlString,
    ToViewCommands: '' as IntlString,
    NoRelations: '' as IntlString,
    RelationshipTable: '' as IntlString,
    Role: '' as IntlString,
    // Keybaord actions
    MoveUp: '' as IntlString,
    MoveDown: '' as IntlString,
    MoveLeft: '' as IntlString,
    MoveRight: '' as IntlString,
    SelectItem: '' as IntlString,
    SelectItemAll: '' as IntlString,
    SelectItemNone: '' as IntlString,
    SelectUp: '' as IntlString,
    SelectDown: '' as IntlString,
    ShowPreview: '' as IntlString,
    ShowActions: '' as IntlString,
    // Action categories
    General: '' as IntlString,
    Navigation: '' as IntlString,
    Editor: '' as IntlString,
    MarkdownFormatting: '' as IntlString,
    HideArchived: '' as IntlString,
    CopyLink: '' as IntlString
  },
  icon: {
    Table: '' as Asset,
    List: '' as Asset,
    Delete: '' as Asset,
    MoreH: '' as Asset,
    Move: '' as Asset,
    Archive: '' as Asset,
    Statuses: '' as Asset,
    Setting: '' as Asset,
    Open: '' as Asset,
    Edit: '' as Asset,
    CopyId: '' as Asset,
    CopyLink: '' as Asset,
    ArrowRight: '' as Asset,
    Views: '' as Asset,
    Pin: '' as Asset,
    Model: '' as Asset,
    DevModel: '' as Asset,
    Filter: '' as Asset,
    Configure: '' as Asset,
    Star: '' as Asset,
    Eye: '' as Asset,
    EyeCrossed: '' as Asset,
    Bubble: '' as Asset,
    CheckCircle: '' as Asset,
    Add: '' as Asset,
    Image: '' as Asset,
    Table2: '' as Asset,
    MarkdownSource: '' as Asset,
    CodeBlock: '' as Asset,
    SeparatorLine: '' as Asset,
    Circle: '' as Asset,
    Join: '' as Asset,
    Leave: '' as Asset,
    Copy: '' as Asset,
    TodoList: '' as Asset,
    DetailsFilled: '' as Asset,
    OpenInNewTab: '' as Asset,
    Sidebar: '' as Asset,
    Translate: '' as Asset,
    Undo: '' as Asset,
    Video: '' as Asset,
    Audio: '' as Asset,
    File: '' as Asset,
    PinTack: '' as Asset,
    Feather: '' as Asset,
    MasterDetail: '' as Asset,
    Tree: '' as Asset,
    Document: '' as Asset,
    Print: '' as Asset,
    AiStar: '' as Asset
  },
  category: {
    General: '' as Ref<ActionCategory>,
    GeneralNavigation: '' as Ref<ActionCategory>,
    Navigation: '' as Ref<ActionCategory>,
    Editor: '' as Ref<ActionCategory>,
    MarkdownFormatting: '' as Ref<ActionCategory>
  },
  extensions: {
    EditDocTitleExtension: '' as ComponentExtensionId,
    EditDocPreTitleExtension: '' as ComponentExtensionId
  },
  filter: {
    FilterArrayAll: '' as Ref<FilterMode>,
    FilterArrayAny: '' as Ref<FilterMode>,
    FilterObjectIn: '' as Ref<FilterMode>,
    FilterObjectNin: '' as Ref<FilterMode>,
    FilterValueIn: '' as Ref<FilterMode>,
    FilterValueNin: '' as Ref<FilterMode>,
    FilterBefore: '' as Ref<FilterMode>,
    FilterAfter: '' as Ref<FilterMode>,
    FilterContains: '' as Ref<FilterMode>,
    FilterNestedMatch: '' as Ref<FilterMode>,
    FilterNestedDontMatch: '' as Ref<FilterMode>,
    FilterDateOutdated: '' as Ref<FilterMode>,
    FilterDateToday: '' as Ref<FilterMode>,
    FilterDateYesterday: '' as Ref<FilterMode>,
    FilterDateWeek: '' as Ref<FilterMode>,
    FilterDateNextW: '' as Ref<FilterMode>,
    FilterDateM: '' as Ref<FilterMode>,
    FilterDateNextM: '' as Ref<FilterMode>,
    FilterDateNotSpecified: '' as Ref<FilterMode>,
    FilterDateCustom: '' as Ref<FilterMode>,
    FilterDateBetween: '' as Ref<FilterMode>
  },
  popup: {
    PositionElementAlignment: '' as Resource<(e?: Event) => PopupAlignment | undefined>
  },
  function: {
    ShowEmptyGroups: '' as ViewCategoryAction,
    CanEditSpace: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    OpenDocument: '' as Resource<OpenDocumentFunction>,
    CreateDocMiddleware: '' as Resource<PresentationMiddlewareCreator>,
    AnalyticsMiddleware: '' as Resource<PresentationMiddlewareCreator>,
    ReadOnlyAccessMiddleware: '' as Resource<PresentationMiddlewareCreator>,
    FilterArrayAllResult: '' as FilterFunction,
    FilterArrayAnyResult: '' as FilterFunction,
    FilterObjectInResult: '' as FilterFunction,
    FilterObjectNinResult: '' as FilterFunction,
    FilterValueInResult: '' as FilterFunction,
    FilterValueNinResult: '' as FilterFunction,
    FilterBeforeResult: '' as FilterFunction,
    FilterAfterResult: '' as FilterFunction,
    FilterContainsResult: '' as FilterFunction,
    FilterNestedMatchResult: '' as FilterFunction,
    FilterNestedDontMatchResult: '' as FilterFunction,
    FilterDateOutdated: '' as FilterFunction,
    FilterDateToday: '' as FilterFunction,
    FilterDateYesterday: '' as FilterFunction,
    FilterDateWeek: '' as FilterFunction,
    FilterDateNextWeek: '' as FilterFunction,
    FilterDateMonth: '' as FilterFunction,
    FilterDateNextMonth: '' as FilterFunction,
    FilterDateNotSpecified: '' as FilterFunction,
    FilterDateCustom: '' as FilterFunction,
    HideArchived: '' as ViewOptionsAction,
    CanDeleteObject: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanArchiveSpace: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanDeleteSpace: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanJoinSpace: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanLeaveSpace: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    IsClipboardAvailable: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    BlobImageMetadata: '' as Resource<(file: FileOrBlob, blob: Ref<Blob>) => Promise<BlobMetadata | undefined>>,
    BlobVideoMetadata: '' as Resource<(file: FileOrBlob, blob: Ref<Blob>) => Promise<BlobMetadata | undefined>>,
    GetLink: '' as Resource<(doc?: Doc | Doc[]) => Promise<string>>,
    CanCopyLink: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>
  },
  actionImpl: {
    CopyTextToClipboard: '' as ViewAction<{
      textProvider: Resource<(doc: Doc, props: Record<string, any>) => Promise<string>>
      props?: Record<string, any>
    }>,
    CopyDocumentMarkdown: '' as ViewAction<{
      contentClass: Ref<Class<Doc>>
      contentField: string
    }>,
    CopyAsMarkdownTable: '' as ViewAction<{
      cardClass: Ref<Class<Doc>>
      viewlet?: Viewlet
      config?: Array<string | any>
      query?: DocumentQuery<Doc>
      viewOptions?: any
    }>,
    UpdateDocument: '' as ViewAction<{
      key: string
      value: any
      ask?: boolean
      label?: IntlString
      message?: IntlString
    }>,
    ShowPanel: '' as ViewAction<{
      component?: AnyComponent
      element?: PopupPosAlignment
      rightSection?: AnyComponent
    }>,
    ShowPopup: '' as ViewAction<{
      component: AnyComponent
      element?: PopupPosAlignment | Resource<(e?: Event) => PopupAlignment | undefined>
      _id?: string
      _class?: string
      _space?: string
      value?: string
      values?: string
      props?: Record<string, any>
      // Will copy values from selection document to props
      fillProps?: Record<string, string>
    }>,
    ShowEditor: '' as ViewAction<{
      element?: PopupPosAlignment | Resource<(e?: Event) => PopupAlignment | undefined>
      attribute: string
      props?: Record<string, any>
    }>,
    ValueSelector: '' as ViewAction<{
      attribute: string

      // Class object finder
      _class?: Ref<Class<Doc>>
      query?: DocumentQuery<Doc>
      queryOptions?: FindOptions<Doc>
      // Will copy values from selection document to query
      // If set of docs passed, will do $in for values.
      fillQuery?: Record<string, string>

      // A list of fields with matched values to perform action.
      docMatches?: string[]
      searchField?: string

      // Cast doc to mixin
      castRequest?: Ref<Mixin<Doc>>

      // Or list of values to select from
      values?: { icon?: Asset, label: IntlString, id: number | string }[]

      placeholder?: IntlString
    }>,
    AttributeSelector: '' as ViewAction<{
      attribute: string
      isAction?: boolean

      fillProps?: Record<string, string>

      // Or list of values to select from
      values?: { icon?: Asset, label: IntlString, id: number | string }[]

      // If defined, documents will be set into value
      valueKey?: string
    }>,
    Delete: '' as ViewAction,
    OpenInSidebar: '' as ViewAction,
    Archive: '' as ViewAction,
    UnArchive: '' as ViewAction,
    Join: '' as ViewAction,
    Leave: '' as ViewAction,
    Move: '' as ViewAction,
    MoveLeft: '' as ViewAction,
    MoveRight: '' as ViewAction,
    MoveUp: '' as ViewAction,
    MoveDown: '' as ViewAction,

    SelectItem: '' as ViewAction,
    SelectItemAll: '' as ViewAction,
    SelectItemNone: '' as ViewAction,
    SelectUp: '' as ViewAction,
    SelectDown: '' as ViewAction,

    ShowPreview: '' as ViewAction,
    ShowActions: '' as ViewAction,
    Preview: '' as ViewAction,

    Open: '' as ViewAction,
    OpenInNewTab: '' as ViewAction
  }
})
export default view
