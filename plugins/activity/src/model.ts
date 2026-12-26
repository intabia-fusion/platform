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

import core, {
  type AttachedDoc,
  type Blob,
  type Markup,
  AccountRole,
  DOMAIN_MODEL,
  IndexKind,
  type Class,
  type Doc,
  type Domain,
  type IndexingConfiguration,
  type PersonId,
  type Ref,
  type Timestamp,
  type TxCUD
} from '@hcengineering/core'
import type { Asset, IntlString } from '@hcengineering/platform'
import preference, { type Preference } from '@hcengineering/preference'
import activity, { type DocUpdateMessageHistory, type DocAttributeUpdates } from './index'
import type {
  ActivityAttributeUpdatesPresenter,
  ActivityDoc,
  ActivityExtension,
  ActivityInfoMessageViewlet,
  ActivityMessage,
  ActivityMessageControl,
  ActivityMessagePreview,
  ActivityMessagesFilter,
  ActivityObjectConfig,
  ActivityReference,
  DocUpdateAction,
  DocUpdateMessage,
  DocUpdateMessageViewlet,
  ForwardContent,
  IgnoreActivity,
  ReplyProvider,
  UserMentionInfo
} from '@hcengineering/activity'
import contact, { type Person } from '@hcengineering/contact'

import {
  ArrOf,
  Collection,
  Index,
  Mixin,
  Type,
  Prop,
  TypeBoolean,
  TypeIntlString,
  TypeMarkup,
  TypePersonId,
  TypeRecord,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX,
  type Builder
} from '@hcengineering/model'

import view from '@hcengineering/view/model'
import presentation from '@hcengineering/view/presentation'

import { buildActions } from './model/actions'
import { TApplet, TAppletInstance } from './model/applet'
import { buildApplets } from './model/applets'
import { TPoll, TPollAnswer, TVotePollAction } from './model/poll'

export { activityId } from '@hcengineering/activity'

export const DOMAIN_ACTIVITY = 'activity' as Domain
export const DOMAIN_USER_MENTION = 'user_mention' as Domain
export const DOMAIN_REACTION = 'reaction' as Domain

export interface TActivityDoc extends ActivityDoc {}
@Mixin(activity.mixin.ActivityDoc, core.class.Class)
export abstract class TActivityDoc {}

export interface TActivityAttributeUpdatesPresenter extends ActivityAttributeUpdatesPresenter {}
@Mixin(activity.mixin.ActivityAttributeUpdatesPresenter, core.class.Class)
export abstract class TActivityAttributeUpdatesPresenter {}

export interface TActivityObjectConfig extends ActivityObjectConfig {}
@Mixin(activity.mixin.ActivityObjectConfig, core.class.Class)
export abstract class TActivityObjectConfig {}

export interface TIgnoreActivity extends IgnoreActivity {}
@Mixin(activity.mixin.IgnoreActivity, core.class.Class)
export abstract class TIgnoreActivity {}

export interface TActivityMessage extends AttachedDoc {}
@Type(activity.class.ActivityMessage, core.class.AttachedDoc, DOMAIN_ACTIVITY)
export abstract class TActivityMessage {
  @Prop(TypeBoolean(), activity.string.Pinned)
  declare isPinned?: boolean

  @Prop(ArrOf(TypeRef(contact.class.Person)), contact.string.Person)
  declare repliedPersons?: Ref<Person>[]

  // A column of the Postgres activity table, indexed there for the Threads list (customIndexes).
  @Prop(TypeTimestamp(), activity.string.LastReply)
  declare lastReply?: Timestamp

  @Prop(Collection(activity.class.Reaction), activity.string.Reactions)
  declare reactions?: number

  @Prop(Collection(activity.class.ActivityMessage), activity.string.Replies)
  declare replies?: number

  @Prop(Collection(activity.class.AppletInstance), activity.string.Applets)
  declare applets?: number

  @Prop(TypeRef(activity.class.ActivityMessage), activity.string.ForwardedMessage)
  @Index(IndexKind.Indexed)
  declare forwardedMessage?: Ref<ActivityMessage>

  @Prop(TypeRecord(), core.string.Object)
  declare forwardContent?: ForwardContent

  @Prop(TypeRef(core.class.Doc), core.string.Object)
  declare forwardFromId?: Ref<Doc>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare forwardFromClass?: Ref<Class<Doc>>

  declare modifiedBy: PersonId

  declare modifiedOn: Timestamp

  declare message?: Markup

  declare editedOn?: Timestamp
}

export interface TDocUpdateMessage extends ActivityMessage {}
@Type(activity.class.DocUpdateMessage, activity.class.ActivityMessage)
export abstract class TDocUpdateMessage {
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  @Index(IndexKind.Indexed)
  declare objectId: Ref<Doc>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  // @Index(IndexKind.Indexed)
  declare objectClass: Ref<Class<Doc>>

  @Prop(TypeRef(core.class.TxCUD), core.string.Object)
  // @Index(IndexKind.Indexed)
  declare txId?: Ref<TxCUD<Doc>>

