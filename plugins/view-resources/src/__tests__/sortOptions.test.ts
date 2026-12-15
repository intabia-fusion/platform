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

import core, { resultSort, SortingOrder, TxFactory, TxProcessor, type Doc, type FindOptions } from '@hcengineering/core'
import { getSortProjection, noLookupSortOptions } from '../sortOptions'

const opts = (value: Record<string, unknown>): FindOptions<Doc> => value as unknown as FindOptions<Doc>

describe('noLookupSortOptions', () => {
  // The list reads the rows with a query that joins nothing; the order the user picked must survive it.
  it('keeps a sort over a field of the document', () => {
    expect(noLookupSortOptions(opts({ sort: { reportedTime: SortingOrder.Descending } })).sort).toEqual({
      reportedTime: SortingOrder.Descending
    })
  })

  it('drops the join and the sort over a joined field', () => {
    const result = noLookupSortOptions(
      opts({
        lookup: { status: 'tracker:class:IssueStatus' },
        sort: { '$lookup.status.rank': SortingOrder.Ascending }
      })
    )
    expect(result.sort).toBeUndefined()
    expect(result.lookup).toBeUndefined()
  })

  it('keeps the document part of a mixed sort', () => {
    expect(
      noLookupSortOptions(
        opts({
          lookup: { status: 'tracker:class:IssueStatus' },
          sort: { '$lookup.status.rank': SortingOrder.Ascending, reportedTime: SortingOrder.Descending }
        })
      ).sort
    ).toEqual({ reportedTime: SortingOrder.Descending })
  })

  it('leaves other options untouched and adds no empty sort', () => {
    const result = noLookupSortOptions(opts({ limit: 10 }))
    expect(result).toEqual({ limit: 10 })
    expect('sort' in result).toBe(false)
  })
})

describe('getSortProjection', () => {
  it('includes document sort fields and excludes service keys', () => {
    const sort = {
      kind: SortingOrder.Ascending,
      rank: SortingOrder.Ascending,
      '$lookup.status.rank': SortingOrder.Ascending,
      '$associations.test': SortingOrder.Descending
    } as unknown as FindOptions<Doc>['sort']
    expect(getSortProjection(sort)).toEqual({ kind: 1, rank: 1 })
    expect(getSortProjection(undefined)).toEqual({})
  })

  it('retains the unchanged sort keys when a transaction changes one document', () => {
    const sort = { kind: SortingOrder.Ascending }
    const projection = { _id: 1, ...getSortProjection(sort) }
    const source = [
      { _id: 'A0', kind: 'A' },
      { _id: 'A1', kind: 'A' },
      { _id: 'B0', kind: 'B' }
    ]
    const docs = source.map((doc) =>
      Object.fromEntries(Object.entries(doc).filter(([key]) => key in projection))
    ) as unknown as Doc[]
    const tx = new TxFactory(core.account.System).createTxUpdateDoc(core.class.Space, core.space.Model, docs[0]._id, {
      kind: 'B'
    } as any)
    TxProcessor.updateDoc2Doc(docs[0], tx)
    resultSort(docs, sort, core.class.Space, { findAttribute: () => undefined } as any, {} as any)
    expect(docs.map((doc) => doc._id)).toEqual(['A1', 'A0', 'B0'])
  })
})
