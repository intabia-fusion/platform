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

import core, {
  AccountRole,
  type AccountUuid,
  type Class,
  type Doc,
  type DocumentUpdate,
  Hierarchy,
  type MeasureContext,
  MeasureMetricsContext,
  ModelDb,
  type Ref,
  type SessionData,
  type Space,
  systemAccount,
  systemAccountUuid,
  toFindResult,
  TxFactory,
  type WorkspaceIds
} from '@hcengineering/core'
import love, { type MeetingEventLink, type PermanentMeeting, RoomType } from '@hcengineering/love'
import { type Middleware, type PipelineContext, SessionDataImpl } from '@hcengineering/server-core'
import { LoveMiddleware } from '../middleware'

const member = 'member' as AccountUuid
const owner = 'owner' as AccountUuid
const id = 'meeting' as Ref<Space>
const workspace: WorkspaceIds = {
  uuid: 'workspace' as WorkspaceIds['uuid'],
  url: 'test',
  dataId: 'data' as WorkspaceIds['dataId']
}

function space (clazz: Ref<Class<Space>>): Space {
  return {
    _id: id,
    _class: clazz,
    space: core.space.Space,
    name: 'Meeting',
    description: '',
    private: true,
    members: [member, owner],
    owners: [owner],
    archived: false,
    modifiedOn: 0,
    modifiedBy: core.account.System
  }
}

