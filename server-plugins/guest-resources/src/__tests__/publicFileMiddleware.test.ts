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

import core, { MeasureMetricsContext } from '@hcengineering/core'
import guest from '@hcengineering/guest'
import { PublicFileMiddleware } from '../publicFileMiddleware'
import { PublicFileAccessError } from '@hcengineering/datalake'
import { getMetadata, setMetadata } from '@hcengineering/platform'
import serverCore from '@hcengineering/server-core'

const mockClient = {
  state: jest.fn(),
  replace: jest.fn(),
  revoke: jest.fn()
}
jest.mock('@hcengineering/datalake', () => ({
  ...jest.requireActual('@hcengineering/datalake'),
  PublicFileAccessClient: jest.fn(() => mockClient)
}))
const root = 'document:class:Document'
const space = 'space'
let middleware: PublicFileMiddleware
let records: any[]
let state: any
let next: any
let ctx: any
let context: any
function match (record: any, query: any): boolean {
  return Object.entries(query).every(([key, value]: [string, any]) => {
    if (key === '$or') return value.some((part: any) => match(record, part)) === true
    if (value !== null && typeof value === 'object') {
      if (value.$in !== undefined) return value.$in.includes(record[key]) === true
      if (value.$gt !== undefined) return record[key] > value.$gt
      if (value.$lte !== undefined) return record[key] <= value.$lte
    }
    return record[key] === value
  })
}
const remove = (id: string): any => ({ _class: core.class.TxRemoveDoc, objectClass: root, objectId: id })
const update = (): any => ({
  _class: core.class.TxUpdateDoc,
  objectClass: root,
  objectId: 'doc',
  operations: { content: 'new' }
})
beforeEach(() => {
  jest.clearAllMocks()
  mockClient.replace.mockReset()
  state = { revision: 1, revoked: false, blobs: ['old'] }
  records = [
    { _id: 'link', _class: guest.class.PublicLink, attachedTo: 'doc', attachedToClass: root, space },
    { _id: 'doc', _class: root, space, content: 'old' }
  ]
  mockClient.state.mockImplementation(async () => ({ ...state, blobs: [...state.blobs] }))
  mockClient.replace.mockImplementation(async (_ws, _id, revision, blobs) => {
    Object.assign(state, { revision, blobs })
  })
  mockClient.revoke.mockImplementation(async () => {
    state.revoked = true
    state.blobs = []
  })
  const hierarchy = {
    hasClass: (clazz: string) => [root, guest.class.PublicLink, core.class.Space].includes(clazz as any),
    getDomain: () => 'data',
    isMixin: () => false,
    isDerived: (clazz: string, base: string) => clazz === base,
    getDescendants: (clazz: string) => (clazz === core.class.AttachedDoc ? [] : [clazz]),
    getAllAttributes: (clazz: string) =>
      new Map(clazz === root ? [['content', { type: { _class: core.class.TypeCollaborativeDoc } }]] : [])
  }
  context = {
    workspace: { uuid: '11111111-1111-4111-8111-111111111111' },
    hierarchy,
    lowLevelStorage: {
      rawFindAll: jest.fn(async (_domain, query) => records.filter((record) => match(record, query)))
    },
    storageAdapter: {
      read: jest.fn(async (_ctx, _ws, snapshot) => [
        Buffer.from(
          JSON.stringify({
            type: 'doc',
            content: [{ type: 'image', attrs: { 'file-id': snapshot } }]
          })
        )
      ])
    }
  }
  ctx = new MeasureMetricsContext('test', {}) as any
  ctx.contextData = { contextCache: new Map() }
  next = {
    tx: jest.fn(async (_ctx, txes) => {
      for (const tx of txes) {
        if (tx._class === core.class.TxRemoveDoc) records = records.filter((record) => record._id !== tx.objectId)
        else if (tx._class === core.class.TxCreateDoc) {
          records.push({ _id: tx.objectId, _class: tx.objectClass, space, ...tx.attributes })
        } else {
          Object.assign(
            records.find((record) => record._id === tx.objectId),
            tx.operations
          )
        }
      }
      return {}
    })
  }
  middleware = new PublicFileMiddleware(context, next, 'http://datalake')
})
it('replaces removed and added files before acknowledging the write', async () => {
  await middleware.tx(ctx, [update()])
  expect(state.blobs).toEqual(['new'])
  expect(mockClient.replace).toHaveBeenCalledWith(context.workspace.uuid, 'link', 2, ['new'])
  expect(mockClient.state).toHaveBeenCalledTimes(1)
})

