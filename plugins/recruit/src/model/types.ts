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

import type { Event } from '@hcengineering/calendar'
import {
  type AttachedDoc,
  IndexKind,
  type Collection,
  type MarkupBlobRef,
  type Domain,
  type Markup,
  type Ref,
  type RolesAssignment,
  type Status,
  type Timestamp
} from '@hcengineering/core'
import type { Project } from '@hcengineering/task'
import type { Employee, Organization } from '@hcengineering/contact'
import {
  Collection as TypeCollection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeBoolean,
  TypeCollaborativeDoc,
  TypeDate,
  TypeMarkup,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import calendar from '@hcengineering/calendar'

import chunter from '@hcengineering/chunter'
import contact from '@hcengineering/contact'

import core from '@hcengineering/core'

import tags from '@hcengineering/tags'
import task from '@hcengineering/task'
import { DOMAIN_TASK } from '@hcengineering/task/model'
import { getEmbeddedLabel } from '@hcengineering/platform'
import type { Applicant, Candidate, Review, Vacancy } from '@hcengineering/recruit'
import survey, { type Poll } from '@hcengineering/survey'
import recruit from '../index'

export interface TVacancy extends Project {}
@Type(recruit.class.Vacancy, task.class.Project)
@UX(recruit.string.Vacancy, recruit.icon.Vacancy, 'VCN', 'name', undefined, recruit.string.Vacancies, 'name')
export abstract class TVacancy {
  @Prop(TypeCollaborativeDoc(), recruit.string.FullDescription)
  @Index(IndexKind.FullText)
  declare fullDescription: MarkupBlobRef | null

  @Prop(TypeCollection(attachment.class.Attachment), attachment.string.Attachments, {
    shortLabel: attachment.string.Files
  })
  declare attachments?: number

  @Prop(TypeDate(), recruit.string.Due, recruit.icon.Calendar)
  declare dueTo?: Timestamp

  @Prop(TypeString(), recruit.string.Location, recruit.icon.Location)
  @Index(IndexKind.FullText)
  declare location?: string

  @Prop(TypeRef(contact.class.Organization), recruit.string.Company, { icon: contact.icon.Company })
  declare company?: Ref<Organization>

  @Prop(TypeCollection(chunter.class.ChatMessage), chunter.string.Comments)
  declare comments?: number

  @Prop(TypeString(), recruit.string.Vacancy)
  @Index(IndexKind.FullText)
  @Hidden()
  declare number: number

  @Prop(TypeCollection(survey.class.Poll), survey.string.Polls)
  declare polls?: Collection<Poll>
}

export interface TCandidate extends Candidate {}
@Mixin(recruit.mixin.Candidate, contact.class.Person)
@UX(recruit.string.Talent, recruit.icon.RecruitApplication, 'TLNT', 'name', undefined, recruit.string.Talents)
export abstract class TCandidate {
  @Prop(TypeString(), recruit.string.Title)
  @Index(IndexKind.FullText)
  declare title?: string

  @Prop(TypeCollection(recruit.class.Applicant), recruit.string.Applications, {
    shortLabel: recruit.string.ApplicationsShort
  })
  declare applications?: number

  @Prop(TypeBoolean(), recruit.string.Onsite)
  declare onsite?: boolean

  @Prop(TypeBoolean(), recruit.string.Remote)
  declare remote?: boolean

  @Prop(TypeString(), recruit.string.Source)
  @Index(IndexKind.FullText)
  declare source?: string

  @Prop(TypeCollection(tags.class.TagReference, recruit.string.SkillLabel), recruit.string.SkillsLabel, {
    icon: recruit.icon.Skills,
    schema: '3'
  })
  declare skills?: number

  @Prop(TypeCollection(recruit.class.Review, recruit.string.Review), recruit.string.Reviews)
  declare reviews?: number

  @Prop(
    TypeCollection(recruit.class.ApplicantMatch, getEmbeddedLabel('Vacancy match')),
    getEmbeddedLabel('Vacancy Matches')
  )
  declare vacancyMatch?: number

  @Prop(TypeCollection(survey.class.Poll), survey.string.Polls)
  declare polls?: Collection<Poll>
}

export interface TVacancyList extends Organization {}
@Mixin(recruit.mixin.VacancyList, contact.class.Organization)
@UX(recruit.string.VacancyList, recruit.icon.RecruitApplication, 'CM', 'name')
export abstract class TVacancyList {
  @Prop(TypeCollection(recruit.class.Vacancy), recruit.string.Vacancies)
  declare vacancies: number
}

export interface TApplicant extends Applicant {}
@Type(recruit.class.Applicant, task.class.Task)
@UX(recruit.string.Application, recruit.icon.Application, 'APP', 'number', undefined, recruit.string.Applications)
export abstract class TApplicant {
  // We need to declare, to provide property with label
  @Prop(TypeRef(recruit.mixin.Candidate), recruit.string.Talent)
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare attachedTo: Ref<Candidate>

  // We need to declare, to provide property with label
  @Prop(TypeRef(recruit.class.Vacancy), recruit.string.Vacancy)
  @Index(IndexKind.Indexed)
  declare space: Ref<Vacancy>

  @Prop(TypeDate(), task.string.StartDate)
  declare startDate: Timestamp | null

  @Prop(TypeRef(contact.mixin.Employee), recruit.string.AssignedRecruiter)
  @Index(IndexKind.Indexed)
  declare assignee: Ref<Employee> | null

  @Prop(TypeRef(core.class.Status), task.string.TaskState, {
    _id: recruit.attribute.State,
    iconComponent: task.component.StateIconPresenter
  })
  @Index(IndexKind.Indexed)
  declare status: Ref<Status>

  @Prop(TypeCollection(survey.class.Poll), survey.string.Polls)
  declare polls?: Collection<Poll>
}

export interface TApplicantMatch extends AttachedDoc {}
@Type(recruit.class.ApplicantMatch, core.class.AttachedDoc, DOMAIN_TASK)
@UX(recruit.string.Application, recruit.icon.Application, 'APP', 'number')
export abstract class TApplicantMatch {
  // We need to declare, to provide property with label
  @Prop(TypeRef(recruit.mixin.Candidate), recruit.string.Talent)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<Candidate>

  @Prop(TypeBoolean(), getEmbeddedLabel('Complete'))
  @ReadOnly()
  declare complete: boolean

  @Prop(TypeString(), getEmbeddedLabel('Vacancy'))
  @ReadOnly()
  declare vacancy: string

  @Prop(TypeString(), getEmbeddedLabel('Summary'))
  @ReadOnly()
  declare summary: string

  @Prop(TypeMarkup(), getEmbeddedLabel('Response'))
  @ReadOnly()
  declare response: string
}

export interface TReview extends Event {}
@Type(recruit.class.Review, calendar.class.Event)
@UX(recruit.string.Review, recruit.icon.Review, 'RVE', 'number', undefined, recruit.string.Reviews)
export abstract class TReview {
  // We need to declare, to provide property with label
  @Prop(TypeRef(recruit.mixin.Candidate), recruit.string.Talent)
  declare attachedTo: Ref<Candidate>

  @Prop(TypeString(), recruit.string.Review)
  declare number: number

  @Prop(TypeString(), recruit.string.Verdict)
  @Index(IndexKind.FullText)
  declare verdict: string

  @Prop(TypeRef(recruit.class.Applicant), recruit.string.Application, { icon: recruit.icon.Application })
  declare application?: Ref<Applicant>

  @Prop(TypeRef(contact.class.Organization), recruit.string.Company, { icon: contact.icon.Company })
  declare company?: Ref<Organization>

  @Prop(TypeCollection(recruit.class.Opinion), recruit.string.Opinions)
  declare opinions?: number
}

export interface TOpinion extends AttachedDoc {}
@Type(recruit.class.Opinion, core.class.AttachedDoc, 'recruit' as Domain)
@UX(recruit.string.Opinion, recruit.icon.Opinion, 'OPE')
export abstract class TOpinion {
  @Prop(TypeString(), task.string.TaskNumber)
  declare number: number

  // We need to declare, to provide property with label
  @Prop(TypeRef(recruit.class.Review), recruit.string.Review)
  declare attachedTo: Ref<Review>

  @Prop(TypeCollection(attachment.class.Attachment), attachment.string.Attachments, {
    shortLabel: attachment.string.Files
  })
  declare attachments?: number

  @Prop(TypeCollection(chunter.class.ChatMessage), chunter.string.Comments)
  declare comments?: number

  @Prop(TypeMarkup(), recruit.string.Description)
  declare description: Markup

  @Prop(TypeString(), recruit.string.OpinionValue)
  declare value: string
}

export interface TDefaultVacancyTypeData extends TVacancy, RolesAssignment {}
@Mixin(recruit.mixin.DefaultVacancyTypeData, recruit.class.Vacancy)
@UX(recruit.string.DefaultVacancy, recruit.icon.Vacancy)
export abstract class TDefaultVacancyTypeData {}

export interface TApplicantTaskType extends TApplicant {}
@Type(recruit.class.ApplicantTaskType, recruit.class.Applicant)
@UX(recruit.string.Application, recruit.icon.Application, 'APP', 'number', undefined, recruit.string.Applications)
export abstract class TApplicantTaskType {}
