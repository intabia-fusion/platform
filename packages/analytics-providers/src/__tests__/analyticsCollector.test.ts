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

import { AnalyticEventType } from '@hcengineering/analytics-collector'
import { AnalyticsCollectorProvider } from '../analyticsCollector'

jest.mock('@hcengineering/presentation', () => ({ __esModule: true, default: { metadata: { Token: 'token' } } }))
jest.mock('../utils', () => ({ collectEventMetadata: jest.fn(() => ({ url: 'private' })) }))

describe('slow UI operations', () => {
  it('emits bounded duration events while retaining metric aggregates', () => {
    const provider = new AnalyticsCollectorProvider()
    ;(provider as any).data = { secret: 'private', metric: 'overwritten' }
    provider.handleMetric('client.find.duration', 99, { op: 'findAll', _class: 'contact:class:Person' })
    provider.handleMetric('client.find.duration', 100, {
      op: 'findAll',
      _class: 'contact:class:Person',
      query: 'secret'
    })
    provider.handleMetric('client.tx.duration', 125, { op: 'tx', _class: 'core:class:TxCreateDoc' })
    provider.handleMetric('client.ws.latency_ms', 200, { op: 'secret' })
    provider.handleMetric('client.ws.sent', 200, { op: 'secret' })
    provider.handleMetric('client.find.duration', 150, { op: 'private', _class: { secret: 'private' } })

    const events = (provider as any).events
    expect(events).toHaveLength(3)
    expect(events[0].event).toBe(AnalyticEventType.CustomEvent)
    expect(events[0].properties).toEqual({
      event: 'slow_ui_operation',
      metric: 'client.find.duration',
      duration_ms: 100,
      operation: 'findAll',
      _class: 'contact:class:Person',
      analytics_collector: true,
      $anonymous_id: '',
      $is_identified: false
    })
    expect(events[1].properties).toMatchObject({ metric: 'client.tx.duration', duration_ms: 125, operation: 'tx' })
    expect(events[2].properties).not.toHaveProperty('operation')
    expect(events[2].properties).not.toHaveProperty('_class')
    ;(provider as any).drainMetrics()
    const metrics = events.filter((event: any) => event.event === AnalyticEventType.Metric)
    expect(metrics).toHaveLength(6)
    expect(metrics[1].properties).toMatchObject({
      value: 100,
      count: 1,
      min: 100,
      max: 100,
      labels: { query: 'secret' }
    })
  })
})
