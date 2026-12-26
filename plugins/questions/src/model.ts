//
// Copyright @ 2024 Hardcore Engineering Inc.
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

import contact, { type Employee } from '@hcengineering/contact'
import core, {
  AccountRole,
  IndexKind,
  type AttachedDoc,
  type Class,
  type Doc,
  type Domain,
  type MixinData,
  type Ref,
  type Timestamp,
  type Type as CoreType
} from '@hcengineering/core'
import {
  type Builder,
  Hidden,
  Index,
  Mixin,
  Prop,
  Type,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX
} from '@hcengineering/model'
import type { Resource } from '@hcengineering/platform'
import view, { type Action } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import questions, {
  type Percentage,
  type QuestionOption,
  type Rank,
  type QuestionInitFunction,
  type QuestionDataPresenter,
  type QuestionDataEditor,
  type AnswerDataPresenter,
  type AnswerDataEditor,
  type AnswerDataAssessFunction,
  type SingleChoiceQuestionData,
  type SingleChoiceAnswerData,
  type SingleChoiceAssessmentData,
  type SingleChoiceQuestion,
  type SingleChoiceQuestionAnswer,
  type SingleChoiceAssessment,
  type SingleChoiceAssessmentAnswer,
  type MultipleChoiceQuestionData,
  type MultipleChoiceAnswerData,
  type MultipleChoiceAssessmentData,
  type MultipleChoiceQuestion,
  type MultipleChoiceQuestionAnswer,
  type MultipleChoiceAssessment,
  type MultipleChoiceAssessmentAnswer,
  type OrderingQuestionData,
  type OrderingAnswerData,
  type OrderingAssessmentData,
  type OrderingQuestion,
  type OrderingQuestionAnswer,
  type OrderingAssessment,
  type OrderingAssessmentAnswer
} from './index'

export const DOMAIN_QUESTIONS = 'questions' as Domain

/** @public */
export interface TTypeRank extends CoreType<Rank> {}
@Type(questions.type.Rank, core.class.Type)
@UX(questions.string.TypeRank)
export abstract class TTypeRank {}

/** @public */
export function TypeRank (): CoreType<Rank> {
  return { _class: questions.type.Rank, label: questions.string.TypeRank }
}

/** @public */
export interface TTypePercentage extends CoreType<Percentage> {}
@Type(questions.type.Percentage, core.class.Type)
@UX(questions.string.TypePercentage)
export abstract class TTypePercentage {}

/** @public */
export function TypePercentage (): CoreType<Percentage> {
  return { _class: questions.type.Percentage, label: questions.string.TypePercentage }
}

/** @public */
export interface TTypeQuestionOption extends CoreType<QuestionOption> {}
@Type(questions.type.QuestionOption, core.class.Type)
@UX(questions.string.Option)
export abstract class TTypeQuestionOption {}

/** @public */
export function TypeQuestionOption (): CoreType<QuestionOption> {
  return { _class: questions.type.QuestionOption, label: questions.string.TypeQuestionOption }
}

/** @public */
// The merged class uses this generic parameter.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export interface Question<QuestionData> extends AttachedDoc {}
@Type(questions.class.Question, core.class.AttachedDoc, DOMAIN_QUESTIONS)
export abstract class Question<QuestionData> {
  @Prop(TypeRank(), questions.string.Rank)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare rank: Rank

  @Prop(TypeString(), questions.string.Question)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeRef(contact.mixin.Employee), questions.string.Owner)
  @Index(IndexKind.Indexed)
  declare owner: Ref<Employee>

  @Prop(TypeTimestamp(), questions.string.ReleasedDate)
  @Index(IndexKind.Indexed)
  declare releasedOn: Timestamp | null

  @Prop(TypeRef(contact.mixin.Employee), questions.string.ReleasedBy)
  declare releasedBy: Ref<Employee> | null

  // Should be overridden and decorated in child classes
  declare questionData: QuestionData
}

/** @public */
// The merged class uses AssessmentData.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export interface Assessment<QuestionData, AssessmentData> extends Question<QuestionData> {}
@Type(questions.class.Assessment, questions.class.Question)
// The merged interface uses QuestionData.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export abstract class Assessment<QuestionData, AssessmentData> {
  // Should be overridden and decorated in child classes
  declare assessmentData: AssessmentData
}

