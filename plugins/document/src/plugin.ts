//
// Copyright © 2024 Hardcore Engineering Inc.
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

import type { Class, Client, Doc, Mixin, Permission, Ref, SpaceType, SpaceTypeDescriptor } from '@hcengineering/core'
import { MessageNotificationType, NotificationGroup } from '@hcengineering/notification'
import type { Asset, Plugin, Resource } from '@hcengineering/platform'
import { IntlString, plugin } from '@hcengineering/platform'
import type { AnyComponent, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { TagCategory } from '@hcengineering/tags'
import type { ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import { Action, type ActionCategory, type ViewAction, type Viewlet } from '@hcengineering/view'
import { Document, DocumentSnapshot, Teamspace } from './types'

/**
 * @public
 */
export const documentId = 'document' as Plugin

/**
 * @public
 */
export const documentPlugin = plugin(documentId, {
  category: {
    Document: '' as Ref<ActionCategory>,
    Other: '' as Ref<TagCategory>
  },
  viewlet: {
    TeamspaceTable: '' as Ref<Viewlet>
  },
  actionImpl: {
    CreateChildDocument: '' as ViewAction,
    CreateDocument: '' as ViewAction,
    EditTeamspace: '' as ViewAction,
    LockContent: '' as ViewAction,
    UnlockContent: '' as ViewAction
  },
  completion: {
    DocumentQuery: '' as Resource<ObjectSearchFactory>,
    DocumentQueryCategory: '' as Ref<ObjectSearchCategory>
  },
  function: {
    DocumentTitleProvider: '' as Resource<<T extends Doc>(client: Client, ref: Ref<T>, doc?: T) => Promise<string>>,
    GetObjectLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    GetDocumentLinkId: '' as Resource<(doc: Doc) => Promise<string>>,
    ParseDocumentId: '' as Resource<(id: string) => Promise<Ref<Document> | undefined>>,
    CanLockDocument: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>,
    CanUnlockDocument: '' as Resource<(doc?: Doc | Doc[]) => Promise<boolean>>
  },
  class: {
    Document: '' as Ref<Class<Document>>,
    DocumentSnapshot: '' as Ref<Class<DocumentSnapshot>>,
    Teamspace: '' as Ref<Class<Teamspace>>
  },
  mixin: {
    DefaultTeamspaceTypeData: '' as Ref<Mixin<Teamspace>>
  },
  component: {
    CreateDocument: '' as AnyComponent,
    DocumentSearchIcon: '' as AnyComponent,
    EditDoc: '' as AnyComponent,
    MyDocuments: '' as AnyComponent,
    NewDocumentHeader: '' as AnyComponent,
    Revision: '' as AnyComponent,
    CreateTeamspace: '' as AnyComponent,
    Documents: '' as AnyComponent,
    DocumentPresenter: '' as AnyComponent,
    DocumentInlineEditor: '' as AnyComponent,
    NotificationDocumentPresenter: '' as AnyComponent,
    TeamspaceSpacePresenter: '' as AnyComponent,
    Move: '' as AnyComponent,
    DocumentToDoPresenter: '' as AnyComponent,
    DocumentIcon: '' as AnyComponent
  },
  action: {
    CreateChildDocument: '' as Ref<Action>,
    CreateDocument: '' as Ref<Action>,
    EditTeamspace: '' as Ref<Action>,
    PublicLink: '' as Ref<Action<Doc, any>>,
    LockContent: '' as Ref<Action<Doc, any>>,
    UnlockContent: '' as Ref<Action<Doc, any>>,
    OpenDocument: '' as Ref<Action<Doc, any>>,
    OpenInSidebar: '' as Ref<Action<Doc, any>>,
    CopyMarkdown: '' as Ref<Action<Doc, any>>,
    Move: '' as Ref<Action<Doc, any>>
  },
  icon: {
    Document: '' as Asset,
    DocumentApplication: '' as Asset,
    Add: '' as Asset,
    Teamspace: '' as Asset,
    References: '' as Asset,
    History: '' as Asset,
    Star: '' as Asset,
    Lock: '' as Asset,
    Unlock: '' as Asset
  },
  app: {
    Documents: '' as Ref<Doc>
  },
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>
  },
  string: {
    NameChangedTo: '' as IntlString,
    ParentChangedTo: '' as IntlString,
    LabelsAdded: '' as IntlString,
    LabelsRemoved: '' as IntlString,
    ActivityDocumentCreated: '' as IntlString,
    ActivityDocumentRemoved: '' as IntlString,
    ConfigLabel: '' as IntlString,
    CreateDocument: '' as IntlString,
    Documents: '' as IntlString,
    ForbidCreateTeamspacePermission: '' as IntlString,
    ForbidCreateTeamspacePermissionDescription: '' as IntlString,
    DocumentNamePlaceholder: '' as IntlString,
    Name: '' as IntlString,
    Cancel: '' as IntlString,
    Document: '' as IntlString,
    SearchDocument: '' as IntlString,
    Version: '' as IntlString,
    Snapshot: '' as IntlString,
    NoVersions: '' as IntlString,
    NoBaseVersion: '' as IntlString,
    DocumentApplication: '' as IntlString,
    MyDocuments: '' as IntlString,
    Teamspace: '' as IntlString,
    Teamspaces: '' as IntlString,
    Labels: '' as IntlString,
    Authors: '' as IntlString,
    Backlinks: '' as IntlString,
    History: '' as IntlString,
    AddLabel: '' as IntlString,
    NewTeamspace: '' as IntlString,
    CreateTeamspace: '' as IntlString,
    EditTeamspace: '' as IntlString,
    TeamspaceTitle: '' as IntlString,
    TeamspaceMembers: '' as IntlString,
    TeamspaceTitlePlaceholder: '' as IntlString,
    TeamspaceDescriptionPlaceholder: '' as IntlString,
    ChooseIcon: '' as IntlString,
    NoParentDocument: '' as IntlString,
    NoBacklinks: '' as IntlString,
    NoHistory: '' as IntlString,
    RestoreVersion: '' as IntlString,
    SameAsCurrent: '' as IntlString,
    PreviewVersion: '' as IntlString,
    NoComparison: '' as IntlString,
    ChangedInThisVersion: '' as IntlString,
    RestoreVersionConfirm: '' as IntlString,
    CurrentVersion: '' as IntlString,
    Untitled: '' as IntlString,

    Description: '' as IntlString,
    DescriptionPlaceholder: '' as IntlString,

    Star: '' as IntlString,
    Unstar: '' as IntlString,
    CopyDocumentUrl: '' as IntlString,
    DocumentUrlCopied: '' as IntlString,

    Lock: '' as IntlString,
    Unlock: '' as IntlString,
    Locked: '' as IntlString,

    ViewMode: '' as IntlString,
    EditMode: '' as IntlString,
    SuggestMode: '' as IntlString,

    ChildDocuments: '' as IntlString,
    Embedding: '' as IntlString,
    Embeddings: '' as IntlString,

    CompareTo: '' as IntlString,

    Color: '' as IntlString,
    Icon: '' as IntlString,
    ConfigDescription: '' as IntlString,
    ParentDocument: '' as IntlString,
    ChildDocument: '' as IntlString,
    LockedBy: '' as IntlString
  },
  emailTemplate: {
    ContentNotificationText: '' as IntlString,
    ContentNotificationHtml: '' as IntlString,
    ContentNotificationSubject: '' as IntlString
  },
  ids: {
    NoParent: '' as Ref<Document>,
    DocumentNotificationGroup: '' as Ref<NotificationGroup>,
    ContentNotification: '' as Ref<MessageNotificationType>
  },
  descriptor: {
    TeamspaceType: '' as Ref<SpaceTypeDescriptor>
  },
  spaceType: {
    DefaultTeamspaceType: '' as Ref<SpaceType>
  },
  permission: {
    ForbidCreateTeamspace: '' as Ref<Permission>
  }
})

export default documentPlugin
