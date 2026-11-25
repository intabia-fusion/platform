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
import type { Doc, Status } from '@hcengineering/core'
import type { DocUpdateMessage } from '@hcengineering/activity'
import { reportFlow, reportTransformData } from '../components/reportFlow'
import type { ReportQuery } from '../components/reportSource'

test('transform data contains requested fields and explicit history only', () => {
  const issue = {
    _id: 'a',
    title: 'title',
    status: 'open',
    createdOn: 1,
    modifiedOn: 2,
    statusCategory: null,
    statusHistory: [],
    secret: 'hidden'
  } as unknown as Doc
  const queries = [
    { name: 'issues', class: 'tracker:class:Issue', filter: [], fields: ['title', 'missing'], history: true },
    { name: 'plain', class: 'tracker:class:Issue', filter: [] }
  ] as unknown as ReportQuery[]
  expect(reportTransformData(queries, { issues: [issue], plain: [issue] })).toEqual({
    issues: [
      { _id: 'a', title: 'title', status: 'open', createdOn: 1, modifiedOn: 2, statusCategory: null, statusHistory: [] }
    ],
    plain: [{ _id: 'a' }]
  })
  const projected = reportTransformData(queries, { issues: [issue], plain: [issue] })
  expect(projected.issues[0]).not.toBe(issue)
  expect(JSON.parse(JSON.stringify(projected))).toEqual(projected)
})

test('counts reopenings and confirmed won transitions in local months', () => {
  const date = (value: string): number => Date.parse(value)
  const issues = [
    { _id: 'a', createdOn: date('2026-01-01Z'), modifiedOn: date('2026-03-05Z'), status: 'won' },
    { _id: 'b', createdOn: date('2026-01-01Z'), modifiedOn: date('2026-02-10Z'), status: 'lost' }
  ] as unknown as Doc[]
  const statuses = [
    { _id: 'open', category: 'task:statusCategory:Active' },
    { _id: 'won', category: 'task:statusCategory:Won' },
    { _id: 'won2', category: 'task:statusCategory:Won' },
    { _id: 'lost', category: 'task:statusCategory:Lost' }
  ] as unknown as Status[]
  const event = (timestamp: string, status: string): DocUpdateMessage =>
    ({
      attachedTo: 'a',
      modifiedOn: date(timestamp),
      attributeUpdates: { attrClass: 'tracker:class:IssueStatus', set: [status] }
    }) as unknown as DocUpdateMessage
  const messages = [
    event('2026-01-31T18:00:00Z', 'won'),
    event('2026-02-03Z', 'won2'),
    event('2026-02-04Z', 'open'),
    event('2026-03-05Z', 'won')
  ]
  expect(reportFlow(issues, messages, statuses, 'Asia/Novosibirsk', date('2026-03-10Z'))).toEqual([
    { month: '2026-01', open: 2, closed: 0 },
    { month: '2026-02', open: 1, closed: 1 },
    { month: '2026-03', open: 0, closed: 1 }
  ])
})