/** @public */
// The merged class uses these generic parameters.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export interface Answer<Q extends Question<any>, AnswerData> extends AttachedDoc {}
@Type(questions.class.Answer, core.class.AttachedDoc, DOMAIN_QUESTIONS)
export abstract class Answer<Q extends Question<any>, AnswerData> {
  // Should be overridden and decorated in child classes
  declare question: Ref<Q>

  // Should be overridden and decorated in child classes
  declare answerData: AnswerData
}

/** @public */
// The merged class uses A.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export interface QuestionMixin<Q extends Question<any>, A extends Answer<Q, any>> extends Class<Doc> {}
@Mixin(questions.mixin.QuestionMixin, core.class.Class)
export abstract class QuestionMixin<Q extends Question<any>, A extends Answer<Q, any>> {
  declare questionInit: Resource<QuestionInitFunction<Q>>
  declare questionDataPresenter: Resource<QuestionDataPresenter<Q>>
  declare questionDataEditor: Resource<QuestionDataEditor<Q>>
  declare answerClassRef: Ref<Class<A>>
  declare answerDataPresenter: Resource<AnswerDataPresenter<Q, A>>
  declare answerDataEditor: Resource<AnswerDataEditor<Q, A>>
  declare answerDataAssess: Q extends Assessment<any, any>
    ? Resource<AnswerDataAssessFunction<Q, Answer<Q, any>>>
    : null
}

/** @public */
export interface TSingleChoiceQuestionData extends CoreType<SingleChoiceQuestionData> {}
@Type(questions.class.SingleChoiceQuestionData, core.class.Type)
@UX(questions.string.Question)
export abstract class TSingleChoiceQuestionData {}

/** @public */
export function TypeSingleChoiceQuestionData (): CoreType<SingleChoiceQuestionData> {
  return {
    _class: questions.class.SingleChoiceQuestionData,
    label: questions.string.SingleChoiceQuestion
  }
}

/** @public */
export interface TSingleChoiceAssessmentData extends CoreType<SingleChoiceAssessmentData> {}
@Type(questions.class.SingleChoiceAssessmentData, core.class.Type)
@UX(questions.string.Assessment)
export abstract class TSingleChoiceAssessmentData {}

/** @public */
export function TypeSingleChoiceAssessmentData (): CoreType<SingleChoiceAssessmentData> {
  return {
    _class: questions.class.SingleChoiceAssessmentData,
    label: questions.string.SingleChoiceAssessment
  }
}

/** @public */
export interface TSingleChoiceAnswerData extends CoreType<SingleChoiceAnswerData> {}
@Type(questions.class.SingleChoiceAnswerData, core.class.Type)
@UX(questions.string.Answer)
export abstract class TSingleChoiceAnswerData {}

/** @public */
export function TypeSingleChoiceAnswerData (): CoreType<SingleChoiceAnswerData> {
  return {
    _class: questions.class.SingleChoiceAnswerData,
    label: questions.string.SingleChoice
  }
}

/** @public */
export interface TSingleChoiceQuestion extends SingleChoiceQuestion {}
@Type(questions.class.SingleChoiceQuestion, questions.class.Question)
@UX(questions.string.SingleChoiceQuestion)
export abstract class TSingleChoiceQuestion {
  @Prop(TypeSingleChoiceQuestionData(), questions.string.Question)
  declare questionData: SingleChoiceQuestionData
}

/** @public */
export interface TSingleChoiceQuestionAnswer extends SingleChoiceQuestionAnswer {}
@Type(questions.class.SingleChoiceQuestionAnswer, questions.class.Answer)
@UX(questions.string.SingleChoice)
export abstract class TSingleChoiceQuestionAnswer {
  @Prop(TypeRef(questions.class.SingleChoiceQuestion), questions.string.Question)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare question: Ref<SingleChoiceQuestion>

  @Prop(TypeSingleChoiceAnswerData(), questions.string.Answer)
  declare answerData: SingleChoiceAnswerData
}

/** @public */
export interface TSingleChoiceAssessment extends SingleChoiceAssessment {}
@Type(questions.class.SingleChoiceAssessment, questions.class.Assessment)
@UX(questions.string.SingleChoiceAssessment)
export abstract class TSingleChoiceAssessment {
  @Prop(TypeSingleChoiceAssessmentData(), questions.string.Assessment)
  declare assessmentData: SingleChoiceAssessmentData
}

