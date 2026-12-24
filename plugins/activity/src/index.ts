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
  TActivityMessage as ActivityMessage,
  TDocUpdateMessage as DocUpdateMessage,
  TActivityInfoMessage as ActivityInfoMessage,
  TReaction as Reaction,
  TSavedMessage as SavedMessage
} from './model'
import { Person } from '@hcengineering/contact'
import {
  PersonId,
  AttachedDoc,
  Class,
  Doc,
  DocumentQuery,
  Mixin,
  Ref,
  type RelatedDocument,
  Timestamp,
  Tx,
  Markup,
  Client,
  BlobType
} from '@hcengineering/core'
import { type Asset, type IntlString, type Plugin, type Resource, plugin } from '@hcengineering/platform'

import type { AnyComponent, ComponentExtensionId, LabelAndProps, Location } from '@hcengineering/platform/ui'
import type { Action, ActionCategory, ViewAction, ViewActionAvailabilityFunction } from '@hcengineering/view'

import type { Applet, AppletInstance, AppletGetTitleFnResource, AppletCreateFnResource, AppletSnapshot } from './applet'
import type { Poll, PollAnswer, VotePollAction } from './poll'

export type * from './applet'
export type * from './poll'
export { toAppletSnapshot, toAppletSummary } from './applet'
export { pollLimits } from './poll'

/**
 * @public
 */
export type { TActivityMessage as ActivityMessage } from './model'

export type ActivityMessageLite<T extends ActivityMessage = ActivityMessage> = Omit<
  T,
  'isPinned' | 'repliedPersons' | 'lastReply' | 'reactions' | 'editedOn'
>

export interface AttachmentSnapshot extends BlobType {
  originId: Ref<Doc>
  createdOn: Timestamp
}

export interface ForwardContent {
  author: PersonId
  createdOn: Timestamp
  message: Markup
  attachments: AttachmentSnapshot[]
  applets?: AppletSnapshot[]
}

/**
 * Designed to control and filter some of changes from being to be propagated into activity.
 * @public
 */
export interface ActivityMessageControl<T extends Doc = Doc> extends Doc {
  objectClass: Ref<Class<Doc>>

  // A set of rules to be skipped from generate doc update activity messages
  skip: DocumentQuery<Tx>[]

  // Skip field activity operations.
  skipFields?: (keyof T)[]
  allowedFields?: (keyof T)[]
}

/**
 *
 * General information activity message.
 * @public
 */
export type { TActivityInfoMessage as ActivityInfoMessage } from './model'

export interface ActivityInfoMessageViewlet extends Doc {
  match: DocumentQuery<ActivityInfoMessage>
  presenter: AnyComponent
}

export interface DocUpdateMessageHistory {
  action: DocUpdateAction
  createdOn: Timestamp

  objectId: Ref<Doc>
  objectClass: Ref<Class<Doc>>
  objectTitle?: string
  objectAttributes?: Record<string, any>

  update?: DocAttributeUpdates
}

/**
 * @public
 */
export type { TDocUpdateMessage as DocUpdateMessage } from './model'

export interface ActivityReference extends ActivityMessage {
  // A mentioned document
  // attachedTo: Ref<Doc>
  // attachedToClass: Ref<Class<Doc>>

  // Source document we have reference from, it should be parent document for Comment/Message.
  srcDocId: Ref<Doc>
  srcDocClass: Ref<Class<Doc>>

  // Reference to comment/message in source doc
  attachedDocId?: Ref<Doc>
  attachedDocClass?: Ref<Class<Doc>>

  message: string
}

/**
 * @public
 */
export interface DocAttributeUpdates {
  attrKey: string
  attrClass: Ref<Class<Doc>>
  set: (string | number | null)[]
  prevValue?: any // Need for description diff
  added: (string | number | null)[]
  removed: (string | number | null)[]
  isMixin: boolean
}

export type DocUpdateAction = 'create' | 'update' | 'remove'

export type DocUpdateMessageViewletAttributesConfig = Record<
  string,
  {
    presenter?: AnyComponent
    icon?: Asset
    iconPresenter?: AnyComponent
  }
>

/**
 * @public
 */
export interface ActivityMessageViewlet extends Doc {
  objectClass: Ref<Class<Doc>>
  onlyWithParent?: boolean
}

