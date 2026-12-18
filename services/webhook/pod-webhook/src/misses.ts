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

import type { ApiKeyCheck } from '@hcengineering/account-client'
import core, {
  AccountRole,
  concatLink,
  TxFactory,
  generateId,
  type AccountUuid,
  type MeasureContext,
  type Ref,
  type WorkspaceMemberInfo,
  type WorkspaceUuid
} from '@hcengineering/core'
import setting, { type WebhookMissReason, type WebhookMissEntry, type WebhookMissHistory } from '@hcengineering/setting'
import type { TransactorTarget } from './workspaceClient'

const MAX_IN_FLIGHT = 2
const MAX_PENDING = 100
export const MISS_TIMEOUT_MS = 3000

function preview (body: unknown): string {
  try {
    // Compact output avoids quadratic indentation on a deeply nested 1 MB input.
    const json = JSON.stringify(body) ?? 'null'
    return json.length > 8192 ? json.slice(0, 8192) + '…' : json
  } catch {
    return '"[body unavailable]"'
  }
}

function historyId (keyId: string): Ref<WebhookMissHistory> {
  return `webhook-misses:${keyId}` as Ref<WebhookMissHistory>
}

async function requestJson (
  target: TransactorTarget,
  workspace: WorkspaceUuid,
  path: string,
  signal: AbortSignal,
  body?: unknown
): Promise<any> {
  const response = await fetch(concatLink(target.transactorUrl, `/api/v1/${path}/${workspace}`), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${target.token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`transactor HTTP ${response.status}`)
  }
  const value = (await response.json()) as any
  if (value?.error != null) throw new Error('transactor rejected diagnostic')
  return value?.dataType === 'TotalArray' ? value.value : value
}

async function findDoc (
  target: TransactorTarget,
  workspace: WorkspaceUuid,
  _class: string,
  query: object,
  signal: AbortSignal
): Promise<any> {
  const rows = await requestJson(target, workspace, 'find-all', signal, {
    _class,
    query,
    options: { limit: 1 }
  })
  return rows?.[0]
}

function sameMembers (current: unknown, expected: AccountUuid[]): boolean {
  return (
    Array.isArray(current) &&
    current.length === expected.length &&
    [...current].sort((a, b) => String(a).localeCompare(String(b))).every((member, index) => member === expected[index])
  )
}

async function ownerMembers (
  accountsUrl: string,
  target: TransactorTarget,
  signal: AbortSignal
): Promise<AccountUuid[]> {
  const response = await fetch(accountsUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${target.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'getWorkspaceMembers', params: {} }),
    signal
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`accounts HTTP ${response.status}`)
  }
  const data = (await response.json()) as { result?: WorkspaceMemberInfo[], error?: unknown }
  if (data.error != null || !Array.isArray(data.result)) throw new Error('invalid workspace members')
  return [
    ...new Set(data.result.filter((member) => member.role === AccountRole.Owner).map((member) => member.person))
  ].sort((a, b) => a.localeCompare(b))
}

interface MissWork {
  target: TransactorTarget
  check: ApiKeyCheck
  entry: WebhookMissEntry
}

/** A bounded, abortable best-effort queue. Only the bounded JSON preview is queued. */
export class MissQueue {
  private readonly pending: MissWork[] = []
  private readonly active = new Set<AbortController>()
  private readonly activeKeys = new Set<string>()
  private closed = false

  constructor (
    private readonly ctx: MeasureContext,
    private readonly accountsUrl: string
  ) {}

  enqueue (target: TransactorTarget, check: ApiKeyCheck, body: unknown, reasons: WebhookMissReason[]): void {
    if (this.closed || this.pending.length + this.active.size >= MAX_PENDING) return
    try {
      const entry = {
        id: generateId(),
        receivedOn: Date.now(),
        body: preview(body),
        reasons: reasons.slice(0, 32).map((reason) => ({
          rule: reason.rule.slice(0, 128),
          reason: reason.reason,
          ...(reason.paths === undefined ? {} : { paths: reason.paths.slice(0, 4).map((path) => path.slice(0, 128)) })
        }))
      }
      this.pending.push({ target, check, entry })
      this.pump()
    } catch {
      this.ctx.warn('webhook: failed to prepare unmatched request', { keyId: check.keyId })
    }
  }