/** @public */
export interface TSingleChoiceAssessmentAnswer extends SingleChoiceAssessmentAnswer {}
@Type(questions.class.SingleChoiceAssessmentAnswer, questions.class.Answer)
@UX(questions.string.SingleChoice)
export abstract class TSingleChoiceAssessmentAnswer {
  @Prop(TypeRef(questions.class.SingleChoiceAssessment), questions.string.Question)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare question: Ref<SingleChoiceAssessment>

  @Prop(TypeSingleChoiceAnswerData(), questions.string.Answer)
  declare answerData: SingleChoiceAnswerData
}

/** @public */
export interface TMultipleChoiceQuestionData extends CoreType<MultipleChoiceQuestionData> {}
@Type(questions.class.MultipleChoiceQuestionData, core.class.Type)
@UX(questions.string.Question)
export abstract class TMultipleChoiceQuestionData {}

/** @public */
export function TypeMultipleChoiceQuestionData (): CoreType<MultipleChoiceQuestionData> {
  return {
    _class: questions.class.MultipleChoiceQuestionData,
    label: questions.string.MultipleChoiceQuestion
  }
}

/** @public */
export interface TMultipleChoiceAssessmentData extends CoreType<MultipleChoiceAssessmentData> {}
@Type(questions.class.MultipleChoiceAssessmentData, core.class.Type)
@UX(questions.string.Assessment)
export abstract class TMultipleChoiceAssessmentData {}

/** @public */
export function TypeMultipleChoiceAssessmentData (): CoreType<MultipleChoiceAssessmentData> {
  return {
    _class: questions.class.MultipleChoiceAssessmentData,
    label: questions.string.MultipleChoiceAssessment
  }
}

/** @public */
export interface TMultipleChoiceAnswerData extends CoreType<MultipleChoiceAnswerData> {}
@Type(questions.class.MultipleChoiceAnswerData, core.class.Type)
@UX(questions.string.Answer)
export abstract class TMultipleChoiceAnswerData {}

/** @public */
export function TypeMultipleChoiceAnswerData (): CoreType<MultipleChoiceAnswerData> {
  return {
    _class: questions.class.MultipleChoiceAnswerData,
    label: questions.string.MultipleChoice
  }
}

/** @public */
export interface TMultipleChoiceQuestion extends MultipleChoiceQuestion {}
@Type(questions.class.MultipleChoiceQuestion, questions.class.Question)
@UX(questions.string.MultipleChoiceQuestion)
export abstract class TMultipleChoiceQuestion {
  @Prop(TypeMultipleChoiceQuestionData(), questions.string.Question)
  declare questionData: MultipleChoiceQuestionData
}

/** @public */
export interface TMultipleChoiceQuestionAnswer extends MultipleChoiceQuestionAnswer {}
@Type(questions.class.MultipleChoiceQuestionAnswer, questions.class.Answer)
@UX(questions.string.MultipleChoice)
export abstract class TMultipleChoiceQuestionAnswer {
  @Prop(TypeRef(questions.class.MultipleChoiceQuestion), questions.string.Question)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare question: Ref<MultipleChoiceQuestion>

  @Prop(TypeMultipleChoiceAnswerData(), questions.string.Answer)
  declare answerData: MultipleChoiceAnswerData
}

/** @public */
export interface TMultipleChoiceAssessment extends MultipleChoiceAssessment {}
@Type(questions.class.MultipleChoiceAssessment, questions.class.Assessment)
@UX(questions.string.MultipleChoiceAssessment)
export abstract class TMultipleChoiceAssessment {
  @Prop(TypeMultipleChoiceAssessmentData(), questions.string.Assessment)
  declare assessmentData: MultipleChoiceAssessmentData
}

/** @public */
export interface TMultipleChoiceAssessmentAnswer extends MultipleChoiceAssessmentAnswer {}
@Type(questions.class.MultipleChoiceAssessmentAnswer, questions.class.Answer)
@UX(questions.string.MultipleChoice)
export abstract class TMultipleChoiceAssessmentAnswer {
  @Prop(TypeRef(questions.class.MultipleChoiceAssessment), questions.string.Question)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare question: Ref<MultipleChoiceAssessment>