/**
 * @public
 */
export interface DocUpdateMessageViewlet extends ActivityMessageViewlet {
  action: DocUpdateAction

  label?: IntlString

  icon?: Asset
  component?: AnyComponent

  config?: DocUpdateMessageViewletAttributesConfig

  hideIfRemoved?: boolean
}

/**
 * @public
 */
export const activityId = 'activity' as Plugin

/**
 * @public
 */
export interface ActivityMessagesFilter extends Doc {
  label: IntlString
  position: number
  filter: Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>
}

/**
 * @public
 */
export interface ActivityDoc extends Class<Doc> {
  preposition?: IntlString
}

/**
 * @public
 */
export interface ActivityAttributeUpdatesPresenter extends Class<Doc> {
  presenter: AnyComponent
}

export type ActivityObjectLayout = 'row' | 'column' | 'tiles'

/**
 * @public
 * How an object of the class appears in the feed of the document it belongs to.
 */
export interface ActivityObjectConfig extends Class<Doc> {
  // Whole phrases for a created or removed object, the object stands for {value}
  createdLabel?: IntlString
  removedLabel?: IntlString
  // The record keeps the attributes along with the title: the presenter needs them once the object is removed
  keepAttributes?: boolean
  layout?: ActivityObjectLayout
}

export interface ActivityMessagePreview extends Class<Doc> {
  presenter: AnyComponent
}

/**
 * @public
 */
export type ActivityExtensionKind = 'input'

/**
 * @public
 */
export interface ActivityExtension extends Doc {
  ofClass: Ref<Class<Doc>>
  components: Record<ActivityExtensionKind, { component: AnyComponent, props?: Record<string, any> }>
}

/**
 * @public
 */
export type { TReaction as Reaction } from './model'

/**
 * @public
 */
export type { TSavedMessage as SavedMessage } from './model'

export interface ReplyProvider extends Doc {
  function: Resource<(message: ActivityMessage, event: MouseEvent) => Promise<void>>
}

export interface UserMentionInfo extends AttachedDoc {
  user: Ref<Person>
  content: string
}

export type WithReferences<T extends Doc> = T & {
  references?: number
}

/**
 * @public
 */
export type IgnoreActivity = Class<Doc>

export type ActivityMessagePreviewType = 'full' | 'content-only'
export type ActivityMessageViewType = 'default' | 'short'

