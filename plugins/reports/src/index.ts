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
import { plugin, type Plugin, type Resource, type IntlString } from '@hcengineering/platform'
import type { EditorInsertCommandFactory, ExtensionCreator } from '@hcengineering/text-editor'

export const reportsId = 'reports' as Plugin

export default plugin(reportsId, {
  string: {
    ReportPresetPreviousMonth: '' as IntlString,
    ReportEmptyChoice: '' as IntlString,
    ReportTemplateChoice: '' as IntlString,
    ReportEmptyMessage: '' as IntlString,
    ReportTemplateDialog: '' as IntlString,
    ReportInsert: '' as IntlString,
    ReportFormatHelp: '' as IntlString,
    ReportResizeDiagram: '' as IntlString,
    ReportPresetQuadrant: '' as IntlString,
    ReportPresetPriorityBars: '' as IntlString,
    ReportPresetHoursByDay: '' as IntlString,
    ReportPresetCreatedByDay: '' as IntlString,
    ReportQuadrantTitle: '' as IntlString,
    ReportQuadrantRanges: '' as IntlString,
    ReportQuadrantXLow: '' as IntlString,
    ReportQuadrantXHigh: '' as IntlString,
    ReportQuadrantYLow: '' as IntlString,
    ReportQuadrantYHigh: '' as IntlString,
    ReportPriorityChartTitle: '' as IntlString,
    ReportMermaidDataHelp: '' as IntlString,
    ReportHelpMarkdown: '' as IntlString,
    ReportQueryHistory: '' as IntlString,
    ReportTransform: '' as IntlString,
    ReportTransformHelp: '' as IntlString,
    ReportTransformResult: '' as IntlString,
    ReportPresetReopened: '' as IntlString,
    ReportPresetOpenByMonth: '' as IntlString,
    ReportHistoryHelp: '' as IntlString,
    ReportPresetParticipants: '' as IntlString,
    ReportHelpMermaid: '' as IntlString,
    ReportHelpView: '' as IntlString,
    ReportFormatIssueTable: '' as IntlString,
    ReportFormatIssueList: '' as IntlString,
    ReportQuery: '' as IntlString,
    ReportLegacyFiltersUnsupported: '' as IntlString,
    ReportQueryClearFilters: '' as IntlString,
    ReportTimeEntries: '' as IntlString,
    ReportPrevious: '' as IntlString,
    ReportNext: '' as IntlString,
    ReportUnsupportedClass: '' as IntlString,
    ReportPresetTable: '' as IntlString,
    ReportFormatTable: '' as IntlString,
    ReportEmptyRows: '' as IntlString,
    ReportShowRows: '' as IntlString,
    ReportLive: '' as IntlString,
    ReportFreeze: '' as IntlString,
    ReportAddSnapshot: '' as IntlString,
    ReportDataSource: '' as IntlString,
    ReportDownloadSnapshot: '' as IntlString,
    ReportHideRows: '' as IntlString,
    ReportConfigure: '' as IntlString,
    ReportDone: '' as IntlString,
    ReportPresetCounterTitle: '' as IntlString,
    ReportPresetSummaryTitle: '' as IntlString,
    ReportPresetPieTitle: '' as IntlString,
    ReportQueryClass: '' as IntlString,
    ReportQueryName: '' as IntlString,
    ReportInvalidQueryName: '' as IntlString,
    ReportQueryFilters: '' as IntlString,
    ReportQueryRemove: '' as IntlString,
    ReportQueryAddFilter: '' as IntlString,
    ReportQueryFields: '' as IntlString,
    ReportQueryAddField: '' as IntlString,
    ReportQueryGroup: '' as IntlString,
    ReportPreset: '' as IntlString,
    ReportPresetCounter: '' as IntlString,
    ReportPresetMarkdown: '' as IntlString,
    ReportPresetPie: '' as IntlString,
    ReportFormat: '' as IntlString,
    ReportTemplate: '' as IntlString,
    ReportInsertCount: '' as IntlString,
    ReportInsertLoop: '' as IntlString,
    ReportInsertGroups: '' as IntlString,
    ReportFormatText: '' as IntlString,
    ReportFormatMarkdown: '' as IntlString,
    ReportFormatMermaid: '' as IntlString,
    Report: '' as IntlString,
    ReportSource: '' as IntlString,
    ReportLoading: '' as IntlString,
    ReportError: '' as IntlString
  },
  function: {
    CreateExtension: '' as Resource<ExtensionCreator>,
    InsertCommand: '' as Resource<EditorInsertCommandFactory>
  }
})
