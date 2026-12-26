// Copyright © 2025 Hardcore Engineering Inc.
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

import process, { type CheckFunc, type ExecutionStatus, type ExecutionContext, type UserResult } from './index'
import core, {
  type Tx,
  AccountRole,
  type Class,
  DOMAIN_MODEL,
  DOMAIN_TRANSIENT,
  type Doc,
  type Domain,
  type Rank,
  type Ref,
  SortingOrder
} from '@hcengineering/core'
import time, { type ToDo } from '@hcengineering/time'
import type { AnyComponent } from '@hcengineering/platform/ui'

import card, { type Card } from '@hcengineering/card'
import {
  type Builder,
  Hidden,
  Type,
  Prop,
  ReadOnly,
  TypeAny,
  TypeBoolean,
  TypeIntlString,
  TypeRank,
  TypeRecord,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'

import presentation from '@hcengineering/view/presentation'

import view, { type AttributeCategory } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import workbench from '@hcengineering/workbench'
import { getEmbeddedLabel, type Asset, type IntlString, type Resource } from '@hcengineering/platform'
import {
  type Execution,
  type ExecutionError,
  type ExecutionLogAction,
  type Method,
  type Process,
  type ProcessToDo,
  type State,
  type Step,
  type Transition,
  type Trigger,
  processId
} from '@hcengineering/process'

import { defineMethods } from './model/actions'
import { defineFunctions } from './model/functions'
import { definePermissions } from './model/permission'

import { defineTriggers } from './model/triggers'

export const DOMAIN_PROCESS = 'process' as Domain
const DOMAIN_PROCESS_LOG = 'process-log' as Domain

export interface TProcess extends Process {}
@Type(process.class.Process, core.class.Doc, DOMAIN_MODEL)
export abstract class TProcess {
  @Prop(TypeString(), core.string.Name)
  declare name: Process['name']

  @Prop(TypeString(), core.string.Description)
  declare description: Process['description']

  @Prop(TypeRef(card.class.MasterTag), card.string.MasterTag)
  declare masterTag: Process['masterTag']

  @Prop(TypeRef(process.class.State), process.string.NewState)
  declare initState: Ref<State>

  @Prop(TypeBoolean(), process.string.ParallelExecutionForbidden)
  declare parallelExecutionForbidden?: Process['parallelExecutionForbidden']

  @Prop(TypeBoolean(), process.string.StartAutomatically)
  declare autoStart?: Process['autoStart']

  @Prop(TypeBoolean(), process.string.AutomationOnly)
  declare automationOnly?: Process['automationOnly']

  @Prop(TypeRecord(), process.string.RequiredSlots)
  declare requiredSlots?: Process['requiredSlots']

  @Prop(TypeRecord(), process.string.Bindings)
  declare bindings?: Process['bindings']
}

export interface TTrigger extends Doc {}
@Type(process.class.Trigger, core.class.Doc, DOMAIN_MODEL)
export abstract class TTrigger {
  declare icon: Asset

  declare label: IntlString

  declare requiredParams: string[]

  declare editor?: AnyComponent

  declare presenter?: AnyComponent

  declare checkFunction?: Resource<CheckFunc>

  declare init: boolean

  declare auto?: boolean
}

export interface TTransition extends Doc {}
@Type(process.class.Transition, core.class.Doc, DOMAIN_MODEL)
export abstract class TTransition {
  @Prop(TypeRef(process.class.Process), process.string.Process)
  declare process: Ref<Process>

  @Prop(TypeRef(process.class.State), process.string.From)
  declare from: Ref<State> | null

  @Prop(TypeRef(process.class.State), process.string.To)
  declare to: Ref<State>

  @Prop(TypeAny(process.component.ActionsPresenter, process.string.Actions), process.string.Actions)
  declare actions: Step<Doc>[]

  @Prop(TypeRef(process.class.Trigger), process.string.Trigger)
  declare trigger: Ref<Trigger>

  @Prop(TypeRank(), core.string.Rank)
  @Hidden()
  declare rank: Rank

  declare triggerParams: Record<string, any>
}

export interface TExecutionLog extends Doc {}
@Type(process.class.ExecutionLog, core.class.Doc, DOMAIN_PROCESS_LOG)
export abstract class TExecutionLog {
  @Prop(TypeRef(process.class.Execution), process.string.Execution)
  declare execution: Ref<Execution>

  @Prop(TypeRef(process.class.Process), process.string.Process)
  declare process: Ref<Process>

  @Prop(TypeRef(card.class.Card), card.string.Card)
  declare card: Ref<Card>

  @Prop(TypeRef(process.class.Transition), process.string.Transition)
  declare transition?: Ref<Transition>

  @Prop(TypeAny(process.component.LogActionPresenter, process.string.LogAction), process.string.LogAction)
  declare action: ExecutionLogAction
}

export interface TExecution extends Doc {}
@Type(process.class.Execution, core.class.Doc, DOMAIN_PROCESS)
export abstract class TExecution {
  @Prop(TypeRef(process.class.Process), process.string.Process)
  @ReadOnly()
  declare process: Ref<Process>

  @Prop(TypeRef(process.class.State), process.string.Step)
  @ReadOnly()
  declare currentState: Ref<State>

  @Prop(TypeRef(card.class.Card), card.string.Card)
  @ReadOnly()
  declare card: Ref<Card>

  @Prop(TypeAny(process.component.ErrorPresenter, process.string.Error), process.string.Error)
  @ReadOnly()
  declare error?: ExecutionError[] | null

  // just stack
  declare rollback: Tx[][]

  declare context: ExecutionContext

  declare result?: any

  declare parentId?: Ref<Execution>

  declare status: ExecutionStatus
}

export interface TProcessToDo extends ToDo {}
@Type(process.class.ProcessToDo, time.class.ToDo)
@UX(process.string.ToDo)
export abstract class TProcessToDo {
  @Prop(TypeRef(process.class.Execution), process.string.Execution)
  declare execution: Ref<Execution>

  @Prop(TypeBoolean(), process.string.Rollback)
  declare withRollback: boolean

  @Prop(TypeBoolean(), process.string.AskRequired)
  declare askRequired?: boolean

  declare results?: UserResult[]

  declare field?: string
}

export interface TApproveRequest extends ProcessToDo {}
@Type(process.class.ApproveRequest, process.class.ProcessToDo)
@UX(process.string.ApproveRequest)
export abstract class TApproveRequest {
  @Prop(TypeBoolean(), process.string.IsApproved)
  declare approved?: boolean

  @Prop(TypeString(), process.string.RejectionReason)
  declare reason?: string

  @Prop(TypeString(), process.string.ActionType)
  declare actionType?: 'approve' | 'review'

  declare card: Ref<Card>

  declare group: string

  declare field?: string
}

export interface TMethod extends Method<Doc> {}
@Type(process.class.Method, core.class.Doc, DOMAIN_MODEL)
export abstract class TMethod {}

export interface TState extends Doc {}
@Type(process.class.State, core.class.Doc, DOMAIN_MODEL)
export abstract class TState {
  @Prop(TypeRef(process.class.Process), process.string.Process)
  @ReadOnly()
  declare process: Ref<Process>

  @Prop(TypeString(), core.string.Name)
  declare title: string

  @Prop(TypeRank(), core.string.Rank)
  @Hidden()
  declare rank: Rank
}

export interface TProcessCustomEvent extends Doc {}
@Type(process.class.ProcessCustomEvent, core.class.Doc, DOMAIN_TRANSIENT)
export abstract class TProcessCustomEvent {
  @Prop(TypeRef(process.class.Execution), process.string.Execution)
  declare execution: Ref<Execution>

  @Prop(TypeRef(card.class.Card), card.string.Card)
  declare card: Ref<Card>

  declare eventType: string
}

export interface TEventButton extends Doc {}
@Type(process.class.EventButton, core.class.Doc, DOMAIN_PROCESS)
export abstract class TEventButton {
  @Prop(TypeRef(process.class.Execution), process.string.Execution)
  declare execution: Ref<Execution>

  @Prop(TypeRef(card.class.Card), card.string.Card)
  declare card: Ref<Card>

  declare title: string

  declare eventType: string
}

export interface TProcessFunction extends Doc {}
@Type(process.class.ProcessFunction, core.class.Doc, DOMAIN_MODEL)
export abstract class TProcessFunction {
  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('To'))
  declare to?: Ref<Class<Doc>>

  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Of'))
  declare of: Ref<Class<Doc>>

  @Prop(TypeString(), getEmbeddedLabel('Category'))
  declare category: AttributeCategory | undefined

  @Prop(TypeIntlString(), getEmbeddedLabel('Label'))
  declare label: IntlString

  @Prop(TypeBoolean(), getEmbeddedLabel('AllowMany'))
  declare allowMany?: boolean

  @Prop(TypeString(), getEmbeddedLabel('Type'))
  declare type: 'transform' | 'reduce' | 'context' | 'convert'

  declare editor?: AnyComponent

  declare presenter?: AnyComponent
}