describe('LoveMiddleware', () => {
  const factory = new TxFactory(core.account.System)
  let ctx: MeasureContext<SessionData>
  let middleware: Middleware
  let stored: Space[]
  let nextTx: jest.Mock
  let findAll: jest.Mock
  let hierarchy: Hierarchy

  beforeEach(async () => {
    hierarchy = new Hierarchy()
    jest
      .spyOn(hierarchy, 'isDerived')
      .mockImplementation(
        (actual, base) =>
          actual === base ||
          (base === core.class.Space &&
            (actual === love.class.PermanentMeeting || actual === love.class.MeetingMinutes))
      )
    jest.spyOn(hierarchy, 'findDomain').mockReturnValue('space' as ReturnType<Hierarchy['findDomain']>)
    const modelDb = new ModelDb(hierarchy)
    const pipeline: PipelineContext = Object.assign(Object.create(null), { workspace, hierarchy, modelDb })
    nextTx = jest.fn(async () => ({}))
    stored = []
    findAll = jest.fn(async () => toFindResult(stored))
    const next: Middleware = Object.assign(Object.create(null), {
      tx: nextTx,
      findAll,
      searchFulltext: jest.fn(async () => ({ docs: [] })),
      handleBroadcast: jest.fn(async () => {}),
      groupBy: jest.fn(async () => new Map()),
      loadModel: jest.fn(async () => []),
      domainRequest: jest.fn(),
      closeSession: jest.fn(async () => {}),
      close: jest.fn(async () => {})
    })
    ctx = new MeasureMetricsContext('test', {}) as MeasureContext<SessionData>
    ctx.contextData = new SessionDataImpl(
      { ...systemAccount, uuid: member, role: AccountRole.User },
      'test',
      false,
      undefined,
      workspace,
      false,
      undefined,
      undefined,
      modelDb,
      new Map(),
      'test'
    )
    middleware = await LoveMiddleware.create(ctx, pipeline, next)
  })

  it('does not load spaces for unrelated updates or mixins', async () => {
    const update = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, { description: 'Topic' })
    const mixin = factory.createTxMixin(id, core.class.Space, core.space.Space, love.mixin.MeetingEventLink, {})
    await middleware.tx(ctx, [update, mixin])
    expect(findAll).not.toHaveBeenCalled()
  })

  it('only loads the ID with a protected update in a mixed batch', async () => {
    stored = [space(love.class.MeetingMinutes)]
    const otherId = 'other' as Ref<Space>
    const update = factory.createTxUpdateDoc(core.class.Space, core.space.Space, otherId, { description: 'Topic' })
    const protectedUpdate = factory.createTxUpdateDoc<Doc>(core.class.Space, core.space.Space, id, { ...{ status: 1 } })
    await expect(middleware.tx(ctx, [update, protectedUpdate])).rejects.toThrow()
    expect(findAll).toHaveBeenCalledTimes(1)
    expect(findAll.mock.calls[0][2]).toEqual({ _id: id })
  })

  it('does not load a space for a same-ID status update in another domain', async () => {
    jest
      .spyOn(hierarchy, 'findDomain')
      .mockImplementation(
        (clazz) => (clazz === core.class.Doc ? 'other' : 'space') as ReturnType<Hierarchy['findDomain']>
      )
    const update = factory.createTxUpdateDoc<Doc>(core.class.Doc, core.space.Space, id, { ...{ status: 1 } })
    const topic = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, { description: 'Topic' })
    await middleware.tx(ctx, [update, topic])
    expect(findAll).not.toHaveBeenCalled()
  })

  it('rejects link mixins independently of whether a space needs loading', async () => {
    const attributes: Partial<MeetingEventLink> = { linkVersion: 1 }
    const mixin = factory.createTxMixin(id, core.class.Space, core.space.Space, love.mixin.MeetingEventLink, attributes)
    await expect(middleware.tx(ctx, [mixin])).rejects.toThrow()
    expect(findAll).not.toHaveBeenCalled()
  })

  it('keeps prior owner updates inside conditional transactions', async () => {
    stored = [space(love.class.PermanentMeeting)]
    const owners = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, { owners: [member] })
    const rename = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, { name: 'New' })
    const conditional = factory.createTxApplyIf(core.space.Space, 'test', [], [], [owners, rename], undefined)
    await expect(middleware.tx(ctx, [conditional])).resolves.toBeDefined()
    await expect(middleware.tx(ctx, [conditional, rename])).rejects.toThrow('Only meeting owners can rename a meeting')
  })

  it('applies earlier renamed owner fields before checking the meeting name', async () => {
    stored = [space(love.class.PermanentMeeting)]
    const update = factory.createTxUpdateDoc<Doc>(core.class.Space, core.space.Space, id, {
      ...{ candidate: [member] }
    })
    const owners = factory.createTxUpdateDoc<Doc>(core.class.Space, core.space.Space, id, {
      ...{ $rename: { candidate: 'owners' } }
    })
    const rename = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, { name: 'New' })
    await expect(middleware.tx(ctx, [update, owners, rename])).resolves.toBeDefined()
  })

  it('rejects direct, nested and operator status writes using the stored class', async () => {
    stored = [space(love.class.MeetingMinutes)]
    const updates: Array<DocumentUpdate<Doc>> = [
      { ...{ status: 1 } },
      { $unset: { status: 1 } },
      { ...{ 'status.value': 0 } },
      { ...{ $rename: { name: 'status' } } }
    ]
    for (const update of updates) {
      const tx = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, update)
      await expect(middleware.tx(ctx, [tx])).rejects.toThrow()
    }
    expect(nextTx).not.toHaveBeenCalled()
  })

  it('rejects class and link policy changes including mixins', async () => {
    stored = [space(love.class.PermanentMeeting)]
    const updates: Array<DocumentUpdate<Doc>> = [
      { ...{ _class: core.class.Space } },
      { ...{ 'meetingAccess.start': 'link' } },
      { [love.mixin.MeetingEventLink]: {} }
    ]
    for (const update of updates) {
      await expect(
        middleware.tx(ctx, [factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, update)])
      ).rejects.toThrow()
    }
    const attributes: Partial<MeetingEventLink> = {
      linkVersion: 1
    }
    const mixin = factory.createTxMixin(id, core.class.Space, core.space.Space, love.mixin.MeetingEventLink, attributes)
    await expect(middleware.tx(ctx, [mixin])).rejects.toThrow()
  })

  it('restricts renaming to the owner and accepts system and trigger writes', async () => {
    stored = [space(love.class.PermanentMeeting)]
    const tx = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, { name: 'New' })
    await expect(middleware.tx(ctx, [tx])).rejects.toThrow('Only meeting owners can rename a meeting')
    ctx.contextData.account.uuid = owner
    await expect(middleware.tx(ctx, [tx])).resolves.toBeDefined()
    ctx.contextData.account.uuid = systemAccountUuid
    await expect(middleware.tx(ctx, [tx])).resolves.toBeDefined()
    ctx.contextData.account.uuid = member
    ctx.contextData.isTriggerCtx = true
    await expect(middleware.tx(ctx, [tx])).resolves.toBeDefined()
  })

  it('rejects protected updates inside TxApplyIf', async () => {
    stored = [space(love.class.MeetingMinutes)]
    const update = factory.createTxUpdateDoc(core.class.Space, core.space.Space, id, {
      name: 'Meeting',
      ...{ status: 1 }
    })
    const apply = factory.createTxApplyIf(core.space.Space, 'test', [], [], [update], undefined)
    await expect(middleware.tx(ctx, [apply])).rejects.toThrow()
    expect(nextTx).not.toHaveBeenCalled()
  })

  it('uses the owner of a meeting created earlier in the same batch', async () => {
    const meetingId = id as Ref<PermanentMeeting>
    const create = factory.createTxCreateDoc(
      love.class.PermanentMeeting,
      core.space.Space,
      {
        name: 'Meeting',
        description: '',
        descriptionRef: null,
        private: true,
        archived: false,
        members: [member],
        owners: [member],
        type: RoomType.Video,
        language: 'ru'
      },
      meetingId
    )
    const update = factory.createTxUpdateDoc(love.class.PermanentMeeting, core.space.Space, meetingId, { name: 'New' })
    await expect(middleware.tx(ctx, [create, update])).resolves.toBeDefined()
  })

  it('does not trust a duplicate create to replace the stored owner', async () => {
    stored = [space(love.class.PermanentMeeting)]
    const meetingId = id as Ref<PermanentMeeting>
    const create = factory.createTxCreateDoc(
      love.class.PermanentMeeting,
      core.space.Space,
      {
        name: 'Meeting',
        description: '',
        descriptionRef: null,
        private: true,
        archived: false,
        members: [member],
        owners: [member],
        type: RoomType.Video,
        language: 'ru'
      },
      meetingId
    )
    const update = factory.createTxUpdateDoc(love.class.PermanentMeeting, core.space.Space, meetingId, { name: 'New' })
    await expect(middleware.tx(ctx, [create, update])).rejects.toThrow('Only meeting owners can rename a meeting')
  })
})