it.each([
  ['http://localhost:4031/blob', '/character_00018_.png'],
  ['https://files.example.com/_datalake/blob', '']
])('publishes images from the configured Datalake route %s', async (base, filename) => {
  const previous = getMetadata(serverCore.metadata.FilesUrl)
  setMetadata(serverCore.metadata.FilesUrl, `${base}/:workspace/:blobId/:filename`)
  const url = `${base}/${context.workspace.uuid}`
  context.storageAdapter.read.mockResolvedValue([
    Buffer.from(
      JSON.stringify({
        type: 'doc',
        content: [
          { type: 'image', attrs: { src: `${url}/src-only${filename}` } },
          { type: 'image', attrs: { src: `${url}/nullable-id${filename}`, 'file-id': null } },
          { type: 'image', attrs: { src: `${url}/ignored-src`, 'file-id': 'explicit-id' } },
          { type: 'image', attrs: { src: `${url}/invalid-explicit-id`, 'file-id': 'https://other.example.com' } },
          { type: 'image', attrs: { src: 'https://other.example.com/blob/' + context.workspace.uuid + '/external' } },
          { type: 'image', attrs: { src: `${base}/22222222-2222-4222-8222-222222222222/foreign` } },
          { type: 'image', attrs: { src: `${url}/bad%2Fname` } },
          { type: 'image', attrs: { src: `${url}/bad%00name` } },
          { type: 'image', attrs: { src: `${url}/%ZZ` } },
          { type: 'image', attrs: { src: `${url}/extra/name/segment` } },
          { type: 'image', attrs: { src: `${url}/../${context.workspace.uuid}/normalized` } },
          { type: 'image', attrs: { src: `${url}/query?file=other` } },
          { type: 'image', attrs: { src: '/blob/' + context.workspace.uuid + '/relative' } }
        ]
      })
    )
  ])
  try {
    await middleware.tx(ctx, [update()])
    expect(mockClient.replace).toHaveBeenCalledWith(context.workspace.uuid, 'link', 2, [
      'explicit-id',
      'nullable-id',
      'src-only'
    ])
  } finally {
    setMetadata(serverCore.metadata.FilesUrl, previous ?? '')
  }
})

it('does not save a document if access cannot be restricted first', async () => {
  mockClient.state.mockRejectedValueOnce(new PublicFileAccessError(503))
  await expect(middleware.tx(ctx, [update()])).rejects.toMatchObject({ status: 503 })
  expect(next.tx).not.toHaveBeenCalled()
  expect(records[1].content).toBe('old')
})

it('reports a publication failure after saving and recovers on retry', async () => {
  mockClient.replace.mockRejectedValueOnce(new PublicFileAccessError(503))
  await expect(middleware.tx(ctx, [update()])).rejects.toMatchObject({ status: 503 })
  expect(records[1].content).toBe('new')
  expect(state.blobs).toEqual(['old'])
  await middleware.tx(ctx, [update()])
  expect(state.blobs).toEqual(['new'])
})

it('does not forward a failed restriction and permits retry', async () => {
  const tx = { ...remove('link'), objectClass: guest.class.PublicLink }
  mockClient.replace.mockRejectedValueOnce(new PublicFileAccessError(503))
  await expect(middleware.tx(ctx, [tx])).rejects.toMatchObject({ status: 503 })
  expect(next.tx).not.toHaveBeenCalled()
  await middleware.tx(ctx, [tx])
  expect(state.revoked).toBe(true)
  expect(records.some((record) => record._id === 'link')).toBe(false)
})

