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

import { type WorkspaceUuid } from '@hcengineering/core'
import { PublicFileAccessError, type PublicFileAccessClient, type PublicFileAccessState } from '@hcengineering/datalake'

/** Returns true when this link id is permanently revoked. */
export async function syncPublicFiles (
  client: Pick<PublicFileAccessClient, 'state' | 'replace' | 'revoke'>,
  workspace: WorkspaceUuid,
  linkId: string,
  readFiles: () => Promise<string[] | undefined>,
  advanceRevision: boolean,
  initialState?: PublicFileAccessState
): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    // Read the revision first so a conflict forces a fresh snapshot of the document.
    const state = attempt === 1 && initialState !== undefined ? initialState : await client.state(workspace, linkId)
    if (state.revoked) return true
    const files = await readFiles()
    if (files === undefined) {
      await client.revoke(workspace, linkId, state.revision + 1)
      return true
    }
    // A document write must fence delayed publishers even if the registry already matches.
    if (!advanceRevision && JSON.stringify(state.blobs.sort()) === JSON.stringify(files)) return false
    try {
      await client.replace(workspace, linkId, state.revision + 1, files)
      return false
    } catch (err) {
      if (!(err instanceof PublicFileAccessError) || err.status !== 409 || attempt === 3) throw err
    }
  }
}
