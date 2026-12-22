//
// Copyright © 2024 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//

import { type Doc, type Ref } from '@hcengineering/core'
import { type IntlString, type Metadata, type Plugin, plugin, type Asset, type Resource } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { FilePreviewExtension } from '@hcengineering/view/presentation'
import type { Action, ViewAction } from '@hcengineering/view'

export const printId = 'print' as Plugin

export const print = plugin(printId, {
  actionImpl: {
    Print: '' as ViewAction
  },
  previewExtension: {
    DOCX: '' as Ref<FilePreviewExtension>
  },
  action: {
    Print: '' as Ref<Action<Doc, Record<string, any>>>
  },
  string: {
    PrintToPDF: '' as IntlString,
    PrintingDocumentOf: '' as IntlString,
    DownloadAll: '' as IntlString,
    PrintFailed: '' as IntlString
  },
  component: {
    PrintToPDF: '' as AnyComponent,
    PrintBulkToPDF: '' as AnyComponent,
    DOCXViewer: '' as AnyComponent
  },
  icon: {
    Print: '' as Asset
  },
  metadata: {
    PrintURL: '' as Metadata<string>
  },
  function: {
    CanPrint: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanConvert: '' as Resource<() => Promise<boolean>>
  }
})

export default print
