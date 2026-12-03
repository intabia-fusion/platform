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

import { normalizeRelease, observeRelease } from '../whatsNew'

describe('release notes version', () => {
  it('uses the release version across rebuilds', () => {
    expect(normalizeRelease('v0.8.79-abcdef123')).toBe('0.8.79')
    expect(normalizeRelease('0.8.79')).toBe('0.8.79')
    expect(normalizeRelease('0.8.79-beta')).toBeUndefined()
    expect(normalizeRelease(undefined)).toBeUndefined()
  })

  it('uses the first ready release as the baseline', () => {
    expect(observeRelease(undefined, '0.8.79')).toEqual({
      state: { highestVersion: '0.8.79', handledVersion: '0.8.79' },
      pending: false
    })
  })

  it('keeps an unseen update pending even after a second connection', () => {
    const baseline = observeRelease(undefined, '0.8.9').state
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
