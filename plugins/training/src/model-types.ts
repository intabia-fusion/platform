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
  type AttachedDoc,
  type Doc,
  type Class,
  type CollectionSize,
  type Domain,
  IndexKind,
  type Markup,
  type Ref,
  type Timestamp,
  type Type as CoreType,
  type TypedSpace,
  RolesAssignment
} from '@hcengineering/core'
import attachments, { type Attachment } from '@hcengineering/attachment'
import questions, { type Answer, type Percentage, type Question } from '@hcengineering/questions'
import { TypePercentage } from '@hcengineering/questions/model'

import training, {
  type Training,
  type TrainingAttempt,
  TrainingAttemptState,
  type TrainingRequest,
  TrainingState
} from './index'
import contact, { type Employee } from '@hcengineering/contact'

import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  TypeMarkup,
  TypeNumber,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX
} from '@hcengineering/model'

import { getEmbeddedLabel } from '@hcengineering/platform'

export const DOMAIN_TRAINING = 'training' as Domain

/** @public */
export function TypeTrainingState (): CoreType<TrainingState> {
  return { _class: training.class.TypeTrainingState, label: training.string.State }
}

export interface TTrainingState extends CoreType<any> {}
@UX(training.string.State)
@Type(training.class.TypeTrainingState, core.class.Type)
export abstract class TTrainingState {}

/** @public */
export function TypeTrainingAttemptState (): CoreType<TrainingAttemptState> {
  return { _class: training.class.TypeTrainingAttemptState, label: training.string.State }
}

export interface TTrainingAttemptState extends CoreType<any> {}
@UX(training.string.State)
@Type(training.class.TypeTrainingAttemptState, core.class.Type)
export abstract class TTrainingAttemptState {}

/** @public */
export interface TTraining extends Doc<TypedSpace> {}
@Type(training.class.Training, core.class.Doc, DOMAIN_TRAINING)
@UX(training.string.Training, training.icon.Training)
export abstract class TTraining {
  @Prop(TypeRef(core.class.TypedSpace), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TypedSpace>

  @Prop(TypeString(), training.string.TrainingTitle)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeString(), core.string.Id)
  @Index(IndexKind.FullText)
  declare code: string

  @Prop(TypeNumber(), training.string.Revision)
  @Index(IndexKind.Indexed)
  declare revision: number

  @Prop(TypeRef(contact.mixin.Employee), training.string.TrainingAuthor, {
    editor: training.component.EmployeeEditor
  })
  declare author: Ref<Employee>

  @Prop(TypeRef(contact.mixin.Employee), training.string.Owner, {
    editor: training.component.EmployeeEditor
  })
  declare owner: Ref<Employee>

  @Prop(TypeTrainingState(), training.string.State)
  declare state: TrainingState

  @Prop(TypeMarkup(), core.string.Description, { defaultValue: 0 })
  @Index(IndexKind.Indexed)
  declare description: Markup

  @Prop(Collection(attachments.class.Attachment), attachments.string.Attachments, { defaultValue: 0 })
  declare attachments: CollectionSize<Attachment>

  @Prop(TypePercentage(), training.string.TrainingPassingScore, { defaultValue: 100 })
  @Index(IndexKind.Indexed)
  declare passingScore: Percentage

  @Prop(TypeTimestamp(), training.string.TrainingReleasedOn, { defaultValue: null })
  @Index(IndexKind.Indexed)
  declare releasedOn: Timestamp | null

  @Prop(TypeRef(contact.mixin.Employee), training.string.TrainingReleasedBy, {
    defaultValue: null,
    editor: training.component.EmployeeEditor
  })
  declare releasedBy: Ref<Employee> | null

  @Prop(Collection(questions.class.Question), training.string.TrainingQuestions, { defaultValue: 0 })
  declare questions: CollectionSize<Question<unknown>>

  @Prop(Collection(training.class.TrainingRequest), training.string.TrainingRequests, { defaultValue: 0 })
  declare requests: CollectionSize<TrainingRequest>
}