export interface TUpdateCriteriaComponent extends Doc {}
@Type(process.class.UpdateCriteriaComponent, core.class.Doc, DOMAIN_MODEL)
export abstract class TUpdateCriteriaComponent {
  @Prop(TypeString(), getEmbeddedLabel('Category'))
  declare category: AttributeCategory

  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Of'))
  declare of: Ref<Class<Doc>>

  @Prop(TypeRecord(), getEmbeddedLabel('Props'))
  declare props: Record<string, any>

  declare editor: AnyComponent
}

export function createModel (builder: Builder): void {
  builder.createModel(
    TProcess,
    TExecution,
    TProcessToDo,
    TApproveRequest,
    TMethod,
    TState,
    TProcessFunction,
    TTransition,
    TTrigger,
    TExecutionLog,
    TUpdateCriteriaComponent,
    TProcessCustomEvent,
    TEventButton
  )

  // TODO: FIXME LATER
  // builder.createDoc(
  //   notification.class.NotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     generated: false,
  //     allowedForAuthor: true,
  //     label: process.string.NewProcessToDo,
  //     group: time.ids.TimeNotificationGroup,
  //     txClasses: [core.class.TxCreateDoc],
  //     objectClass: process.class.ProcessToDo,
  //     onlyOwn: true,
  //     defaultEnabled: true,
  //     templates: {
  //       textTemplate: '{body}',
  //       htmlTemplate: '<p>{body}</p>',
  //       subjectTemplate: '{title}'
  //     }
  //   },
  //   process.ids.ProcessToDoCreated
  // )
  // builder.createDoc(
  //   notification.class.NotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     generated: false,
  //     allowedForAuthor: true,
  //     label: process.string.ApproveRequest,
  //     group: time.ids.TimeNotificationGroup,
  //     txClasses: [core.class.TxCreateDoc],
  //     objectClass: process.class.ApproveRequest,
  //     onlyOwn: true,
  //     defaultEnabled: true,
  //     templates: {
  //       textTemplate: '{body}',
  //       htmlTemplate: '<p>{body}</p>',
  //       subjectTemplate: '{title}'
  //     }
  //   },
  //   process.ids.ApproveRequestCreated
  // )

  createAction(builder, {
    action: view.actionImpl.Delete,
    label: view.string.Delete,
    icon: view.icon.Delete,
    keyBinding: ['Meta + Backspace'],
    category: view.category.General,
    input: 'any',
    target: process.class.Transition,
    context: { mode: ['context', 'browser'], group: 'remove' },
    visibilityTester: view.function.CanDeleteObject
  })

  createAction(
    builder,
    {
      action: view.actionImpl.ValueSelector,
      actionPopup: process.component.RunProcessPopup,
      actionProps: {
        attribute: ''
      },
      label: process.string.RunProcess,
      icon: process.icon.Process,
      input: 'any',
      category: view.category.General,
      target: card.class.Card,
      context: {
        mode: ['context', 'browser']
      }
    },
    process.action.RunProcess
  )

  createAction(
    builder,
    {
      action: process.actionImpl.ContinueExecution,
      query: {
        error: { $exists: true, $ne: null }
      },
      label: process.string.Continue,
      icon: process.icon.Process,
      input: 'focus',
      category: view.category.General,
      target: process.class.Execution,
      context: {
        mode: ['context', 'browser']
      }
    },
    process.action.ContinueExecution
  )

  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: process.string.Processes,
      icon: process.icon.Process,
      accessLevel: AccountRole.User,
      alias: processId,
      hidden: false,
      hasNavigator: true,
      component: process.component.Main
    },
    process.app.Process
  )

  builder.createDoc(
    presentation.class.PresentationMiddlewareFactory,
    core.space.Model,
    {
      createPresentationMiddleware: process.function.CreateMiddleware
    },
    process.pipeline.ProcessMiddleware
  )

  defineFunctions(builder)
  defineMethods(builder)
  defineTriggers(builder)

  builder.mixin(process.class.Process, core.class.Class, view.mixin.AttributePresenter, {
    presenter: process.component.ProcessPresenter
  })

  builder.mixin(process.class.Trigger, core.class.Class, view.mixin.AttributePresenter, {
    presenter: process.component.TriggerPresenter
  })

  builder.mixin(process.class.State, core.class.Class, view.mixin.AttributePresenter, {
    presenter: process.component.StatePresenter
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      variant: 'cardRequests',
      attachTo: process.class.ApproveRequest,
      descriptor: view.viewlet.List,
      props: {
        baseMenuClass: process.class.ApproveRequest
      },
      viewOptions: {
        groupBy: ['user', 'approved', 'execution'],
        orderBy: [
          ['approved', SortingOrder.Descending],
          ['modifiedOn', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: []
      },
      configOptions: {
        strict: true
      },
      config: [
        {
          key: 'execution',
          label: process.string.Process,
          presenter: process.component.ExecutionRefPresenter
        },
        'user',
        {
          key: 'actionType',
          label: process.string.ActionType,
          presenter: process.component.ActionTypePresenter
        },
        {
          key: '',
          presenter: view.component.GrowPresenter,
          displayProps: { grow: true }
        },
        'reason',
        {
          key: '',
          label: process.string.ApproveRequest,
          presenter: process.component.ApproveRequestPresenter
        }
      ]
    },
    process.viewlet.CardRequests
  )

  builder.mixin(process.class.ApproveRequest, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Delete]
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      variant: 'cardExecutions',
      attachTo: process.class.Execution,
      descriptor: view.viewlet.List,
      props: {
        baseMenuClass: process.class.Execution
      },
      viewOptions: {
        groupBy: ['process', 'currentState'],
        orderBy: [
          ['modifiedOn', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: [
          {
            key: 'showDone',
            type: 'toggle',
            defaultValue: false,
            actionTarget: 'query',
            action: process.function.ShowDoneQuery,
            label: process.string.ShowDone
          }
        ],
        groupDepth: 1
      },
      configOptions: {
        strict: true,
        hiddenKeys: ['process', 'currentState']
      },
      config: [
        {
          key: '',
          label: process.string.Process,
          presenter: process.component.ExecutonPresenter
        },
        {
          key: 'currentState',
          label: process.string.Step,
          presenter: process.component.ExecutonProgressPresenter
        },
        {
          key: '',
          presenter: process.component.ExecutionMyToDos,
          label: process.string.ToDo,
          displayProps: { key: 'todos' }
        },
        { key: '', presenter: process.component.ExecutonPresenter, displayProps: { grow: true } },
        {
          key: 'modifiedOn',
          displayProps: { fixed: 'right', dividerBefore: true }
        },
        {
          key: 'createdOn',
          displayProps: { fixed: 'right', dividerBefore: true }
        }
      ]
    },
    process.viewlet.CardExecutions
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: process.class.Execution,
      descriptor: view.viewlet.List,
      props: {
        baseMenuClass: process.class.Execution
      },
      viewOptions: {
        groupBy: ['process', 'currentState', 'card'],
        orderBy: [
          ['modifiedOn', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: [
          {
            key: 'showDone',
            type: 'toggle',
            defaultValue: true,
            actionTarget: 'query',
            action: process.function.ShowDoneQuery,
            label: process.string.ShowDone
          }
        ]
      },
      configOptions: {
        strict: true,
        hiddenKeys: ['process', 'currentState']
      },
      config: [
        {
          key: 'card'
        },
        {
          key: '',
          label: process.string.Process,
          presenter: process.component.ExecutonPresenter
        },
        {
          key: 'currentState',
          label: process.string.Step,
          presenter: process.component.ExecutonProgressPresenter
        },
        {
          key: '',
          presenter: process.component.ExecutionMyToDos,
          label: process.string.ToDo,
          displayProps: { key: 'todos' }
        },
        { key: '', presenter: process.component.ExecutonPresenter, displayProps: { grow: true } },
        {
          key: 'modifiedOn',
          displayProps: { fixed: 'right', dividerBefore: true }
        },
        {
          key: 'createdOn',
          displayProps: { fixed: 'right', dividerBefore: true }
        }
      ]
    },
    process.viewlet.ExecutionsList
  )

  builder.mixin(process.class.Transition, core.class.Class, view.mixin.AttributePresenter, {
    presenter: process.component.TransitionRefPresenter
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: process.class.ExecutionLog,
      descriptor: view.viewlet.List,
      props: {
        baseMenuClass: process.class.ExecutionLog
      },
      viewOptions: {
        groupBy: ['transition', 'action'],
        orderBy: [
          ['modifiedOn', SortingOrder.Descending],
          ['createdOn', SortingOrder.Descending]
        ],
        other: [],
        groupDepth: 1
      },
      configOptions: {
        strict: true,
        hiddenKeys: []
      },
      config: [
        {
          key: 'action',
          presenter: process.component.LogActionPresenter
        },
        {
          key: 'transition',
          label: process.string.Transition,
          presenter: process.component.TransitionRefPresenter
        },
        {
          key: '',
          presenter: view.component.GrowPresenter,
          displayProps: { grow: true }
        },
        {
          key: 'createdBy',
          displayProps: { fixed: 'right' }
        },
        {
          key: 'createdOn',
          displayProps: { fixed: 'right', dividerBefore: true }
        }
      ]
    },
    process.viewlet.ExecutionLogList
  )

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: card.extensions.EditCardExtension,
    component: process.component.ProcessesExtension,
    props: {}
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: card.extensions.EditCardExtension,
    component: process.component.RequestsExtension,
    props: {}
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: card.extensions.EditCardHeaderExtension,
    component: process.component.ProcessesHeaderExtension,
    props: {}
  })

  builder.createDoc(card.class.ExportExtension, core.space.Model, {
    func: process.function.ExportProcess
  })

  builder.createDoc(
    card.class.CardSection,
    core.space.Model,
    {
      label: process.string.Processes,
      component: process.component.ProcessesCardSection,
      checkVisibility: process.function.CheckProcessSectionVisibility,
      order: 350,
      navigation: []
    },
    process.section.CardProcesses
  )

  builder.createDoc(
    card.class.CardSection,
    core.space.Model,
    {
      label: process.string.ApproveRequest,
      component: process.component.RequestsCardSection,
      order: 360,
      navigation: []
    },
    process.section.CardApproveRequest
  )

  builder.createDoc(card.class.MasterTagEditorSection, core.space.Model, {
    id: 'processes',
    label: process.string.Processes,
    component: process.component.ProcessesSettingSection
  })

  // TODO: FIXME
  // builder.createDoc(notification.class.NotificationType, core.space.Model, {
  //   hidden: false,
  //   generated: false,
  //   allowedForAuthor: true,
  //   label: process.string.NewProcessToDo,
  //   group: time.ids.TimeNotificationGroup as Ref<NotificationGroup>,
  //   txClasses: [core.class.TxCreateDoc],
  //   objectClass: process.class.ProcessToDo,
  //   txMatch: {
  //     objectClass: process.class.ProcessToDo
  //   },
  //   defaultEnabled: true,
  //   templates: {
  //     textTemplate: '{body}',
  //     htmlTemplate: '<p>{body}</p>',
  //     subjectTemplate: '{title}'
  //   }
  // })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeString,
    props: {
      modes: ['Equal', 'StringContains', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeMarkup,
    props: {
      modes: ['StringContains', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'inplace',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeMarkup,
    props: {
      modes: ['StringContains', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeHyperlink,
    props: {
      modes: ['Equal', 'StringContains', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeNumber,
    props: {
      modes: ['Equal', 'GT', 'LT', 'Between', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeDate,
    props: {
      modes: ['Equal', 'GT', 'LT', 'Between', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.TypeBoolean,
    props: {
      modes: ['Equal', 'NotEqual', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'array',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.ArrOf,
    props: {
      modes: [
        'ArrayAll',
        'ArrayAny',
        'ArrayNotIncludes',
        'ArraySizeEquals',
        'ArraySizeGt',
        'ArraySizeGte',
        'ArraySizeLt',
        'ArraySizeLte'
      ]
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'attribute',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.EnumOf,
    props: {
      modes: ['Equal', 'NotEqual', 'Exists']
    }
  })

  builder.createDoc(process.class.UpdateCriteriaComponent, core.space.Model, {
    category: 'object',
    editor: process.criteriaEditor.BaseCriteria,
    of: core.class.RefTo,
    props: {
      modes: ['Equal', 'NotEqual', 'Exists']
    }
  })

  definePermissions(builder)

  builder.createDoc(card.class.PermissionObjectClass, core.space.Model, {
    objectClass: process.class.Execution
  })
}

export { processId } from '@hcengineering/process'

export default process
