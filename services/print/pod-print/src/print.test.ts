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
import type { MeasureContext } from '@hcengineering/core'
import puppeteer from 'puppeteer'
import { print } from './print'

jest.mock('./config', () => ({ __esModule: true, default: { PuppeteerArgs: [] } }))
jest.mock('puppeteer', () => ({ __esModule: true, default: { launch: jest.fn() } }))

describe('print page lifecycle', () => {
  const page = {
    on: jest.fn().mockReturnThis(),
    setViewport: jest.fn(),
    goto: jest.fn(),
    screenshot: jest.fn(),
    close: jest.fn()
  }
  const browser = { connected: true, newPage: jest.fn() }
  const ctx = {
    info: jest.fn(),
    with: async (_name: string, _params: object, callback: () => Promise<unknown>) => await callback()
  } as unknown as MeasureContext

  beforeEach(() => {
    jest.clearAllMocks()
    page.setViewport.mockResolvedValue(undefined)
    page.goto.mockResolvedValue(undefined)
    page.screenshot.mockResolvedValue(Buffer.from('image'))
    page.close.mockResolvedValue(undefined)
    browser.newPage.mockResolvedValue(page)
    jest.mocked(puppeteer).launch.mockResolvedValue(browser as never)
  })

  it.each(['setViewport', 'goto'] as const)('closes the page when %s fails', async (method) => {
    const error = new Error(`${method} failed`)
    page[method].mockRejectedValueOnce(error)

    await expect(print(ctx, 'https://example.test', { kind: 'png' })).rejects.toBe(error)
    expect(page.close).toHaveBeenCalledTimes(1)
    expect(page.screenshot).not.toHaveBeenCalled()
  })

  it('closes the page after a successful screenshot', async () => {
    await expect(print(ctx, 'https://example.test', { kind: 'png' })).resolves.toEqual(Buffer.from('image'))
    expect(page.goto).toHaveBeenCalledWith('https://example.test', { waitUntil: ['domcontentloaded', 'networkidle0'] })
    expect(page.close).toHaveBeenCalledTimes(1)
  })
})
