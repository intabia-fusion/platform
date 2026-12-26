//
// Copyright © 2024 Hardcore Engineering Inc.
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
  type Markup,
  type Timestamp,
  type Class,
  type Doc,
  type Domain,
  IndexKind,
  type Ref
} from '@hcengineering/core'
import activity, { type ActivityMessage } from '@hcengineering/activity'
import attachment from '@hcengineering/attachment'
import type {
  Chat,
  ChatMessage,
  ChatNavSortPreference,
  ChatSyncInfo,
  ChunterSpace,
  ObjectChatPanel
} from '@hcengineering/chunter'
import contact, { type ChannelProvider as SocialChannelProvider } from '@hcengineering/contact'

import {
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  Collection as PropCollection,
  ReadOnly,
  TypeMarkup,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'
import type { Asset } from '@hcengineering/platform'
import preference from '@hcengineering/preference'

import chunter from '../index'

export const DOMAIN_CHUNTER = 'chunter' as Domain
export const DOMAIN_CHUNTER_DOC = 'chunter-doc' as Domain

export interface TChunterSpace extends ChunterSpace {}
@Type(chunter.class.ChunterSpace, core.class.Space)
export abstract class TChunterSpace {
  @Prop(PropCollection(activity.class.ActivityMessage), chunter.string.Messages)
  declare messages?: number
}

export interface TChannel extends ChunterSpace {}
@Type(chunter.class.Channel, chunter.class.ChunterSpace)
@UX(chunter.string.Channel, chunter.icon.Hashtag, undefined, undefined, undefined, chunter.string.Channels)
export abstract class TChannel {
  @Prop(TypeString(), chunter.string.Topic)
  @Index(IndexKind.FullText)
  declare topic?: string

  @Hidden()
  declare icon?: Asset

  @Hidden()
  declare emoji?: number | number[]
}

export interface TDirectMessage extends ChunterSpace {}
@Type(chunter.class.DirectMessage, chunter.class.ChunterSpace)
@UX(
  chunter.string.DirectMessage,
  contact.icon.Person,
  undefined,
  undefined,
  undefined,
  chunter.string.DirectMessages,
  chunter.string.DirectMessages
)
export abstract class TDirectMessage {
  @Prop(TypeString(), core.string.SpaceType)
  @ReadOnly()
  @Hidden()
  declare type: 'person' | 'group'
}

export interface TChatMessage extends ActivityMessage {}
@Type(chunter.class.ChatMessage, activity.class.ActivityMessage)
@UX(chunter.string.Message, chunter.icon.Thread, undefined, undefined, undefined, chunter.string.Threads)
export abstract class TChatMessage {
  @Prop(TypeMarkup(), chunter.string.Message)
  @Index(IndexKind.FullText)
  declare message: Markup

  @Prop(PropCollection(attachment.class.Attachment), attachment.string.Attachments, {
    shortLabel: attachment.string.Files
  })
  declare attachments?: number

  @Prop(TypeRef(contact.class.ChannelProvider), core.string.Object)
  declare provider?: Ref<SocialChannelProvider>

  declare editedOn?: Timestamp
}

export interface TThreadMessage extends ChatMessage {}
@Type(chunter.class.ThreadMessage, chunter.class.ChatMessage)
@UX(chunter.string.ThreadMessage, chunter.icon.Thread, undefined, undefined, undefined, chunter.string.Threads)
export abstract class TThreadMessage {
  @Prop(TypeRef(activity.class.ActivityMessage), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<ActivityMessage>

  @Prop(TypeRef(activity.class.ActivityMessage), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  declare attachedToClass: Ref<Class<ActivityMessage>>

  @Prop(TypeRef(core.class.Doc), core.string.Object)
  @Index(IndexKind.Indexed)
  declare objectId: Ref<Doc>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  @Index(IndexKind.Indexed)
  declare objectClass: Ref<Class<Doc>>
}

export interface TObjectChatPanel extends ObjectChatPanel {}
@Mixin(chunter.mixin.ObjectChatPanel, core.class.Class)
export abstract class TObjectChatPanel {}

export interface TChatSyncInfo extends ChatSyncInfo {}
@Type(chunter.class.ChatSyncInfo, core.class.Doc, DOMAIN_CHUNTER)
export abstract class TChatSyncInfo {}

export interface TChat extends Chat {}
@Type(chunter.class.Chat, core.class.AttachedDoc, DOMAIN_CHUNTER_DOC)
export abstract class TChat {}

export interface TChatNavSortPreference extends ChatNavSortPreference {}
@Type(chunter.class.ChatNavSortPreference, preference.class.Preference)
export abstract class TChatNavSortPreference {}
