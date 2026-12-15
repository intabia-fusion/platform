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

import type { WorkspaceUuid } from '@hcengineering/core'
import { setMetadata } from '@hcengineering/platform'
import { createFileStorage } from '@hcengineering/storage-client'
import plugin from '../plugin'
import { clearPresentationCookies, setPresentationCookie } from '../utils'

jest.mock('@hcengineering/ui', () => ({}))
jest.mock('svelte', () => ({ onDestroy: jest.fn() }))
jest.mock('svelte/store', () => ({ writable: jest.fn(() => ({})), get: jest.fn() }))
jest.mock('../pipeline', () => ({}))

const first = '87a386a9-e662-42fa-8b64-89b1c249999a' as WorkspaceUuid
const second = '44f0d558-3261-44bf-936a-114a6a7f31e7' as WorkspaceUuid
const cookieName = 'presentation-metadata-Token'

afterEach(() => {
  clearPresentationCookies()
  localStorage.clear()
})

test('isolates workspace cookies by path and removes all of them', () => {
  setMetadata(plugin.metadata.PreviewUrl, '/_preview')
  const storage = { getCookiePath: (workspace: WorkspaceUuid) => `/files/${workspace}` }
  setMetadata(plugin.metadata.FileStorage, storage as never)
  setPresentationCookie('token-a', first)
  setPresentationCookie('token-b', second)

  const paths = [
    [`/_preview/${first}/image`, 'token-a'],
    [`/_preview/${second}/image`, 'token-b'],
    [`/files/${first}/file`, 'token-a'],
    [`/files/${second}/file`, 'token-b']
  ]
  for (const [path, token] of paths) {
    window.history.pushState({}, '', path)
    expect(document.cookie).toBe(`${cookieName}=${token}`)
  }
  expect(JSON.stringify(localStorage)).not.toMatch(/token-a|token-b/)
  expect(localStorage.length).toBe(4)
  localStorage.setItem('presentation:workspace-cookie:/bad;path=/', '')
  clearPresentationCookies()
  expect(Object.keys(localStorage)).toEqual(['presentation:workspace-cookie:/bad;path=/'])
  for (const [path] of paths) {
    window.history.pushState({}, '', path)
    expect(document.cookie).not.toContain(`${cookieName}=`)
  }
})

test.each([
  ['http://localhost:4040', `/${first}`],
  ['http://localhost:4040/_preview', `/_preview/${first}`],
  ['/_preview/', `/_preview/${first}`],
  ['preview/', `/preview/${first}`]
])('sets the preview cookie for %s', (previewUrl, path) => {
  setMetadata(plugin.metadata.FileStorage, undefined)
  setMetadata(plugin.metadata.PreviewUrl, previewUrl)
  setPresentationCookie('token-a', first)
  window.history.pushState({}, '', `${path}/image`)
  expect(document.cookie).toContain(`${cookieName}=token-a`)
})

test('keeps the storage cookie when the preview URL is malformed', () => {
  const storage = { getCookiePath: () => `files/${first}` }
  setMetadata(plugin.metadata.FileStorage, storage as never)
  setMetadata(plugin.metadata.PreviewUrl, 'http://[bad')
  setPresentationCookie('token-a', first)
  window.history.pushState({}, '', `/files/${first}/file`)
  expect(document.cookie).toBe(`${cookieName}=token-a`)
})

test('uses the workspace storage cookie for a public link', () => {
  setMetadata(plugin.metadata.FileStorage, createFileStorage({ uploadUrl: '/files', datalakeUrl: '/_datalake' }))
  setMetadata(plugin.metadata.PreviewUrl, '/_preview')
  const token = 'header.' + btoa(JSON.stringify({ extra: { guest: 'true', linkId: 'link' } })) + '.signature'
  setPresentationCookie(token, first)
  window.history.pushState({}, '', `/_datalake/blob/${first}/image.png`)
  expect(document.cookie).toBe(`${cookieName}=${encodeURIComponent(token)}`)
  window.history.pushState({}, '', `/_preview/${first}/image`)
  expect(document.cookie).toBe('')
})
