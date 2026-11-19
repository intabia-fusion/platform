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

import type { LoginInfoWithWorkspaces } from '@hcengineering/account-client'
import platform from '@hcengineering/platform'
import core, { WorkspaceEvent, systemAccountUuid, type Account, type Tx, type WorkspaceIds } from '@hcengineering/core'
import type { ClientSessionCtx, OneSecondCounters } from '@hcengineering/server-core'
import type { Token } from '@hcengineering/server-token'

import { ClientSession } from '../client'

function makeToken (extra?: Record<string, string>): Token {
  return { account: 'acc-1', workspace: 'ws-1', extra } as unknown as Token
}

describe('ClientSession.includeSessionContext', () => {
  it('a plain RPC does not inherit opsApi', () => {
    const workspace = {} as unknown as WorkspaceIds
    const account = {} as unknown as Account
    const info = {} as unknown as LoginInfoWithWorkspaces
    const counters = {} as unknown as OneSecondCounters
    const session = new ClientSession(makeToken(), workspace, account, info, false, counters)

    // /api/v1/ops is the only place that sets opsApi on contextData, after this call returns.
    const ctx = {
      ctx: {},
      pipeline: { context: { modelDb: {} } },
      socialStringsToUsers: new Map()
    } as unknown as ClientSessionCtx

    session.includeSessionContext(ctx)

    expect((ctx.ctx as any).contextData.opsApi).toBeUndefined()
  })
})

describe('ClientSession.includeSessionContext readOnly', () => {
  const readOnlyOf = (extra?: Record<string, string>): boolean | undefined => {
    const session = new ClientSession(
      makeToken(extra),
      {} as unknown as WorkspaceIds,
      {} as unknown as Account,
      {} as unknown as LoginInfoWithWorkspaces,
      false,
      {} as unknown as OneSecondCounters
    )
    const ctx = {
      ctx: {},
      pipeline: { context: { modelDb: {} } },
      socialStringsToUsers: new Map()
    } as unknown as ClientSessionCtx
    session.includeSessionContext(ctx)
    return (ctx.ctx as any).contextData.readOnly
  }

  it('follows the readonly flag of the token', () => {
    expect(readOnlyOf({ readonly: 'true' })).toBe(true)
    expect(readOnlyOf({ readonly: 'false' })).toBe(false)
    expect(readOnlyOf()).toBe(false)
  })

  it('refuses client tx for an over-limit session without marking the domain data read-only', async () => {
    const session = new ClientSession(
      makeToken(),
      {} as unknown as WorkspaceIds,
      { role: 'USER' } as unknown as Account,
      {} as unknown as LoginInfoWithWorkspaces,
      false,
      {} as unknown as OneSecondCounters,
      true
    )
    const ctx = {
      ctx: {},
      pipeline: { context: { modelDb: {} } },
      socialStringsToUsers: new Map()
    } as unknown as ClientSessionCtx
    session.includeSessionContext(ctx)
    expect((ctx.ctx as any).contextData.readOnly).toBe(false)
    expect(session.isReadOnly()).toBe(true)
    await expect(session.txRaw(ctx, {} as any)).rejects.toMatchObject({
      status: { code: platform.status.WorkspaceReadOnly }
    })
  })

  it('a normal session is not read-only', () => {
    const session = new ClientSession(
      makeToken(),
      {} as unknown as WorkspaceIds,
      {} as unknown as Account,
      {} as unknown as LoginInfoWithWorkspaces,
      false,
      {} as unknown as OneSecondCounters,
      false
    )
    expect(session.isReadOnly()).toBe(false)
  })
})

describe('ClientSession.txRaw read-only', () => {
  it('rejects read-only transactions and accepts ordinary sessions', async () => {
    const tx = {} as unknown as Tx
    const pipelineTx = jest.fn().mockResolvedValue({})
    const ctx = {
      ctx: {},
      pipeline: {
        context: { modelDb: {} },
        tx: pipelineTx,
        handleBroadcast: jest.fn().mockResolvedValue(undefined)
      },
      socialStringsToUsers: new Map(),
      sendResponse: jest.fn()
    } as unknown as ClientSessionCtx
    const session = (extra?: Record<string, string>): ClientSession =>
      new ClientSession(
        makeToken(extra),
        {} as unknown as WorkspaceIds,
        {} as unknown as Account,
        {} as unknown as LoginInfoWithWorkspaces,
        false,
        {} as unknown as OneSecondCounters
      )

    await expect(session({ readonly: 'true' }).txRaw(ctx, tx)).rejects.toMatchObject({
      status: { code: platform.status.WorkspaceReadOnly }
    })
    expect(pipelineTx).not.toHaveBeenCalled()
    await session().txRaw(ctx, tx)
    expect(pipelineTx).toHaveBeenCalledWith(ctx.ctx, [tx])
  })
})

