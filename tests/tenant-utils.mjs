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
import { spawn } from 'node:child_process'
import { openSync, closeSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function positiveInt (name, fallback) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`)
  return value
}

export async function parallel (items, limit, task) {
  let next = 0
  let failure
  await Promise.all(Array.from({ length: Math.min(items.length, limit) }, async () => {
    while (next < items.length && failure === undefined) {
      const item = items[next++]
      try { await task(item) } catch (error) { failure = error }
    }
  }))
  if (failure !== undefined) throw failure
}

export function tool (...args) {
  return runTool(args)
}

export function runTool (args, log) {
  return new Promise((resolve, reject) => {
    const fd = log === undefined ? undefined : openSync(log, 'a')
    const child = spawn(process.execPath, [fileURLToPath(new URL('./tool-pg.mjs', import.meta.url)), ...args], { stdio: fd === undefined ? 'inherit' : ['ignore', fd, fd] })
    child.on('error', reject)
    child.on('close', (code, signal) => {
      if (fd !== undefined) closeSync(fd)
      if (code === 0) resolve()
      else reject(new Error(`tool-pg failed: ${signal ?? code}`))
    })
  })
}
