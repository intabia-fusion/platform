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

export interface ReleaseState {
  highestVersion: string
  handledVersion: string | null
}

const releasePattern = /^v?(\d+\.\d+\.\d+)(?:-[0-9a-f]{7,40})?$/i

export function getReleaseStateKey (accountId: string): string {
  return `workbench:release-notes:${accountId}`
}

export function getReleaseNotificationGroup (stateKey: string, version: string): string {
  return `${stateKey}:${version}`
}

export function normalizeRelease (version: string | undefined): string | undefined {
  return version?.match(releasePattern)?.[1]
}

function compare (left: string, right: string): number {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  const major = a[0] - b[0]
  if (major !== 0) return major
  const minor = a[1] - b[1]
  return minor !== 0 ? minor : a[2] - b[2]
}

export function observeRelease (
  previous: ReleaseState | undefined,
  version: string
): { state: ReleaseState, pending: boolean } {
  if (previous === undefined) {
    return { state: { highestVersion: version, handledVersion: null }, pending: true }
  }
  if (compare(version, previous.highestVersion) < 0) return { state: previous, pending: false }
  return {
    state: { ...previous, highestVersion: version },
    pending: previous.handledVersion === null || compare(version, previous.handledVersion) > 0
  }
}

export function readReleaseState (key: string): ReleaseState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    const highestVersion = normalizeRelease(typeof data?.highestVersion === 'string' ? data.highestVersion : undefined)
    if (highestVersion === undefined) return
    if (data.handledVersion === null) return { highestVersion, handledVersion: null }

    const handledVersion = normalizeRelease(typeof data?.handledVersion === 'string' ? data.handledVersion : undefined)
    if (handledVersion !== undefined && compare(highestVersion, handledVersion) >= 0) {
      return { highestVersion, handledVersion }
    }
  } catch {
    // Invalid or unavailable browser storage.
  }
}

export function saveReleaseState (key: string, state: ReleaseState): void {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    // A storage error must not block opening the workspace.
  }
}

export function markReleaseHandled (key: string, version: string): void {
  const state = readReleaseState(key)
  if (state !== undefined && (state.handledVersion === null || compare(version, state.handledVersion) > 0)) {
    saveReleaseState(key, { ...state, handledVersion: version })
  }
}
