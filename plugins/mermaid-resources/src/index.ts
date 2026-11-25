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
import type { Resources } from '@hcengineering/platform'
import { type Editor, type ExtensionCreatorContext } from '@hcengineering/text-editor'
import mermaid from '@hcengineering/mermaid'
import view from '@hcengineering/view'
import { insertEditableBlock, saveInsertionSelection } from '@hcengineering/text-editor-resources'
import { MermaidExtension, mermaidOptions } from './components/mermaid'
import { renderReportMermaidDiagram } from './components/reportMermaid'

export default async (): Promise<Resources> => ({
  function: {
    CreateExtension: (_mode: string, context: ExtensionCreatorContext) =>
      MermaidExtension.configure({ ...mermaidOptions, ydoc: context.ydoc, ydocContentField: context.ydocContentField }),
    InsertCommand: () => ({
      id: 'mermaid',
      label: mermaid.string.MermaidDiargram,
      icon: view.icon.Model,
      modes: ['full', 'compact'],
      insert: async (editor: Editor, position: number) => {
        if (editor.isDestroyed || !editor.isEditable) return
        editor
          .chain()
          .focus()
          .command(saveInsertionSelection(editor, position))
          .command(insertEditableBlock({ type: 'mermaid' }))
          .run()
      }
    }),
    RenderDiagram: renderReportMermaidDiagram
  }
})
