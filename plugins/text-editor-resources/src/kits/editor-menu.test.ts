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
import { configureExtensionMenus } from './editor-menu'
import type { EditorInsertCommand } from '@hcengineering/text-editor'
import type { EditorKitOptions } from './editor-kit'

test('routes registered commands from both menus and preserves built-in commands', async () => {
  const insert = jest.fn().mockResolvedValue(undefined)
  const builtIn = jest.fn().mockResolvedValue(undefined)
  const builtInInline = jest.fn()
  const command = {
    id: 'custom',
    label: 'Custom',
    icon: 'icon',
    modes: ['full'],
    insert
  } as unknown as EditorInsertCommand
  const options = configureExtensionMenus(
    {
      leftMenu: { items: [{ id: 'built-in', label: 'Built in', icon: 'icon' }], handleSelect: builtIn },
      inlineCommands: { suggestion: { items: () => [{ id: 'built-in' }], command: builtInInline } }
    } as unknown as EditorKitOptions,
    [command]
  )
  const leftMenu = options.leftMenu as any
  const suggestion = (options.inlineCommands as any).suggestion
  const element = document.createElement('div')
  const editor = { commands: { deleteRange: jest.fn() }, view: { domAtPos: () => ({ node: element }) } }
  const event = new MouseEvent('mousedown')

  expect(leftMenu.items.map((item: any) => item.id)).toEqual(['built-in', 'custom'])
  await leftMenu.handleSelect('custom', 3, event, editor)
  expect(insert).toHaveBeenCalledWith(editor, 3, event)
  await leftMenu.handleSelect('built-in', 4, event, editor)
  expect(builtIn).toHaveBeenCalledWith('built-in', 4, event, editor)
  expect((await suggestion.items({ query: '', editor })).map((item: any) => item.id)).toEqual(['built-in', 'custom'])
  const range = { from: 5, to: 6 }
  suggestion.command({ editor, range, props: { id: 'custom' } })
  expect(editor.commands.deleteRange).toHaveBeenCalledWith(range)
  expect(insert).toHaveBeenCalledWith(editor, 5, element)
  suggestion.command({ editor, range, props: { id: 'built-in' } })
  expect(builtInInline).toHaveBeenCalled()
})

test('keeps disabled menus disabled', () => {
  const input: Partial<EditorKitOptions> = { leftMenu: false, inlineCommands: false }
  const options = configureExtensionMenus(input, [])
  expect(options.leftMenu).toBe(false)
  expect(options.inlineCommands).toBe(false)
})
