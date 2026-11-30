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

/* eslint-disable @typescript-eslint/no-var-requires -- Jest runs this Node-only test as CommonJS. */
const { execFileSync } = require('child_process')
const { readFileSync } = require('fs')
const { resolve } = require('path')
const { pathToFileURL } = require('url')
const { compile } = require('svelte/compiler')
/* eslint-enable @typescript-eslint/no-var-requires */

const runtime = pathToFileURL(require.resolve('svelte/internal')).href
const discloseVersion = pathToFileURL(require.resolve('svelte/internal/disclose-version')).href

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- This Jest test uses JavaScript.
function compileComponent (source) {
  return compile(source, { generate: 'dom' })
    .js.code.replace('"svelte/internal"', JSON.stringify(runtime))
    .replace('"svelte/internal/disclose-version"', JSON.stringify(discloseVersion))
}

it.each(['edit/SubIssuesSelector.svelte', 'related/RelatedIssueSelector.svelte'])(
  'keeps progress state when the indicator in %s disappears and updates normally',
  (selector) => {
    const source = readFileSync(resolve(__dirname, '../components/issues', selector), 'utf8')
    const tag = source.match(/<ProgressCircle\s+[^>]*\/>/)?.[0]
    expect(tag).toBeDefined()

    const child = compileComponent(`
    <script>
      export let value; export let max; export let size; export let primary; export let oncreate;
      oncreate();
      if (value > max) value = max;
      if (value < 0) value = 0;
      $: globalThis.observed = [value, max];
    </script>
  `)
    const childUrl = `data:text/javascript;base64,${Buffer.from(child).toString('base64')}`
    const parent = compileComponent(`
    <script>
      import ProgressCircle from '${childUrl}';
      export let show = false; export let subIssues = [1]; export let countComplete = 1;
      export let hideImmediately = false;
      function hide() { if (hideImmediately) show = false }
      $: globalThis.state = [show, countComplete, subIssues.length];
    </script>
    {#if show}${tag?.replace('/>', 'oncreate={hide} />')}{/if}
  `)
    const parentUrl = `data:text/javascript;base64,${Buffer.from(parent).toString('base64')}`
    // Svelte runtime is ESM; Jest runs this package as CommonJS.
    const script = `
    import assert from 'node:assert/strict';
    import { flush } from ${JSON.stringify(runtime)};
    globalThis.document = {
      body: { insertBefore(node) { node.parentNode = this }, removeChild() {} },
      createTextNode(data) { return { data } }, createComment(data) { return { data } }
    };
    const { default: Parent } = await import(${JSON.stringify(parentUrl)});
    const parent = new Parent({ target: document.body, props: { hideImmediately: true } });
    parent.$set({ show: true });
    flush();
    assert.deepEqual(globalThis.state, [false, 1, 1]);
    parent.$set({ show: true, hideImmediately: false });
    flush();
    assert.deepEqual(globalThis.observed, [1, 1]);
    parent.$set({ subIssues: [1, 2, 3], countComplete: 2 });
    flush();
    assert.deepEqual(globalThis.observed, [2, 3]);
    parent.$destroy();
  `
    expect(() => execFileSync(process.execPath, ['--input-type=module', '-e', script], { stdio: 'pipe' })).not.toThrow()
  }
)
