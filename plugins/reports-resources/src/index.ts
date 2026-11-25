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
import { generateId } from '@hcengineering/core'
import { translate, type Resources } from '@hcengineering/platform'
import { ReportNode } from '@hcengineering/text'
import { type EditorInsertCommand } from '@hcengineering/text-editor'
import reports from '@hcengineering/reports'
import { SvelteNodeViewRenderer } from '@hcengineering/text-editor-resources'
import { SelectPopup, getEventPositionElement, getPopupPositionElement, showPopup } from '@hcengineering/ui'
import view from '@hcengineering/view'
import { absolutePositionToRelativePosition, relativePositionToAbsolutePosition, ySyncPluginKey } from '@tiptap/y-tiptap'
import ReportNodeView from './components/ReportNodeView.svelte'
import ReportWizard from './components/ReportWizard.svelte'
import type { ReportSource } from './components/reportSource'

const ReportExtension = ReportNode.extend({
  addNodeView () {
    return SvelteNodeViewRenderer(ReportNodeView, {})
  }
})

const reportCommand: EditorInsertCommand = {
  id: 'report',
  label: reports.string.Report,
  icon: view.icon.Model,
  modes: ['full'],
  insert: async (editor, pos, targetItem) => {
    editor.commands.focus(pos, { scrollIntoView: false })
    const state = ySyncPluginKey.getState(editor.state)
    if (state === undefined) return
    const relativePosition = absolutePositionToRelativePosition(pos, state.type, state.binding.mapping)
    const resolvePosition = (): number | null => {
      if (editor.isDestroyed || !editor.isEditable) return null
      const current = ySyncPluginKey.getState(editor.state)
      if (current === undefined || current.doc !== state.doc || current.type !== state.type) return null
      return relativePositionToAbsolutePosition(current.doc, current.type, relativePosition, current.binding.mapping)
    }
    const restoreFocus = (): void => {
      const current = resolvePosition()
      if (current !== null) editor.commands.focus(current, { scrollIntoView: false })
    }
    const insertReport = (chosen: ReportSource): void => {
      const current = resolvePosition()
      if (current === null) return
      editor
        .chain()
        .focus()
        .insertContentAt(current, {
          type: 'report',
          attrs: { source: JSON.stringify(chosen), reportId: generateId() }
        })
        .run()
    }
    const position =
      targetItem instanceof MouseEvent
        ? getEventPositionElement(targetItem)
        : targetItem !== undefined
          ? getPopupPositionElement(targetItem)
          : undefined
    const source: ReportSource = {
      name: 'issues',
      class: '',
      filter: [],
      format: 'markdown',
      template: await translate(reports.string.ReportEmptyMessage, {})
    }
    if (resolvePosition() === null) return
    showPopup(
      SelectPopup,
      {
        value: [
          { id: 'empty', label: reports.string.ReportEmptyChoice },
          { id: 'template', label: reports.string.ReportTemplateChoice }
        ]
      },
      position,
      (choice: string | undefined) => {
        if (choice === 'empty') insertReport(source)
        if (choice === 'template') {
          let inserted = false
          showPopup(
            ReportWizard,
            { source },
            'centered',
            () => {
              if (!inserted) restoreFocus()
            },
            (chosen: ReportSource) => {
              inserted = true
              insertReport(chosen)
            }
          )
        }
        if (choice === undefined) restoreFocus()
      }
    )
  }
}

export default async (): Promise<Resources> => ({
  function: {
    CreateExtension: () => ReportExtension,
    InsertCommand: () => reportCommand
  }
})
