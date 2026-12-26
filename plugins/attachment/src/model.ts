//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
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

import activity from '@hcengineering/activity'
import core, {
  AccountRole,
  IndexKind,
  type AttachedDoc,
  type Blob,
  type Class,
  type Doc,
  type Ref
} from '@hcengineering/core'
import {
  Hidden,
  Index,
  Type,
  Prop,
  TypeBlob,
  TypeBoolean,
  TypeNumber,
  TypeRef,
  TypeString,
  TypeTimestamp,
  UX,
  type Builder
} from '@hcengineering/model'
import preference, { type Preference } from '@hcengineering/preference'
import view from '@hcengineering/view'
import { createAction, createAttributeApplier } from '@hcengineering/view/model'
import workbench, { WidgetType } from '@hcengineering/workbench'
import { getEmbeddedLabel } from '@hcengineering/platform'
import presentation from '@hcengineering/view/presentation'

import attachment, { type AttachmentMetadata, DOMAIN_ATTACHMENT } from './index'

export interface Attachment extends AttachedDoc {}
@Type(attachment.class.Attachment, core.class.AttachedDoc, DOMAIN_ATTACHMENT)
@UX(attachment.string.File)
export abstract class Attachment {
  @Prop(TypeString(), attachment.string.Name)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeBlob(), attachment.string.File)
  declare file: Ref<Blob>

  @Prop(TypeNumber(), attachment.string.Size)
  declare size: number

  @Prop(TypeString(), attachment.string.Type)
  declare type: string

  @Prop(TypeTimestamp(), attachment.string.LastModified)
  declare lastModified: number

  @Prop(TypeString(), attachment.string.Description)
  @Index(IndexKind.FullText)
  declare description?: string

  @Prop(TypeBoolean(), attachment.string.Pinned)
  declare pinned?: boolean // If defined and true, will be shown in top of attachments collection

  declare readonly?: boolean // If readonly, user will not be able to remove or modify this attachment

  declare metadata?: AttachmentMetadata
}

@Type(attachment.class.Embedding, attachment.class.Attachment)
@UX(attachment.string.Embeddings)
export abstract class Embedding extends Attachment {}

@Type(attachment.class.Photo, attachment.class.Attachment)
@UX(attachment.string.Photo)
export abstract class Photo extends Attachment {}

export interface SavedAttachments extends Preference {}
@Type(attachment.class.SavedAttachments, preference.class.Preference)
export abstract class SavedAttachments {
  @Prop(TypeRef(attachment.class.Attachment), attachment.string.SavedAttachments)
  declare attachedTo: Ref<Attachment>
}

export interface Drawing extends Doc {}
@Type(attachment.class.Drawing, core.class.Doc, DOMAIN_ATTACHMENT)
export abstract class Drawing {
  @Prop(TypeRef(core.class.Doc), getEmbeddedLabel('Parent'))
  @Index(IndexKind.Indexed)
  @Hidden()
  declare parent: Ref<Doc>

  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Parent class'))
  @Index(IndexKind.Indexed)
  @Hidden()
  declare parentClass: Ref<Class<Doc>>

  @Prop(TypeString(), getEmbeddedLabel('Content'))
  declare content?: string
}

export function createModel (builder: Builder): void {
  builder.createModel(Attachment, Embedding, Drawing, Photo, SavedAttachments)

  builder.mixin(attachment.class.Attachment, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: attachment.component.AttachmentPresenter
  })

  builder.mixin(attachment.class.Attachment, core.class.Class, activity.mixin.ActivityObjectConfig, {
    createdLabel: attachment.string.AttachmentAdded,
    removedLabel: attachment.string.AttachmentRemoved,
    layout: 'tiles'
  })

  builder.mixin(attachment.class.Attachment, core.class.Class, view.mixin.CollectionPresenter, {
    presenter: attachment.component.AttachmentsPresenter
  })

  builder.mixin(attachment.class.Attachment, core.class.Class, view.mixin.CollectionEditor, {
    editor: attachment.component.Attachments,
    inlineEditor: attachment.component.DraftAttachmentsEditor
  })

  createAttributeApplier(builder, core.class.Doc, 'attachments', attachment.function.AttachmentsApplier)

  builder.mixin(attachment.class.Attachment, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Guest
  })

  builder.mixin(attachment.class.Photo, core.class.Class, view.mixin.CollectionEditor, {
    editor: attachment.component.Photos
  })

  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: attachment.string.Files,
      type: WidgetType.Flexible,
      icon: attachment.icon.Attachment,
      component: attachment.component.PreviewWidget,
      closeIfNoTabs: true
    },
    attachment.ids.PreviewWidget
  )

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: presentation.extension.FilePreviewPopupActions,
    component: attachment.component.PreviewPopupActions
  })

  builder.createDoc(
    activity.class.ActivityMessagesFilter,
    core.space.Model,
    {
      label: attachment.string.FilterAttachments,
      position: 50,
      filter: attachment.filter.AttachmentsFilter
    },
    attachment.ids.AttachmentsActivityFilter
  )

  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: attachment.string.Attachments, visible: true },
    attachment.category.Attachments
  )

  createAction(builder, {
    action: view.actionImpl.ShowEditor,
    actionProps: {
      attribute: 'description'
    },
    label: attachment.string.Description,
    icon: view.icon.Open,
    input: 'focus',
    category: attachment.category.Attachments,
    target: attachment.class.Attachment,
    context: {
      mode: ['context', 'browser'],
      group: 'edit'
    }
  })

  createAction(builder, {
    action: view.actionImpl.UpdateDocument,
    actionProps: {
      key: 'pinned',
      value: true
    },
    query: {
      pinned: { $in: [false, undefined, null] }
    },
    label: attachment.string.PinAttachment,
    input: 'focus',
    icon: view.icon.Pin,
    category: attachment.category.Attachments,
    target: attachment.class.Attachment,
    context: {
      mode: ['context', 'browser'],
      group: 'edit'
    }
  })

  createAction(builder, {
    action: view.actionImpl.UpdateDocument,
    actionProps: {
      key: 'pinned',
      value: false
    },
    query: {
      pinned: true
    },
    label: attachment.string.UnPinAttachment,
    input: 'focus',
    icon: view.icon.Pin,
    category: attachment.category.Attachments,
    target: attachment.class.Attachment,
    context: {
      mode: ['context', 'browser'],
      group: 'edit'
    }
  })
  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_ATTACHMENT,
    disabled: [
      { attachedToClass: 1 },
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { createdOn: -1 },
      { state: 1 },
      { _class: 1 }
    ]
  })

  builder.mixin(attachment.class.Drawing, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: attachment.component.DrawingPresenter
  })
}