it('restores access when link deletion fails before storage', async () => {
  const removeLink = { ...remove('link'), objectClass: guest.class.PublicLink }
  next.tx.mockImplementationOnce(async () => {
    expect(state.blobs).toEqual([])
    throw new Error('write failed')
  })
  await expect(middleware.tx(ctx, [removeLink])).rejects.toThrow('write failed')
  expect(state.revoked).toBe(false)
  expect(state.blobs).toEqual(['old'])
  expect(records.some((record) => record._id === 'link')).toBe(true)
})

it('revokes access when link deletion is stored before a downstream error', async () => {
  const write = next.tx.getMockImplementation()
  next.tx.mockImplementationOnce(async (context: any, txes: any[]) => {
    await write(context, txes)
    expect(state.revoked).toBe(false)
    expect(state.blobs).toEqual([])
    throw new Error('after write')
  })
  await expect(middleware.tx(ctx, [{ ...remove('link'), objectClass: guest.class.PublicLink }])).rejects.toThrow(
    'after write'
  )
  expect(state.revoked).toBe(true)
})

it('revokes the registration if the link cannot be stored', async () => {
  records = records.filter((record) => record._id !== 'link')
  next.tx.mockRejectedValueOnce(new Error('write failed'))
  await expect(
    middleware.tx(ctx, [
      {
        _class: core.class.TxCreateDoc,
        objectClass: guest.class.PublicLink,
        objectSpace: space,
        objectId: 'link',
        attributes: { attachedTo: 'doc', attachedToClass: root, url: '' }
      } as any
    ])
  ).rejects.toThrow('write failed')
  expect(state.revoked).toBe(true)
})

it('registers initial publication even when the URL is already filled', async () => {
  records = records.filter((record) => record._id !== 'link')
  state = { revision: 0, revoked: false, blobs: [] }
  await middleware.tx(ctx, [
    {
      _class: core.class.TxCreateDoc,
      objectClass: guest.class.PublicLink,
      objectSpace: space,
      objectId: 'link',
      attributes: { attachedTo: 'doc', attachedToClass: root, url: 'already-filled' }
    } as any
  ])
  expect(state.blobs).toEqual(['old'])
})
it.each(['before', 'after'])(
  'publishes the new files when an overlapping edit is stored %s link creation',
  async (when) => {
    records = records.filter((record) => record._id !== 'link')
    state = { revision: 0, revoked: false, blobs: [] }
    const create = {
      _class: core.class.TxCreateDoc,
      objectClass: guest.class.PublicLink,
      objectSpace: space,
      objectId: 'link',
      attributes: { attachedTo: 'doc', attachedToClass: root, url: 'already-filled' }
    } as any
    const write = next.tx.getMockImplementation()
    const otherCtx = new MeasureMetricsContext('other', {}) as any
    otherCtx.contextData = { contextCache: new Map() }
    next.tx.mockImplementationOnce(async (context: any, txes: any[]) => {
      await middleware.tx(otherCtx, [when === 'before' ? update() : create])
      await write(context, txes)
      return {}
    })
    await middleware.tx(ctx, [when === 'before' ? create : update()])
    expect(state.blobs).toEqual(['new'])
  }
)
it('revokes deletion and invalidating moves', async () => {
  await middleware.tx(ctx, [{ ...update(), operations: { space: 'another-space' } }])
  expect(state.revoked).toBe(true)
  expect(records.some((record) => record._id === 'link')).toBe(false)
  await middleware.tx(ctx, [{ ...update(), operations: { space } }])
  expect(records.some((record) => record._id === 'link')).toBe(false)
})
it('leaves the document in place when the move cannot restrict access', async () => {
  mockClient.replace.mockRejectedValueOnce(new PublicFileAccessError(503))
  const move = { ...update(), operations: { space: 'another-space' } }
  await expect(middleware.tx(ctx, [move])).rejects.toMatchObject({ status: 503 })
  expect(records[1].space).toBe(space)
  await middleware.tx(ctx, [move])
  expect(state.revoked).toBe(true)
  expect(records.some((record) => record._id === 'link')).toBe(false)
})