export interface TTrainingRequest extends AttachedDoc<Training, 'requests', TypedSpace> {}
@Type(training.class.TrainingRequest, core.class.AttachedDoc, DOMAIN_TRAINING)
@UX(training.string.TrainingRequest, training.icon.TrainingRequest)
export abstract class TTrainingRequest {
  @Prop(TypeRef(core.class.TypedSpace), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TypedSpace>

  @Prop(TypeRef(training.class.Training), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedTo: Ref<Training>

  @Prop(TypeRef(training.class.Training), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedToClass: Ref<Class<Training>>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'requests'

  @Prop(TypeRef(contact.mixin.Employee), training.string.Owner, {
    editor: training.component.EmployeeEditor
  })
  @Index(IndexKind.Indexed)
  declare owner: Ref<Employee>

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), training.string.TrainingRequestTrainees, {
    editor: training.component.TrainingRequestTraineesEditor
  })
  declare trainees: Array<Ref<Employee>>

  // TODO: collaborators: Ref<Employee>[]
  @Prop(TypeTimestamp(), training.string.TrainingRequestDueDate, {
    defaultValue: null,
    editor: training.component.TrainingRequestDueDateEditor
  })
  @Index(IndexKind.Indexed)
  declare dueDate: Timestamp | null

  @Prop(TypeNumber(), training.string.TrainingRequestMaxAttempts, {
    defaultValue: null,
    editor: training.component.TrainingRequestMaxAttemptsEditor
  })
  declare maxAttempts: number | null

  @Prop(Collection(training.class.TrainingAttempt), training.string.TrainingAttempts, { defaultValue: 0 })
  declare attempts: CollectionSize<TrainingAttempt>

  @Prop(TypeTimestamp(), training.string.TrainingRequestCanceledDate, { defaultValue: null })
  declare canceledOn: Timestamp | null

  @Prop(TypeRef(contact.mixin.Employee), training.string.TrainingRequestCanceledBy, {
    defaultValue: null,
    editor: training.component.EmployeeEditor
  })
  declare canceledBy: Ref<Employee> | null
}

export interface TTrainingAttempt extends AttachedDoc<TrainingRequest, 'attempts', TypedSpace> {}
@Type(training.class.TrainingAttempt, core.class.AttachedDoc, DOMAIN_TRAINING)
@UX(training.string.TrainingAttempt, training.icon.TrainingAttempt)
export abstract class TTrainingAttempt {
  @Prop(TypeRef(core.class.TypedSpace), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TypedSpace>

  @Prop(TypeRef(training.class.TrainingRequest), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedTo: Ref<TrainingRequest>

  @Prop(TypeRef(training.class.TrainingRequest), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedToClass: Ref<Class<TrainingRequest>>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'attempts'

  @Prop(TypeRef(contact.mixin.Employee), training.string.Owner, {
    editor: training.component.EmployeeEditor
  })
  @Index(IndexKind.Indexed)
  declare owner: Ref<Employee>

  @Prop(TypeNumber(), training.string.TrainingAttempt, { defaultValue: 1 })
  @Index(IndexKind.Indexed)
  declare seqNumber: number

  @Prop(TypeTrainingAttemptState(), training.string.State)
  @Index(IndexKind.Indexed)
  declare state: TrainingAttemptState

  @Prop(Collection(questions.class.Answer), questions.string.Answers, { defaultValue: 0 })
  declare answers: CollectionSize<Answer<Question<unknown>, unknown>>

  @Prop(TypeTimestamp(), training.string.TrainingAttemptSubmittedDate, { defaultValue: null })
  @Index(IndexKind.Indexed)
  declare submittedOn: Timestamp | null

  @Prop(TypeRef(contact.mixin.Employee), training.string.TrainingAttemptSubmittedBy, {
    defaultValue: null,
    editor: training.component.EmployeeEditor
  })
  declare submittedBy: Ref<Employee> | null

  /**
   * Resulting score, filled on submission
   */
  @Prop(TypePercentage(), questions.string.Score, { defaultValue: null })
  @Index(IndexKind.Indexed)
  declare score: Percentage | null

  /**
   * Number of assessment questions in related training, filled on submission, used to display results
   */
  @Prop(TypeNumber(), training.string.TrainingAttemptAssessmentsTotal, { defaultValue: null })
  declare assessmentsTotal: number | null

  /**
   * Number of passed assessment questions in related training, filled on submission, used to display results
   */
  @Prop(TypeNumber(), training.string.TrainingAttemptAssessmentsPassed, { defaultValue: null })
  declare assessmentsPassed: number | null
}

export interface TTrainingsTypeData extends TypedSpace, RolesAssignment {}
@Mixin(training.mixin.TrainingsTypeData, core.class.TypedSpace)
@UX(getEmbeddedLabel('Default Trainings'), training.icon.TrainingApplication)
export abstract class TTrainingsTypeData {}
