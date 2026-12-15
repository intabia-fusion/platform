//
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

import type { Ref, Status } from '@hcengineering/core'
import { hasTaskTypeStatusOrderMismatch, type ProjectType, type TaskType } from '@hcengineering/task'
import { derived, get, readonly, writable, type Readable } from 'svelte/store'
import type { StatusRenameResult } from './statusRename'

type StatusOrderSnapshot = ReadonlyMap<Ref<TaskType>, boolean>
const pending = writable(new Map<Ref<ProjectType>, StatusOrderSnapshot>())
export const pendingStatusRenameOrders = readonly(pending)

export async function keepStatusOrderDuringRename (
  project: ProjectType,
  source: Ref<Status>,
  targets: TaskType[],
  stores: {
    projects: Readable<ReadonlyMap<Ref<ProjectType>, ProjectType>>
    taskTypes: Readable<Map<Ref<TaskType>, TaskType>>
    statuses: Readable<{ byId: Map<Ref<Status>, Status> }>
  },
  rename: () => Promise<StatusRenameResult>
): Promise<StatusRenameResult> {
  const snapshot = new Map(
    targets.map((target) => [
      target._id,
      hasTaskTypeStatusOrderMismatch(project, target, get(stores.taskTypes), get(stores.statuses).byId)
    ])
  )
  pending.update((current) => new Map(current).set(project._id, snapshot))
  try {
    const result = await rename()
    const target = result.ok ? result.id : result.rolledBack
    if (target !== undefined) {
      const expectedOrder = result.ok && project.statusOrder?.includes(source) === true
      const applied = derived(
        [stores.projects, stores.taskTypes, stores.statuses],
        ([projects, taskTypes, statuses]) => {
          const current = projects.get(project._id)
          if (current === undefined || (result.ok && !statuses.byId.has(target))) return false
          if (expectedOrder && current.statusOrder !== undefined && !current.statusOrder.includes(target)) {
            return false
          }

          return targets.every(({ _id }) => {
            const list = taskTypes.get(_id)?.statuses
            if (list === undefined) return false
            const entries = current.statuses.filter((entry) => entry.taskType === _id)
            const hasTarget = list.includes(target)
            const hasTargetEntry = entries.some((entry) => entry._id === target)
            if (!result.ok) return !hasTarget && !hasTargetEntry
            return (
              hasTarget && hasTargetEntry && !list.includes(source) && !entries.some((entry) => entry._id === source)
            )
          })
        }
      )
      // The write has finished. Release the snapshot even if a live query disconnected.
      let unsubscribe: (() => void) | undefined
      let timeout: ReturnType<typeof setTimeout> | undefined
      try {
        await new Promise<void>((resolve) => {
          timeout = setTimeout(resolve, 5000)
          unsubscribe = applied.subscribe((value) => {
            if (value) resolve()
          })
        })
      } finally {
        clearTimeout(timeout)
        unsubscribe?.()
      }
    }
    return result
  } finally {
    pending.update((current) => {
      const next = new Map(current)
      if (next.get(project._id) === snapshot) next.delete(project._id)
      return next
    })
  }
}
