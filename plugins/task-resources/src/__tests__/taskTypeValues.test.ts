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

import { type Doc, type Ref } from '@hcengineering/core'
import { type LiveQuery } from '@hcengineering/presentation'
import { type ProjectType, type TaskType } from '@hcengineering/task'
import { CategoryQuery } from '@hcengineering/view-resources'
import { getAllTaskTypes, typesOfJoinedProjectsStore, selectedTypeStore } from '../taskTypeValues'

jest.mock('svelte/store', () => jest.requireActual('../../../../packages/presentation/src/__mocks__/svelte-store'))
jest.mock('@hcengineering/presentation', () => ({
  createQuery: () => ({ query: jest.fn() }),
  getClient: jest.fn()
}))
jest.mock('@hcengineering/view-resources', () => ({
  CategoryQuery: { getLiveQuery: jest.fn(), results: new Map() }
}))

const getLiveQuery = (CategoryQuery as unknown as { getLiveQuery: jest.Mock }).getLiveQuery

test('loads task types on the first live response and refreshes after changes', async () => {
  typesOfJoinedProjectsStore.set(['joined' as Ref<ProjectType>])
  selectedTypeStore.set('selected' as Ref<ProjectType>)
  let deliver: (values: Array<Pick<TaskType, '_id'>>) => void = () => {}
  const liveQuery = {
    query: jest.fn((_class, _query, cb) => {
      deliver = cb
      return true
    })
  }
  getLiveQuery.mockReturnValue(liveQuery as unknown as LiveQuery)
  const update = jest.fn()
  const pending = getAllTaskTypes(undefined, update, 'query' as Ref<Doc>)
  await Promise.resolve()
  expect(liveQuery.query.mock.calls[0][1]).toEqual({})
  deliver([{ _id: 'public' as Ref<TaskType> }, { _id: 'joined' as Ref<TaskType> }])
  expect(await pending).toEqual(['public', 'joined'])
  expect(update).not.toHaveBeenCalled()
  deliver([{ _id: 'renamed' as Ref<TaskType> }])
  expect(update).toHaveBeenCalledTimes(1)
})

test('limits grouping to the selected project type', async () => {
  selectedTypeStore.set('selected' as Ref<ProjectType>)
  const liveQuery = {
    query: jest.fn((_class, _query, deliver) => {
      deliver([])
      return true
    })
  }
  getLiveQuery.mockReturnValue(liveQuery as unknown as LiveQuery)
  await getAllTaskTypes({}, jest.fn(), 'group' as Ref<Doc>)
  expect(liveQuery.query.mock.calls[0][1]).toEqual({ parent: 'selected' })
})
