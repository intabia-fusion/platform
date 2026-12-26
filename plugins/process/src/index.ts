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

import {
  type TTrigger as Trigger,
  type TTransition as Transition,
  type TExecutionLog as ExecutionLog,
  type TExecution as Execution,
  type TProcessToDo as ProcessToDo,
  type TApproveRequest as ApproveRequest,
  type TState as State,
  type TProcessCustomEvent as ProcessCustomEvent,
  type TEventButton as EventButton,
  type TProcessFunction as ProcessFunction,
  type TUpdateCriteriaComponent as UpdateCriteriaComponent
} from './model'

import { Card, ExportFunc, MasterTag, Tag, type CardSection } from '@hcengineering/card'
import {
  Association,
  Class,
  Client,
  Doc,
  DocumentUpdate,
  ObjQueryType,
  Ref,
  Type,
  type Permission
} from '@hcengineering/core'
import { Asset, IntlString, Plugin, plugin, Resource } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import { type Action, type ViewAction, type ViewQueryAction, type Viewlet } from '@hcengineering/view'
import type { PresentationMiddlewareCreator, PresentationMiddlewareFactory } from '@hcengineering/view/presentation'
import { SelectedExecutionContext } from './types'

/**
 * @public
 */
export const processId = 'process' as Plugin

export interface SlotModel {
  slotKind: 'attribute' | 'class' | 'association' | 'process' | 'unknown'
  _class: Ref<Class<Doc>>
  label?: IntlString
  name?: string
  memberOf?: string
}

export interface AttributeSlotModel extends SlotModel {
  slotKind: 'attribute'
  type: Type<any>
}

// Process model dscription
export interface Process extends Doc {
  masterTag: Ref<MasterTag | Tag>
  name: string
  description: string
  parallelExecutionForbidden?: boolean
  autoStart?: boolean
  automationOnly?: boolean
  context: Record<ContextId, ProcessContext>
  resultType?: Type<any>
  requiredSlots?: Record<string, SlotModel>
  bindings?: Record<string, string>
}

export interface ProcessContext {
  name: string
  _class: Ref<Class<Doc>>
  action: StepId
  index: number
  producer: Ref<Transition>
  isResult?: boolean
  type?: Type<any>
  value: SelectedExecutionContext
}

export type ContextId = string & { __contextId: true }

export type { TTrigger as Trigger } from './model'

export type { TTransition as Transition } from './model'

export type { TExecutionLog as ExecutionLog } from './model'

export enum ExecutionLogAction {
  Started = 'started',
  Transition = 'transition',
  Rollback = 'rollback'
}

export type CheckFunc = (
  client: Client,
  execution: Execution,
  params: Record<string, any>,
  context: Record<string, any>
) => Promise<boolean>

export enum ExecutionStatus {
  Active = 'active',
  Done = 'done',
  Cancelled = 'cancelled'
}

export type { TExecution as Execution } from './model'

export type ExecutionContext = Record<ContextId, any> & { __contextId: true }

export interface ExecutionError {
  error: IntlString
  props: Record<string, any>
  intlProps: Record<string, IntlString>
  transition: Ref<Transition> | undefined
}

export type { TProcessToDo as ProcessToDo } from './model'

export type { TApproveRequest as ApproveRequest } from './model'

export type MethodParams<T extends Doc> = {
  [P in keyof T]?: ObjQueryType<T[P]> | string
} & DocumentUpdate<T> &
  Record<string, any>

export type { TState as State } from './model'

export type StepId = string & { __stepId: true }

export interface Step<T extends Doc> {
  _id: StepId
  context: StepContext | null
  methodId: Ref<Method<T>>
  params: MethodParams<T>
  results?: UserResult[]
}

export interface StepContext {
  _id: ContextId // context id
  _class?: Ref<Class<Doc>> // class of the context
}

export interface UserResult {
  _id: ContextId // context id
  name: string
  key?: string
  type: Type<any>
}

