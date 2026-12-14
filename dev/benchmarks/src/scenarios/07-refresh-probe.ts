/**
  Copyright © 2026 Intabia Fusion.

  Licensed under the Eclipse Public License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License. You may
  obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

  See the License for the specific language governing permissions and
  limitations under the License.
*/

// Counts actual client connection events after a transactor disruption.
// --count N --prefix co --disrupt "docker restart sanity-transactor0-1"
import { readFileSync } from 'node:fs'
import { ClientConnectEvent } from '@hcengineering/core'

import type { BenchConfig } from '../config'
import { connectLive, boundedConnect, disrupt, closeAll, type LiveClient } from '../live'

const DEFAULT_DISRUPT = 'docker kill sanity-transactor0-1 && docker start sanity-transactor0-1'
const sleep = async (ms: number): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, ms)) }

export interface RefreshProbeResult { connected: number, reconnected: number, refreshed: number, upgraded: number, unconfirmed: number }

export function summarizeRefresh (events: ClientConnectEvent[][]): Omit<RefreshProbeResult, 'connected'> {
  let reconnected = 0
  let refreshed = 0
  let upgraded = 0
  let unconfirmed = 0
  for (const list of events) {
    if (list.includes(ClientConnectEvent.Refresh)) refreshed++
    if (list.includes(ClientConnectEvent.Reconnected)) reconnected++
    if (list.includes(ClientConnectEvent.Upgraded)) upgraded++
    if (!list.some((event) => [ClientConnectEvent.Refresh, ClientConnectEvent.Reconnected, ClientConnectEvent.Upgraded].includes(event))) unconfirmed++
  }
  return { reconnected, refreshed, upgraded, unconfirmed }
}

function loadPairs (cfg: BenchConfig): Array<{ email: string, workspace: string }> {
  if (cfg.manifest !== undefined) {
    const manifest = JSON.parse(readFileSync(cfg.manifest, 'utf8')) as Record<string, string[]>
    const pairs: Array<{ email: string, workspace: string }> = []
    for (const [ws, users] of Object.entries(manifest)) {
      for (const email of users) pairs.push({ email, workspace: ws })
    }
    return pairs
  }
  return Array.from({ length: cfg.count }, (_, k) => {
    const i = cfg.startIdx + k
    return { email: `${cfg.prefix}${i}`, workspace: `${cfg.prefix}ws${i}` }
  })
}

export async function runRefreshProbe (cfg: BenchConfig): Promise<RefreshProbeResult> {
  const pairs = loadPairs(cfg)
  const clients = (await Promise.all(pairs.map(async (pair) => {
    const events: ClientConnectEvent[] = []
    try {
      const c = await boundedConnect(connectLive(cfg, {
        email: pair.email,
        workspace: pair.workspace,
        connectionTimeout: 30000,
        onConnect: async (event) => { events.push(event) }
      }))
      return { c, events }
    } catch {
      return null
    }
  }))).filter((item): item is { c: LiveClient, events: ClientConnectEvent[] } => item !== null)
  console.log(`connected ${clients.length}/${pairs.length}`)
  if (clients.length === 0) throw new Error('No clients connected')
  try {
    clients.forEach((item) => { item.events.length = 0 })
    const disruptCmd = cfg.disruptCmd ?? DEFAULT_DISRUPT
    console.log(`disrupt: ${disruptCmd}`)
    await disrupt(disruptCmd)
    await sleep(25000)
    const result = { connected: clients.length, ...summarizeRefresh(clients.map((item) => item.events)) }
    console.log(`REFRESH-PROBE connected=${result.connected} reconnected=${result.reconnected} refreshed=${result.refreshed} upgraded=${result.upgraded} unconfirmed=${result.unconfirmed}`)
    return result
  } finally {
    await closeAll(clients)
  }
}
