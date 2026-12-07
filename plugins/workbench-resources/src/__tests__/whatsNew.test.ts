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

import { markReleaseHandled, normalizeRelease, observeRelease, readReleaseState, saveReleaseState } from '../whatsNew'

describe('release notes version', () => {
  it('uses the release version across rebuilds', () => {
    expect(normalizeRelease('v0.8.79-abcdef123')).toBe('0.8.79')
    expect(normalizeRelease('0.8.79')).toBe('0.8.79')
    expect(normalizeRelease('0.8.79-beta')).toBeUndefined()
    expect(normalizeRelease(undefined)).toBeUndefined()
  })

  it('keeps the first release pending with empty storage until it is shown', () => {
    const key = 'workbench:release-notes:test-account'
    const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const storage = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value)
        }
      }
    })

    try {
      const version = '0.8.79'
      expect(readReleaseState(key)).toBeUndefined()
      const first = observeRelease(readReleaseState(key), version)
      expect(first.pending).toBe(true)
      saveReleaseState(key, first.state)
      expect(observeRelease(readReleaseState(key), version).pending).toBe(true)

      markReleaseHandled(key, version)
      expect(readReleaseState(key)?.handledVersion).toBe(version)
      expect(observeRelease(readReleaseState(key), version).pending).toBe(false)
    } finally {
      if (originalStorage === undefined) {
        Reflect.deleteProperty(globalThis, 'localStorage')
      } else {
        Object.defineProperty(globalThis, 'localStorage', originalStorage)
      }
    }
  })

  it('keeps an unseen update pending even after a second connection', () => {
    const baseline = { highestVersion: '0.8.9', handledVersion: '0.8.9' }
    const update = observeRelease(baseline, '0.8.100')
    expect(update.pending).toBe(true)
    expect(observeRelease(update.state, '0.8.100').pending).toBe(true)
  })

  it('ignores a rollback or a release already shown', () => {
    const last = { highestVersion: '0.8.100', handledVersion: '0.8.9' }
    expect(observeRelease(last, '0.8.99')).toEqual({ state: last, pending: false })
    expect(observeRelease({ ...last, handledVersion: '0.8.100' }, '0.8.100').pending).toBe(false)
  })
})
