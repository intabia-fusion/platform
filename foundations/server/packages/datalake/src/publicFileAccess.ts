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

import { concatLink, type WorkspaceUuid } from '@hcengineering/core'

/** HTTP failures are preserved so the synchronizer can distinguish conflicts from transient errors. */
export class PublicFileAccessError extends Error {
  constructor (readonly status: number) {
    super(`Public file access request failed: HTTP ${status}`)
    this.name = 'PublicFileAccessError'
  }
}

export interface PublicFileAccessState {
  revision: number
  revoked: boolean
  blobs: string[]
}

/** Internal publisher client. The caller supplies a dedicated public-file-access service token. */
export class PublicFileAccessClient {
  constructor (
    private readonly endpoint: string,
    private readonly token: string,
    private readonly timeoutMs = 10000
  ) {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error('Invalid request timeout')
  }

  async state (workspace: WorkspaceUuid, linkId: string): Promise<PublicFileAccessState> {
    const response = await fetch(this.url(workspace, linkId), {
      headers: { Authorization: `Bearer ${this.token}` },
      signal: AbortSignal.timeout(this.timeoutMs),
      redirect: 'error'
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      throw new PublicFileAccessError(response.status)
    }
    const state = (await response.json()) as PublicFileAccessState
    if (
      !Number.isSafeInteger(state.revision) ||
      state.revision < 0 ||
      typeof state.revoked !== 'boolean' ||
      !Array.isArray(state.blobs) ||
      !state.blobs.every((blob) => typeof blob === 'string')
    ) {
      throw new Error('Invalid registry state')
    }
    return state
  }

  private url (workspace: WorkspaceUuid, linkId: string): string {
    return concatLink(this.endpoint, `/internal/public-links/${segment(workspace)}/${segment(linkId)}`)
  }

  async replace (workspace: WorkspaceUuid, linkId: string, revision: number, blobs: string[]): Promise<void> {
    await this.request('PUT', workspace, linkId, { revision, blobs })
  }

  async revoke (workspace: WorkspaceUuid, linkId: string, revision: number): Promise<void> {
    await this.request('DELETE', workspace, linkId, { revision })
  }

  private async request (
    method: 'PUT' | 'DELETE',
    workspace: WorkspaceUuid,
    linkId: string,
    body: { revision: number, blobs?: string[] }
  ): Promise<void> {
    if (!Number.isSafeInteger(body.revision) || body.revision < 1) throw new Error('Invalid revision')
    const response = await fetch(this.url(workspace, linkId), {
      method,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
      redirect: 'error'
    })
    await response.body?.cancel()
    if (response.status !== 204) throw new PublicFileAccessError(response.status)
  }
}

function segment (value: string): string {
  if (typeof value !== 'string' || value === '' || value === '.' || value === '..') {
    throw new Error('Invalid path segment')
  }
  return encodeURIComponent(value)
}
