//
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
  type AccountUuid,
  type Doc,
  DOMAIN_TRANSIENT,
  type Domain,
  type Ref,
  type Timestamp
} from '@hcengineering/core'
import type { PersonSpace } from '@hcengineering/contact'
import activity, { type AppletInstance, type OptionID, type PollOption, type UserVote } from '@hcengineering/activity'

import {
  ArrOf,
  Hidden,
  Type,
  Prop,
  ReadOnly,
  TypeBoolean,
  TypeNumber,
  TypeRecord,
  TypeRef,
  TypeString
} from '@hcengineering/model'

const DOMAIN_POLL_ANSWER = 'poll-answer' as Domain

export interface TPoll extends AppletInstance {}
@Type(activity.class.Poll, activity.class.AppletInstance)
export abstract class TPoll {
  @Prop(TypeString(), activity.string.MultipleChoice)
  @ReadOnly()
  declare mode: 'single' | 'multiple'

  @Prop(TypeBoolean(), activity.string.AnonymousVoting)
  @ReadOnly()
  declare anonymous?: boolean

  @Prop(TypeBoolean(), activity.string.Quiz)
  @ReadOnly()
  declare quiz?: boolean

  /** A voter may retract the vote and vote again; otherwise the first vote is final */
  @Prop(TypeBoolean(), activity.string.Revote)
  @ReadOnly()
  declare revote?: boolean

  @Prop(TypeString(), activity.string.Question)
  declare question: string

  @Prop(ArrOf(TypeRecord()), activity.string.PollOptions)
  declare options: PollOption[]

  /** Correct option of a quiz: the server strips it on create and writes it back after endAt */
  @Prop(TypeString(), activity.string.Option)
  declare quizAnswer?: OptionID

  /** HMAC of the correct option, lets the activity service check answers without storing it */
  @Prop(TypeString(), activity.string.Option)
  @Hidden()
  declare quizAnswerHash?: string

  @Prop(TypeNumber(), activity.string.StartTime)
  declare startAt?: Timestamp

  @Prop(TypeNumber(), activity.string.EndTime)
  declare endAt?: Timestamp

  @Prop(TypeNumber(), activity.string.VotesCount, { automationOnly: true })
  declare totalVotes: number

  @Prop(TypeRecord(), activity.string.PollResults, { automationOnly: true })
  declare votes: Record<OptionID, number>

  @Prop(ArrOf(TypeRecord()), activity.string.VotedParticipants, { automationOnly: true })
  declare userVotes?: UserVote[]
}

export interface TPollAnswer extends Doc<PersonSpace> {}
@Type(activity.class.PollAnswer, core.class.Doc, DOMAIN_POLL_ANSWER)
export abstract class TPollAnswer {
  @Prop(TypeRef(activity.class.AppletInstance), activity.string.Applet)
  declare attachedTo: Ref<AppletInstance>

  @Prop(ArrOf(TypeString()), activity.string.Options)
  declare options: OptionID[]

  /** Correct option of a quiz, revealed to the voter by the activity service */
  @Prop(TypeString(), activity.string.Option)
  declare quizAnswer?: OptionID
}

export interface TVotePollAction extends Doc<PersonSpace> {}
@Type(activity.class.VotePollAction, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class TVotePollAction {
  @Prop(TypeRef(activity.class.AppletInstance), core.string.AttachedTo)
  declare attachedTo: Ref<AppletInstance>

  @Prop(ArrOf(TypeString()), activity.string.Options)
  declare options: OptionID[]

  @Prop(TypeBoolean(), activity.string.RetractVote)
  declare retract?: boolean

  /** Asks to reveal the answer of an ended quiz */
  @Prop(TypeBoolean(), activity.string.Quiz)
  declare reveal?: boolean

  declare account: AccountUuid
}
