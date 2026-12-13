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

import { Analytics } from '@hcengineering/analytics'
import { configureAnalytics, createOpenTelemetryMetricsContext, SplitLogger } from '@hcengineering/analytics-service'
import { generateId, newMetrics, type Tx } from '@hcengineering/core'
import { getPlatformQueue } from '@hcengineering/kafka'
import { setMetadata } from '@hcengineering/platform'
import serverClient from '@hcengineering/server-client'
import {
  initStatisticsContext,
  QueueTopic,
  QueueWorkspaceEvent,
  type QueueWorkspaceMessage
} from '@hcengineering/server-core'
import serverToken from '@hcengineering/server-token'
import { join } from 'path'
import { readFileSync } from 'fs'
import {
  registerAdapterFactory,
  registerDestroyFactory,
  registerServerPlugins,
  registerStringLoaders,
  registerTxAdapterFactory
} from '@hcengineering/server-pipeline'
import { createPostgreeDestroyAdapter, createPostgresAdapter, createPostgresTxAdapter } from '@hcengineering/postgres'

import { Worker } from './worker'
import config from './config'

async function main (): Promise<void> {
  configureAnalytics(config.ServiceId, process.env.VERSION ?? '0.7.0')
  const ctx = initStatisticsContext(config.ServiceId, {
    factory: () =>
      createOpenTelemetryMetricsContext(
        config.ServiceId,
        {},
        {},
        newMetrics(),
        new SplitLogger(config.ServiceId, {
          root: join(process.cwd(), 'logs'),
          enableConsole: (process.env.ENABLE_CONSOLE ?? 'true') === 'true'
        })
      )
  })

  Analytics.setTag('application', config.ServiceId)

  registerServerPlugins()
  registerStringLoaders()

  setMetadata(serverToken.metadata.Secret, config.Secret)
  setMetadata(serverToken.metadata.Service, config.ServiceId)
  setMetadata(serverClient.metadata.Endpoint, config.AccountsUrl)

  registerTxAdapterFactory('postgresql', createPostgresTxAdapter, true)
  registerAdapterFactory('postgresql', createPostgresAdapter, true)
  registerDestroyFactory('postgresql', createPostgreeDestroyAdapter, true)

  const queue = getPlatformQueue(config.ServiceId, config.QueueRegion)
  const model = JSON.parse(readFileSync(process.env.MODEL_JSON ?? 'model.json').toString()) as Tx[]
  const worker = new Worker(ctx, model)

  const consumer = queue.createBatchConsumer<Tx>(
    ctx,
    QueueTopic.Tx,
    queue.getClientId(),
    async (ctx, messages) => {
      for (const queueMessage of messages) {
        try {
          const ws = queueMessage.workspace
          const tx = queueMessage.value

          await worker.tx(ctx, ws, tx)
        } catch (e) {
          console.error(e)
          throw e
        }
      }
    },
    { batchSize: 100, batchTimeout: 100 }
  )

  // Own group per process, like the transactor: every replica holds its own workspace cache.
  const wsConsumer = queue.createConsumer<QueueWorkspaceMessage>(
    ctx,
    QueueTopic.Workspace,
    `${queue.getClientId()}-${generateId()}`,
    async (ctx, queueMessage) => {
      const type = queueMessage.value.type
      if (
        type === QueueWorkspaceEvent.Restored ||
        type === QueueWorkspaceEvent.Upgraded ||
        type === QueueWorkspaceEvent.Deleted
      ) {
        ctx.info('dropping cached workspace', { workspace: queueMessage.workspace, type })
        await worker.dropWorkspace(queueMessage.workspace)
      }
    }
  )

  const shutdown = (): void => {
    void Promise.all([consumer.close(), wsConsumer.close()]).then(() => {
      process.exit()
    })
  }

  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  process.on('uncaughtException', (error: any) => {
    ctx.error('Uncaught exception', { error })
  })
  process.on('unhandledRejection', (error: any) => {
    ctx.error('Unhandled rejection', { error })
  })
}

void main().catch((err) => {
  console.error(err)
})
