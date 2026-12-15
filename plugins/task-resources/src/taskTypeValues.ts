//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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
import {
  toIdMap,
  type Attribute,
  type Doc,
  type DocumentQuery,
  type IdMap,
  type Ref,
  type Space
} from '@hcengineering/core'
import { createQuery, getClient } from '@hcengineering/presentation'
import task, { type Project, type ProjectType, type TaskType } from '@hcengineering/task'
import { CategoryQuery } from '@hcengineering/view-resources'
import { get, writable } from 'svelte/store'

export const typesOfJoinedProjectsStore = writable<Array<Ref<ProjectType>>>()
export const selectedTypeStore = writable<Ref<ProjectType> | undefined>(undefined)
export const activeProjects = writable<IdMap<Project>>(new Map())
const activeProjectsQuery = createQuery(true)

activeProjectsQuery.query(task.class.Project, { archived: false }, (projects) => {
  activeProjects.set(toIdMap(projects))
})

export async function getProjectType (space: Ref<Space> | undefined): Promise<Ref<ProjectType> | undefined> {
  if (space === undefined) return undefined
  const projectId = space as Ref<Project>
  // activeProjects has no archived projects, the server has every project the user can open
  const project =
    get(activeProjects).get(projectId) ?? (await getClient().findOne(task.class.Project, { _id: projectId }))
  return project?.type
}

// Values of the `kind` attribute: the task types of the project in view, so a sort by type reads them by
// name instead of by the refs the issues carry.
export async function getAllTaskTypes (
  query: DocumentQuery<Doc> | undefined,
  onUpdate: () => void,
  queryId: Ref<Doc>,
  attr?: Attribute<TaskType>,
  space?: Ref<Space>
): Promise<any[]> {
  const joinedProjectsTypes = get(typesOfJoinedProjectsStore) ?? []
  const typeId =
    query === undefined
      ? await getProjectType(space)
      : (get(selectedTypeStore) ??
        (await getProjectType(space)) ??
        (joinedProjectsTypes.length === 1 ? joinedProjectsTypes[0] : undefined))
  const typesQuery =
    typeId !== undefined ? { parent: typeId } : query !== undefined ? { parent: { $in: joinedProjectsTypes } } : {}
  return await new Promise<Array<Ref<TaskType>>>((resolve) => {
    let initial = true
    const refresh = CategoryQuery.getLiveQuery(queryId).query(task.class.TaskType, typesQuery, (taskTypes) => {
      const values = taskTypes.map((it) => it._id)
      CategoryQuery.results.set(queryId, values)
      if (initial) {
        initial = false
        resolve(values)
      } else {
        onUpdate()
      }
    })
    if (!refresh) resolve(CategoryQuery.results.get(queryId) ?? [])
  })
}
