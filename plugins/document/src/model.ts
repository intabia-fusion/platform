//
// Copyright © 2022, 2023, 2024 Hardcore Engineering Inc.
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

import core, {
  type Doc,
  type TypedSpace,
  type CollectionSize,
  type Domain,
  type MarkupBlobRef,
  type Rank,
  type Ref,
  type RolesAssignment,
  AccountRole,
  AccountUuid,
  IndexKind
} from '@hcengineering/core'

import view, { type Action, type IconProps } from '@hcengineering/view'
import activity from '@hcengineering/activity'

import document, { type Document, type Teamspace, documentId } from './index'
import {
  Activity,
  type Builder,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeAccountUuid,
  TypeCollaborativeDoc,
  TypeNumber,
  TypeRank,
  TypeRef,
  TypeString,
  UX,
  defineCollaborators
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import chunter from '@hcengineering/chunter'

import { createPublicLinkAction } from '@hcengineering/guest/model'
import { generateClassNotificationTypes } from '@hcengineering/notification/model'
import presentation from '@hcengineering/view/presentation'
import print from '@hcengineering/print'

import { actionTemplates, createAction } from '@hcengineering/view/model'
import workbench from '@hcengineering/workbench'
import notification, { type MessageNotificationType } from '@hcengineering/notification'
import { type Asset, getEmbeddedLabel } from '@hcengineering/platform'
import tags from '@hcengineering/tags'
import time, { type ToDo } from '@hcengineering/time'
import { definePermissions } from './model-permissions'

export { documentId } from './index'

export { document as default }

export const DOMAIN_DOCUMENT = 'document' as Domain

export interface TDocument extends Doc, IconProps {}
@Type(document.class.Document, core.class.Doc, DOMAIN_DOCUMENT)
@UX(document.string.Document, document.icon.Document, undefined, 'name', undefined, document.string.Documents, 'title')
export abstract class TDocument {
  @Prop(TypeString(), document.string.Name)
  @Activity({ set: document.string.NameChangedTo })
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeCollaborativeDoc(), document.string.Document)
  declare content: MarkupBlobRef | null

  @Prop(TypeRef(document.class.Document), document.string.ParentDocument)
  @Activity({ set: document.string.ParentChangedTo })
  declare parent: Ref<Document>

  // Not hidden, so a move to another teamspace shows up in activity.
  @Prop(TypeRef(document.class.Teamspace), document.string.Teamspace)
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare space: Ref<Teamspace>

  @Prop(TypeAccountUuid(), document.string.LockedBy)
  @Hidden()
  declare lockedBy?: AccountUuid | null

  @Prop(Collection(attachment.class.Embedding), attachment.string.Embeddings)
  declare embeddings?: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number

  @Prop(Collection(tags.class.TagReference), document.string.Labels)
  @Activity({ added: document.string.LabelsAdded, removed: document.string.LabelsRemoved })
  declare labels?: number

  @Prop(Collection(activity.class.ActivityReference), document.string.Backlinks)
  @Hidden()
  declare references?: number

  @Prop(TypeString(), document.string.Icon)
  @Hidden()
  @Index(IndexKind.FullText)
  declare icon?: Asset

  @Prop(TypeNumber(), document.string.Color)
  @Hidden()
  @Index(IndexKind.FullText)
  declare color?: IconProps['color']

  @Prop(Collection(time.class.ToDo), getEmbeddedLabel('Action Items'))
  declare todos?: CollectionSize<ToDo>

  @Prop(TypeRank(), core.string.Rank)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare rank: Rank

  declare snapshots?: number
}

export interface TDocumentSnapshot extends Doc {}
@Type(document.class.DocumentSnapshot, core.class.Doc, DOMAIN_DOCUMENT)
@UX(document.string.Version)
export abstract class TDocumentSnapshot {
  @Prop(TypeRef(core.class.Space), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Doc['space']

  @Prop(TypeString(), document.string.Name)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeCollaborativeDoc(), document.string.Document)
  @ReadOnly()
  declare content: MarkupBlobRef

