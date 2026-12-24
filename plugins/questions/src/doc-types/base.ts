//
// Copyright @ 2024 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//

import type { Answer, Assessment, Question } from '../model'

export type { Answer, Assessment, Question } from '../model'

/**
 * @public
 *
 * Value in percents. Typically, ∈ [0.0, 100.0],
 * but in some use-cases might be out of this range.
 *
 * TODO: Move to platform?
 */
export type Percentage = number

/**
 * @public
 *
 * @link https://www.npmjs.com/package/lexorank
 *
 * TODO: Move to platform?
 */
export type Rank = string

/** @public */
export type QuestionDataOf<Q extends Question<any>> = Q extends Question<infer R> ? R : never

/** @public */
export type AssessmentDataOf<Q extends Assessment<any, any>> = Q extends Assessment<any, infer R> ? R : never

/** @public */
export type AnswerDataOf<A extends Answer<any, any>> = A extends Answer<any, infer R> ? R : never

/** @public */
export interface QuestionOption {
  label: string
}
