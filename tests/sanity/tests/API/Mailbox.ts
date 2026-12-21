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

import { Admin, Consumer, MessagesStreamFallbackModes, MessagesStreamModes } from '@platformatic/kafka'
import net from 'net'

export interface Letter {
  to?: string
  subject: string
  text: string
  html: string
}

export interface Mailbox {
  /** Letters to `to` (text containing `part`, if given) seen since the mailbox was opened. */
  letters: (to: string, part?: string) => Letter[]
  /** Waits for the first such letter; throws on timeout. */
  waitFor: (to: string, part?: string, timeoutMs?: number) => Promise<Letter>
  close: () => Promise<void>
}

// Stands deliver no mail: account publishes letters to the notification topic, read here.
// Compose redpanda listens on 19093, the dev stand on 19092; the topic may carry a region
// prefix and a stand postfix (k8s stands: pg.notifications-sanity).
const broker = process.env.MAILBOX_KAFKA_BROKER ?? 'localhost:19093'
const topic = process.env.MAILBOX_TOPIC ?? '^(?:[a-z0-9-]+\\.)?notifications(-.*)?$'

// The k8s Kafka advertises in-cluster pod DNS the host cannot resolve; with-stand-env.sh
// reaches it over a port-forward, so pin connections to the loopback broker.
const brokerUrl = new URL(`tcp://${broker}`)
const loopbackBroker = brokerUrl.hostname === 'localhost' || brokerUrl.hostname === '127.0.0.1'
const socketFactory = loopbackBroker
  ? ({ signal }: { signal: AbortSignal }) =>
      net.connect({ host: brokerUrl.hostname, port: Number(brokerUrl.port), signal })
  : undefined

function sleep (ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function resolveTopics (): Promise<string[]> {
  const admin = new Admin({ clientId: 'sanity-mailbox-admin', bootstrapBrokers: [broker], socketFactory })
  const matcher = topic.startsWith('^') ? new RegExp(topic) : undefined
  try {
    const deadline = Date.now() + 5000
    while (true) {
      const all = await admin.listTopics()
      const matched = all.filter((t) => (matcher !== undefined ? matcher.test(t) : t === topic))
      if (matched.length > 0) return matched
      if (Date.now() >= deadline) {
        throw new Error(`Mailbox topic ${topic} not found at ${broker}`)
      }
      await sleep(100)
    }
  } finally {
    await admin.close()
  }
}

/** Starts reading at the end of the topic, so open it before the action that sends the letter. */
export async function openMailbox (): Promise<Mailbox> {
  const topics = await resolveTopics()
  const consumer = new Consumer({
    clientId: 'sanity-mailbox',
    groupId: `sanity-mailbox-${Date.now()}-${Math.random()}`,
    bootstrapBrokers: [broker],
    socketFactory
  })
  const seen: Letter[] = []
  let stream
  try {
    stream = await consumer.consume({
      topics,
      mode: MessagesStreamModes.LATEST,
      fallbackMode: MessagesStreamFallbackModes.LATEST,
      autocommit: false
    })
  } catch (err) {
    await consumer.close().catch(() => {})
    throw new Error(`Mailbox cannot reach Kafka at ${broker}: ${(err as Error).message}`)
  }
  stream.on('data', (message) => {
    if (message.value == null) return
    const parsed = JSON.parse(message.value.toString())
    if (parsed?.type === 'email' && parsed.data != null) seen.push(parsed.data as Letter)
  })
  const streamError = new Promise<never>((_resolve, reject) => {
    stream.once('error', reject)
  })
  void streamError.catch(() => {})

  // The group joins in consume(); wait until each assigned partition has its starting offset.
  const deadline = Date.now() + 10000
  while (stream.offsetsToFetch.size === 0 && stream.offsetsCommitted.size === 0) {
    if (Date.now() >= deadline) {
      await stream.close().catch(() => {})
      await consumer.close().catch(() => {})
      throw new Error(`Mailbox cannot reach Kafka at ${broker}: offsets were not resolved`)
    }
    await sleep(10)
  }

  const letters = (to: string, part?: string): Letter[] =>
    seen.filter((l) => l.to === to && (part === undefined || l.text.includes(part)))

  return {
    letters,
    waitFor: async (to, part, timeoutMs = 30000) => {
      const end = Date.now() + timeoutMs
      while (Date.now() < end) {
        const found = letters(to, part)
        if (found.length > 0) return found[0]
        await sleep(200)
      }
      throw new Error(`No letter to ${to} in topic ${topic} at ${broker} within ${timeoutMs}ms`)
    },
    close: async () => {
      await stream.close()
      await consumer.close()
    }
  }
}
