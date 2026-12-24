//
// Copyright © 2025 Hardcore Engineering Inc.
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

import core, { type Class, type Doc, type Domain, type Ref } from '@hcengineering/core'
import { type Builder, Type, Prop, ArrOf, TypeRef, TypeString, TypeNumber, UX } from '@hcengineering/model'
import presentation from '@hcengineering/view/presentation'
import workbench from '@hcengineering/workbench'
import view from '@hcengineering/view'
import notification, { type TxNotificationType } from '@hcengineering/notification'
import exportPlugin from './plugin'

export const DOMAIN_EXPORT = 'export' as Domain

export interface ExportResultRecord extends Doc {}

@Type(exportPlugin.class.ExportResultRecord, core.class.Doc, DOMAIN_EXPORT)
@UX(exportPlugin.string.ImportCompleted, exportPlugin.icon.Export)
export abstract class ExportResultRecord {
  @Prop(TypeString(), exportPlugin.string.SourceWorkspace)
  declare sourceWorkspace: string

  @Prop(TypeString(), exportPlugin.string.TargetWorkspace)
  declare targetWorkspace: string

  @Prop(TypeNumber(), exportPlugin.string.ExportedCount)
  declare exportedCount: number

  @Prop(ArrOf(TypeRef(core.class.Doc)), exportPlugin.string.ExportedDocumentIds)
  declare exportedDocumentIds: Ref<Doc>[]

  @Prop(TypeRef(core.class.Class), exportPlugin.string.ExportedDocumentClass)
  declare objectClass: Ref<Class<Doc>>

  @Prop(TypeString(), view.string.Title)
  declare title?: string
}

export function createModel (builder: Builder): void {
  builder.createModel(ExportResultRecord)

  builder.mixin(exportPlugin.class.ExportResultRecord, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.BaseDocPresenter
  })

  builder.mixin(exportPlugin.class.ExportResultRecord, core.class.Class, view.mixin.ObjectPanel, {
    component: exportPlugin.component.ExportResultPanel
  })

  builder.mixin(exportPlugin.class.ExportResultRecord, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: exportPlugin.function.ExportResultTitleProvider
  })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: exportPlugin.string.Import,
      icon: exportPlugin.icon.Export,
      objectClass: exportPlugin.class.ExportResultRecord
    },
    exportPlugin.ids.ImportNotificationGroup
  )

  builder.createDoc<TxNotificationType>(
    notification.class.TxNotificationType,
    core.space.Model,
    {
      hidden: false,
      generated: false,
      label: exportPlugin.string.ImportedDocuments,
      group: exportPlugin.ids.ImportNotificationGroup,
      txClasses: [],
      objectClass: exportPlugin.class.ExportResultRecord,
      defaultEnabled: true,
      templates: {
        text: exportPlugin.emailTemplate.ImportedDocumentsNotificationText,
        html: exportPlugin.emailTemplate.ImportedDocumentsNotificationHtml,
        subject: exportPlugin.emailTemplate.ImportedDocumentsNotificationSubject
      }
    },
    exportPlugin.ids.ImportedDocumentsNotification
  )

  builder.createDoc(
    presentation.class.ComponentPointExtension,
    core.space.Model,
    {
      extension: workbench.extensions.SpecialViewAction,
      component: exportPlugin.component.ExportButton
    },
    exportPlugin.extensions.ExportButton
  )
}
