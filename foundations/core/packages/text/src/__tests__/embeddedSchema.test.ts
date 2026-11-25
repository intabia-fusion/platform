/**
 * @jest-environment jsdom
 */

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
import { getSchema } from '@tiptap/core'
import { DOMParser, DOMSerializer } from '@tiptap/pm/model'
import { CommonKit } from '../kits/common-kit'
import { embeddedSchemaExtensions } from '../extensions'

test('preserves embedded blocks without client plugins', () => {
  const schema = getSchema([CommonKit, ...embeddedSchemaExtensions])
  const content = {
    type: 'doc',
    content: [
      { type: 'mermaid', attrs: { language: 'mermaid' }, content: [{ type: 'text', text: 'graph TD\n A-->B' }] },
      {
        type: 'report',
        attrs: {
          source: '{"template":"hello"}',
          reportId: 'one',
          selectedSnapshot: 'snapshot',
          frozenData: '{"title":"Отчёт <b>\"задача\"</b>"}',
          diagramWidth: 320,
          diagramHeight: 200
        }
      }
    ]
  }
  const doc = schema.nodeFromJSON(content)
  expect(doc.toJSON()).toEqual(content)
  const container = document.createElement('div')
  container.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(doc.content))
  expect(DOMParser.fromSchema(schema).parse(container).toJSON()).toEqual(content)
})
