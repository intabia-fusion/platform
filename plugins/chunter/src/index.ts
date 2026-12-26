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

import type {
  TChannel as Channel,
  TDirectMessage as DirectMessage,
  TChatMessage as ChatMessage,
  TThreadMessage as ThreadMessage
} from './model/types'
import {
  ActivityInfoMessage,
  ActivityMessage,
  DocUpdateMessage,
  type ActivityMessagesFilter
} from '@hcengineering/activity'
import {
  AccountUuid,
  AttachedDoc,
  Class,
  type Client,
  Configuration,
  Doc,
  DocPreview,
  Mixin,
  Rank,
  Ref,
  Space,
  Timestamp
} from '@hcengineering/core'
import {
  MessageNotificationType,
  type DocNotifyContext,
  type ReadState,
  type NotificationGroup
} from '@hcengineering/notification'
import { type Asset, type Plugin, type Resource, IntlString, plugin } from '@hcengineering/platform'

import type { Preference } from '@hcengineering/preference'
import type { ComponentExtensionId, AnyComponent, Location } from '@hcengineering/platform/ui'
import type { ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import {
  Action,
  type ActionCategory,
  type AttributeApplierFn,
  type ViewAction,
  type Viewlet,
  type ViewletDescriptor
} from '@hcengineering/view'
import { Person, PersonSpace } from '@hcengineering/contact'
import { Widget, WidgetTab, type LocationData, type NavCountStore } from '@hcengineering/workbench'

/**
 * @public
 */
export type ChunterSpace = Space

/**
 * @public
 */
export type { TChannel as Channel } from './model/types'

export type ContentReportReason = 'spam' | 'abuse' | 'inappropriate' | 'other'

export const contentReportReasons: ContentReportReason[] = ['spam', 'abuse', 'inappropriate', 'other']

// A report the client files, in its own PersonSpace so nobody else receives the transient doc;
// the server turns it into moderation cards. Either a channel message or a person.
export interface ContentReportAction extends Doc {
  messageId?: Ref<ChatMessage>
  account?: AccountUuid
  reason: ContentReportReason
}

export type { TDirectMessage as DirectMessage } from './model/types'

/**
 * @public
 */
export interface ObjectChatPanel extends Class<Doc> {
  openByDefault?: boolean
  ignoreKeys: string[]
}

/**
 * @public
 */
export type { TChatMessage as ChatMessage } from './model/types'

/**
 * @public
 */
export type { TThreadMessage as ThreadMessage } from './model/types'

export interface ChatSyncInfo extends Doc {
  user: AccountUuid
  timestamp: Timestamp
}

export interface ChatWidgetTab extends WidgetTab {
  data: {
    _id?: Ref<Doc>
    _class?: Ref<Class<Doc>>
    thread?: Ref<ActivityMessage>
    channelName: string
    selectedMessageId?: Ref<ActivityMessage>
    props?: Record<string, any>
  }
}

export interface Chat extends AttachedDoc {
  account: AccountUuid
  space: Ref<PersonSpace>
  pinned: boolean
  hidden: boolean
  preview?: Ref<DocPreview>
  readState?: Ref<ReadState>
  rank?: Rank
}

export type ChatNavSort = 'lastMessage' | 'name' | 'rank'

export interface ChatNavSortPreference extends Preference {
  sort: ChatNavSort
}

/**
 * @public
 */
export const chunterId = 'chunter' as Plugin

export * from './utils'
export * from './analytics'
export * from './ops'

/**
 * Search facets an indexed chat message carries, see `SearchFilters.facets`.
 */
export const chatMessageFacet = {
  link: 'message-link'
}

export default plugin(chunterId, {
  filter: {
    ChatMessagesFilter: '' as Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>
  },
  space: {
    General: '' as Ref<Channel>,
    Random: '' as Ref<Channel>
  },
  viewlet: {
    Chat: '' as Ref<ViewletDescriptor>,
    Channels: '' as Ref<Viewlet>,
    DirectMessages: '' as Ref<Viewlet>
  },
  category: {
    Chunter: '' as Ref<ActionCategory>
  },
  actionImpl: {
    ReportMessage: '' as ViewAction,
    ReportPerson: '' as ViewAction,
    DownloadAttachments: '' as ViewAction,
    ArchiveChannel: '' as ViewAction,
    HideDirect: '' as ViewAction,
    ShowDirect: '' as ViewAction,
    UnarchiveChannel: '' as ViewAction,
    DeleteChatMessage: '' as ViewAction,
    ReplyToThread: '' as ViewAction,
    TranslateMessage: '' as ViewAction,
    ShowOriginalMessage: '' as ViewAction,
    SummarizeMessages: '' as ViewAction,
    ReplyToMessage: '' as ViewAction,
    ForwardMessage: '' as ViewAction
  },
  completion: {
    ChannelQuery: '' as Resource<ObjectSearchFactory>,
    ChannelCategory: '' as Ref<ObjectSearchCategory>
  },
  icon: {
    Chunter: '' as Asset,
    Download: '' as Asset,
    Hashtag: '' as Asset,
    Thread: '' as Asset,
    Lock: '' as Asset,
    ChannelBrowser: '' as Asset,
    ChunterBrowser: '' as Asset,
    Copy: '' as Asset,
    Messages: '' as Asset,
    Bookmarks: '' as Asset,
    Report: '' as Asset
  },
  component: {
    ContentReportPresenter: '' as AnyComponent,
    ReportReasonPopup: '' as AnyComponent,
    DmHeader: '' as AnyComponent,
    ThreadView: '' as AnyComponent,
    Thread: '' as AnyComponent,
    Reactions: '' as AnyComponent,
    ChatMessageInput: '' as AnyComponent,
    ChatMessagesPresenter: '' as AnyComponent,
    ChatMessagePresenter: '' as AnyComponent,
    ThreadMessagePresenter: '' as AnyComponent,
    ChatMessagePreview: '' as AnyComponent,
    ThreadMessagePreview: '' as AnyComponent,
    DirectIcon: '' as AnyComponent,
    InlineCommentThread: '' as AnyComponent,
    CreateChannel: '' as AnyComponent,
    CreateDirectChat: '' as AnyComponent,
    ChannelHeader: '' as AnyComponent,
    ChannelPanel: '' as AnyComponent,
    ThreadViewPanel: '' as AnyComponent,
    ThreadParentPresenter: '' as AnyComponent,
    EditChannel: '' as AnyComponent,
    ChannelPreview: '' as AnyComponent,
    MessagePreview: '' as AnyComponent,
    CreateDocChannel: '' as AnyComponent,
    SavedMessages: '' as AnyComponent,
    Threads: '' as AnyComponent,
    ChunterBrowser: '' as AnyComponent,
    ChannelIcon: '' as AnyComponent,
    ChannelsAndDMs: '' as AnyComponent,
    ChannelPresenter: '' as AnyComponent,
    DmPresenter: '' as AnyComponent,
    ChannelsPanel: '' as AnyComponent,
    Chat: '' as AnyComponent,
    ChatWidget: '' as AnyComponent,
    ChatWidgetTab: '' as AnyComponent,
    ChatMessageNotificationLabel: '' as AnyComponent,
    ThreadNotificationPresenter: '' as AnyComponent,
    JoinChannelNotificationPresenter: '' as AnyComponent,
    WorkbenchTabExtension: '' as AnyComponent,
    DirectMessageButton: '' as AnyComponent,
    AIChatButton: '' as AnyComponent,
    EmployeePresenter: '' as AnyComponent
  },
  activity: {
    MembersChangedMessage: '' as AnyComponent,
    ChannelCreatedMessage: '' as AnyComponent
  },
  class: {
    ThreadMessage: '' as Ref<Class<ThreadMessage>>,
    ChunterSpace: '' as Ref<Class<ChunterSpace>>,
    Channel: '' as Ref<Class<Channel>>,
    DirectMessage: '' as Ref<Class<DirectMessage>>,
    ContentReportAction: '' as Ref<Class<ContentReportAction>>,
    ChatMessage: '' as Ref<Class<ChatMessage>>,
    ChatSyncInfo: '' as Ref<Class<ChatSyncInfo>>,
    Chat: '' as Ref<Class<Chat>>,
    ChatNavSortPreference: '' as Ref<Class<ChatNavSortPreference>>
  },
  mixin: {
    ObjectChatPanel: '' as Ref<Mixin<ObjectChatPanel>>
  },
  string: {
    Reactions: '' as IntlString,
    EditUpdate: '' as IntlString,
    EditCancel: '' as IntlString,
    Comments: '' as IntlString,
    Comment: '' as IntlString,
    Settings: '' as IntlString,
    ArchiveChannel: '' as IntlString,
    UnarchiveChannel: '' as IntlString,
    ArchiveConfirm: '' as IntlString,
    Message: '' as IntlString,
    MessageOn: '' as IntlString,
    UnarchiveConfirm: '' as IntlString,
    ConvertToPrivate: '' as IntlString,
    DirectNotificationTitle: '' as IntlString,
    DirectNotificationBody: '' as IntlString,
    MessageNotificationBody: '' as IntlString,
    AddCommentPlaceholder: '' as IntlString,
    LeftComment: '' as IntlString,
    Docs: '' as IntlString,
    Chat: '' as IntlString,
    Thread: '' as IntlString,
    ThreadMessage: '' as IntlString,
    ReplyToThread: '' as IntlString,
    Channels: '' as IntlString,
    Direct: '' as IntlString,
    RepliedTo: '' as IntlString,
    AllChannels: '' as IntlString,
    AllContacts: '' as IntlString,
    NewChannel: '' as IntlString,
    TopicOptional: '' as IntlString,
    Visibility: '' as IntlString,
    Public: '' as IntlString,
    Private: '' as IntlString,
    NewDirectChat: '' as IntlString,
    TalkToYulia: '' as IntlString,
    Transcribing: '' as IntlString,
    RecordVoice: '' as IntlString,
    AddMembers: '' as IntlString,
    CloseConversation: '' as IntlString,
    Starred: '' as IntlString,
    DeleteStarred: '' as IntlString,
    StarChannel: '' as IntlString,
    StarConversation: '' as IntlString,
    UnstarChannel: '' as IntlString,
    UnstarConversation: '' as IntlString,
    NoMessagesInChannel: '' as IntlString,
    SendMessagesInChannel: '' as IntlString,
    Joined: '' as IntlString,
    Left: '' as IntlString,
    Added: '' as IntlString,
    Removed: '' as IntlString,
    CreatedChannelOn: '' as IntlString,
    YouJoinedChannel: '' as IntlString,
    AndMore: '' as IntlString,
    IsTyping: '' as IntlString,
    ThreadIn: '' as IntlString,
    TranslateMessage: '' as IntlString,
    Translate: '' as IntlString,
    ShowOriginal: '' as IntlString,
    Translating: '' as IntlString,
    StartConversation: '' as IntlString,
    ViewingThreadFromArchivedChannel: '' as IntlString,
    ViewingArchivedChannel: '' as IntlString,
    OpenChatInSidebar: '' as IntlString,
    SummarizeMessages: '' as IntlString,
    Star: '' as IntlString,
    Unstar: '' as IntlString,
    HideFromChatList: '' as IntlString,
    ShowInChatList: '' as IntlString,
    Leave: '' as IntlString,
    HideAll: '' as IntlString,
    GroupChat: '' as IntlString,
    Seen: '' as IntlString,
    Threads: '' as IntlString,
    ContentReport: '' as IntlString,
    ContentReportNotification: '' as IntlString,
    ContentReportNotificationBody: '' as IntlString,
    ContentReportOpen: '' as IntlString,
    ContentReportDeleteMessage: '' as IntlString,
    ReportMessage: '' as IntlString,
    DownloadAll: '' as IntlString,
    ContentReportReason: '' as IntlString,
    ContentReportSent: '' as IntlString,
    ContentReportSentText: '' as IntlString,
    ContentReportFrom: '' as IntlString,
    ContentReportAbout: '' as IntlString,
    ContentReportTitle: '' as IntlString,
    ContentReportWhere: '' as IntlString,
    ContentReportMessageGone: '' as IntlString,
    ContentReportSpam: '' as IntlString,
    ContentReportAbuse: '' as IntlString,
    ContentReportInappropriate: '' as IntlString,
    ContentReportOther: '' as IntlString,
    Channel: '' as IntlString,
    DirectMessage: '' as IntlString,
    DirectMessages: '' as IntlString,
    CreateChannel: '' as IntlString,
    NewDirectMessage: '' as IntlString,
    ChannelName: '' as IntlString,
    ChannelNamePlaceholder: '' as IntlString,
    ChannelDescription: '' as IntlString,
    About: '' as IntlString,
    Members: '' as IntlString,
    NoMembers: '' as IntlString,
    In: '' as IntlString,
    Replies: '' as IntlString,
    Topic: '' as IntlString,
    New: '' as IntlString,
    GetNewReplies: '' as IntlString,
    TurnOffReplies: '' as IntlString,
    PinMessage: '' as IntlString,
    UnpinMessage: '' as IntlString,
    Pinned: '' as IntlString,
    DeleteMessage: '' as IntlString,
    EditMessage: '' as IntlString,
    Edited: '' as IntlString,
    AndYou: '' as IntlString,
    ShowMoreReplies: '' as IntlString,
    AddToSaved: '' as IntlString,
    RemoveFromSaved: '' as IntlString,
    EmptySavedHeader: '' as IntlString,
    EmptySavedText: '' as IntlString,
    SharedBy: '' as IntlString,
    LeaveChannel: '' as IntlString,
    ChannelBrowser: '' as IntlString,
    Saved: '' as IntlString,
    MessagesBrowser: '' as IntlString,
    ChunterBrowser: '' as IntlString,
    Messages: '' as IntlString,
    NoResults: '' as IntlString,
    SearchPlaceholder: '' as IntlString,
    SearchInChannelPlaceholder: '' as IntlString,
    SearchHintTitle: '' as IntlString,
    SearchHintTyping: '' as IntlString,
    SearchFilterObjectClass: '' as IntlString,
    SearchFilterAllClasses: '' as IntlString,
    SearchFilterMoreClasses: '' as IntlString,
    SearchFilterThreads: '' as IntlString,
    SearchFilterSuggestedClasses: '' as IntlString,
    SearchFilterOtherClasses: '' as IntlString,
    SearchFilterAuthor: '' as IntlString,
    SearchFilterSelected: '' as IntlString,
    SearchFilterObject: '' as IntlString,
    SearchFilterObjectMore: '' as IntlString,
    BrowserMedia: '' as IntlString,
    BrowserFiles: '' as IntlString,
    BrowserLinks: '' as IntlString,
    BrowserAudio: '' as IntlString,
    SearchMediaPlaceholder: '' as IntlString,
    SearchFilesPlaceholder: '' as IntlString,
    SearchLinksPlaceholder: '' as IntlString,
    SearchAudioPlaceholder: '' as IntlString,
    MediaCount: '' as IntlString,
    FilesCount: '' as IntlString,
    LinksCount: '' as IntlString,
    AudioCount: '' as IntlString,
    NoMediaTitle: '' as IntlString,
    NoFilesTitle: '' as IntlString,
    NoLinksTitle: '' as IntlString,
    NoAudioTitle: '' as IntlString,
    BrowserEmptyHint: '' as IntlString,
    GoToMessage: '' as IntlString,
    OpenLink: '' as IntlString,
    FoundInFileContent: '' as IntlString,
    SearchFilterFileType: '' as IntlString,
    SearchFilterAllFileTypes: '' as IntlString,
    SearchInFileText: '' as IntlString,
    SearchFilterDate: '' as IntlString,
    SearchFilterHasAttachment: '' as IntlString,
    SearchFilterOptions: '' as IntlString,
    SearchFilterIncludeTranscription: '' as IntlString,
    SearchFilterClear: '' as IntlString,
    SearchNoResultsTitle: '' as IntlString,
    SearchNoResultsHint: '' as IntlString,
    SearchFailed: '' as IntlString,
    SearchFailedHint: '' as IntlString,
    SearchUnavailable: '' as IntlString,
    SearchRetry: '' as IntlString,
    SearchResultsCount: '' as IntlString,
    SearchResultsCountApprox: '' as IntlString,
    SortByRelevance: '' as IntlString,
    SortByNewest: '' as IntlString,
    SortByOldest: '' as IntlString,
    SearchAllChannels: '' as IntlString,
    SearchClose: '' as IntlString,
    SearchInChannel: '' as IntlString,
    CopyLink: '' as IntlString,
    You: '' as IntlString,
    YouHaveJoinedTheConversation: '' as IntlString,
    NoMessages: '' as IntlString,
    On: '' as IntlString,
    Mentioned: '' as IntlString,
    SentMessage: '' as IntlString,
    PinnedCount: '' as IntlString,
    LoadingHistory: '' as IntlString,
    UnpinChannels: '' as IntlString,
    ArchiveActivityConfirmationTitle: '' as IntlString,
    ArchiveActivityConfirmationMessage: '' as IntlString,
    JoinChannelHeader: '' as IntlString,
    JoinChannelText: '' as IntlString,
    LatestMessages: '' as IntlString,
    ResolveThread: '' as IntlString,
    NoThreadsYet: '' as IntlString,
    ThreadsSortByLastReply: '' as IntlString,
    ThreadsSortByCreated: '' as IntlString,
    NavSort: '' as IntlString,
    NavSortByLastMessage: '' as IntlString,
    NavSortByName: '' as IntlString,
    NavSortManual: '' as IntlString,
    DeleteMessageDescription: '' as IntlString,
    ChannelsAndDMs: '' as IntlString,
    CreateDirect: '' as IntlString,
    ChangeIcon: '' as IntlString,
    PrivateChat: '' as IntlString,
    ShowMessage: '' as IntlString,
    ForwardMessage: '' as IntlString,
    ToWhom: '' as IntlString,
    ApplicationLabelChunter: '' as IntlString,
    MentionedIn: '' as IntlString,
    Content: '' as IntlString,
    Reference: '' as IntlString,
    CreateBy: '' as IntlString,
    Create: '' as IntlString,
    Edit: '' as IntlString,
    MarkUnread: '' as IntlString,
    LastMessage: '' as IntlString,
    MentionNotification: '' as IntlString,
    PinnedMessages: '' as IntlString,
    SavedMessages: '' as IntlString,
    Emoji: '' as IntlString,
    DM: '' as IntlString,
    DMNotification: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString,
    Reacted: '' as IntlString,
    RepliedToThread: '' as IntlString,
    ChannelMessages: '' as IntlString,
    JoinChannel: '' as IntlString
  },
  emailTemplate: {
    DMNotificationText: '' as IntlString,
    DMNotificationHtml: '' as IntlString,
    DMNotificationSubject: '' as IntlString,
    ChannelNotificationText: '' as IntlString,
    ChannelNotificationHtml: '' as IntlString,
    ChannelNotificationSubject: '' as IntlString,
    JoinChannelNotificationText: '' as IntlString,
    JoinChannelNotificationHtml: '' as IntlString,
    JoinChannelNotificationSubject: '' as IntlString,
    ThreadNotificationText: '' as IntlString,
    ThreadNotificationHtml: '' as IntlString,
    ThreadNotificationSubject: '' as IntlString
  },
  ids: {
    DMNotification: '' as Ref<MessageNotificationType<ChatMessage>>,
    ThreadNotification: '' as Ref<MessageNotificationType<ThreadMessage>>,
    ChannelNotification: '' as Ref<MessageNotificationType<ChatMessage>>,
    JoinChannelNotification: '' as Ref<MessageNotificationType<DocUpdateMessage>>,
    ContentReportNotification: '' as Ref<MessageNotificationType<ActivityInfoMessage>>,
    ContentReportsConfiguration: '' as Ref<Configuration>,
    ChatWidget: '' as Ref<Widget>,
    ChunterNotificationGroup: '' as Ref<NotificationGroup>,
    ChatMessagesActivityFilter: '' as Ref<ActivityMessagesFilter>
  },
  extensions: {
    // Buttons in the thread header (above the root message). Contributors filter by root class.
    ThreadHeaderExtension: '' as ComponentExtensionId,
    // Buttons in the header of a 1:1 direct, props: { employee }.
    DirectHeaderExtension: '' as ComponentExtensionId
  },
  app: {
    Chunter: '' as Ref<Doc>
  },
  action: {
    DeleteChatMessage: '' as Ref<Action>,
    LeaveChannel: '' as Ref<Action>,
    RemoveChannel: '' as Ref<Action>,
    TranslateMessage: '' as Ref<Action>,
    SummarizeMessages: '' as Ref<Action>,
    ShowOriginalMessage: '' as Ref<Action>,
    CloseConversation: '' as Ref<Action>,
    ReportMessage: '' as Ref<Action>,
    ReportPerson: '' as Ref<Action>,
    DownloadAttachments: '' as Ref<Action>,
    MarkCommentUnread: '' as Ref<Action>,
    MarkUnread: '' as Ref<Action>,
    ArchiveChannel: '' as Ref<Action>,
    HideDirect: '' as Ref<Action>,
    ShowDirect: '' as Ref<Action>,
    UnarchiveChannel: '' as Ref<Action>,
    CopyChatMessageLink: '' as Ref<Action<Doc, any>>,
    ReplyToMessage: '' as Ref<Action>,
    ForwardMessage: '' as Ref<Action>
  },
  function: {
    ShowNotifyMarkerFn: '' as Resource<(contexts: DocNotifyContext[]) => Promise<boolean>>,
    CanTranslateMessage: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanSummarizeMessages: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    OpenThreadInSidebar: '' as Resource<
      (
        _id: Ref<ActivityMessage>,
        msg?: ActivityMessage,
        doc?: Doc,
        selectedId?: Ref<ActivityMessage>,
        props?: Record<string, any>,
        force?: boolean
      ) => Promise<void>
    >,
    OpenChannelInSidebar: '' as Resource<
      (
        _id: Ref<Doc>,
        _class: Ref<Class<Doc>>,
        doc?: Doc,
        thread?: Ref<ActivityMessage>,
        newTab?: boolean,
        selectedMessageId?: Ref<ActivityMessage>
      ) => Promise<void>
    >,
    OpenDirectForPerson: '' as Resource<(person: Person) => Promise<void>>,
    GetDmName: '' as Resource<(client: Client, space: Space) => Promise<string>>,
    DirectTitleProvider: '' as Resource<(client: Client, id: Ref<Doc>) => Promise<string>>,
    DirectLabelProvider: '' as Resource<(client: Client, id: Ref<Doc>) => Promise<IntlString>>,
    ChannelTitleProvider: '' as Resource<(client: Client, id: Ref<Doc>) => Promise<string>>,
    ChunterBrowserVisible: '' as Resource<(spaces: Space[]) => Promise<boolean>>,
    GetUnreadThreadsCountStore: '' as Resource<() => Promise<NavCountStore>>,
    CanReportMessage: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanReportPerson: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanDownloadAttachments: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    GetLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<string>>,
    GetFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    CanDeleteMessage: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanHideDirect: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanShowDirect: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanCopyMessageLink: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    GetChunterSpaceLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    GetChunterSpaceLinkId: '' as Resource<(doc: Doc) => Promise<string>>,
    ParseChunterSpaceLinkId: '' as Resource<(id: string) => Promise<Ref<Doc> | undefined>>,
    GetThreadLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    ReplyToThread: '' as Resource<(doc: ActivityMessage, event: MouseEvent) => Promise<void>>,
    CanReplyToThread: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    GetMessageLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    CloseChatWidgetTab: '' as Resource<(tab: WidgetTab) => Promise<void>>,
    LocationDataResolver: '' as Resource<(loc: Location) => Promise<LocationData>>,
    CommentsApplier: '' as Resource<AttributeApplierFn>
  }
})
