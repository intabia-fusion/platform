//
// Copyright © 2024 Hardcore Engineering Inc.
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

import type { TVacancy as Vacancy } from './model/types'

import type { Channel, Person } from '@hcengineering/contact'
import type { AttachedData, Collection, Ref, Status, Timestamp } from '@hcengineering/core'
import { Poll } from '@hcengineering/survey'
import { TagReference } from '@hcengineering/tags'
import type { Task } from '@hcengineering/task'

/** @public */
export type { TVacancy as Vacancy } from './model/types'

/** @public */
export type { TVacancyList as VacancyList } from './model/types'

/** @public */
export interface Candidate extends Person {
  title?: string
  applications?: number
  onsite?: boolean
  remote?: boolean
  source?: string
  skills?: number
  reviews?: number
  polls?: Collection<Poll>
}

/** @public */
export interface CandidateDraft {
  _id: Ref<Candidate>
  firstName?: string
  lastName?: string
  title?: string
  city: string
  resumeUuid?: string
  resumeName?: string
  resumeSize?: number
  resumeType?: string
  resumeLastModified?: number
  avatar?: File | undefined
  channels: AttachedData<Channel>[]
  onsite?: boolean
  remote?: boolean
  skills: TagReference[]
}

/** @public */
export interface Applicant extends Task {
  space: Ref<Vacancy>
  attachedTo: Ref<Candidate>
  status: Ref<Status>
  startDate: Timestamp | null
  polls?: Collection<Poll>
}

/** @public */
export type { TApplicantMatch as ApplicantMatch } from './model/types'

/** @public */
export type { TReview as Review } from './model/types'

/** @public */
export type { TOpinion as Opinion } from './model/types'
