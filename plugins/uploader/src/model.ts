//
// Copyright © 2024-2025 Hardcore Engineering Inc.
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

import core, { DOMAIN_MODEL, type Doc } from '@hcengineering/core'
import { Type, type Builder } from '@hcengineering/model'
import type { Asset, IntlString, Resource } from '@hcengineering/platform'
import presentation from '@hcengineering/view/presentation'
import workbench from '@hcengineering/workbench'
import uploader, { uploaderId } from './plugin'
import type { UploadHandler } from './types'

export { uploaderId }
export default uploader

/** @public */
export interface UploadHandlerDefinition extends Doc {}

@Type(uploader.class.UploadHandlerDefinition, core.class.Doc, DOMAIN_MODEL)
export abstract class UploadHandlerDefinition {
  declare icon: Asset
  declare label: IntlString
  declare order?: number
  declare category?: string
  declare handler: Resource<UploadHandler>
}

export function createModel (builder: Builder): void {
  builder.createModel(UploadHandlerDefinition)

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: workbench.extensions.WorkbenchExtensions,
    component: uploader.component.WorkbenchExtension
  })

  builder.createDoc(uploader.class.UploadHandlerDefinition, core.space.Model, {
    order: 1001,
    category: 'files',
    handler: uploader.function.UploadFilesHandler,
    label: uploader.string.UploadFiles,
    icon: uploader.icon.UploadFilesIcon
  })

  builder.createDoc(uploader.class.UploadHandlerDefinition, core.space.Model, {
    order: 1002,
    category: 'files',
    handler: uploader.function.UploadFoldersHandler,
    label: uploader.string.UploadFolders,
    icon: uploader.icon.UploadFoldersIcon
  })
}