  @Prop(TypeRef(document.class.Document), document.string.ParentDocument)
  declare parent: Ref<Document>
}

export interface TTeamspace extends TypedSpace, IconProps {}
@Type(document.class.Teamspace, core.class.TypedSpace)
@UX(document.string.Teamspace, document.icon.Teamspace, 'Teamspace', 'name')
export abstract class TTeamspace {}

export interface TDefaultTeamspaceTypeData extends TTeamspace, RolesAssignment {}
@Mixin(document.mixin.DefaultTeamspaceTypeData, document.class.Teamspace)
@UX(getEmbeddedLabel('Default teamspace type'), document.icon.Document)
export abstract class TDefaultTeamspaceTypeData {}

function defineTeamspace (
  builder: Builder,
  newRelatedIssue: Ref<Action<Doc, any>>,
  editRelatedTargets: Ref<Action<Doc, any>>
): void {
  builder.createModel(TTeamspace)

  builder.createDoc(
    core.class.SpaceTypeDescriptor,
    core.space.Model,
    {
      name: document.string.DocumentApplication,
      description: document.string.Description,
      icon: document.icon.Document,
      baseClass: document.class.Teamspace,
      availablePermissions: [
        core.permission.UpdateSpace,
        core.permission.ArchiveSpace,
        core.permission.ForbidDeleteObject
      ]
    },
    document.descriptor.TeamspaceType
  )

  builder.createDoc(
    core.class.SpaceType,
    core.space.Model,
    {
      name: 'Default teamspace type',
      descriptor: document.descriptor.TeamspaceType,
      roles: 0,
      targetClass: document.mixin.DefaultTeamspaceTypeData
    },
    document.spaceType.DefaultTeamspaceType
  )

  // Navigator

  builder.mixin(document.class.Teamspace, core.class.Class, view.mixin.SpacePresenter, {
    presenter: document.component.TeamspaceSpacePresenter
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: document.class.Teamspace,
      descriptor: view.viewlet.Table,
      configOptions: {
        hiddenKeys: ['name', 'description']
      },
      config: ['', 'members', 'private', 'archived'],
      viewOptions: {
        groupBy: [],
        orderBy: [],
        other: [
          {
            key: 'hideArchived',
            type: 'toggle',
            defaultValue: true,
            actionTarget: 'options',
            action: view.function.HideArchived,
            label: view.string.HideArchived
          }
        ]
      }
    },
    document.viewlet.TeamspaceTable
  )

  // Actions

  builder.mixin(document.class.Teamspace, core.class.Class, view.mixin.IgnoreActions, {
    actions: [editRelatedTargets, newRelatedIssue]
  })

  createAction(
    builder,
    {
      action: document.actionImpl.EditTeamspace,
      label: document.string.EditTeamspace,
      icon: view.icon.Edit,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Teamspace,
      visibilityTester: view.function.CanEditSpace,
      query: {},
      context: {
        mode: ['context', 'browser'],
        group: 'edit'
      }
    },
    document.action.EditTeamspace
  )

  createAction(
    builder,
    {
      action: document.actionImpl.CreateDocument,
      label: document.string.CreateDocument,
      icon: document.icon.Add,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Teamspace,
      inline: true,
      query: {
        archived: false
      },
      context: {
        mode: ['context', 'browser'],
        application: document.app.Documents,
        group: 'create'
      }
    },
    document.action.CreateDocument
  )

  createPublicLinkAction(builder, document.class.Document, document.action.PublicLink)
}

