//
// Copyright © 2026 Intabia Fusion.
//

import core, {
  type PersonId,
  type Ref,
  type Space,
  type TypedSpace,
  TxFactory,
  type TxCreateDoc,
  type TxUpdateDoc
} from '@hcengineering/core'
import type { TriggerControl } from '@hcengineering/server-core'

import { OnTypedSpaceCreate } from '../index'
import { ManageCollaboratorsTrigger } from '../collaborators'

describe('ManageCollaboratorsTrigger', () => {
  it.each([core.space.DerivedTx, core.space.Tx])('skips irrelevant updates in %s', async (space) => {
    const tx = {
      _class: core.class.TxUpdateDoc,
      space,
      objectId: 'message:1',
      objectClass: core.class.Doc,
      operations: { $inc: { replies: 1 } }
    } as unknown as TxUpdateDoc<Space>
    const findAll = jest.fn(async () => [])
    const ctx = { with: async (_name: string, _args: unknown, fn: (ctx: any) => unknown) => await fn(ctx) }
    const control = {
      ctx,
      findAll,
      hierarchy: { findDomain: () => 'activity', getAncestors: () => [core.class.Doc] },
      modelDb: { findAllSync: () => [{ attachedTo: core.class.Doc, fields: [] }] }
    } as unknown as TriggerControl

    expect(await ManageCollaboratorsTrigger([tx], control)).toEqual([])
    expect(findAll).not.toHaveBeenCalled()
  })

  it.each([
    { $inc: { replies: 1 }, $push: { members: 'user' } },
    { $inc: { replies: 1 }, $pull: { members: 'user' } },
    { $inc: { replies: 1 }, assignee: 'user' }
  ])('continues processing relevant mixed operations: %o', async (operations) => {
    const tx = {
      _class: core.class.TxUpdateDoc,
      space: core.space.DerivedTx,
      objectId: 'message:1',
      objectClass: core.class.Doc,
      operations
    } as unknown as TxUpdateDoc<Space>
    const findAll = jest.fn(async () => [])
    const ctx = { with: async (_name: string, _args: unknown, fn: (ctx: any) => unknown) => await fn(ctx) }
    const control = {
      ctx,
      findAll,
      hierarchy: { findDomain: () => 'activity', getAncestors: () => [core.class.Doc] },
      modelDb: { findAllSync: () => [{ attachedTo: core.class.Doc, fields: [] }] }
    } as unknown as TriggerControl

    expect(await ManageCollaboratorsTrigger([tx], control)).toEqual([])
    expect(findAll).toHaveBeenCalledTimes(1)
  })
})

describe('OnTypedSpaceCreate', () => {
  it('addresses the owners update to the space of the created object, not the tx space', async () => {
    const tx = {
      _id: 'tx:1',
      _class: core.class.TxCreateDoc,
      space: core.space.Tx,
      objectId: 'space:1' as Ref<TypedSpace>,
      objectClass: core.class.TypedSpace,
      objectSpace: core.space.Space,
      modifiedOn: 1,
      modifiedBy: 'user' as PersonId,
      attributes: { owners: [], members: ['member:1'] }
    } as unknown as TxCreateDoc<TypedSpace>
    const control = { txFactory: new TxFactory(core.account.System, true) } as unknown as TriggerControl

    const res = (await OnTypedSpaceCreate([tx], control)) as Array<TxUpdateDoc<Space>>

    expect(res).toHaveLength(1)
    expect(res[0].operations).toEqual({ owners: ['member:1'] })
    expect(res[0].objectSpace).toBe(core.space.Space)
  })
})