  @Prop(TypeString(), core.string.Object)
  // @Index(IndexKind.Indexed)
  declare action: DocUpdateAction

  @Prop(TypeIntlString(), activity.string.Message)
  declare messageIntl?: IntlString

  @Prop(TypeRecord(), activity.string.Attributes)
  declare intlParams?: Record<string, string | number>

  @Prop(TypeRecord(), activity.string.Update)
  declare intlParamsNotLocalized?: Record<string, IntlString>

  declare objectTitle?: string

  declare objectAttributes?: Record<string, any>

  declare updateCollection?: string

  declare attributeUpdates?: DocAttributeUpdates

  declare history: DocUpdateMessageHistory[]
}

export interface TActivityReference extends ActivityReference {}
@Type(activity.class.ActivityReference, activity.class.ActivityMessage)
export abstract class TActivityReference {
  // Source document we have reference from, it should be parent document for Comment/Message.
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  // @Index(IndexKind.Indexed)
  declare srcDocId: ActivityReference['srcDocId']

  @Prop(TypeRef(core.class.Class), core.string.Class)
  // @Index(IndexKind.Indexed)
  declare srcDocClass: ActivityReference['srcDocClass']

  // Reference to comment/message in source doc

  @Prop(TypeMarkup(), activity.string.Message)
  @Index(IndexKind.FullText)
  declare message: ActivityReference['message']

  @Prop(TypeTimestamp(), activity.string.Edit)
  declare editedOn?: Timestamp
}

export interface TActivityInfoMessage extends ActivityMessage {}
@Type(activity.class.ActivityInfoMessage, activity.class.ActivityMessage)
export abstract class TActivityInfoMessage {
  @Prop(TypeIntlString(), activity.string.Update)
  declare message: IntlString

  declare title?: IntlString

  declare props?: Record<string, any>

  declare icon?: Asset

  declare iconProps?: Record<string, any>

  declare editedOn?: Timestamp

  // A possible set of links to some platform resources.
  declare links?: { _class: Ref<Class<Doc>>, _id: Ref<Doc> }[]

  declare markup?: Markup
}

export interface TActivityInfoMessageViewlet extends ActivityInfoMessageViewlet {}
@Type(activity.class.ActivityInfoMessageViewlet, core.class.Doc, DOMAIN_MODEL)
export abstract class TActivityInfoMessageViewlet {}

export interface TActivityMessageControl extends ActivityMessageControl {}
@Type(activity.class.ActivityMessageControl, core.class.Doc, DOMAIN_MODEL)
export abstract class TActivityMessageControl {
  // A set of rules to be skipped from generate doc update activity messages
}

export interface TDocUpdateMessageViewlet extends DocUpdateMessageViewlet {}
@Type(activity.class.DocUpdateMessageViewlet, core.class.Doc, DOMAIN_MODEL)
export abstract class TDocUpdateMessageViewlet {
  @Prop(TypeRef(core.class.Doc), core.string.Class)
  @Index(IndexKind.Indexed)
  declare objectClass: Ref<Class<Doc>>

  @Prop(TypeString(), core.string.String)
  @Index(IndexKind.Indexed)
  declare action: DocUpdateMessageViewlet['action']
}

export interface TActivityExtension extends ActivityExtension {}
@Type(activity.class.ActivityExtension, core.class.Doc, DOMAIN_MODEL)
export abstract class TActivityExtension {}

export interface TActivityMessagesFilter extends ActivityMessagesFilter {}
@Type(activity.class.ActivityMessagesFilter, core.class.Doc, DOMAIN_MODEL)
export abstract class TActivityMessagesFilter {}

