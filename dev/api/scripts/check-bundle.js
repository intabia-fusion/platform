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

'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const ts = require('typescript')

const bundle = path.resolve(__dirname, '../bundle')
const requireBundle = createRequire(path.join(bundle, 'package.json'))
const pkg = requireBundle('./package.json')
const lock = requireBundle('./package-lock.json')

assert.equal(pkg.exports['./model'], undefined)
assert.equal(pkg.dependencies.toposort, undefined)
assert.equal(pkg.dependencies['@hcengineering/model'], undefined)
assert.equal(Object.keys(lock.packages).some((name) => name.endsWith('/toposort')), false)
for (const [subpath, entry] of Object.entries(pkg.exports)) {
  if (subpath.includes('*')) continue
  const specifier = pkg.name + subpath.slice(1)
  if (entry === null) {
    assert.throws(() => requireBundle(specifier), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' })
  } else {
    assert.equal('createModel' in requireBundle(specifier), false)
  }
}
assert.throws(() => requireBundle(`${pkg.name}/tracker/model/types`), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' })

const temporaryDir = fs.mkdtempSync(path.join(bundle, '.check-bundle-'))
try {
  const fixture = path.join(temporaryDir, 'types.ts')
  fs.writeFileSync(fixture, `
import type { Issue } from '${pkg.name}/tracker'
import type { ToDo } from '${pkg.name}/time'
import type { Employee, Person } from '${pkg.name}/contact'
import type { Ref } from '${pkg.name}/core'

declare const issue: Issue
const estimation: number = issue.estimation
const assignee: Ref<Person> | null = issue.assignee

declare const todo: ToDo
const title: string = todo.title
const workslots: number = todo.workslots

declare const employee: Employee
const active: boolean = employee.active

// @ts-expect-error model registration is private to the monorepo
import type { TIssue } from '${pkg.name}/tracker/model/types'
// @ts-expect-error model classes are types in the SDK
import { TIssue } from '${pkg.name}/tracker'
// @ts-expect-error issue estimation must retain its numeric type
const invalid: string = issue.estimation
`)
  const program = ts.createProgram([fixture], {
    module: ts.ModuleKind.Node16,
    target: ts.ScriptTarget.ESNext,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: []
  })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: () => bundle,
    getCanonicalFileName: (file) => file,
    getNewLine: () => '\n'
  }))
} finally {
  fs.rmSync(temporaryDir, { recursive: true, force: true })
}

console.log('SDK runtime and model types verified')
