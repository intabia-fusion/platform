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
import { Builder } from '@hcengineering/model'
import core, { type Ref, type TxCreateDoc } from '@hcengineering/core'
import view, { type Viewlet } from '@hcengineering/view'
import modelView from '@hcengineering/model-view'
import { createModel as createCalendarModel } from '@hcengineering/model-calendar'
import { createModel as createCoreModel } from '@hcengineering/model-core'

import { createModel } from '..'
import love from '../plugin'

// The view settings offer a key only when the viewlet names it in `viewOptions`: an empty
// `groupBy` or a single `orderBy` entry left the dropdowns with nothing to pick (QA-2).
const builder = new Builder()
createCoreModel(builder)
createCalendarModel(builder)
createModel(builder)

describe('permanent meetings view settings', () => {
  const viewlet = (id: Ref<Viewlet>): TxCreateDoc<Viewlet> => {
    const found = builder
      .getTxes()
      .find(
        (it): it is TxCreateDoc<Viewlet> =>
          it._class === core.class.TxCreateDoc &&
          (it as TxCreateDoc<Viewlet>).objectClass === view.class.Viewlet &&
          (it as TxCreateDoc<Viewlet>).objectId === id
      )
    if (found === undefined) throw new Error(`viewlet ${id} is not created`)
    return found
  }

  const groupingKeys = (id: Ref<Viewlet>): string[] =>
    (viewlet(id).attributes.viewOptions?.groupBy ?? []).map((it) => (typeof it === 'string' ? it : it.key))

  const orderingKeys = (id: Ref<Viewlet>): string[] =>
    (viewlet(id).attributes.viewOptions?.orderBy ?? []).map((it) => it[0])

  it('groups the table by members and visibility', () => {
    expect(groupingKeys(love.viewlet.TablePermanentMeetings)).not.toContain('group')
    expect(groupingKeys(love.viewlet.TablePermanentMeetings)).toEqual(expect.arrayContaining(['members', 'private']))
  })

  it('sorts the table by name, creation and change date', () => {
    expect(orderingKeys(love.viewlet.TablePermanentMeetings)).toEqual(
      expect.arrayContaining(['name', 'createdOn', 'modifiedOn'])
    )
  })

  it('offers the same archive setting for table and calendar', () => {
    for (const id of [love.viewlet.TablePermanentMeetings, love.viewlet.CalendarScheduledMeetings]) {
      expect(viewlet(id).attributes.viewOptions?.other).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: 'hideArchived', defaultValue: true, action: modelView.function.HideArchived })
        ])
      )
    }
    expect(viewlet(love.viewlet.CalendarScheduledMeetings).attributes.viewOptions?.storageKey).toBe(
      love.viewlet.TablePermanentMeetings
    )
  })
})
