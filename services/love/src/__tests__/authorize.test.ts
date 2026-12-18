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

import { systemAccountUuid, type AccountUuid, type WorkspaceUuid } from '@hcengineering/core'
import { authorizeTarget } from '../utils'
import { WorkspaceClient } from '../workspaceClient'
import { decodeToken } from '@hcengineering/server-token'
import { createMockContext } from './test-helpers'

jest.mock('../workspaceClient')
jest.mock('@hcengineering/server-token')

const workspace = 'workspace-1' as WorkspaceUuid
const participant = 'account:participant' as AccountUuid

function req (): any {
  return { headers: { authorization: 'Bearer member-token' } }
}

function res (): any {
  return { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() }
}

function createMockWsClient (): any {
  return {
    findMeetingTarget: jest.fn().mockResolvedValue({ kind: 'meeting', pointer: 'PM1', title: 'Daily', link: {} }),
    isMeetingParticipant: jest.fn().mockResolvedValue(true),
    mayManageMeeting: jest.fn().mockResolvedValue(false),
    setGuestPassword: jest.fn()
  }
}

// The endpoints gate with this and return before any write: the target it answers is the whole
// permission decision of /meetingLink, /meetingPassword and /resolveSession.
describe('authorizeTarget', () => {
  let wsClient: any

  beforeEach(() => {
    jest.clearAllMocks()
    wsClient = createMockWsClient()
    ;(WorkspaceClient.create as jest.Mock).mockResolvedValue(wsClient)
    ;(decodeToken as jest.Mock).mockReturnValue({ workspace, account: participant })
  })

  it('refuses the password endpoint to a participant who is not an owner', async () => {
    const response = res()

    const authorized = await authorizeTarget(createMockContext(), req(), response, 'PM1', 'meeting', 'manager')

    expect(response.status).toHaveBeenCalledWith(403)
    expect(response.send).toHaveBeenCalledWith({ error: 'Not a manager of this meeting' })
    expect(authorized).toBeUndefined()
    expect(wsClient.setGuestPassword).not.toHaveBeenCalled()
  })

  it('lets an owner through to the password endpoint', async () => {
    wsClient.mayManageMeeting.mockResolvedValue(true)
    const response = res()

    const authorized = await authorizeTarget(createMockContext(), req(), response, 'PM1', 'meeting', 'manager')

    expect(response.status).not.toHaveBeenCalled()
    expect(authorized?.target).toMatchObject({ pointer: 'PM1' })
    expect(wsClient.mayManageMeeting).toHaveBeenCalledWith(expect.objectContaining({ pointer: 'PM1' }), participant)
  })

  it('still hands the link to a plain participant', async () => {
    const response = res()

    const authorized = await authorizeTarget(createMockContext(), req(), response, 'PM1', 'meeting')

    expect(response.status).not.toHaveBeenCalled()
    expect(authorized).toBeDefined()
    expect(wsClient.isMeetingParticipant).toHaveBeenCalled()
    expect(wsClient.mayManageMeeting).not.toHaveBeenCalled()
  })

  it('refuses guest tokens before resolving a target', async () => {
    ;(decodeToken as jest.Mock).mockReturnValue({ workspace, account: participant, extra: { guest: 'true' } })
    const response = res()

    const authorized = await authorizeTarget(createMockContext(), req(), response, 'PM1', 'meeting')

    expect(authorized).toBeUndefined()
    expect(response.status).toHaveBeenCalledWith(401)
    expect(wsClient.findMeetingTarget).not.toHaveBeenCalled()
  })

  it('lets the system account manage any meeting', async () => {
    ;(decodeToken as jest.Mock).mockReturnValue({ workspace, account: systemAccountUuid })
    const response = res()

    const authorized = await authorizeTarget(createMockContext(), req(), response, 'PM1', 'meeting', 'manager')

    expect(authorized).toBeDefined()
    expect(wsClient.mayManageMeeting).not.toHaveBeenCalled()
  })
})