export interface TReaction extends AttachedDoc {}
@Type(activity.class.Reaction, core.class.AttachedDoc, DOMAIN_REACTION)
@UX(activity.string.Reactions)
export abstract class TReaction {
  @Prop(TypeRef(activity.class.ActivityMessage), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<ActivityMessage>

  @Prop(TypeRef(core.class.Class), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  declare attachedToClass: Ref<Class<ActivityMessage>>

  @Prop(TypeString(), activity.string.Emoji)
  declare emoji: string

  @Prop(TypePersonId(), view.string.Created)
  declare createBy: PersonId

  declare image?: Ref<Blob>
}

export interface TSavedMessage extends Preference {}
@Type(activity.class.SavedMessage, preference.class.Preference)
export abstract class TSavedMessage {
  @Prop(TypeRef(activity.class.ActivityMessage), view.string.Save)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<ActivityMessage>
}

export interface TActivityMessagePreview extends ActivityMessagePreview {}
@Mixin(activity.mixin.ActivityMessagePreview, core.class.Class)
export abstract class TActivityMessagePreview {}

export interface TReplyProvider extends ReplyProvider {}
@Type(activity.class.ReplyProvider, core.class.Doc, DOMAIN_MODEL)
export abstract class TReplyProvider {}

export interface TUserMentionInfo extends AttachedDoc {
  createdBy: PersonId
  createdOn: Timestamp
}
@Type(activity.class.UserMentionInfo, core.class.AttachedDoc, DOMAIN_USER_MENTION)
export abstract class TUserMentionInfo {
  declare user: Ref<Person>
  declare content: string
}

export function createModel (builder: Builder, buildNotifications: (builder: Builder) => void): void {
  builder.createModel(
    TActivityDoc,
    TActivityMessagesFilter,
    TActivityMessage,
    TDocUpdateMessage,
    TDocUpdateMessageViewlet,
    TActivityExtension,
    TReaction,
    TActivityAttributeUpdatesPresenter,
    TActivityObjectConfig,
    TActivityInfoMessage,
    TActivityInfoMessageViewlet,
    TActivityMessageControl,
    TSavedMessage,
    TIgnoreActivity,
    TActivityReference,
    TActivityMessagePreview,
    TReplyProvider,
    TUserMentionInfo,
    TApplet,
    TAppletInstance,
    TPoll,
    TPollAnswer,
    TVotePollAction
  )

  builder.mixin(core.class.Collaborator, core.class.Class, activity.mixin.ActivityObjectConfig, {
    createdLabel: activity.string.CollaboratorsAdded,
    removedLabel: activity.string.CollaboratorsRemoved,
    keepAttributes: true
  })

  builder.mixin(activity.class.Reaction, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Guest,
    updateAccessLevel: AccountRole.Guest,
    removeAccessLevel: AccountRole.Guest
  })

  builder.mixin(activity.class.DocUpdateMessage, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: activity.component.DocUpdateMessagePresenter
  })

  builder.mixin(activity.class.ActivityInfoMessage, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: activity.component.ActivityInfoMessagePresenter
  })

  builder.mixin(activity.class.ActivityReference, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: activity.component.ActivityReferencePresenter
  })

  builder.mixin(activity.class.DocUpdateMessage, core.class.Class, activity.mixin.ActivityMessagePreview, {
    presenter: activity.component.DocUpdateMessagePreview
  })

  builder.mixin(activity.class.ActivityInfoMessage, core.class.Class, activity.mixin.ActivityMessagePreview, {
    presenter: activity.component.ActivityInfoMessagePreview
  })

  builder.mixin(activity.class.ActivityReference, core.class.Class, activity.mixin.ActivityMessagePreview, {
    presenter: activity.component.ActivityReferencePreview
  })

  builder.createDoc(
    activity.class.ActivityMessagesFilter,
    core.space.Model,
    {
      label: activity.string.Attributes,
      position: 10,
      filter: activity.filter.AttributesFilter
    },
    activity.ids.AttributesActivityFilter
  )

  builder.createDoc(
    activity.class.ActivityMessagesFilter,
    core.space.Model,
    {
      label: activity.string.Pinned,
      position: 20,
      filter: activity.filter.PinnedFilter
    },
    activity.ids.PinnedActivityFilter
  )

  builder.createDoc(
    activity.class.ActivityMessagesFilter,
    core.space.Model,
    {
      label: activity.string.Mentions,
      position: 60,
      filter: activity.filter.ReferencesFilter
    },
    activity.ids.MentionsActivityFilter
  )

  builder.mixin(activity.class.ActivityMessage, core.class.Class, view.mixin.ObjectPanel, {
    component: view.component.AttachedDocPanel
  })

  builder.mixin<Class<DocUpdateMessage>, IndexingConfiguration<DocUpdateMessage>>(
    activity.class.DocUpdateMessage,
    core.class.Class,
    core.mixin.IndexConfiguration,
    {
      searchDisabled: true,
      indexes: []
    }
  )

  builder.mixin<Class<DocUpdateMessage>, IndexingConfiguration<DocUpdateMessage>>(
    activity.class.Reaction,
    core.class.Class,
    core.mixin.IndexConfiguration,
    {
      searchDisabled: true,
      indexes: []
    }
  )

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_ACTIVITY,
    disabled: [
      { modifiedOn: 1 },
      { createdOn: -1 },
      { space: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { attachedToClass: 1 }
    ]
  })

  builder.mixin(activity.class.Reaction, core.class.Class, presentation.mixin.InstantTransactions, {
    txClasses: [core.class.TxCreateDoc]
  })

  builder.mixin(activity.class.ActivityMessage, core.class.Class, view.mixin.ObjectTooltip, {
    provider: activity.function.ActivityMessageTooltipProvider
  })

  buildActions(builder)
  buildNotifications(builder)
  buildApplets(builder)

  builder.mixin<Class<UserMentionInfo>, IndexingConfiguration<UserMentionInfo>>(
    activity.class.UserMentionInfo,
    core.class.Class,
    core.mixin.IndexConfiguration,
    {
      searchDisabled: true,
      indexes: []
    }
  )

  builder.mixin(activity.class.VotePollAction, core.class.Class, core.mixin.TransientConfiguration, {
    broadcastOnly: true
  })

  builder.mixin(activity.class.VotePollAction, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Guest
  })

  builder.mixin(activity.class.AppletInstance, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Guest,
    removeAccessLevel: AccountRole.Guest
  })
}

export { default } from './index'
