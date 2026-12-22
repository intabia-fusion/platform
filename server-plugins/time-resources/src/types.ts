import type { Class, Mixin, Ref, Tx } from '@hcengineering/core'
import type { Resource } from '@hcengineering/platform'
import type { TriggerControl } from '@hcengineering/server-core'
import type { Task } from '@hcengineering/task'
import serverTime from '@hcengineering/time/server'

export interface ToDoFactory extends Class<Task> {
  factory: Resource<(tx: Tx, control: TriggerControl) => Promise<Tx[]>>
}

const typedServerTime = serverTime as Omit<typeof serverTime, 'mixin'> & {
  mixin: { ToDoFactory: Ref<Mixin<ToDoFactory>> }
}

export default typedServerTime