describe('ClientSession upload/clean without allowUpload', () => {
  const make = (): { session: ClientSession, ctx: ClientSessionCtx, ops: any } => {
    const counters = {} as unknown as OneSecondCounters
    const session = new ClientSession(
      makeToken(),
      {} as unknown as WorkspaceIds,
      {} as unknown as Account,
      {} as unknown as LoginInfoWithWorkspaces,
      false,
      counters
    )
    const ops = { upload: jest.fn(), clean: jest.fn() }
    jest.spyOn(session, 'getOps').mockReturnValue(ops as any)
    const ctx = {
      ctx: { error: jest.fn() },
      pipeline: {},
      requestId: 1,
      sendResponse: jest.fn(),
      sendError: jest.fn()
    } as unknown as ClientSessionCtx
    return { session, ctx, ops }
  }

  it('upload is rejected once and does not run', async () => {
    const { session, ctx, ops } = make()
    await session.upload(ctx, 'tx' as any, [])
    expect(ops.upload).not.toHaveBeenCalled()
    expect(ctx.sendResponse).toHaveBeenCalledTimes(1)
    expect(ctx.sendResponse).toHaveBeenCalledWith(1, { error: 'Upload not allowed' })
  })

  it('clean is rejected once and does not run', async () => {
    const { session, ctx, ops } = make()
    await session.clean(ctx, 'tx' as any, [])
    expect(ops.clean).not.toHaveBeenCalled()
    expect(ctx.sendResponse).toHaveBeenCalledTimes(1)
    expect(ctx.sendResponse).toHaveBeenCalledWith(1, { error: 'Clean not allowed' })
  })
})

describe('ClientSession.broadcast', () => {
  const make = (): { session: ClientSession, socket: any } => {
    const session = new ClientSession(
      makeToken(),
      {} as unknown as WorkspaceIds,
      {} as unknown as Account,
      {} as unknown as LoginInfoWithWorkspaces,
      false,
      {} as unknown as OneSecondCounters
    )
    return { session, socket: { send: jest.fn() } }
  }
  const txes = (n: number): any[] =>
    Array.from({ length: n }, (_, i) => ({
      _id: `tx${i}`,
      _class: core.class.TxCreateDoc,
      objectClass: core.class.Space
    }))

  it('sends a small batch as is', () => {
    const { session, socket } = make()
    const batch = txes(3)
    session.broadcast({} as any, socket, batch)
    expect(socket.send.mock.calls[0][1]).toEqual({ result: batch })
  })

  it('collapses a batch over 10000 txes into one bulk update event', () => {
    const { session, socket } = make()
    session.broadcast({} as any, socket, txes(10001))
    const result = socket.send.mock.calls[0][1].result
    expect(result).toHaveLength(1)
    expect(result[0].event).toBe(WorkspaceEvent.BulkUpdate)
    expect(result[0].params._class).toEqual([core.class.Space])
  })
})

describe('ClientSession raw domain reads', () => {
  const make = (
    account: string,
    extra?: Record<string, string>,
    allowUpload = false
  ): { session: ClientSession, ctx: ClientSessionCtx, ops: any } => {
    const session = new ClientSession(
      { account, workspace: 'ws-1', extra } as unknown as Token,
      {} as unknown as WorkspaceIds,
      {} as unknown as Account,
      {} as unknown as LoginInfoWithWorkspaces,
      allowUpload,
      {} as unknown as OneSecondCounters
    )
    const ops = { loadChunk: jest.fn(), loadDocs: jest.fn(), getDomainHash: jest.fn(), closeChunk: jest.fn() }
    jest.spyOn(session, 'getOps').mockReturnValue(ops as any)
    const ctx = {
      ctx: { error: jest.fn() },
      pipeline: {},
      requestId: 1,
      sendResponse: jest.fn(),
      sendError: jest.fn()
    } as unknown as ClientSessionCtx
    return { session, ctx, ops }
  }

  async function readAll (session: ClientSession, ctx: ClientSessionCtx): Promise<void> {
    await session.loadChunk(ctx, 'tx' as any)
    await session.loadDocs(ctx, 'tx' as any, [])
    await session.getDomainHash(ctx, 'tx' as any)
    await session.closeChunk(ctx, 1)
  }

  it.each([
    ['a user', 'acc-1', undefined],
    ['a DocGuest', 'b6996120-416f-49cd-841e-e4a5d2e49c9b', { linkId: 'link1', guest: 'true' }]
  ])('refuses %s session', async (_name, account, extra) => {
    const { session, ctx, ops } = make(account, extra)
    await readAll(session, ctx)
    for (const op of Object.values(ops)) expect(op).not.toHaveBeenCalled()
    expect(ctx.sendError).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['a backup', 'acc-1', { mode: 'backup' }, true],
    ['the system', systemAccountUuid, undefined, false],
    ['an admin', 'acc-1', { admin: 'true' }, false]
  ])('serves %s session', async (_name, account, extra, allowUpload) => {
    const { session, ctx, ops } = make(account, extra, allowUpload)
    await readAll(session, ctx)
    for (const op of Object.values(ops)) expect(op).toHaveBeenCalledTimes(1)
    expect(ctx.sendError).not.toHaveBeenCalled()
  })
})
