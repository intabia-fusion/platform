import { Card } from '@hcengineering/card'
import { CollaboratorClient } from '@hcengineering/collaborator-client'
import type { Resource } from '@hcengineering/platform'
import serverProcess from '@hcengineering/process/server'
import type { Mixin } from '@hcengineering/core'
import { Doc, MeasureContext, PersonId, Ref, Timestamp, Tx, TxOperations, WorkspaceUuid } from '@hcengineering/core'
import {
  Execution,
  ExecutionError,
  Method,
  MethodParams,
  ProcessFunction,
  Trigger,
  UserResult
} from '@hcengineering/process'

export type ExecuteFunc = (
  params: MethodParams<Doc>,
  execution: Execution,
  control: ProcessControl,
  results: UserResult[] | undefined
) => Promise<ExecuteResult>

export type ExecuteResult = SuccessExecutionResult | ExecutionError

export interface SuccessExecutionResult {
  txes: Tx[]
  rollback: Tx[] | undefined
  context: SuccessExecutionContext[] | null
}

export interface SuccessExecutionContext {
  _id: string
  value: any
}

export type TransformFunc = (
  value: any,
  props: Record<string, any>,
  control: ProcessControl,
  execution: Execution
) => Promise<any>

export interface ProcessMessage {
  _id?: string
  account: PersonId
  createdOn: Timestamp
  event: Ref<Trigger>[]
  context: Record<string, any>
  execution?: Ref<Execution>
  card?: Ref<Card>
}

export interface ProcessControl {
  ctx: MeasureContext
  client: TxOperations
  collaboratorFactory: () => Promise<CollaboratorClient>
  cache: Map<string, any>
  messageContext: Record<string, any>
  workspace: WorkspaceUuid
  modifiedBy: PersonId
  modifiedOn: Timestamp
}

export type RollbackFunc = (context: Record<string, any>, control: ProcessControl) => Tx

export interface TimeMachineMessage {
  type: 'schedule' | 'cancel'
  id: string
  targetDate?: Timestamp
  topic?: string
  data?: any
}

export type CheckFunc = (
  control: ProcessControl,
  execution: Execution,
  params: Record<string, any>,
  context: Record<string, any>
) => Promise<boolean>

export interface TriggerImpl extends Trigger {
  serverCheckFunc?: Resource<CheckFunc>
  rollbackFunc?: Resource<RollbackFunc>
  preventRollback?: boolean
}

export interface MethodImpl<T extends Doc> extends Method<T> {
  func: Resource<ExecuteFunc>
}

export interface FuncImpl extends ProcessFunction {
  func: Resource<TransformFunc>
}

const typedServerProcess = serverProcess as Omit<typeof serverProcess, 'mixin'> & {
  mixin: {
    MethodImpl: Ref<Mixin<MethodImpl<Doc>>>
    FuncImpl: Ref<Mixin<FuncImpl>>
    TriggerImpl: Ref<Mixin<TriggerImpl>>
  }
}

export default typedServerProcess