  @Prop(TypeMultipleChoiceAnswerData(), questions.string.Answer)
  declare answerData: MultipleChoiceAnswerData
}

/** @public */
export interface TOrderingQuestionData extends CoreType<OrderingQuestionData> {}
@Type(questions.class.OrderingQuestionData, core.class.Type)
@UX(questions.string.Question)
export abstract class TOrderingQuestionData {}

/** @public */
export function TypeOrderingQuestionData (): CoreType<OrderingQuestionData> {
  return {
    _class: questions.class.OrderingQuestionData,
    label: questions.string.OrderingQuestion
  }
}

/** @public */
export interface TOrderingAssessmentData extends CoreType<OrderingAssessmentData> {}
@Type(questions.class.OrderingAssessmentData, core.class.Type)
@UX(questions.string.Assessment)
export abstract class TOrderingAssessmentData {}

/** @public */
export function TypeOrderingAssessmentData (): CoreType<OrderingAssessmentData> {
  return {
    _class: questions.class.OrderingAssessmentData,
    label: questions.string.OrderingAssessment
  }
}

/** @public */
export interface TOrderingAnswerData extends CoreType<OrderingAnswerData> {}
@Type(questions.class.OrderingAnswerData, core.class.Type)
@UX(questions.string.Answer)
export abstract class TOrderingAnswerData {}

/** @public */
export function TypeOrderingAnswerData (): CoreType<OrderingAnswerData> {
  return {
    _class: questions.class.OrderingAnswerData,
    label: questions.string.Ordering
  }
}

/** @public */
export interface TOrderingQuestion extends OrderingQuestion {}
@Type(questions.class.OrderingQuestion, questions.class.Question)
@UX(questions.string.OrderingQuestion)
export abstract class TOrderingQuestion {
  @Prop(TypeOrderingQuestionData(), questions.string.Question)
  declare questionData: OrderingQuestionData
}

/** @public */
export interface TOrderingQuestionAnswer extends OrderingQuestionAnswer {}
@Type(questions.class.OrderingQuestionAnswer, questions.class.Answer)
@UX(questions.string.Ordering)
export abstract class TOrderingQuestionAnswer {
  @Prop(TypeRef(questions.class.OrderingQuestion), questions.string.Question)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare question: Ref<OrderingQuestion>

  @Prop(TypeOrderingAnswerData(), questions.string.Answer)
  declare answerData: OrderingAnswerData
}

/** @public */
export interface TOrderingAssessment extends OrderingAssessment {}
@Type(questions.class.OrderingAssessment, questions.class.Assessment)
@UX(questions.string.OrderingAssessment)
export abstract class TOrderingAssessment {
  @Prop(TypeOrderingAssessmentData(), questions.string.Assessment)
  declare assessmentData: OrderingAssessmentData
}

/** @public */
export interface TOrderingAssessmentAnswer extends OrderingAssessmentAnswer {}
@Type(questions.class.OrderingAssessmentAnswer, questions.class.Answer)
@UX(questions.string.Ordering)
export abstract class TOrderingAssessmentAnswer {
  @Prop(TypeRef(questions.class.OrderingAssessment), questions.string.Question)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare question: Ref<OrderingAssessment>

  @Prop(TypeOrderingAnswerData(), questions.string.Answer)
  declare answerData: OrderingAnswerData
}

export function createModel (builder: Builder, newRelatedIssue: Ref<Action<Doc, any>>): void {
  builder.createModel(TTypeRank)

  builder.createModel(TTypePercentage)
  builder.mixin(questions.type.Percentage, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: view.component.NumberEditor
  })

  builder.createModel(TTypeQuestionOption)
  builder.createModel(Question, Assessment, Answer)
  builder.createModel(QuestionMixin)

  builder.mixin(questions.class.Answer, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Guest
  })

  defineActions(builder, newRelatedIssue)
  defineSingleChoice(builder)
  defineMultipleChoice(builder)
  defineOrdering(builder)
}

