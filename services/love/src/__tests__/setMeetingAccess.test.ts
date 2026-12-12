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

import { type Ref, TxProcessor } from '@hcengineering/core'
import love, { type MeetingAccess } from '@hcengineering/love'
import calendar, { type Event } from '@hcengineering/calendar'
import { createMockContext, flushPromises } from './test-helpers'
import { type MeetingTarget, WorkspaceClient } from '../workspaceClient'

function makeWorkspaceClient (client: any, workspace = 'workspace-1'): WorkspaceClient {
  const wc = Object.create(WorkspaceClient.prototype)
  wc.ctx = createMockContext()
  wc.client = client
  wc.workspace = workspace
  return wc as WorkspaceClient
}

function permanentMeeting (id: string, meetingAccess: MeetingAccess): any {
  return { _id: id, name: id, linkVersion: 1, meetingAccess }
}

// The store is the document itself: a write mutates it, as the transactor would.
function permanentClient (meetings: any[]): any {
  return {
    findOne: jest.fn(async (cls: any, query: any) =>
      cls === love.class.PermanentMeeting ? meetings.find((it) => it._id === query._id) : undefined
    ),
    findAll: jest.fn(async () => []),
    update: jest.fn(async (doc: any, update: any) => {
      TxProcessor.applyUpdate(doc, update)
    }),
    updateMixin: jest.fn()
  }
}

function meetingTarget (meeting: any): MeetingTarget {
  return {
    kind: 'meeting',
    meeting,
    pointer: meeting._id,
    title: meeting.name,
    link: { linkVersion: 1, meetingAccess: meeting.meetingAccess }
  } as unknown as MeetingTarget
}

function eventMaster (meetingAccess: MeetingAccess): any {
  return {
    _id: 'event-master' as Ref<Event>,
    _class: calendar.class.Event,
    space: 'space-1',
    eventId: 'E1',
    title: 'Weekly',
    date: Date.now(),
    rules: [],
    participants: [],
    [love.mixin.MeetingEventLink]: { linkVersion: 1, meetingAccess }
  }
}

function eventClient (master: any): any {
  return {
    findOne: jest.fn(async (cls: any) => (cls === calendar.class.Event ? master : undefined)),
    findAll: jest.fn(async () => []),
    update: jest.fn(),
    updateMixin: jest.fn(async (_id: any, _class: any, _space: any, _mixin: any, update: any) => {
      TxProcessor.applyUpdate(master[love.mixin.MeetingEventLink], update)
    })
  }
}

function eventTarget (master: any): MeetingTarget {
  return {
    kind: 'event',
    master,
    pointer: master.eventId,
    title: master.title,
    link: master[love.mixin.MeetingEventLink]
  } as unknown as MeetingTarget
}

// A password is already stored; a policy write that carries a stale snapshot would drop it.
const stored: MeetingAccess = {
  start: 'members',
  afterTtl: 3600,
  past: 'last',
  guestAccess: 'open',
  guestPassword: { hash: 'hash-1', salt: 'salt-1' }
}