it('retires legacy source links whose id is already revoked in Datalake', async () => {
  state.revoked = true
  await middleware.tx(ctx, [
    { ...update(), objectClass: guest.class.PublicLink, objectId: 'link', operations: { revokable: true } }
  ])
  expect(records.some((record) => record._id === 'link')).toBe(false)
})
it('lets another request save an unrelated document while Datalake is pending', async () => {
  const other = { _id: 'other', _class: root, space, content: 'old' }
  records.push(other)
  mockClient.replace.mockImplementationOnce(async () => {
    const otherCtx = new MeasureMetricsContext('other', {}) as any
    otherCtx.contextData = { contextCache: new Map() }
    await middleware.tx(otherCtx, [{ ...update(), objectId: other._id }])
    expect(other.content).toBe('new')
  })
  await middleware.tx(ctx, [update()])
  expect(mockClient.replace).toHaveBeenCalledTimes(1)
})

it('revokes an explicitly deleted link even if its text snapshot is broken', async () => {
  context.storageAdapter.read.mockRejectedValue(new Error('snapshot missing'))
  await middleware.tx(ctx, [
    { _class: core.class.TxRemoveDoc, objectClass: guest.class.PublicLink, objectId: 'link' } as any
  ])
  expect(state.revoked).toBe(true)
})
it('targets avatar changes by actual person references and ignores unrelated published documents', async () => {
  const personClass = 'contact:class:Person'
  const contactClass = 'contact:class:Contact'
  const original = context.hierarchy.getAllAttributes
  context.hierarchy.hasClass = (clazz: string) =>
    [root, guest.class.PublicLink, core.class.Space, personClass, contactClass].includes(clazz)
  context.hierarchy.isDerived = (clazz: string, base: string) =>
    clazz === base || (clazz === personClass && base === contactClass)
  context.hierarchy.getAllAttributes = (clazz: string) => {
    const attrs = original(clazz)
    if (clazz === root) attrs.set('assignee', { type: { _class: core.class.RefTo, to: personClass } })
    return attrs
  }
  records[1].assignee = 'person'
  records.push({ _id: 'person', _class: personClass, avatar: 'old-avatar' })
  records.push({ _id: 'unrelated', _class: root, space, content: 'broken' })
  records.push({
    _id: 'unrelated-link',
    _class: guest.class.PublicLink,
    space,
    attachedTo: 'unrelated',
    attachedToClass: root
  })
  state.blobs = ['old', 'old-avatar']
  await middleware.tx(ctx, [
    {
      _class: core.class.TxUpdateDoc,
      objectClass: contactClass,
      objectId: 'person',
      operations: { avatar: 'new-avatar' }
    } as any
  ])
  expect(state.blobs).toEqual(['new-avatar', 'old'])
  expect(mockClient.replace).toHaveBeenCalledTimes(1)
  expect(context.storageAdapter.read).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'broken')
})

it.each(['move', 'delete'])('restores access when a %s fails before the document write', async (operation) => {
  next.tx.mockRejectedValueOnce(new Error('write failed'))
  const tx = operation === 'move' ? { ...update(), operations: { space: 'another-space' } } : remove('doc')
  await expect(middleware.tx(ctx, [tx])).rejects.toThrow('write failed')
  expect(state.revoked).toBe(false)
  expect(state.blobs).toEqual(['old'])
  expect(records.some((record) => record._id === 'link')).toBe(true)
})

it('retires access when a move is stored before a downstream error', async () => {
  const write = next.tx.getMockImplementation()
  next.tx.mockImplementationOnce(async (context: any, txes: any[]) => {
    await write(context, txes)
    throw new Error('after write')
  })
  await expect(middleware.tx(ctx, [{ ...update(), operations: { space: 'another-space' } }])).rejects.toThrow(
    'after write'
  )
  expect(state.revoked).toBe(true)
  expect(state.blobs).toEqual([])
})
