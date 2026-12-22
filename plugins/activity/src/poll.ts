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

import type { AccountUuid, Timestamp } from '@hcengineering/core'

export type OptionID = string

export const pollLimits = { maxOptions: 10, maxQuestionLength: 300, maxOptionLength: 100 }

export interface PollOption {
  id: OptionID
  label: string
}

export interface UserVote {
  account: AccountUuid
  options: OptionID[]
}

export type { TPoll as Poll } from './model/poll'

export type { TPollAnswer as PollAnswer } from './model/poll'

/** Transient, handled by the activity service */
export type { TVotePollAction as VotePollAction } from './model/poll'

export interface CreatePollParams {
  question: string
  options: PollOption[]
  mode?: 'single' | 'multiple'
  anonymous?: boolean
  quiz?: boolean
  revote?: boolean
  quizAnswer?: OptionID
  startAt?: Timestamp
  /** Start this long after sending, in place of startAt: a draft keeps it fresh */
  startDelay?: number
  endAt?: Timestamp
  /** End this long after the start, in place of endAt */
  duration?: number
}