describe('WorkspaceClient.setMeetingAccess → only the requested policy fields', () => {
  it('revokes a legacy link and increments existing versions', async () => {
    const meeting = permanentMeeting('PM1', { ...stored })
    const client = permanentClient([meeting])
    const wc = makeWorkspaceClient(client)
    const target = meetingTarget(meeting)
    target.link = { meetingAccess: meeting.meetingAccess }
    delete meeting.linkVersion
    await wc.revokeMeetingLink(target)
    expect(meeting.linkVersion).toBe(2)
    target.link.linkVersion = 2
    await wc.revokeMeetingLink(target)
    expect(meeting.linkVersion).toBe(3)
  })

  it('revokes a series link through an atomic mixin increment', async () => {
    const master = eventMaster({ ...stored })
    const client = eventClient(master)
    await makeWorkspaceClient(client).revokeMeetingLink(eventTarget(master))
    expect(master[love.mixin.MeetingEventLink].linkVersion).toBe(2)
  })

  it('keeps the stored password hash and changes only start', async () => {
    const meeting = permanentMeeting('PM1', { ...stored })
    const client = permanentClient([meeting])

    await makeWorkspaceClient(client).setMeetingAccess(meetingTarget(meeting), { start: 'link' })

    expect(client.update).toHaveBeenCalledTimes(1)
    expect(meeting.meetingAccess).toEqual({ ...stored, start: 'link' })
  })

  it('writes afterTtl: null', async () => {
    const meeting = permanentMeeting('PM1', { ...stored })
    const client = permanentClient([meeting])

    await makeWorkspaceClient(client).setMeetingAccess(meetingTarget(meeting), { afterTtl: null })

    expect(meeting.meetingAccess.afterTtl).toBeNull()
    expect(meeting.meetingAccess.guestPassword).toEqual(stored.guestPassword)
  })

  it('writes nothing for a patch with no keys', async () => {
    const meeting = permanentMeeting('PM1', { ...stored })
    const client = permanentClient([meeting])

    await makeWorkspaceClient(client).setMeetingAccess(meetingTarget(meeting), {})

    expect(client.findOne).not.toHaveBeenCalled()
    expect(client.update).not.toHaveBeenCalled()
  })

  it('writes nothing when the requested policy is already stored', async () => {
    const meeting = permanentMeeting('PM1', { ...stored })
    const client = permanentClient([meeting])
    await makeWorkspaceClient(client).setMeetingAccess(meetingTarget(meeting), { start: 'members', afterTtl: 3600 })
    expect(client.update).not.toHaveBeenCalled()

    const master = eventMaster({ ...stored })
    const eventWriter = eventClient(master)
    await makeWorkspaceClient(eventWriter).setMeetingAccess(eventTarget(master), { past: 'last' })
    expect(eventWriter.updateMixin).not.toHaveBeenCalled()
  })

  it('writes into the series mixin for kind "event"', async () => {
    const master = eventMaster({ ...stored })
    const client = eventClient(master)

    await makeWorkspaceClient(client).setMeetingAccess(eventTarget(master), { past: 'none' })

    expect(client.update).not.toHaveBeenCalled()
    expect(client.updateMixin).toHaveBeenCalledTimes(1)
    expect(master[love.mixin.MeetingEventLink].meetingAccess).toEqual({ ...stored, past: 'none' })
  })
})

describe('policy writes of one target are serialised', () => {
  it('keeps the password and the policy of two concurrent writes on one meeting', async () => {
    const meeting = permanentMeeting('PM1', { start: 'members', past: 'last', afterTtl: 3600 })
    const client = permanentClient([meeting])
    const wc = makeWorkspaceClient(client)
    // Both callers hold the target read before either write landed.
    const target = meetingTarget(meeting)

    await Promise.all([
      wc.setGuestPassword(target, stored.guestPassword),
      wc.setMeetingAccess(target, { start: 'link' })
    ])

    expect(meeting.meetingAccess).toMatchObject({
      start: 'link',
      guestAccess: 'open',
      guestPassword: stored.guestPassword,
      afterTtl: 3600
    })
  })

  it('keeps both fields of two concurrent patches on one series', async () => {
    const master = eventMaster({ start: 'members', past: 'none', afterTtl: 3600 })
    const client = eventClient(master)
    const wc = makeWorkspaceClient(client)
    const target = eventTarget(master)

    await Promise.all([wc.setMeetingAccess(target, { start: 'link' }), wc.setMeetingAccess(target, { afterTtl: 60 })])

    expect(master[love.mixin.MeetingEventLink].meetingAccess).toMatchObject({
      start: 'link',
      afterTtl: 60,
      past: 'none'
    })
  })

  it('does not make one meeting wait for another', async () => {
    const [a, b] = [permanentMeeting('PA', { ...stored }), permanentMeeting('PB', { ...stored })]
    let releaseA: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      releaseA = resolve
    })
    const update = jest.fn(async (doc: any, patch: any) => {
      if (doc._id === 'PA') await held
      TxProcessor.applyUpdate(doc, patch)
    })
    const client = { ...permanentClient([a, b]), update }
    const wc = makeWorkspaceClient(client)

    const first = wc.setMeetingAccess(meetingTarget(a), { start: 'link' })
    await flushPromises()
    const second = wc.setMeetingAccess(meetingTarget(b), { past: 'none' })
    await flushPromises()
    await flushPromises()

    expect(b.meetingAccess.past).toBe('none')

    releaseA()
    await Promise.all([first, second])
  })
})
