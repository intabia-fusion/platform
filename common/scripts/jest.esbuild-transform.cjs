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
// See the License for the specific language governing permissions and
// limitations under the License.

const esbuild = require('esbuild')

// @platformatic/kafka and its ESM dependencies cannot be loaded by Jest's CJS runtime.
// Transform them with esbuild, which also turns import.meta and dynamic imports into CJS forms.
module.exports = {
  process (sourceText, sourcePath) {
    const result = esbuild.transformSync(sourceText, {
      loader: 'js',
      format: 'cjs',
      target: 'node24',
      sourcefile: sourcePath,
      sourcemap: 'inline',
      supported: { 'dynamic-import': false }
    })
    return { code: result.code }
  }
}
