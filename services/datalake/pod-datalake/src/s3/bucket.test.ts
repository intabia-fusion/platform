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

import { createBucket } from './bucket'

const ctx: any = {
  with: async (_name: string, _args: unknown, fn: () => unknown) => await fn(),
  warn: jest.fn(),
  error: jest.fn()
}

describe.each(['head', 'get'] as const)('S3 %s errors', (operation) => {
  const client: any = { headBucket: jest.fn(), headObject: jest.fn(), getObject: jest.fn() }
  const method = operation === 'head' ? 'headObject' : 'getObject'

  it.each([
    [{ name: 'NotFound' }],
    [{ name: 'NoSuchKey' }],
    [{ $metadata: { httpStatusCode: 404 } }],
    [{ $metadata: { httpStatusCode: 403 } }]
  ])('treats a missing or inaccessible object as absent: %p', async (error) => {
    client[method].mockRejectedValueOnce(error)
    const bucket = await createBucket(ctx, client, 'bucket')
    await expect(bucket[operation](ctx, 'key')).resolves.toBeNull()
  })

  it.each([[{ name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } }]])(
    'propagates storage failure: %p',
    async (error) => {
      client[method].mockRejectedValueOnce(error)
      const bucket = await createBucket(ctx, client, 'bucket')
      await expect(bucket[operation](ctx, 'key')).rejects.toMatchObject({
        code: 500,
        message: 'Storage request failed'
      })
    }
  )

  it.each([{ name: 'ServiceUnavailable', $metadata: { httpStatusCode: 503 } }, { name: 'TimeoutError' }])(
    'reports unavailable storage: %p',
    async (error) => {
      client[method].mockRejectedValueOnce(error)
      const bucket = await createBucket(ctx, client, 'bucket')
      await expect(bucket[operation](ctx, 'key')).rejects.toMatchObject({
        code: 503,
        message: 'Storage temporarily unavailable'
      })
    }
  )
})