export type { TProcessCustomEvent as ProcessCustomEvent } from './model'

export type { TEventButton as EventButton } from './model'

export interface Method<T extends Doc> extends Doc {
  label: IntlString
  objectClass: Ref<Class<T>>
  requiredParams: string[]
  description?: IntlString
  editor?: AnyComponent
  presenter?: AnyComponent
  createdContext: CreatedContext | null
  defaultParams?: MethodParams<T>
}

export interface CreatedContext {
  _class: Ref<Class<Doc>>
  nameField?: string
}

export type { TProcessFunction as ProcessFunction } from './model'

export type { TUpdateCriteriaComponent as UpdateCriteriaComponent } from './model'

export * from './dslContext'
export * from './errors'
export type * from './types'
export * from './utils'

export default plugin(processId, {
  action: {
    RunProcess: '' as Ref<Action<Doc, any>>,
    ContinueExecution: '' as Ref<Action<Doc, any>>
  },
  actionImpl: {
    ContinueExecution: '' as ViewAction
  },
  ids: {
    ProcessSettings: '' as Ref<Doc>,
    ProcessToDoCreated: '' as Ref<Doc>,
    ApproveRequestCreated: '' as Ref<Doc>
  },
  pipeline: {
    ProcessMiddleware: '' as Ref<PresentationMiddlewareFactory>
  },
  section: {
    CardProcesses: '' as Ref<CardSection>,
    CardApproveRequest: '' as Ref<CardSection>
  },
  app: {
    Process: '' as Ref<Doc>
  },
  permission: {
    RunProcess: '' as Ref<Permission>,
    CancelProcess: '' as Ref<Permission>,
    ForbidRunProcess: '' as Ref<Permission>,
    ForbidCancelProcess: '' as Ref<Permission>
  },
  transformPresenter: {
    NumberPresenter: '' as AnyComponent,
    RolePresenter: '' as AnyComponent
  },
  transformEditor: {
    MultiArrayElementEditor: '' as AnyComponent,
    ArrayElementEditor: '' as AnyComponent,
    DateOffsetEditor: '' as AnyComponent,
    NumberEditor: '' as AnyComponent,
    AppendEditor: '' as AnyComponent,
    ReplaceEditor: '' as AnyComponent,
    SplitEditor: '' as AnyComponent,
    CutEditor: '' as AnyComponent,
    FilterEditor: '' as AnyComponent,
    DateDifferenceEditor: '' as AnyComponent
  },
  criteriaEditor: {
    BaseCriteria: '' as AnyComponent,
    RangeCriteria: '' as AnyComponent,
    ArraySizeCriteria: '' as AnyComponent
  },
  component: {
    Main: '' as AnyComponent,
    ProcessEditor: '' as AnyComponent,
    ProcessesSettingSection: '' as AnyComponent,
    SubProcessEditor: '' as AnyComponent,
    CancelSubProcessEditor: '' as AnyComponent,
    ApproveRequestEditor: '' as AnyComponent,
    ApproveRequestPresenter: '' as AnyComponent,
    ApproveRequestTriggerEditor: '' as AnyComponent,
    ApproveRequestTriggerPresenter: '' as AnyComponent,
    UpdateCardEditor: '' as AnyComponent,
    ToDoEditor: '' as AnyComponent,
    SubProcessPresenter: '' as AnyComponent,
    ToDoPresenter: '' as AnyComponent,
    RunProcessPopup: '' as AnyComponent,
    UpdateCardPresenter: '' as AnyComponent,
    RequestsExtension: '' as AnyComponent,
    ProcessesExtension: '' as AnyComponent,
    ProcessesHeaderExtension: '' as AnyComponent,
    ProcessPresenter: '' as AnyComponent,
    ExecutonPresenter: '' as AnyComponent,
    ExecutionMyToDos: '' as AnyComponent,
    ExecutonProgressPresenter: '' as AnyComponent,
    ExecutionContextSelector: '' as AnyComponent,
    NestedContextSelector: '' as AnyComponent,
    RelatedContextSelector: '' as AnyComponent,
    FunctionSelector: '' as AnyComponent,
    RunProcessCardPopup: '' as AnyComponent,
    ContextSelectorPopup: '' as AnyComponent,
    ErrorPresenter: '' as AnyComponent,
    RequestUserInput: '' as AnyComponent,
    ResultInput: '' as AnyComponent,
    RoleEditor: '' as AnyComponent,
    ActionsPresenter: '' as AnyComponent,
    TriggerPresenter: '' as AnyComponent,
    StatePresenter: '' as AnyComponent,
    ToDoCloseEditor: '' as AnyComponent,
    ToDoRemoveEditor: '' as AnyComponent,
    ProcessesCardSection: '' as AnyComponent,
    RequestsCardSection: '' as AnyComponent,
    TransitionEditor: '' as AnyComponent,
    StateEditor: '' as AnyComponent,
    TransitionRefPresenter: '' as AnyComponent,
    LogActionPresenter: '' as AnyComponent,
    NotifierExtension: '' as AnyComponent,
    CreateCardEditor: '' as AnyComponent,
    CreateCardPresenter: '' as AnyComponent,
    AddRelationEditor: '' as AnyComponent,
    AddRelationPresenter: '' as AnyComponent,
    CardUpdateEditor: '' as AnyComponent,
    CardUpdatePresenter: '' as AnyComponent,
    FieldChangesEditor: '' as AnyComponent,
    OnEventEditor: '' as AnyComponent,
    OnEventPresenter: '' as AnyComponent,
    ToDoSettingPresenter: '' as AnyComponent,
    TimeEditor: '' as AnyComponent,
    TimePresenter: '' as AnyComponent,
    AddTagEditor: '' as AnyComponent,
    AddTagPresenter: '' as AnyComponent,
    SubProcessMatchEditor: '' as AnyComponent,
    SubProcessMatchPresenter: '' as AnyComponent,
    FunctionSubmenu: '' as AnyComponent,
    LockSectionEditor: '' as AnyComponent,
    LockSectionPresenter: '' as AnyComponent,
    UnLockSectionPresenter: '' as AnyComponent,
    LockFieldEditor: '' as AnyComponent,
    LockFieldPresenter: '' as AnyComponent,
    UnLockFieldPresenter: '' as AnyComponent,
    CancelToDoEditor: '' as AnyComponent,
    ToDoValuePresenter: '' as AnyComponent,
    ActionTypePresenter: '' as AnyComponent,
    ExecutionRefPresenter: '' as AnyComponent
  },
  viewlet: {
    ExecutionsList: '' as Ref<Viewlet>,
    ExecutionLogList: '' as Ref<Viewlet>,
    CardExecutions: '' as Ref<Viewlet>,
    CardRequests: '' as Ref<Viewlet>
  },
  class: {
    Process: '' as Ref<Class<Process>>,
    Execution: '' as Ref<Class<Execution>>,
    ProcessToDo: '' as Ref<Class<ProcessToDo>>,
    ApproveRequest: '' as Ref<Class<ApproveRequest>>,
    Method: '' as Ref<Class<Method<Doc>>>,
    State: '' as Ref<Class<State>>,
    ProcessFunction: '' as Ref<Class<ProcessFunction>>,
    Transition: '' as Ref<Class<Transition>>,
    Trigger: '' as Ref<Class<Trigger>>,
    ProcessCustomEvent: '' as Ref<Class<ProcessCustomEvent>>,
    ExecutionLog: '' as Ref<Class<ExecutionLog>>,
    UpdateCriteriaComponent: '' as Ref<Class<UpdateCriteriaComponent>>,
    EventButton: '' as Ref<Class<EventButton>>
  },
  method: {
    RunSubProcess: '' as Ref<Method<Process>>,
    CancelSubProcess: '' as Ref<Method<Process>>,
    CreateAction: '' as Ref<Method<EventButton>>,
    CancellAction: '' as Ref<Method<EventButton>>,
    CreateToDo: '' as Ref<Method<ProcessToDo>>,
    CloseToDo: '' as Ref<Method<ProcessToDo>>,
    UpdateCard: '' as Ref<Method<Card>>,
    CreateCard: '' as Ref<Method<Card>>,
    AddRelation: '' as Ref<Method<Association>>,
    AddTag: '' as Ref<Method<Tag>>,
    RequestApproval: '' as Ref<Method<ApproveRequest>>,
    CancelToDo: '' as Ref<Method<ProcessToDo>>,
    LockCard: '' as Ref<Method<Card>>,
    LockSection: '' as Ref<Method<Card>>,
    UnlockCard: '' as Ref<Method<Card>>,
    UnlockSection: '' as Ref<Method<Card>>,
    LockField: '' as Ref<Method<Card>>,
    UnlockField: '' as Ref<Method<Card>>
  },
  trigger: {
    OnCardUpdate: '' as Ref<Trigger>, // in fact WhenCardMatches, should migrate in future
    WhenFieldChanges: '' as Ref<Trigger>,
    WhenRequiredFieldsFilled: '' as Ref<Trigger>,
    OnSubProcessesDone: '' as Ref<Trigger>,
    OnSubProcessMatch: '' as Ref<Trigger>,
    OnToDoClose: '' as Ref<Trigger>,
    OnToDoRemove: '' as Ref<Trigger>,
    OnExecutionStart: '' as Ref<Trigger>,
    OnExecutionContinue: '' as Ref<Trigger>,
    OnTime: '' as Ref<Trigger>,
    OnEvent: '' as Ref<Trigger>,
    OnApproveRequestApproved: '' as Ref<Trigger>,
    OnApproveRequestRejected: '' as Ref<Trigger>
  },
  triggerCheck: {
    ToDo: '' as Resource<CheckFunc>,
    MatchCheck: '' as Resource<CheckFunc>,
    FieldChangedCheck: '' as Resource<CheckFunc>,
    RequiredFieldsFilledCheck: '' as Resource<CheckFunc>,
    SubProcessesDoneCheck: '' as Resource<CheckFunc>,
    SubProcessMatchCheck: '' as Resource<CheckFunc>,
    Time: '' as Resource<CheckFunc>,
    OnEventCheck: '' as Resource<CheckFunc>,
    ApproveRequestApproved: '' as Resource<CheckFunc>,
    ApproveRequestRejected: '' as Resource<CheckFunc>
  },
  string: {
    Method: '' as IntlString,
    Execution: '' as IntlString,
    Process: '' as IntlString,
    Step: '' as IntlString,
    Error: '' as IntlString,
    From: '' as IntlString,
    To: '' as IntlString,
    Trigger: '' as IntlString,
    Actions: '' as IntlString,
    ProcessRunned: '' as IntlString,
    ProcessStateChanged: '' as IntlString,
    ProcessFinished: '' as IntlString,
    SyncWithField: '' as IntlString,
    ActionType: '' as IntlString,
    ApproveAction: '' as IntlString,
    ReviewAction: '' as IntlString,
    Review: '' as IntlString,
    DeleteProcess: '' as IntlString,
    DeleteProcessConfirm: '' as IntlString,
    DeleteState: '' as IntlString,
    DeleteStateConfirm: '' as IntlString,
    RunProcess: '' as IntlString,
    CancelProcess: '' as IntlString,
    Processes: '' as IntlString,
    Untitled: '' as IntlString,
    States: '' as IntlString,
    AddState: '' as IntlString,
    Rollback: '' as IntlString,
    NewProcess: '' as IntlString,
    NewState: '' as IntlString,
    AddAction: '' as IntlString,
    CreateProcess: '' as IntlString,
    UpdateCard: '' as IntlString,
    CreateToDo: '' as IntlString,
    NoProcesses: '' as IntlString,
    MissingRequiredFields: '' as IntlString,
    NoAttributesForUpdate: '' as IntlString,
    CustomValue: '' as IntlString,
    FallbackValue: '' as IntlString,
    Functions: '' as IntlString,
    UpperCase: '' as IntlString,
    LowerCase: '' as IntlString,
    Trim: '' as IntlString,
    Prepend: '' as IntlString,
    Append: '' as IntlString,
    Replace: '' as IntlString,
    ReplaceAll: '' as IntlString,
    Split: '' as IntlString,
    Cut: '' as IntlString,
    Filter: '' as IntlString,
    AllMatchValue: '' as IntlString,
    FirstMatchValue: '' as IntlString,
    FirstValue: '' as IntlString,
    LastValue: '' as IntlString,
    Random: '' as IntlString,
    MyProcesses: '' as IntlString,
    AllProcesses: '' as IntlString,
    ShowDone: '' as IntlString,
    Increment: '' as IntlString,
    Decrement: '' as IntlString,
    Add: '' as IntlString,
    Settings: '' as IntlString,
    Subtract: '' as IntlString,
    Multiply: '' as IntlString,
    Divide: '' as IntlString,
    Modulo: '' as IntlString,
    Power: '' as IntlString,
    Sqrt: '' as IntlString,
    Round: '' as IntlString,
    Absolute: '' as IntlString,
    Ceil: '' as IntlString,
    Floor: '' as IntlString,
    Min: '' as IntlString,
    Max: '' as IntlString,
    Offset: '' as IntlString,
    Value: '' as IntlString,
    FirstWorkingDayAfter: '' as IntlString,
    Insert: '' as IntlString,
    Remove: '' as IntlString,
    RemoveFirst: '' as IntlString,
    RemoveLast: '' as IntlString,
    FallbackValueError: '' as IntlString,
    Required: '' as IntlString,
    ParallelExecutionForbidden: '' as IntlString,
    StartAutomatically: '' as IntlString,
    AutomationOnly: '' as IntlString,
    Continue: '' as IntlString,
    RequestFromUser: '' as IntlString,
    EnterValue: '' as IntlString,
    OnToDoDone: '' as IntlString,
    OnSubProcessesDone: '' as IntlString,
    WhenSubProcessMatches: '' as IntlString,
    WaitUntil: '' as IntlString,
    WhenCardMatches: '' as IntlString,
    WhenFieldChanges: '' as IntlString,
    WhenRequiredFieldsFilled: '' as IntlString,
    OnEvent: '' as IntlString,
    Result: '' as IntlString,
    RequestResult: '' as IntlString,
    NoResultRequired: '' as IntlString,
    Transition: '' as IntlString,
    OnToDoCancelled: '' as IntlString,
    DeleteTransition: '' as IntlString,
    DeleteTransitionConfirm: '' as IntlString,
    AddTransition: '' as IntlString,
    ToDo: '' as IntlString,
    CurrentCard: '' as IntlString,
    Data: '' as IntlString,
    Transitions: '' as IntlString,
    OnExecutionStart: '' as IntlString,
    Replacement: '' as IntlString,
    Search: '' as IntlString,
    Separator: '' as IntlString,
    Start: '' as IntlString,
    End: '' as IntlString,
    Started: '' as IntlString,
    Each: '' as IntlString,
    CreateCard: '' as IntlString,
    Done: '' as IntlString,
    Cancelled: '' as IntlString,
    ArraySizeEquals: '' as IntlString,
    ArraySizeGt: '' as IntlString,
    ArraySizeGte: '' as IntlString,
    ArraySizeLt: '' as IntlString,
    ArraySizeLte: '' as IntlString,
    CurrentUser: '' as IntlString,
    CurrentDate: '' as IntlString,
    AddResult: '' as IntlString,
    For: '' as IntlString,
    Attribute: '' as IntlString,
    Context: '' as IntlString,
    EmptyValue: '' as IntlString,
    EmptyArray: '' as IntlString,
    ExecutionInitiator: '' as IntlString,
    ExecutionStarted: '' as IntlString,
    RunProcessPermission: '' as IntlString,
    CancelProcessPermission: '' as IntlString,
    ForbidRunProcessPermission: '' as IntlString,
    ForbidCancelProcessPermission: '' as IntlString,
    CancelToDo: '' as IntlString,
    RequestApproval: '' as IntlString,
    IsApproved: '' as IntlString,
    Approve: '' as IntlString,
    Reject: '' as IntlString,
    Reason: '' as IntlString,
    ApproveRequest: '' as IntlString,
    OnApproveRequestApproved: '' as IntlString,
    OnApproveRequestRejected: '' as IntlString,
    ConfirmApproval: '' as IntlString,
    ConfirmRejection: '' as IntlString,
    RejectionReason: '' as IntlString,
    ProvideRejectionReason: '' as IntlString,
    FieldIsEmpty: '' as IntlString,
    Reviewers: '' as IntlString,
    Approvers: '' as IntlString,
    LockCard: '' as IntlString,
    LockSection: '' as IntlString,
    UnlockCard: '' as IntlString,
    UnlockSection: '' as IntlString,
    LockField: '' as IntlString,
    UnlockField: '' as IntlString,
    Export: '' as IntlString,
    ExportWithSlots: '' as IntlString,
    ExportWithoutSlots: '' as IntlString,
    Import: '' as IntlString,
    TextFromIdentifier: '' as IntlString,
    TextFromNumber: '' as IntlString,
    TextFromDate: '' as IntlString,
    TextFromCheckbox: '' as IntlString,
    TextFromMarkup: '' as IntlString,
    MarkupFromText: '' as IntlString,
    NumberFromDate: '' as IntlString,
    DateFromNumber: '' as IntlString,
    NumberFromText: '' as IntlString,
    DateFromText: '' as IntlString,
    YearFromDate: '' as IntlString,
    MonthFromDate: '' as IntlString,
    DayFromDate: '' as IntlString,
    DateDifference: '' as IntlString,
    TextFromSelect: '' as IntlString,
    SelectFromText: '' as IntlString,
    AskSubclass: '' as IntlString,
    AskRequired: '' as IntlString,
    RequiredSlots: '' as IntlString,
    Bindings: '' as IntlString,
    NewProcessToDo: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString,
    LogAction: '' as IntlString
  },
  error: {
    MethodNotFound: '' as IntlString,
    InternalServerError: '' as IntlString,
    EmptyRelatedObjectValue: '' as IntlString,
    RelatedObjectNotFound: '' as IntlString,
    RelationNotExists: '' as IntlString,
    EmptyAttributeContextValue: '' as IntlString,
    ObjectNotFound: '' as IntlString,
    AttributeNotExists: '' as IntlString,
    UserRequestedValueNotProvided: '' as IntlString,
    ResultNotProvided: '' as IntlString,
    EmptyFunctionResult: '' as IntlString,
    ContextValueNotProvided: '' as IntlString,
    RequiredParamsNotProvided: '' as IntlString,
    TooDeepTransitionRecursion: '' as IntlString,
    ToDoAlreadyCompleted: '' as IntlString
  },
  icon: {
    Process: '' as Asset,
    States: '' as Asset,
    ToDo: '' as Asset,
    WhenCardMatches: '' as Asset,
    WhenFieldChanges: '' as Asset,
    WaitSubprocesses: '' as Asset,
    ToDoRemove: '' as Asset,
    Start: '' as Asset,
    Time: '' as Asset,
    OnEvent: '' as Asset
  },
  function: {
    AllMatchValue: '' as Ref<ProcessFunction>,
    FirstMatchValue: '' as Ref<ProcessFunction>,
    Filter: '' as Ref<ProcessFunction>,
    FirstValue: '' as Ref<ProcessFunction>,
    LastValue: '' as Ref<ProcessFunction>,
    Random: '' as Ref<ProcessFunction>,
    UpperCase: '' as Ref<ProcessFunction>,
    LowerCase: '' as Ref<ProcessFunction>,
    Trim: '' as Ref<ProcessFunction>,
    Prepend: '' as Ref<ProcessFunction>,
    Append: '' as Ref<ProcessFunction>,
    Replace: '' as Ref<ProcessFunction>,
    ReplaceAll: '' as Ref<ProcessFunction>,
    Split: '' as Ref<ProcessFunction>,
    Cut: '' as Ref<ProcessFunction>,
    Add: '' as Ref<ProcessFunction>,
    Subtract: '' as Ref<ProcessFunction>,
    Multiply: '' as Ref<ProcessFunction>,
    Divide: '' as Ref<ProcessFunction>,
    Modulo: '' as Ref<ProcessFunction>,
    Power: '' as Ref<ProcessFunction>,
    Sqrt: '' as Ref<ProcessFunction>,
    Round: '' as Ref<ProcessFunction>,
    Absolute: '' as Ref<ProcessFunction>,
    Ceil: '' as Ref<ProcessFunction>,
    Floor: '' as Ref<ProcessFunction>,
    Min: '' as Ref<ProcessFunction>,
    Max: '' as Ref<ProcessFunction>,
    Offset: '' as Ref<ProcessFunction>,
    FirstWorkingDayAfter: '' as Ref<ProcessFunction>,
    RoleContext: '' as Ref<ProcessFunction>,
    All: '' as Ref<ProcessFunction>,
    Insert: '' as Ref<ProcessFunction>,
    Remove: '' as Ref<ProcessFunction>,
    RemoveFirst: '' as Ref<ProcessFunction>,
    RemoveLast: '' as Ref<ProcessFunction>,
    CurrentEmployee: '' as Ref<ProcessFunction>,
    CurrentUser: '' as Ref<ProcessFunction>,
    ExecutionStarted: '' as Ref<ProcessFunction>,
    ExecutionEmployeeInitiator: '' as Ref<ProcessFunction>,
    ExecutionInitiator: '' as Ref<ProcessFunction>,
    EmptyValue: '' as Ref<ProcessFunction>,
    EmptyArray: '' as Ref<ProcessFunction>,
    CurrentDate: '' as Ref<ProcessFunction>,
    StringFromIdentifier: '' as Ref<ProcessFunction>,
    StringFromNumber: '' as Ref<ProcessFunction>,
    StringFromDate: '' as Ref<ProcessFunction>,
    StringFromMarkup: '' as Ref<ProcessFunction>,
    MarkupFromString: '' as Ref<ProcessFunction>,
    StringFromBoolean: '' as Ref<ProcessFunction>,
    NumberFromDate: '' as Ref<ProcessFunction>,
    DateFromNumber: '' as Ref<ProcessFunction>,
    NumberFromString: '' as Ref<ProcessFunction>,
    DateFromString: '' as Ref<ProcessFunction>,
    YearFromDate: '' as Ref<ProcessFunction>,
    MonthFromDate: '' as Ref<ProcessFunction>,
    DayFromDate: '' as Ref<ProcessFunction>,
    StringFromEnum: '' as Ref<ProcessFunction>,
    EnumFromString: '' as Ref<ProcessFunction>,
    DateDifference: '' as Ref<ProcessFunction>,
    ExportProcess: '' as Resource<ExportFunc>,
    CheckProcessSectionVisibility: '' as Resource<(doc: Card) => Promise<boolean>>,
    ShowDoneQuery: '' as ViewQueryAction,
    CreateMiddleware: '' as Resource<PresentationMiddlewareCreator>
  }
})