  close (): void {
    this.closed = true
    this.pending.length = 0
    for (const controller of this.active) controller.abort()
  }

  private pump (): void {
    while (!this.closed && this.active.size < MAX_IN_FLIGHT && this.pending.length > 0) {
      const index = this.pending.findIndex((work) => !this.activeKeys.has(work.check.workspace))
      if (index < 0) return
      const [work] = this.pending.splice(index, 1)
      const activeKey = work.check.workspace
      this.activeKeys.add(activeKey)
      const controller = new AbortController()
      this.active.add(controller)
      const timer = setTimeout(() => {
        controller.abort()
      }, MISS_TIMEOUT_MS)
      void this.write(work, controller.signal)
        .catch(() => {
          if (!this.closed) this.ctx.warn('webhook: failed to record unmatched request', { keyId: work.check.keyId })
        })
        .finally(() => {
          clearTimeout(timer)
          this.active.delete(controller)
          this.activeKeys.delete(activeKey)
          this.pump()
        })
    }
  }

  private async write ({ target, check, entry }: MissWork, signal: AbortSignal): Promise<void> {
    const { workspace, keyId } = check
    const owners = await ownerMembers(this.accountsUrl, target, signal)
    const space = setting.space.WebhookMissHistory
    const factory = new TxFactory(core.account.System, true)
    let current = await findDoc(target, workspace, core.class.Space, { _id: space }, signal)
    if (current === undefined) {
      const createSpace = factory.createTxCreateDoc(
        setting.class.WebhookMissSpace,
        core.space.Space,
        {
          name: 'Webhook diagnostics',
          description: '',
          private: true,
          archived: false,
          members: owners,
          owners
        },
        space
      )
      const initSpace = factory.createTxApplyIf(
        core.space.Space,
        'webhook-misses-space',
        [],
        [{ _class: core.class.Space, query: { _id: space } }],
        [createSpace],
        'webhook-misses-space'
      )
      await requestJson(target, workspace, 'tx', signal, initSpace)
      current = await findDoc(target, workspace, core.class.Space, { _id: space }, signal)
    }
    if (current?._class !== setting.class.WebhookMissSpace) throw new Error('invalid diagnostic space')
    if (
      current.private !== true ||
      current.archived !== false ||
      !sameMembers(current.members, owners) ||
      !sameMembers(current.owners, owners)
    ) {
      // Replace both lists, including when there are no owners: do not leave former members behind.
      const updateSpace = factory.createTxUpdateDoc(setting.class.WebhookMissSpace, core.space.Space, space, {
        members: owners,
        owners,
        private: true,
        archived: false
      })
      await requestJson(target, workspace, 'tx', signal, updateSpace)
    }
    const id = historyId(keyId)
    const history = await findDoc(
      target,
      workspace,
      setting.class.WebhookMissHistory,
      { _id: id, space, keyId },
      signal
    )
    if (history === undefined) {
      const create = factory.createTxCreateDoc(setting.class.WebhookMissHistory, space, { keyId, entries: [] }, id)
      const init = factory.createTxApplyIf(
        space,
        `webhook-misses:${keyId}`,
        [],
        [{ _class: setting.class.WebhookMissHistory, query: { _id: id } }],
        [create],
        'webhook-misses'
      )
      await requestJson(target, workspace, 'tx', signal, init)
    }
    // The adapter locks the document around $push/$slice, even across concurrent pods.
    const update = factory.createTxUpdateDoc(setting.class.WebhookMissHistory, space, id, {
      $push: { entries: { $each: [entry], $position: 0, $slice: 5 } }
    })
    await requestJson(target, workspace, 'tx', signal, update)
  }
}