function defineSingleChoice (builder: Builder): void {
  builder.createModel(TSingleChoiceQuestionData, TSingleChoiceAnswerData)

  defineQuestion<SingleChoiceQuestion, SingleChoiceQuestionAnswer>(
    builder,
    questions.class.SingleChoiceQuestion,
    TSingleChoiceQuestion,
    questions.class.SingleChoiceQuestionAnswer,
    TSingleChoiceQuestionAnswer,
    {
      answerClassRef: questions.class.SingleChoiceQuestionAnswer,
      answerDataAssess: null,
      answerDataEditor: questions.component.SingleChoiceQuestionAnswerDataEditor,
      answerDataPresenter: questions.component.SingleChoiceQuestionAnswerDataPresenter,
      questionInit: questions.function.SingleChoiceQuestionInit,
      questionDataEditor: questions.component.SingleChoiceQuestionDataEditor,
      questionDataPresenter: questions.component.SingleChoiceQuestionDataPresenter
    }
  )

  builder.createModel(TSingleChoiceAssessmentData)

  defineQuestion<SingleChoiceAssessment, SingleChoiceAssessmentAnswer>(
    builder,
    questions.class.SingleChoiceAssessment,
    TSingleChoiceAssessment,
    questions.class.SingleChoiceAssessmentAnswer,
    TSingleChoiceAssessmentAnswer,
    {
      answerClassRef: questions.class.SingleChoiceAssessmentAnswer,
      answerDataAssess: questions.function.SingleChoiceAssessmentAssess,
      answerDataEditor: questions.component.SingleChoiceAssessmentAnswerDataEditor,
      answerDataPresenter: questions.component.SingleChoiceAssessmentAnswerDataPresenter,
      questionInit: questions.function.SingleChoiceAssessmentInit,
      questionDataEditor: questions.component.SingleChoiceAssessmentDataEditor,
      questionDataPresenter: questions.component.SingleChoiceAssessmentDataPresenter
    }
  )
}

function defineMultipleChoice (builder: Builder): void {
  builder.createModel(TMultipleChoiceQuestionData, TMultipleChoiceAnswerData)

  defineQuestion<MultipleChoiceQuestion, MultipleChoiceQuestionAnswer>(
    builder,
    questions.class.MultipleChoiceQuestion,
    TMultipleChoiceQuestion,
    questions.class.MultipleChoiceQuestionAnswer,
    TMultipleChoiceQuestionAnswer,
    {
      answerClassRef: questions.class.MultipleChoiceQuestionAnswer,
      answerDataAssess: null,
      answerDataEditor: questions.component.MultipleChoiceQuestionAnswerDataEditor,
      answerDataPresenter: questions.component.MultipleChoiceQuestionAnswerDataPresenter,
      questionInit: questions.function.MultipleChoiceQuestionInit,
      questionDataEditor: questions.component.MultipleChoiceQuestionDataEditor,
      questionDataPresenter: questions.component.MultipleChoiceQuestionDataPresenter
    }
  )

  builder.createModel(TMultipleChoiceAssessmentData)

  defineQuestion<MultipleChoiceAssessment, MultipleChoiceAssessmentAnswer>(
    builder,
    questions.class.MultipleChoiceAssessment,
    TMultipleChoiceAssessment,
    questions.class.MultipleChoiceAssessmentAnswer,
    TMultipleChoiceAssessmentAnswer,
    {
      answerClassRef: questions.class.MultipleChoiceAssessmentAnswer,
      answerDataAssess: questions.function.MultipleChoiceAssessmentAssess,
      answerDataEditor: questions.component.MultipleChoiceAssessmentAnswerDataEditor,
      answerDataPresenter: questions.component.MultipleChoiceAssessmentAnswerDataPresenter,
      questionInit: questions.function.MultipleChoiceAssessmentInit,
      questionDataEditor: questions.component.MultipleChoiceAssessmentDataEditor,
      questionDataPresenter: questions.component.MultipleChoiceAssessmentDataPresenter
    }
  )
}

