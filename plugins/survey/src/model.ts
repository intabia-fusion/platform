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

import core, { AccountRole, IndexKind, type AttachedDoc, type Doc, type Domain, type Ref } from '@hcengineering/core'
import {
  ArrOf,
  Hidden,
  Index,
  Type,
  Prop,
  TypeBoolean,
  TypeRecord,
  TypeRef,
  TypeString,
  UX,
  type Builder
} from '@hcengineering/model'
import { getEmbeddedLabel } from '@hcengineering/platform'
import activity from '@hcengineering/activity'
import chunter from '@hcengineering/chunter'
import view, { type Viewlet } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import workbench from '@hcengineering/workbench'
import survey, { surveyId } from './index'
import type { PollData, Question, AnsweredQuestion } from './types'

export const DOMAIN_SURVEY = 'survey' as Domain

export interface Survey extends Doc {}

@Type(survey.class.Survey, core.class.Doc, DOMAIN_SURVEY)
@UX(survey.string.Survey, survey.icon.Survey, 'SURV', 'name', undefined, survey.string.Surveys)
export abstract class Survey {
  @Prop(TypeString(), survey.string.Name)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeString(), survey.string.Prompt)
  declare prompt: string

  @Prop(ArrOf(TypeRecord()), survey.string.Questions)
  declare questions?: Question[]
}

export interface Poll extends PollData, AttachedDoc {}

@Type(survey.class.Poll, core.class.Doc, DOMAIN_SURVEY)
@UX(survey.string.Poll, survey.icon.Poll, 'POLL', undefined, undefined, survey.string.Polls)
export abstract class Poll {
  @Prop(TypeRef(survey.class.Survey), survey.string.Survey)
  declare survey: Ref<Survey>

  @Prop(TypeString(), survey.string.Name)
  declare name: string

  @Prop(TypeString(), survey.string.Prompt)
  declare prompt: string

  @Prop(ArrOf(TypeRecord()), getEmbeddedLabel('Questions'))
  @Hidden()
  declare questions?: AnsweredQuestion[]

  @Prop(TypeBoolean(), survey.string.Completed)
  declare isCompleted?: boolean
}

export function createModel (builder: Builder): void {
  builder.createModel(Poll, Survey)

  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: survey.string.Application,
      icon: survey.icon.Application,
      alias: surveyId,
      accessLevel: AccountRole.User,
      hidden: false,
      locationResolver: survey.resolver.Location,
      navigatorModel: {
        spaces: [],
        specials: [
          {
            id: 'surveys',
            label: survey.string.Surveys,
            icon: survey.icon.Survey,
            component: workbench.component.SpecialView,
            componentProps: {
              _class: survey.class.Survey,
              icon: survey.icon.Survey,
              label: survey.string.Surveys,
              createLabel: survey.string.CreateSurvey,
              createComponent: survey.component.CreateSurvey
            }
          }
        ]
      }
    },
    survey.app.Survey
  )

  builder.createDoc<Viewlet>(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: survey.class.Survey,
      descriptor: view.viewlet.Table,
      config: ['', 'modifiedOn'],
      configOptions: {
        hiddenKeys: ['name', 'questions'],
        sortable: true
      }
    },
    survey.viewlet.TableSurvey
  )

  builder.mixin(survey.class.Survey, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: survey.function.SurveyTitleProvider
  })

  builder.mixin(survey.class.Survey, core.class.Class, view.mixin.LinkProvider, {
    encode: survey.function.GetSurveyLink
  })

  builder.mixin(survey.class.Survey, core.class.Class, view.mixin.ObjectPanel, {
    component: survey.component.EditSurveyPanel
  })

  builder.mixin(survey.class.Survey, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: survey.component.SurveyPresenter
  })

  builder.mixin(survey.class.Survey, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: survey.class.Survey,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.createDoc<Viewlet>(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: survey.class.Poll,
      descriptor: view.viewlet.Table,
      config: ['', 'isCompleted', 'modifiedOn'],
      options: {
        showArchived: true
      },
      configOptions: {
        hiddenKeys: ['name', 'survey', 'questions'],
        sortable: true
      }
    },
    survey.viewlet.TablePoll
  )

  builder.mixin(survey.class.Poll, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: survey.function.PollTitleProvider
  })

  builder.mixin(survey.class.Poll, core.class.Class, view.mixin.LinkProvider, {
    encode: survey.function.GetPollLink
  })

  builder.mixin(survey.class.Poll, core.class.Class, view.mixin.ObjectPanel, {
    component: survey.component.EditPollPanel
  })

  builder.mixin(survey.class.Poll, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: survey.component.PollPresenter
  })

  builder.mixin(survey.class.Poll, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: survey.class.Poll,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.mixin(survey.class.Poll, core.class.Class, view.mixin.CollectionEditor, {
    editor: survey.component.PollCollection
  })

  createAction(
    builder,
    {
      action: survey.actionImpl.DeletePoll,
      label: workbench.string.Delete,
      icon: view.icon.Delete,
      input: 'any',
      category: survey.category.Survey,
      target: survey.class.Poll,
      context: {
        mode: ['context', 'browser'],
        group: 'remove'
      },
      visibilityTester: view.function.CanDeleteObject,
      override: [view.action.Delete]
    },
    survey.action.DeletePoll
  )
}
