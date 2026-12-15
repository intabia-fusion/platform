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

import { syncPublicFiles } from '../publicFileSync'
import { PublicFileAccessError } from '@hcengineering/datalake'
import { type WorkspaceUuid } from '@hcengineering/core'

const workspace = '11111111-1111-4111-8111-111111111111' as WorkspaceUuid
function fixture (): any {
  const state = { revision: 1, revoked: false, blobs: ['old', 'kept'] }
  const source = {
    files: jest.fn(async () => ['kept', 'new'])
  }
  const client = {
    state: jest.fn(async () => ({ ...state, blobs: [...state.blobs] })),
    replace: jest.fn(async (_ws, _id, revision, blobs) => {
      Object.assign(state, { revision, blobs })
    }),
    revoke: jest.fn(async () => {
      state.revoked = true
      state.blobs = []
    })
  }
  const sync = async (advance = false): Promise<boolean> =>
    await syncPublicFiles(client, workspace, 'link', source.files, advance)
  return { state, source, client, sync }
}
it('publishes the full set in one request', async () => {
  const { state, client, sync } = fixture()
  await sync(true)
  expect(client.replace).toHaveBeenCalledWith(workspace, 'link', 2, ['kept', 'new'])
  expect(state.blobs).toEqual(['kept', 'new'])
})
it('does not write a registry for an unchanged full reconciliation', async () => {
  const { source, client, sync } = fixture()
  source.files.mockResolvedValue(['kept', 'old'])
  await sync()
  expect(client.replace).not.toHaveBeenCalled()
})
it('advances the revision for a restriction even when its file set is unchanged', async () => {
  const { source, client, sync } = fixture()
  source.files.mockResolvedValue(['kept', 'old'])
  await sync(true)
  expect(client.replace).toHaveBeenCalledWith(workspace, 'link', 2, ['kept', 'old'])
})

it('fences a delayed publisher from another instance after an acknowledged unchanged restriction', async () => {
  const { source, client, state, sync: publisher } = fixture()
  state.blobs = ['kept']
  source.files.mockResolvedValue(['kept', 'new'])
  let pause: () => void = () => {}
  let release: () => void = () => {}
  const paused = new Promise<void>((resolve) => {
    pause = resolve
  })
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let delayed = true
  client.replace.mockImplementation(async (_ws: string, _id: string, revision: number, blobs: string[]) => {
    if (delayed && blobs.includes('new')) {
      delayed = false
      pause()
      await gate
    }
    if (
      state.revision > revision ||
      (state.revision === revision && JSON.stringify(state.blobs) !== JSON.stringify(blobs))
    ) {
      throw new PublicFileAccessError(409)
    }
    Object.assign(state, { revision, blobs: [...blobs] })
  })
  const pending = publisher()
  try {
    await paused
    source.files.mockResolvedValue(['kept'])
    await syncPublicFiles(client, workspace, 'link', source.files, true)
    expect(state).toEqual({ revision: 2, revoked: false, blobs: ['kept'] })
    release()
    await pending
    expect(state).toEqual({ revision: 2, revoked: false, blobs: ['kept'] })
    expect(source.files).toHaveBeenCalledTimes(3)
  } finally {
    release()
    await Promise.allSettled([pending])
  }
})
it('propagates a failed reduction and does not report success', async () => {
  const { client, sync } = fixture()
  client.replace.mockRejectedValue(new PublicFileAccessError(503))
  await expect(sync(true)).rejects.toMatchObject({ status: 503 })
})
it('revokes missing or invalid links and never restores an already revoked id', async () => {
  const { state, source, client, sync } = fixture()
  source.files.mockResolvedValue(undefined)
  await sync(true)
  expect(client.revoke).toHaveBeenCalledWith(workspace, 'link', 2)
  source.files.mockResolvedValue(['file'])
  await sync()
  expect(state.revoked).toBe(true)
  expect(client.replace).not.toHaveBeenCalled()
})
it('reads revision before source and recollects after a concurrent revision conflict', async () => {
  const { client, source, sync } = fixture()
  const events: string[] = []
  client.state.mockImplementation(async () => {
    events.push('state')
    return { revision: events.length, blobs: [], revoked: false }
  })
  source.files.mockImplementation(async () => {
    events.push('source')
    return ['file']
  })
  client.replace.mockRejectedValueOnce(new PublicFileAccessError(409))
  await sync()
  expect(events).toEqual(['state', 'source', 'state', 'source'])
  expect(client.replace).toHaveBeenCalledTimes(2)
})
it('uses a preflight revision and rereads it after a conflict', async () => {
  const { client, source } = fixture()
  client.replace.mockRejectedValueOnce(new PublicFileAccessError(409))
  await syncPublicFiles(client, workspace, 'link', source.files, true, {
    revision: 1,
    blobs: ['old', 'kept'],
    revoked: false
  })
  expect(client.state).toHaveBeenCalledTimes(1)
  expect(source.files).toHaveBeenCalledTimes(2)
})
it('limits revision conflicts to three requests', async () => {
  const { client, sync } = fixture()
  client.replace.mockRejectedValue(new PublicFileAccessError(409))
  await expect(sync()).rejects.toMatchObject({ status: 409 })
  expect(client.replace).toHaveBeenCalledTimes(3)
})
