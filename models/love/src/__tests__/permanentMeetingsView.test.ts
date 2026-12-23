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
import core, { type Doc, type Ref, type TxCreateDoc } from '@hcengineering/core'
import view, { type AttrPresenter, type Viewlet } from '@hcengineering/view'
import activity, { type ActivityMessageControl } from '@hcengineering/activity'
import modelView from '@hcengineering/model-view'
import { createModel as createCalendarModel } from '@hcengineering/model-calendar'
import { RoomType } from '@hcengineering/love'
import { createModel as createCoreModel } from '@hcengineering/model-core'

import { createModel } from '..'
import love from '../plugin'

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

  it('uses binary editors for required meeting booleans', () => {
    for (const [objectClass, name, editor] of [
      [love.class.PermanentMeeting, 'private', modelView.component.BinaryBooleanEditor],
      [love.class.PermanentMeeting, 'archived', modelView.component.BinaryBooleanEditor],
      [love.class.MeetingMinutes, 'private', love.component.MeetingPrivateEditor],
      [love.class.MeetingMinutes, 'archived', modelView.component.BinaryBooleanEditor]
    ] as const) {
      expect(builder.hierarchy.findAttribute(objectClass, name)?.editor).toBe(editor)
    }
  })

  it('does not offer unsupported table grouping', () => {
    expect(groupingKeys(love.viewlet.TablePermanentMeetings)).toEqual([])
    expect(viewlet(love.viewlet.TablePermanentMeetings).attributes.viewOptions?.groupDepth).toBe(0)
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

  it('enables meeting calendar cells', () => {
    expect(viewlet(love.viewlet.CalendarScheduledMeetings).attributes.props).toEqual({ meetingCalendar: true })
  })

  it('offers colors only in the minutes list', () => {
    for (const id of [love.viewlet.TableMeetingMinutes, love.viewlet.TableMeetingMinutesEmbedded]) {
      expect(viewlet(id).attributes.viewOptions?.other?.map((option) => option.key)).not.toContain('shouldShowColors')
    }
    expect(
      viewlet(love.viewlet.ListMeetingMinutes).attributes.viewOptions?.other?.map((option) => option.key)
    ).toContain('shouldShowColors')
  })

  it('offers archive filtering and excludes technical rooms from room choices', () => {
    const tx = builder
      .getTxes()
      .find(
        (item) =>
          item._class === core.class.TxMixin &&
          'objectId' in item &&
          item.objectId === love.class.MeetingMinutes &&
          'mixin' in item &&
          item.mixin === view.mixin.ClassFilters
      )
    expect(tx).toBeDefined()
    const filters = (tx as unknown as { attributes: { filters: unknown[] } }).attributes.filters
    expect(filters).toContain('archived')
    expect(filters).toContainEqual(
      expect.objectContaining({
        key: 'roomId',
        targetQuery: { type: { $nin: [RoomType.Reception, RoomType.Scheduled] } }
      })
    )
  })

  it('hides room from meeting filters', () => {
    const tx = builder
      .getTxes()
      .find(
        (item) =>
          item._class === core.class.TxMixin &&
          'objectId' in item &&
          item.objectId === love.class.PermanentMeeting &&
          'mixin' in item &&
          item.mixin === view.mixin.ClassFilters
      )
    expect((tx as unknown as { attributes: { ignoreKeys: string[] } }).attributes.ignoreKeys).toContain('room')
  })
})

describe('permanent meeting activity presenters', () => {
  it('omits the internal event reference from activity', () => {
    const control = builder
      .getTxes()
      .find(
        (tx) =>
          tx._class === core.class.TxCreateDoc &&
          (tx as TxCreateDoc<ActivityMessageControl>).objectClass === activity.class.ActivityMessageControl &&
          (tx as TxCreateDoc<ActivityMessageControl>).attributes.objectClass === love.class.PermanentMeeting
      ) as TxCreateDoc<ActivityMessageControl> | undefined
    expect(control?.attributes.skipFields).toContain('event')
  })
  it('resolves the schedule and duration attributes', () => {
    const presenters = builder
      .getTxes()
      .filter(
        (tx) =>
          tx._class === core.class.TxCreateDoc && (tx as TxCreateDoc<Doc>).objectClass === view.class.AttrPresenter
      ) as Array<TxCreateDoc<AttrPresenter>>
    for (const [key, component] of [
      ['event', love.component.PermanentMeetingSchedulePresenter],
      ['repeatEvery', love.component.RepeatEveryPresenter],
      ['duration', love.component.ReminderBeforePresenter]
    ] as const) {
      const attribute = builder.hierarchy.getAttribute(love.class.PermanentMeeting, key)
      expect(
        presenters.some((tx) => tx.attributes.attribute === attribute._id && tx.attributes.component === component)
      ).toBe(true)
    }
  })
})
