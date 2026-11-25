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
import type { EditorInsertCommand } from '@hcengineering/text-editor'
import type { EditorKitOptions } from './editor-kit'

export function configureExtensionMenus (input: Partial<EditorKitOptions>, commands: EditorInsertCommand[]): Partial<EditorKitOptions> {
  const options = { ...input }
  if (typeof options.leftMenu === 'object') {
    const leftMenu = options.leftMenu
    options.leftMenu = {
      ...leftMenu,
      items: [...(leftMenu.items ?? []), ...commands],
      handleSelect: async (id, position, event, editor) => {
        const command = commands.find((item) => item.id === id)
        if (command !== undefined) {
          await command.insert(editor, position, event)
        } else {
          await leftMenu.handleSelect?.(id, position, event, editor)
        }
      }
    }
  }
  if (typeof options.inlineCommands === 'object' && options.inlineCommands.suggestion != null) {
    const suggestion = options.inlineCommands.suggestion
    options.inlineCommands = {
      ...options.inlineCommands,
      suggestion: {
        ...suggestion,
        items: async (props) => [...((await suggestion.items?.(props)) ?? []), ...commands],
        command: (props) => {
          const command = commands.find((item) => item.id === props.props?.id)
          if (command === undefined) {
            suggestion.command?.(props)
            return
          }
          props.editor.commands.deleteRange(props.range)
          const { node } = props.editor.view.domAtPos(props.range.from)
          void command.insert(props.editor, props.range.from, node instanceof HTMLElement ? node : undefined)
        }
      }
    }
  }
  return options
}
