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

import core from '@hcengineering/core'
import { type MigrationUpgradeClient } from '@hcengineering/model'
import tags from '@hcengineering/tags'
import documents from '@hcengineering/controlled-documents'
import { documentsOperation } from '../migration'

test('loads both tag categories in one query during upgrade', async () => {
  const findAll = jest.fn(async () => [])
  const findOne = jest.fn(async (cls) => (cls === documents.mixin.DocumentTemplate ? {} : undefined))
  const client = {
    tx: async () => ({ success: true }),
    findAll,
    findOne,
    getHierarchy: () => ({ isDerived: () => false, findDomain: () => 'space' }),
    getModel: () => ({}),
    spaceCache: new Map()
  } as unknown as MigrationUpgradeClient

  await documentsOperation.upgrade(new Map(), async () => client, 'upgrade')

  expect(findAll).toHaveBeenCalledWith(
    tags.class.TagCategory,
    {
      _id: { $in: [documents.category.Other, documents.category.OtherTemplate] }
    },
    undefined
  )
  expect(findOne.mock.calls.filter(([cls]) => cls === tags.class.TagCategory)).toHaveLength(0)
  expect(findOne.mock.calls.some(([cls]) => cls === core.class.Sequence)).toBe(true)
})
