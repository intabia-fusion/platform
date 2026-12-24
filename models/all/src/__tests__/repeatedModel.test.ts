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

import core, { type Doc, type TxCreateDoc } from '@hcengineering/core'
import card from '@hcengineering/card'
import contact from '@hcengineering/contact'
import task from '@hcengineering/task'
import tracker from '@hcengineering/tracker'
import lead from '@hcengineering/lead'
import recruit from '@hcengineering/recruit'
import hr from '@hcengineering/hr'
import love from '@hcengineering/love'
import time from '@hcengineering/time'
import process from '@hcengineering/process'
import buildModel from '..'

it('keeps classifier and attribute IDs stable across repeated model builds', () => {
  const classes = [
    [card.class.Card, 'title'],
    [contact.class.Contact, 'name'],
    [contact.class.Person, 'birthday'],
    [task.class.Task, 'dueDate'],
    [tracker.class.Issue, 'title'],
    [lead.class.Lead, 'title'],
    [recruit.class.Applicant, 'assignee'],
    [hr.class.Department, 'name'],
    [love.class.Room, 'name'],
    [time.class.ToDo, 'title'],
    [process.class.Process, 'name']
  ] as const

  const ids = (): string[] => {
    const txes = buildModel()
      .getTxes()
      .filter((tx): tx is TxCreateDoc<Doc> => tx._class === core.class.TxCreateDoc)
    const selected = txes
      .filter((tx) =>
        classes.some(([classId]) => {
          if (tx.objectId === classId) return true
          return (
            tx.objectClass === core.class.Attribute &&
            'attributeOf' in tx.attributes &&
            tx.attributes.attributeOf === classId
          )
        })
      )
      .map((tx) => tx.objectId)
    for (const [classId, attribute] of classes) {
      expect(selected.filter((id) => id === classId)).toHaveLength(1)
      expect(selected.filter((id) => id === `${classId}_${attribute}`)).toHaveLength(1)
    }
    expect(new Set(selected).size).toBe(selected.length)
    return selected.sort()
  }

  expect(ids()).toEqual(ids())
})
