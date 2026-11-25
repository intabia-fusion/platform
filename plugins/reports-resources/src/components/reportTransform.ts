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

export async function runReportTransform (
  script: string,
  queryData: Record<string, unknown>,
  context: { asOf: number, timeZone: string },
  signal?: AbortSignal
): Promise<unknown> {
  signal?.throwIfAborted()
  const worker = new Worker(new URL('./reportTransformWorker.ts', import.meta.url))
  return await new Promise((resolve, reject) => {
    const abort = (): void => {
      cleanup()
      reject(signal?.reason)
    }
    const cleanup = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      worker.terminate()
    }
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error('Transform exceeded time limit'))
    }, 5000)
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = (event: MessageEvent<{ value?: unknown, error?: string }>) => {
      cleanup()
      if (event.data.error !== undefined) reject(new Error(event.data.error))
      else resolve(event.data.value)
    }
    worker.onerror = (event) => {
      cleanup()
      reject(new Error(event.message))
    }
    try {
      worker.postMessage({ script, queryData, context })
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}
