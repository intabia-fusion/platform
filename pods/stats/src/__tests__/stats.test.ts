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

import {
  type AccountUuid,
  type Metrics,
  readOnlyGuestAccountUuid,
  systemAccountUuid,
  type WorkspaceUuid
} from '@hcengineering/core'
import type { Token } from '@hcengineering/server-token'
import { isServiceReporter } from '../stats'

const workspace = '123e4567-e89b-12d3-a456-426614174001' as WorkspaceUuid
const guest = '123e4567-e89b-12d3-a456-426614174000' as AccountUuid

describe('isServiceReporter', () => {
  it('accepts a pod service token', () => {
    const token: Token = { account: systemAccountUuid, workspace, extra: { service: 'transactor' } }
    expect(isServiceReporter(token)).toBe(true)
  })

  it('refuses guest links that carry a pod name', () => {
    const publicLink = { account: guest, workspace, extra: { service: 'transactor', linkId: 'link-1', guest: 'true' } }
    const oldLoveLink = {
      account: readOnlyGuestAccountUuid,
      workspace,
      extra: { service: 'love', meetingId: 'meeting-1', workspaceUrl: 'ws-url' }
    }

    expect(isServiceReporter(publicLink)).toBe(false)
    expect(isServiceReporter(oldLoveLink)).toBe(false)
  })
})

describe('analytics', () => {
  it('includes only operation parameters for tx with child measurements', async () => {
    const Router = (await import('koa-router')).default
    const Koa = (await import('koa')).default
    const { MeasureMetricsContext } = await import('@hcengineering/core')
    const { generateToken } = await import('@hcengineering/server-token')
    const { serveStats } = await import('../stats')
    const routes: Record<string, any> = {}
    const get = jest.spyOn(Router.prototype, 'get').mockImplementation(function (this: any, path: any, handler: any) {
      routes[`GET ${path}`] = handler
      return this
    })
    const put = jest.spyOn(Router.prototype, 'put').mockImplementation(function (this: any, path: any, handler: any) {
      routes[`PUT ${path}`] = handler
      return this
    })
    const listen = jest.spyOn(Koa.prototype, 'listen').mockReturnValue({ close: jest.fn() } as any)
    let close: (() => void) | undefined
    const on = jest.spyOn(process, 'on').mockImplementation(((event: string, listener: () => void) => {
      if (event === 'SIGTERM') close = listener
      return process
    }) as typeof process.on)
    const previousSecret = process.env.SERVER_SECRET
    process.env.SERVER_SECRET = 'test-secret'
    try {
      serveStats(new MeasureMetricsContext('test', {}))
      on.mockRestore()
      const token = generateToken(systemAccountUuid, workspace, { service: 'tool' })
      const metric = (params: any = {}, measurements: any = {}): Metrics => ({
        operations: 12,
        value: 24,
        namedParams: {},
        params,
        measurements
      })
      const value = { operations: 12, value: 24 }
      const response = { writeHead: jest.fn(), end: jest.fn(), setHeader: jest.fn() }
      await routes['PUT /api/v1/statistics']({
        headers: { authorization: `Bearer ${token}` },
        query: { name: 'test' },
        res: response,
        request: {
          body: {
            stats: metric(
              {},
              {
                '🧨 tx': metric({ operation: { 'v1-create': value }, source: { user: value } }, { child: metric() }),
                other: metric({ operation: { hidden: value } }, { child: metric() })
              }
            )
          }
        }
      })
      const request: any = { headers: { authorization: `Bearer ${token}` }, query: {}, res: response }
      routes['GET /api/v1/analytics'](request)
      expect(request.body.entries.map((entry: any) => entry.path).sort()).toEqual(
        ['other/child', '🧨 tx/child', '🧨 tx/operation=v1-create'].sort()
      )
    } finally {
      close?.()
      on.mockRestore()
      if (previousSecret === undefined) delete process.env.SERVER_SECRET
      else process.env.SERVER_SECRET = previousSecret
      get.mockRestore()
      put.mockRestore()
      listen.mockRestore()
    }
  })
})
