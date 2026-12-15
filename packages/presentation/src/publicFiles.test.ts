/** @jest-environment jsdom */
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

import { type Blob, type Ref } from '@hcengineering/core'
import { setMetadata } from '@hcengineering/platform'
import presentation from './plugin'
import { createFileStorage, getFileUrl } from './file'
import { getBlobRef, getPreviewMetadata, getPreviewThumbnail } from './preview'

jest.mock('./utils', () => ({ decodeTokenPayload: (token: string) => JSON.parse(token) }))
jest.mock('./filetypes', () => ({ getFileMetadata: jest.fn(), matchContentType: jest.fn() }))

const datalakeUrl = 'http://localhost:8087/prefix/_datalake/'
beforeEach(() => {
  setMetadata(presentation.metadata.WorkspaceUuid, 'workspace' as any)
  setMetadata(presentation.metadata.Token, JSON.stringify({ extra: { guest: 'true', linkId: 'a' } }))
  setMetadata(presentation.metadata.FileStorage, createFileStorage('/files', datalakeUrl))
  setMetadata(presentation.metadata.PreviewUrl, 'http://preview.invalid')
})

it('uses the original storage URL for guest files and thumbnails', async () => {
  const url = getFileUrl('image', 'My picture.png')
  expect(url).toBe(datalakeUrl + 'blob/workspace/image/My%20picture.png')
  const ref = await getBlobRef('image' as Ref<Blob>, undefined, 100, 100)
  expect(ref.src).toBe(datalakeUrl + 'blob/workspace/image')
  expect(ref.srcset).toBe('')
  expect(getPreviewThumbnail('image', 100, 100)).toBe(ref.src)
  expect(getFileUrl('https://external.invalid/image.png')).toBe('https://external.invalid/image.png')
})

it('skips preview metadata for public links', async () => {
  const original = globalThis.fetch
  globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
  try {
    expect(await getPreviewMetadata('workspace', 'image')).toEqual({})
    expect(globalThis.fetch).not.toHaveBeenCalled()
  } finally {
    globalThis.fetch = original
  }
})

it('preserves member storage URLs and preview srcset', async () => {
  setMetadata(presentation.metadata.Token, JSON.stringify({ extra: {} }))
  const getUrl = jest.fn(() => '/ordinary/file')
  setMetadata(presentation.metadata.FileStorage, { getFileUrl: getUrl } as any)
  expect(getFileUrl('file', 'name')).toBe('/ordinary/file')
  expect(getUrl).toHaveBeenCalledWith('workspace', 'file', 'name')
  expect((await getBlobRef('image' as Ref<Blob>, undefined, 100, 100)).srcset).toContain(
    'http://preview.invalid/workspace/image/'
  )
})