export default plugin(activityId, {
  actionImpl: {
    AddReaction: '' as ViewAction,
    SaveForLater: '' as ViewAction,
    RemoveFromSaved: '' as ViewAction,
    PinMessage: '' as ViewAction,
    UnpinMessage: '' as ViewAction
  },
  category: {
    Activity: '' as Ref<ActionCategory>
  },
  filter: {
    AttributesFilter: '' as Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>,
    PinnedFilter: '' as Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>,
    AllFilter: '' as Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>,
    ReferencesFilter: '' as Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>
  },
  mixin: {
    ActivityDoc: '' as Ref<Mixin<ActivityDoc>>,
    ActivityAttributeUpdatesPresenter: '' as Ref<Mixin<ActivityAttributeUpdatesPresenter>>,
    ActivityObjectConfig: '' as Ref<Mixin<ActivityObjectConfig>>,
    ActivityMessagePreview: '' as Ref<Mixin<ActivityMessagePreview>>,
    IgnoreActivity: '' as Ref<Mixin<IgnoreActivity>>
  },
  class: {
    DocUpdateMessage: '' as Ref<Class<DocUpdateMessage>>,
    ActivityMessage: '' as Ref<Class<ActivityMessage>>,
    ActivityInfoMessage: '' as Ref<Class<ActivityInfoMessage>>,
    ActivityInfoMessageViewlet: '' as Ref<Class<ActivityInfoMessageViewlet>>,
    ActivityMessageControl: '' as Ref<Class<ActivityMessageControl>>,
    DocUpdateMessageViewlet: '' as Ref<Class<DocUpdateMessageViewlet>>,
    ActivityMessagesFilter: '' as Ref<Class<ActivityMessagesFilter>>,
    ActivityExtension: '' as Ref<Class<ActivityExtension>>,
    Reaction: '' as Ref<Class<Reaction>>,
    SavedMessage: '' as Ref<Class<SavedMessage>>,
    ActivityReference: '' as Ref<Class<ActivityReference>>,
    ReplyProvider: '' as Ref<Class<ReplyProvider>>,
    UserMentionInfo: '' as Ref<Class<UserMentionInfo>>,
    Applet: '' as Ref<Class<Applet>>,
    AppletInstance: '' as Ref<Class<AppletInstance>>,
    Poll: '' as Ref<Class<Poll>>,
    PollAnswer: '' as Ref<Class<PollAnswer>>,
    VotePollAction: '' as Ref<Class<VotePollAction>>
  },
  icon: {
    Activity: '' as Asset,
    Emoji: '' as Asset,
    Bookmark: '' as Asset,
    BookmarkFilled: '' as Asset,
    Forward: '' as Asset,
    ReplyTo: '' as Asset,
    Poll: '' as Asset,
    PollOutline: '' as Asset
  },
  string: {
    Activity: '' as IntlString,
    Added: '' as IntlString,
    Changed: '' as IntlString,
    Removed: '' as IntlString,
    Edited: '' as IntlString,
    In: '' as IntlString,
    At: '' as IntlString,
    NewestFirst: '' as IntlString,
    Edit: '' as IntlString,
    Updated: '' as IntlString,
    Created: '' as IntlString,
    New: '' as IntlString,
    Update: '' as IntlString,
    For: '' as IntlString,
    AllActivity: '' as IntlString,
    Reaction: '' as IntlString,
    Reactions: '' as IntlString,
    LastReply: '' as IntlString,
    RepliesCount: '' as IntlString,
    Reacted: '' as IntlString,
    Message: '' as IntlString,
    Mentioned: '' as IntlString,
    You: '' as IntlString,
    Mentions: '' as IntlString,
    MentionedYouIn: '' as IntlString,
    Messages: '' as IntlString,
    Thread: '' as IntlString,
    ReactionNotificationTitle: '' as IntlString,
    ReactionNotificationBody: '' as IntlString,
    NewObject: '' as IntlString,
    ObjectCreated: '' as IntlString,
    ObjectRemoved: '' as IntlString,
    RemovedObject: '' as IntlString,
    ChangedObject: '' as IntlString,
    UnsetObject: '' as IntlString,
    UpdatedObject: '' as IntlString,
    AttributeSetTo: '' as IntlString,
    AttributeSet: '' as IntlString,
    AttributeUnset: '' as IntlString,
    AttributeChanged: '' as IntlString,
    AttributeValue: '' as IntlString,
    AddedToCollection: '' as IntlString,
    CollectionItemsAdded: '' as IntlString,
    CollectionItemsRemoved: '' as IntlString,
    CollaboratorsAdded: '' as IntlString,
    CollaboratorsRemoved: '' as IntlString,
    RemovedFromCollection: '' as IntlString,
    AddedTag: '' as IntlString,
    RemovedTag: '' as IntlString,
    ValueTooLarge: '' as IntlString,
    SentAttachments: '' as IntlString,
    SentApplet: '' as IntlString,
    ReplyTo: '' as IntlString,
    ForwardedFrom: '' as IntlString,
    ReplyToMessage: '' as IntlString,
    ForwardMessage: '' as IntlString,
    ForwardedMessage: '' as IntlString,
    ForwardedMessageFrom: '' as IntlString,
    Forward: '' as IntlString,
    Reply: '' as IntlString,
    Applet: '' as IntlString,
    Applets: '' as IntlString,
    Poll: '' as IntlString,
    Polls: '' as IntlString,
    CreatePoll: '' as IntlString,
    EditPoll: '' as IntlString,
    AnonymousVoting: '' as IntlString,
    AnonymousQuiz: '' as IntlString,
    AnonymousPoll: '' as IntlString,
    MultipleChoice: '' as IntlString,
    QuizMode: '' as IntlString,
    Quiz: '' as IntlString,
    Question: '' as IntlString,
    AskQuestion: '' as IntlString,
    PollOptions: '' as IntlString,
    Option: '' as IntlString,
    VotesCount: '' as IntlString,
    PollResults: '' as IntlString,
    VotedParticipants: '' as IntlString,
    Vote: '' as IntlString,
    ShowResults: '' as IntlString,
    RetractVote: '' as IntlString,
    Revote: '' as IntlString,
    StartsIn: '' as IntlString,
    EndsIn: '' as IntlString,
    Ended: '' as IntlString,
    StartTime: '' as IntlString,
    EndTime: '' as IntlString,
    DelayedStart: '' as IntlString,
    LimitDuration: '' as IntlString,
    PollSettings: '' as IntlString,
    AnonymousVotingHint: '' as IntlString,
    MultipleChoiceHint: '' as IntlString,
    NoRevote: '' as IntlString,
    ClosePollWithoutSaving: '' as IntlString,
    NoRevoteHint: '' as IntlString,
    QuizModeHint: '' as IntlString,
    DelayedStartHint: '' as IntlString,
    LimitDurationHint: '' as IntlString,
    CustomTime: '' as IntlString,
    AtLeastTwoOptions: '' as IntlString,
    ChooseCorrectAnswer: '' as IntlString,
    StartInPast: '' as IntlString,
    EndInPast: '' as IntlString,
    EndBeforeStart: '' as IntlString,
    Options: '' as IntlString,
    AddEmoji: '' as IntlString,
    CorrectAnswer: '' as IntlString,
    VoteNotCounted: '' as IntlString,
    RetractNotCounted: '' as IntlString,
    VoteNotConfirmed: '' as IntlString,
    All: '' as IntlString,
    CollectionUpdated: '' as IntlString,
    DocAdded: '' as IntlString,
    DocCreated: '' as IntlString,
    DocDeleted: '' as IntlString,
    Attributes: '' as IntlString,
    Pinned: '' as IntlString,
    Emoji: '' as IntlString,
    Replies: '' as IntlString,
    AddReaction: '' as IntlString,
    SaveForLater: '' as IntlString,
    RemoveFromLater: '' as IntlString
  },
  component: {
    Activity: '' as AnyComponent,
    ActivityMessagePresenter: '' as AnyComponent,
    DocUpdateMessagePresenter: '' as AnyComponent,
    ActivityInfoMessagePresenter: '' as AnyComponent,
    ReactionPresenter: '' as AnyComponent,
    ActivityMessageNotificationLabel: '' as AnyComponent,
    ActivityReferencePresenter: '' as AnyComponent,
    DocUpdateMessagePreview: '' as AnyComponent,
    ActivityReferencePreview: '' as AnyComponent,
    ActivityInfoMessagePreview: '' as AnyComponent,
    PollPresenter: '' as AnyComponent,
    CreatePoll: '' as AnyComponent,
    PollPreview: '' as AnyComponent
  },
  applet: {
    Poll: '' as Ref<Applet>
  },
  ids: {
    AddReactionNotification: '' as Ref<any>,
    AddReactionAction: '' as Ref<Action>,
    SaveForLaterAction: '' as Ref<Action>,
    RemoveFromLaterAction: '' as Ref<Action>,
    PinMessageAction: '' as Ref<Action>,
    UnpinMessageAction: '' as Ref<Action>,
    AttributesActivityFilter: '' as Ref<ActivityMessagesFilter>,
    PinnedActivityFilter: '' as Ref<ActivityMessagesFilter>,
    MentionsActivityFilter: '' as Ref<ActivityMessagesFilter>
  },
  extension: {
    ActivityEmployeePresenter: '' as ComponentExtensionId
  },
  function: {
    ShouldScrollToActivity: '' as Resource<() => boolean>,
    ActivityMessageTooltipProvider: '' as Resource<
      (client: Client, doc?: Doc | null) => Promise<LabelAndProps | undefined>
    >,
    GetPollTitleFn: '' as AppletGetTitleFnResource,
    CreatePollFn: '' as AppletCreateFnResource,
    GetFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    CanSaveForLater: '' as Resource<ViewActionAvailabilityFunction>,
    CanRemoveFromSaved: '' as Resource<ViewActionAvailabilityFunction>,
    CanPinMessage: '' as Resource<ViewActionAvailabilityFunction>,
    CanUnpinMessage: '' as Resource<ViewActionAvailabilityFunction>
  },
  backreference: {
    // Update list of back references
    Update: '' as Resource<(source: Doc, key: string, target: RelatedDocument[], label: IntlString) => Promise<void>>
  },
  action: {
    Reply: '' as Ref<Action>
  }
})
