import { plugin, type Plugin, type Resource } from '@hcengineering/platform'
import type { Doc, Mixin, Ref } from '@hcengineering/core'
import type { Method, ProcessFunction, Trigger } from './index'

export interface MethodImpl<T extends Doc> extends Method<T> {
  func: Resource<unknown>
}
export interface FuncImpl extends ProcessFunction {
  func: Resource<unknown>
}
export interface TriggerImpl extends Trigger {
  serverCheckFunc?: Resource<unknown>
  rollbackFunc?: Resource<unknown>
  preventRollback?: boolean
}

export const serverProcessId = 'server-process' as Plugin

export default plugin(serverProcessId, {
  mixin: {
    MethodImpl: '' as Ref<Mixin<MethodImpl<Doc>>>,
    FuncImpl: '' as Ref<Mixin<FuncImpl>>,
    TriggerImpl: '' as Ref<Mixin<TriggerImpl>>
  },
  rollbacks: {
    ToDoCloseRollback: '' as Resource<unknown>,
    ToDoCancellRollback: '' as Resource<unknown>,
    FieldChangedRollback: '' as Resource<unknown>
  },
  func: {
    RunSubProcess: '' as Resource<unknown>,
    CancelSubProcess: '' as Resource<unknown>,
    CreateToDo: '' as Resource<unknown>,
    UpdateCard: '' as Resource<unknown>,
    CreateCard: '' as Resource<unknown>,
    AddRelation: '' as Resource<unknown>,
    WaitSubProcess: '' as Resource<unknown>,
    AddTag: '' as Resource<unknown>,
    RequestApproval: '' as Resource<unknown>,
    LockCard: '' as Resource<unknown>,
    LockSection: '' as Resource<unknown>,
    UnlockCard: '' as Resource<unknown>,
    UnlockSection: '' as Resource<unknown>,
    LockField: '' as Resource<unknown>,
    UnlockField: '' as Resource<unknown>,
    CheckToDoDone: '' as Resource<unknown>,
    CheckToDoCancelled: '' as Resource<unknown>,
    MatchCardCheck: '' as Resource<unknown>,
    FieldChangedCheck: '' as Resource<unknown>,
    RequiredFieldsFilledCheck: '' as Resource<unknown>,
    CheckSubProcessesDone: '' as Resource<unknown>,
    CheckSubProcessMatch: '' as Resource<unknown>,
    CheckTime: '' as Resource<unknown>,
    EventCheck: '' as Resource<unknown>,
    ApproveRequestApproved: '' as Resource<unknown>,
    ApproveRequestRejected: '' as Resource<unknown>,
    CancelToDo: '' as Resource<unknown>
  },
  transform: {
    FirstValue: '' as Resource<unknown>,
    LastValue: '' as Resource<unknown>,
    Random: '' as Resource<unknown>,
    All: '' as Resource<unknown>,
    UpperCase: '' as Resource<unknown>,
    LowerCase: '' as Resource<unknown>,
    Trim: '' as Resource<unknown>,
    Prepend: '' as Resource<unknown>,
    Append: '' as Resource<unknown>,
    Replace: '' as Resource<unknown>,
    ReplaceAll: '' as Resource<unknown>,
    Split: '' as Resource<unknown>,
    Cut: '' as Resource<unknown>,
    Add: '' as Resource<unknown>,
    Subtract: '' as Resource<unknown>,
    Multiply: '' as Resource<unknown>,
    Divide: '' as Resource<unknown>,
    Modulo: '' as Resource<unknown>,
    Power: '' as Resource<unknown>,
    Sqrt: '' as Resource<unknown>,
    Round: '' as Resource<unknown>,
    Absolute: '' as Resource<unknown>,
    Ceil: '' as Resource<unknown>,
    Floor: '' as Resource<unknown>,
    Min: '' as Resource<unknown>,
    Max: '' as Resource<unknown>,
    Offset: '' as Resource<unknown>,
    FirstWorkingDayAfter: '' as Resource<unknown>,
    RoleContext: '' as Resource<unknown>,
    Insert: '' as Resource<unknown>,
    Remove: '' as Resource<unknown>,
    RemoveFirst: '' as Resource<unknown>,
    RemoveLast: '' as Resource<unknown>,
    CurrentUser: '' as Resource<unknown>,
    CurrentDate: '' as Resource<unknown>,
    EmptyValue: '' as Resource<unknown>,
    EmptyArray: '' as Resource<unknown>,
    Filter: '' as Resource<unknown>,
    AllMatchValue: '' as Resource<unknown>,
    FirstMatchValue: '' as Resource<unknown>,
    ExecutionInitiator: '' as Resource<unknown>,
    ExecutionStarted: '' as Resource<unknown>,
    StringFromNumber: '' as Resource<unknown>,
    StringFromDate: '' as Resource<unknown>,
    StringFromMarkup: '' as Resource<unknown>,
    StringFromBoolean: '' as Resource<unknown>,
    NumberFromDate: '' as Resource<unknown>,
    DateFromNumber: '' as Resource<unknown>,
    NumberFromString: '' as Resource<unknown>,
    DateFromString: '' as Resource<unknown>,
    MarkupFromString: '' as Resource<unknown>,
    StringFromIdentifier: '' as Resource<unknown>,
    YearFromDate: '' as Resource<unknown>,
    MonthFromDate: '' as Resource<unknown>,
    DayFromDate: '' as Resource<unknown>,
    DateDifference: '' as Resource<unknown>,
    StringFromEnum: '' as Resource<unknown>,
    EnumFromString: '' as Resource<unknown>
  },
  trigger: {
    OnTransition: '' as Resource<unknown>,
    OnCardCreate: '' as Resource<unknown>,
    OnCardUpdate: '' as Resource<unknown>,
    OnCardRemove: '' as Resource<unknown>,
    OnProcessRemove: '' as Resource<unknown>,
    OnStateRemove: '' as Resource<unknown>,
    OnExecutionCreate: '' as Resource<unknown>,
    OnProcessToDoClose: '' as Resource<unknown>,
    OnProcessToDoRemove: '' as Resource<unknown>,
    OnExecutionContinue: '' as Resource<unknown>,
    OnCustomEvent: '' as Resource<unknown>,
    OnExecutionDone: '' as Resource<unknown>,
    OnExecutionRemove: '' as Resource<unknown>
  }
})
