//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021, 2024 Hardcore Engineering Inc.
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

import type { ActivityMessage, ActivityMessagesFilter } from '@hcengineering/activity'
import type { ActionCategory, ViewAction } from '@hcengineering/view'
import type { Blob, BlobMetadata, Class, Doc, Domain, Ref } from '@hcengineering/core'
import type { Asset, Plugin } from '@hcengineering/platform'
import { IntlString, plugin, Resource } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { Widget } from '@hcengineering/workbench'

import type { Attachment, Embedding, Photo, SavedAttachments, Drawing } from './model'

export * from './analytics'
export * from './category'

export type { Attachment, Embedding, Photo, SavedAttachments, Drawing } from './model'

export const DOMAIN_ATTACHMENT = 'attachment' as Domain

/**
 * @public
 */
export interface DraftAttachment {
  _id?: Ref<Attachment>
  name?: string
  file: Ref<Blob>
  size?: number
  type?: string
}

/**
 * @public
 */
export type AttachmentValue = Ref<Blob> | Ref<Attachment> | DraftAttachment | Attachment

/**
 * @public
 */
export type AttachmentMetadata = BlobMetadata

/**
 * @public
 */
export const attachmentId = 'attachment' as Plugin

export default plugin(attachmentId, {
  filter: {
    AttachmentsFilter: '' as Resource<(message: ActivityMessage, _class?: Ref<Doc>) => boolean>
  },
  category: {
    Attachments: '' as Ref<ActionCategory>
  },
  actionImpl: {
    AddAttachmentToSaved: '' as ViewAction,
    DeleteAttachmentFromSaved: '' as ViewAction,
    DeleteAttachment: '' as ViewAction
  },
  component: {
    Attachments: '' as AnyComponent,
    DraftAttachmentsEditor: '' as AnyComponent,
    Photos: '' as AnyComponent,
    AttachmentsPresenter: '' as AnyComponent,
    DrawingPresenter: '' as AnyComponent,
    PDFViewer: '' as AnyComponent,
    AttachmentPresenter: '' as AnyComponent,
    VoiceAttachmentPresenter: '' as AnyComponent,
    PreviewWidget: '' as AnyComponent,
    PreviewPopupActions: '' as AnyComponent
  },
  icon: {
    Attachment: '' as Asset,
    FileBrowser: '' as Asset,
    BrokenImage: '' as Asset
  },
  class: {
    Attachment: '' as Ref<Class<Attachment>>,
    Embedding: '' as Ref<Class<Embedding>>,
    Drawing: '' as Ref<Class<Drawing>>,
    Photo: '' as Ref<Class<Photo>>,
    SavedAttachments: '' as Ref<Class<SavedAttachments>>
  },
  helper: {
    UploadFile: '' as Resource<(file: File) => Promise<{ uuid: Ref<Blob>, metadata: Record<string, any> }>>,
    DeleteFile: '' as Resource<(id: string) => Promise<void>>
  },
  ids: {
    PreviewWidget: '' as Ref<Widget>,
    AttachmentsActivityFilter: '' as Ref<ActivityMessagesFilter>
  },
  string: {
    UploadDropFilesHere: '' as IntlString,
    Files: '' as IntlString,
    NoFiles: '' as IntlString,
    NoParticipants: '' as IntlString,
    ShowMoreAttachments: '' as IntlString,
    FormatImage: '' as IntlString,
    FormatVideo: '' as IntlString,
    FormatGif: '' as IntlString,
    FormatVoice: '' as IntlString,
    VoiceMessage: '' as IntlString,
    FormatMusic: '' as IntlString,
    FormatPdf: '' as IntlString,
    FormatDocument: '' as IntlString,
    FormatSpreadsheet: '' as IntlString,
    FormatPresentation: '' as IntlString,
    FormatArchive: '' as IntlString,
    FormatText: '' as IntlString,
    FormatApplication: '' as IntlString,
    FormatOther: '' as IntlString,
    FormatLinkPreview: '' as IntlString,
    DeleteFile: '' as IntlString,
    Attachments: '' as IntlString,
    AttachmentAdded: '' as IntlString,
    AttachmentRemoved: '' as IntlString,
    OpenInWindow: '' as IntlString,
    Embeddings: '' as IntlString,
    Transcribing: '' as IntlString,
    NoAttachments: '' as IntlString,
    Photos: '' as IntlString,
    AddAttachmentToSaved: '' as IntlString,
    RemoveAttachmentFromSaved: '' as IntlString,
    Pinned: '' as IntlString,
    FilesUploading: '' as IntlString,
    FilesNotUploaded: '' as IntlString,
    UploadInterrupted: '' as IntlString,
    UploadInterruptedHint: '' as IntlString,
    FilesNotAttached: '' as IntlString,
    FilesNotAttachedHint: '' as IntlString,
    AddAttachment: '' as IntlString,
    File: '' as IntlString,
    Name: '' as IntlString,
    Size: '' as IntlString,
    Type: '' as IntlString,
    Photo: '' as IntlString,
    Date: '' as IntlString,
    LastModified: '' as IntlString,
    SavedAttachments: '' as IntlString,
    Description: '' as IntlString,
    PinAttachment: '' as IntlString,
    UnPinAttachment: '' as IntlString,
    FilterAttachments: '' as IntlString,
    RemovedAttachment: '' as IntlString,
    ContentType: '' as IntlString
  },
  function: {
    AttachmentsApplier: '' as Resource<any>
  }
})
