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
import { getQuickJS, type QuickJSHandle } from '@tootallnate/quickjs-emscripten'

export async function runReportTransformRuntime (
  script: string,
  queryData: Record<string, unknown>,
  context: { asOf: number, timeZone: string }
): Promise<unknown> {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: context.timeZone, year: 'numeric', month: '2-digit' })
  const input = JSON.stringify(queryData, (key, value: unknown) => {
    if (
      value === undefined ||
      typeof value === 'function' ||
      typeof value === 'symbol' ||
      typeof value === 'bigint' ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw new Error('Input must contain only JSON values')
    }
    return value
  })
  if (input.length > 8 * 1024 * 1024) throw new Error('Transform input exceeds 8388608 characters')
  if (!Number.isFinite(context.asOf)) throw new Error('Invalid transform input')
  const quickJS = await getQuickJS()
  const runtime = quickJS.newRuntime()
  runtime.setMemoryLimit(32 * 1024 * 1024)
  runtime.setMaxStackSize(512 * 1024)
  const deadline = Date.now() + 2000
  runtime.setInterruptHandler(() => Date.now() >= deadline)
  const vm = runtime.newContext()
  try {
    const month = vm.newFunction('month', (value) => {
      if (vm.typeof(value) !== 'number') return vm.undefined
      const time = vm.getNumber(value)
      if (!Number.isFinite(time) || Math.abs(time) > 8640000000000000) return vm.undefined
      const parts = formatter.formatToParts(time)
      return vm.newString(
        `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`
      )
    })
    vm.setProp(vm.global, '__month', month)
    month.dispose()
    const setup = vm.evalCode(
      `(() => {
      globalThis.Date = undefined; Math.random = undefined;
      const parse = JSON.parse, stringify = JSON.stringify, finite = Number.isFinite, PromiseType = Promise;
      const descriptor = Object.getOwnPropertyDescriptor, slice = Function.call.bind(String.prototype.slice);
      return {
        run: (fn, input, asOf, timeZone, month) => {
          const value = fn(parse(input), { asOf, timeZone, month });
          if (value instanceof PromiseType) throw new TypeError('Async results are not supported');
          const output = stringify(value, (key, item) => {
            if (typeof item === 'undefined' || typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint' || (typeof item === 'number' && !finite(item))) throw new TypeError('Result must contain only JSON values');
            return item;
          });
          if (output.length > 1048576) throw new RangeError('Result exceeds output limit');
          return output;
        },
        describe: error => {
          if (typeof error === 'string') return slice(error, 0, 4096);
          if (error === null || typeof error !== 'object') return 'Transform failed';
          try {
            const message = descriptor(error, 'message')?.value;
            const stack = descriptor(error, 'stack')?.value;
            return (typeof message === 'string' ? slice(message, 0, 1024) : 'Transform failed') + (typeof stack === 'string' ? '\\n' + slice(stack, 0, 3072) : '');
          } catch { return 'Transform failed'; }
        }
      };
    })()`,
      'setup.js'
    )
    if (setup.error !== undefined) {
      setup.error.dispose()
      throw new Error('Transform setup failed')
    }
    const run = vm.getProp(setup.value, 'run')
    const describe = vm.getProp(setup.value, 'describe')
    setup.value.dispose()
    try {
      const throwError = (error: QuickJSHandle): never => {
        const description = vm.callFunction(describe, vm.undefined, error)
        error.dispose()
        if (description.error !== undefined) {
          description.error.dispose()
          throw new Error('Transform failed or exceeded time limit')
        }
        const message = vm.getString(description.value)
        description.value.dispose()
        throw new Error(message)
      }
      const program = vm.evalCode(script, 'transform.js')
      if (program.error !== undefined) return throwError(program.error)
      program.value.dispose()
      const fn = vm.getProp(vm.global, 'transform')
      const inputHandle = vm.newString(input)
      const asOf = vm.newNumber(context.asOf)
      const timeZone = vm.newString(context.timeZone)
      const monthHandle = vm.getProp(vm.global, '__month')
      const result = vm.callFunction(run, vm.undefined, fn, inputHandle, asOf, timeZone, monthHandle)
      fn.dispose()
      inputHandle.dispose()
      asOf.dispose()
      timeZone.dispose()
      monthHandle.dispose()
      if (result.error !== undefined) return throwError(result.error)
      const output = vm.getString(result.value)
      result.value.dispose()
      return JSON.parse(output) as unknown
    } finally {
      run.dispose()
      describe.dispose()
    }
  } finally {
    vm.dispose()
    runtime.dispose()
  }
}
