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

import core from '@hcengineering/core'
import { initModel } from '../index'

describe('initModel', () => {
  const originalDbUrl = process.env.DB_URL
  const adapter = { upload: jest.fn(), close: jest.fn() }
  const storage = { make: jest.fn() }
  const logger = { log: jest.fn(), error: jest.fn() }
  const progress = jest.fn()

  beforeEach(() => {
    process.env.DB_URL = 'postgres://test'
    jest.clearAllMocks()
  })

  afterAll(() => {
    if (originalDbUrl === undefined) delete process.env.DB_URL
    else process.env.DB_URL = originalDbUrl
  })

  it('validates model transactions without serializing them', async () => {
    const tx = {
      objectSpace: core.space.Model,
      toJSON: () => {
        throw new Error('serialized')
      }
    }
    const stringify = jest.spyOn(JSON, 'stringify')
    try {
      await initModel({} as any, 'workspace' as any, [tx as any], adapter as any, storage as any, logger, progress)
      expect(stringify).not.toHaveBeenCalled()
    } finally {
      stringify.mockRestore()
    }
    expect(adapter.upload).toHaveBeenCalledTimes(1)
    expect(progress.mock.calls.map(([value]) => value)).toEqual([30, 60, 100])
  })

  it('rejects transactions outside model space', async () => {
    await expect(
      initModel(
        {} as any,
        'workspace' as any,
        [{ objectSpace: 'other' } as any],
        adapter as any,
        storage as any,
        logger,
        progress
      )
    ).rejects.toThrow('Model txes must target only core.space.Model')
    expect(adapter.upload).not.toHaveBeenCalled()
  })

  it('requires DB_URL', async () => {
    delete process.env.DB_URL
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit')
    })
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(
        initModel({} as any, 'workspace' as any, [], adapter as any, storage as any, logger, progress)
      ).rejects.toThrow('exit')
      expect(exit).toHaveBeenCalledWith(1)
    } finally {
      exit.mockRestore()
      error.mockRestore()
    }
  })
})
