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

import core, { type Ref, type Tx } from '@hcengineering/core'
import love, { MeetingStatus, type MeetingMinutes } from '@hcengineering/love'
import { finishedSessionRoom } from '../utils'

function tx (overrides: Record<string, any>): Tx {
  return {
    _id: 'tx-1',
    _class: core.class.TxUpdateDoc,
    space: 'space-1',
    objectId: 'meeting-1',
    objectClass: love.class.MeetingMinutes,
    objectSpace: 'space-1',
    operations: { status: MeetingStatus.Finished },
    modifiedBy: 'account-1',
    createdBy: 'account-1',
    modifiedOn: 0,
    createdOn: 0,
    ...overrides
  } as unknown as Tx
}

describe('finishedSessionRoom → the session a tx just finished', () => {
  it('yields the session id for a Finished update from the workspace itself', () => {
    expect(finishedSessionRoom(tx({ modifiedBy: core.account.System }))).toBe('meeting-1' as Ref<MeetingMinutes>)
  })

  // A participant updating their own session must not end anyone's call.
  it('yields nothing for a Finished update from an ordinary person', () => {
    expect(finishedSessionRoom(tx({ modifiedBy: 'social:someone' }))).toBeUndefined()
  })

  it('yields undefined for another status', () => {
    expect(
      finishedSessionRoom(tx({ modifiedBy: core.account.System, operations: { status: MeetingStatus.Active } }))
    ).toBeUndefined()
    expect(finishedSessionRoom(tx({ modifiedBy: core.account.System, operations: { meetingEnd: 1 } }))).toBeUndefined()
  })

  it('yields undefined for another objectClass', () => {
    expect(
      finishedSessionRoom(tx({ modifiedBy: core.account.System, objectClass: love.class.PermanentMeeting }))
    ).toBeUndefined()
  })

  it('yields undefined for a create or a remove', () => {
    expect(
      finishedSessionRoom(
        tx({
          modifiedBy: core.account.System,
          _class: core.class.TxCreateDoc,
          attributes: { status: MeetingStatus.Finished }
        })
      )
    ).toBeUndefined()
    expect(
      finishedSessionRoom(
        tx({
          modifiedBy: core.account.System,
          _class: core.class.TxRemoveDoc,
          operations: { status: MeetingStatus.Finished }
        })
      )
    ).toBeUndefined()
  })
})