function defineDocument (builder: Builder, newRelatedIssue: Ref<Action<Doc, any>>): void {
  builder.createModel(TDocument, TDocumentSnapshot, TDefaultTeamspaceTypeData)

  builder.mixin(document.class.Document, core.class.Class, time.mixin.ItemPresenter, {
    presenter: document.component.DocumentToDoPresenter
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.ObjectFactory, {
    component: document.component.CreateDocument
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.ObjectEditor, {
    editor: document.component.EditDoc
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.ObjectPanel, {
    component: document.component.EditDoc
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: document.component.DocumentPresenter
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.AttributePresenter, {
    presenter: document.component.DocumentPresenter
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.LinkProvider, {
    encode: document.function.GetObjectLinkFragment
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.LinkIdProvider, {
    encode: document.function.GetDocumentLinkId,
    decode: document.function.ParseDocumentId
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.ObjectIcon, {
    component: document.component.DocumentIcon
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: document.component.DocumentInlineEditor
  })

  // Actions

  createAction(
    builder,
    {
      ...actionTemplates.open,
      actionProps: {
        component: document.component.EditDoc
      },
      target: document.class.Document,
      context: {
        mode: ['browser', 'context'],
        group: 'create'
      },
      override: [view.action.Open]
    },
    document.action.OpenDocument
  )

  createAction(
    builder,
    {
      action: view.actionImpl.CopyDocumentMarkdown,
      actionProps: {
        contentClass: document.class.Document,
        contentField: 'content'
      },
      label: view.string.CopyDocumentMarkdown,
      icon: view.icon.Print,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Document,
      query: {},
      context: {
        mode: ['context', 'browser'],
        application: document.app.Documents,
        group: 'tools'
      }
    },
    document.action.CopyMarkdown
  )

  createAction(
    builder,
    {
      ...actionTemplates.move,
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: document.component.Move,
        element: 'top',
        fillProps: {
          _object: 'value'
        }
      },
      target: document.class.Document,
      context: {
        mode: ['browser', 'context'],
        group: 'tools'
      }
    },
    document.action.Move
  )

  createAction(
    builder,
    {
      action: document.actionImpl.CreateChildDocument,
      label: document.string.CreateDocument,
      icon: document.icon.Add,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Document,
      context: {
        mode: ['context', 'browser'],
        application: document.app.Documents,
        group: 'create'
      }
    },
    document.action.CreateChildDocument
  )

  createAction(
    builder,
    {
      action: document.actionImpl.LockContent,
      label: document.string.Lock,
      icon: document.icon.Lock,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Document,
      context: {
        mode: ['context', 'browser'],
        application: document.app.Documents,
        group: 'copy'
      },
      visibilityTester: document.function.CanLockDocument
    },
    document.action.LockContent
  )

  createAction(
    builder,
    {
      action: document.actionImpl.UnlockContent,
      label: document.string.Unlock,
      icon: document.icon.Unlock,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Document,
      context: {
        mode: ['context', 'browser'],
        application: document.app.Documents,
        group: 'copy'
      },
      visibilityTester: document.function.CanUnlockDocument
    },
    document.action.UnlockContent
  )

  createAction(
    builder,
    {
      action: view.actionImpl.OpenInSidebar,
      label: view.string.OpenInSidebar,
      icon: view.icon.Sidebar,
      input: 'focus',
      category: document.category.Document,
      target: document.class.Document,
      context: {
        mode: ['context', 'browser'],
        application: document.app.Documents,
        group: 'create',
        order: 2
      }
    },
    document.action.OpenInSidebar
  )

  // Notifications

  builder.mixin(document.class.Document, core.class.Class, activity.mixin.ActivityDoc, {})
  builder.mixin(document.class.Document, core.class.Class, activity.mixin.ActivityObjectConfig, {
    createdLabel: document.string.ActivityDocumentCreated,
    removedLabel: document.string.ActivityDocumentRemoved
  })

  defineCollaborators(builder, document.class.Document, { fields: ['createdBy', 'modifiedBy'] })

  builder.mixin(document.class.Document, core.class.Class, notification.mixin.NotificationObjectPresenter, {
    presenter: document.component.NotificationDocumentPresenter
  })

  builder.mixin(document.class.Document, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, newRelatedIssue]
  })

  // Open, sub-document, lock and move, share, then Delete
  builder.mixin(document.class.Document, core.class.Class, view.mixin.ActionMenu, {
    layout: {
      create: [document.action.OpenDocument, view.action.OpenInNewTab, document.action.OpenInSidebar],
      // A sub-document is the most frequent action here, so it goes right after opening
      edit: [document.action.CreateChildDocument],
      copy: [document.action.LockContent, document.action.UnlockContent, document.action.Move],
      tools: [
        {
          label: presentation.string.Copy,
          icon: view.icon.Copy,
          items: [view.action.CopyLink, document.action.CopyMarkdown]
        },
        document.action.PublicLink,
        print.action.Print
      ]
    }
  })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: document.string.DocumentApplication,
      icon: document.icon.DocumentApplication,
      objectClass: document.class.Document
    },
    document.ids.DocumentNotificationGroup
  )

  builder.createDoc<MessageNotificationType>(
    notification.class.MessageNotificationType,
    core.space.Model,
    {
      hidden: false,
      generated: false,
      notifyAuthor: false,
      label: document.string.Document,
      group: document.ids.DocumentNotificationGroup,
      field: 'content',
      messageClass: activity.class.DocUpdateMessage,
      objectClass: document.class.Document,
      attachedToClass: document.class.Document,
      defaultEnabled: false,
      templates: {
        text: document.emailTemplate.ContentNotificationText,
        html: document.emailTemplate.ContentNotificationHtml,
        subject: document.emailTemplate.ContentNotificationSubject
      }
    },
    document.ids.ContentNotification
  )

  builder.createDoc(notification.class.NotificationProviderDefaults, core.space.Model, {
    provider: notification.providers.InboxNotificationProvider,
    ignoredTypes: [],
    enabledTypes: [document.ids.ContentNotification]
  })

  generateClassNotificationTypes(
    builder,
    document.class.Document,
    document.ids.DocumentNotificationGroup,
    ['todos'],
    ['attachments', 'comments']
  )

  // Activity & Inbox

  builder.mixin(document.class.Document, core.class.Class, view.mixin.ObjectTitle, {
    titleProvider: document.function.DocumentTitleProvider
  })

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: document.class.Document,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  // Search

  builder.createDoc(
    presentation.class.ObjectSearchCategory,
    core.space.Model,
    {
      title: document.string.Documents,
      icon: document.icon.Document,
      label: document.string.SearchDocument,
      query: document.completion.DocumentQuery,
      context: ['search', 'mention', 'spotlight'],
      classToSearch: document.class.Document,
      priority: 800
    },
    document.completion.DocumentQueryCategory
  )
}

function defineApplication (builder: Builder): void {
  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: document.string.DocumentApplication,
      icon: document.icon.DocumentApplication,
      alias: documentId,
      hidden: false,
      locationResolver: document.resolver.Location,
      navigatorModel: {
        specials: [
          {
            id: 'browser',
            accessLevel: AccountRole.User,
            label: document.string.Teamspaces,
            icon: view.icon.List,
            component: workbench.component.SpecialView,
            componentProps: {
              _class: document.class.Teamspace,
              icon: view.icon.List,
              label: document.string.Teamspaces
            },
            position: 'top'
          }
        ],
        spaces: [
          {
            id: 'teamspaces',
            label: document.string.Teamspaces,
            spaceClass: document.class.Teamspace,
            addSpaceLabel: document.string.CreateTeamspace,
            createComponent: document.component.CreateTeamspace,
            icon: document.icon.Teamspace,
            // empty placeholder for the space presenter
            specials: []
          }
        ]
      },
      navHeaderComponent: document.component.NewDocumentHeader
    },
    document.app.Documents
  )
}

export function createModel (
  builder: Builder,
  newRelatedIssue: Ref<Action<Doc, any>>,
  editRelatedTargets: Ref<Action<Doc, any>>
): void {
  defineTeamspace(builder, newRelatedIssue, editRelatedTargets)
  defineDocument(builder, newRelatedIssue)

  defineApplication(builder)
  definePermissions(builder)

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_DOCUMENT,
    disabled: [
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { attachedToClass: 1 },
      { createdOn: -1 },
      { attachedTo: 1 }
    ]
  })
}
