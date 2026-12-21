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

import { QueueTopic, getRegionTopic } from '@hcengineering/server-core'
import type * as tls from 'tls'

export type QueueBackend = 'kafkajs' | 'platformatic'

export interface QueueConfig {
  postfix: string // a topic prefix to be used do distinguish between staging and production topics in same broker
  brokers: string[]
  clientId: string
  region: string

  ssl?: tls.ConnectionOptions | boolean
}

/**
 * Query config parser in the form of 'brokers;clientId'
 * brokers are comma separated
 */
export function parseQueueConfig (config: string, serviceId: string, region: string): QueueConfig {
  const [brokers, postfix] = config.split(';')
  return {
    postfix: postfix ?? '', // Empty by default
    brokers: brokers.split(','),
    clientId: serviceId,
    region
  }
}

// Partitions a topic is created with; Tx and OnlineUserTx follow the createTopics argument.
export const TOPIC_PARTITIONS: Record<string, number> = {
  [QueueTopic.Tx]: 10,
  [QueueTopic.OnlineUserTx]: 10,
  [QueueTopic.Fulltext]: 5,
  [QueueTopic.Workspace]: 1,
  [QueueTopic.Users]: 1,
  [QueueTopic.Process]: 1,
  [QueueTopic.AIQueue]: 10,
  [QueueTopic.TranscriptionQueue]: 10,
  [QueueTopic.UserNotifications]: 10,
  [QueueTopic.HeldNotifications]: 10,
  [QueueTopic.NotificationQueue]: 2,
  [QueueTopic.LoveQueue]: 1,
  [QueueTopic.CrmQueue]: 1,
  [QueueTopic.BillingUsage]: 1,
  [QueueTopic.WorkspaceWakeup]: 1
}

export function resolveSubscription (
  topic: QueueTopic | string,
  groupId: string,
  postfix: string,
  ownRegion: string,
  regions?: string[]
): { topics: string[], groupId: string, partitions: number } {
  const topicId = (t: QueueTopic | string, region: string): string => `${getRegionTopic(t, region)}${postfix}`
  const partitions = TOPIC_PARTITIONS[topic] ?? 1
  // With regions the single consumer spans the topic of every listed region, so the group is named
  // by topic and groupId without a region; the own-region case keeps the historical
  // `${topicId}-${groupId}` scheme. An empty region list means the own region.
  return regions !== undefined && regions.length > 0
    ? {
        topics: regions.map((r) => topicId(topic, r)),
        groupId: `${topic}-${groupId}${postfix}`,
        partitions
      }
    : { topics: [topicId(topic, ownRegion)], groupId: `${topicId(topic, ownRegion)}-${groupId}`, partitions }
}

export function intEnv (name: string, def: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return def
  const v = parseInt(raw, 10)
  return Number.isFinite(v) ? v : def
}