function defineOrdering (builder: Builder): void {
  builder.createModel(TOrderingQuestionData, TOrderingAnswerData)

  defineQuestion<OrderingQuestion, OrderingQuestionAnswer>(
    builder,
    questions.class.OrderingQuestion,
    TOrderingQuestion,
    questions.class.OrderingQuestionAnswer,
    TOrderingQuestionAnswer,
    {
      answerClassRef: questions.class.OrderingQuestionAnswer,
      answerDataAssess: null,
      answerDataEditor: questions.component.OrderingQuestionAnswerDataEditor,
      answerDataPresenter: questions.component.OrderingQuestionAnswerDataPresenter,
      questionInit: questions.function.OrderingQuestionInit,
      questionDataEditor: questions.component.OrderingQuestionDataEditor,
      questionDataPresenter: questions.component.OrderingQuestionDataPresenter
    }
  )

  builder.createModel(TOrderingAssessmentData)

  defineQuestion<OrderingAssessment, OrderingAssessmentAnswer>(
    builder,
    questions.class.OrderingAssessment,
    TOrderingAssessment,
    questions.class.OrderingAssessmentAnswer,
    TOrderingAssessmentAnswer,
    {
      answerClassRef: questions.class.OrderingAssessmentAnswer,
      answerDataAssess: questions.function.OrderingAssessmentAssess,
      answerDataEditor: questions.component.OrderingAssessmentAnswerDataEditor,
      answerDataPresenter: questions.component.OrderingAssessmentAnswerDataPresenter,
      questionInit: questions.function.OrderingAssessmentInit,
      questionDataEditor: questions.component.OrderingAssessmentDataEditor,
      questionDataPresenter: questions.component.OrderingAssessmentDataPresenter
    }
  )
}

function defineActions (builder: Builder, newRelatedIssue: Ref<Action<Doc, any>>): void {
  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    {
      label: questions.string.Questions,
      visible: true
    },
    questions.actionCategory.Questions
  )

  builder.mixin(questions.class.Question, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, view.action.OpenInNewTab, view.action.Delete, newRelatedIssue]
  })

  createAction(
    builder,
    {
      action: questions.action.QuestionMoveUpAction,
      visibilityTester: questions.action.QuestionMoveUpIsAvailable,
      input: 'focus',
      label: view.string.MoveUp,
      icon: questions.icon.ArrowUp,
      target: questions.class.Question,
      context: { mode: ['context', 'workbench'], group: 'edit' },
      category: questions.actionCategory.Questions
    },
    questions.action.QuestionMoveUp
  )

  createAction(
    builder,
    {
      action: questions.action.QuestionMoveDownAction,
      visibilityTester: questions.action.QuestionMoveDownIsAvailable,
      input: 'focus',
      label: view.string.MoveDown,
      icon: questions.icon.ArrowDown,
      target: questions.class.Question,
      context: { mode: ['context', 'workbench'], group: 'edit' },
      category: questions.actionCategory.Questions
    },
    questions.action.QuestionMoveDown
  )

  createAction(
    builder,
    {
      action: questions.action.QuestionDuplicateAction,
      visibilityTester: questions.action.QuestionDuplicateIsAvailable,
      input: 'focus',
      label: questions.string.Duplicate,
      icon: questions.icon.Duplicate,
      target: questions.class.Question,
      context: { mode: ['context', 'workbench'], group: 'copy' },
      category: questions.actionCategory.Questions
    },
    questions.action.QuestionDuplicate
  )

  createAction(
    builder,
    {
      override: [view.action.Delete],
      action: questions.action.QuestionDeleteAction,
      visibilityTester: questions.action.QuestionDeleteIsAvailable,
      input: 'any',
      label: view.string.Delete,
      icon: view.icon.Delete,
      target: questions.class.Question,
      context: { mode: ['context', 'workbench'], group: 'remove' },
      category: questions.actionCategory.Questions
    },
    questions.action.QuestionDelete
  )

  builder.mixin(questions.class.Answer, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, view.action.OpenInNewTab, view.action.Delete, newRelatedIssue]
  })
}

function defineQuestion<Q extends Question<any>, A extends Answer<Q, any>> (
  builder: Builder,
  questionClassRef: Ref<Class<Q>>,
  questionModelClass: abstract new () => Q,
  answerClassRef: Ref<Class<A>>,
  answerModelClass: abstract new () => A,
  attributes: MixinData<Class<Q>, QuestionMixin<Q, A>>
): void {
  builder.createModel(questionModelClass, answerModelClass)
  builder.mixin<Class<Q>, QuestionMixin<Q, A>>(questionClassRef, core.class.Class, questions.mixin.QuestionMixin, {
    ...attributes,
    answerClassRef
  })
}
