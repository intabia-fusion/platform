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

import core, {
  type Markup,
  type AttachedDoc,
  type Doc,
  type SpaceType,
  type SpaceTypeDescriptor,
  DateRangeMode,
  IndexKind,
  type Class,
  type MarkupBlobRef,
  type Domain,
  type Ref,
  type Timestamp,
  type Type as CoreType,
  type CollectionSize,
  type Role,
  type TypedSpace,
  type RolesAssignment,
  type Rank
} from '@hcengineering/core'
import chunter, { type ChatMessage } from '@hcengineering/chunter'

import request from '@hcengineering/request'
import documents, {
  type ChangeControl,
  type ControlledDocumentState,
  type Document,
  type HierarchyDocument,
  type DocumentApprovalRequest,
  type DocumentCategory,
  type DocumentRequest,
  type DocumentReviewRequest,
  type DocumentComment,
  type DocumentSpace,
  type DocumentSpaceType,
  type DocumentSpaceTypeDescriptor,
  type DocumentState,
  type DocumentTemplate,
  type DocumentMeta,
  type ExternalSpace,
  type OrgSpace,
  type Project,
  type ProjectDocument,
  type ProjectMeta,
  type DocumentAttachmentState,
  type DocumentSnapshot
} from './index'
import attachment, { type Attachment } from '@hcengineering/attachment'
import contact, { type Employee } from '@hcengineering/contact'

import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  TypeBoolean,
  TypeDate,
  TypeNumber,
  TypeRecord,
  TypeRef,
  TypeString,
  UX,
  TypeCollaborativeDoc,
  TypeMarkup,
  ReadOnly,
  TypeRank
} from '@hcengineering/model'

import { getEmbeddedLabel } from '@hcengineering/platform'
import tags, { type TagReference } from '@hcengineering/tags'
import time, { type ToDo } from '@hcengineering/time'
import training, { type Training, type TrainingRequest } from '@hcengineering/training'

export const DOMAIN_DOCUMENTS = 'documents' as Domain

export interface TDocumentSpace extends TypedSpace {}
@Type(documents.class.DocumentSpace, core.class.TypedSpace)
@UX(core.string.Space)
export abstract class TDocumentSpace {
  @Prop(TypeRef(documents.class.DocumentSpaceType), documents.string.DocumentSpaceType)
  declare type: Ref<DocumentSpaceType>
}

export interface TDocumentSpaceType extends SpaceType {}
@Type(documents.class.DocumentSpaceType, core.class.SpaceType)
export abstract class TDocumentSpaceType {
  @Prop(TypeRef(documents.class.DocumentSpaceTypeDescriptor), getEmbeddedLabel('Descriptor'))
  declare descriptor: Ref<DocumentSpaceTypeDescriptor>

  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('Target Class'))
  declare targetClass: Ref<Class<DocumentSpace>>

  // Whether the space is allowed to contain projects
  @Prop(TypeBoolean(), getEmbeddedLabel('Projects'))
  declare projects: boolean
}

export interface TDocumentSpaceTypeDescriptor extends SpaceTypeDescriptor {}
@Type(documents.class.DocumentSpaceTypeDescriptor, core.class.SpaceTypeDescriptor)
export abstract class TDocumentSpaceTypeDescriptor {
  declare projectClass?: Ref<Class<Project>>

  // Default value for projects in the space type
  declare withProjects?: boolean
}

export interface TOrgSpace extends OrgSpace {}
@Type(documents.class.OrgSpace, documents.class.DocumentSpace)
export abstract class TOrgSpace {}

export interface TExternalSpace extends ExternalSpace {}
@Type(documents.class.ExternalSpace, documents.class.DocumentSpace)
export abstract class TExternalSpace {}

export interface TProject extends Project {}
@Type(documents.class.Project, core.class.Doc, DOMAIN_DOCUMENTS)
export abstract class TProject {
  @Prop(TypeRef(documents.class.DocumentSpace), documents.string.Space)
  @Index(IndexKind.Indexed)
  declare space: Ref<DocumentSpace>

  @Prop(TypeString(), documents.string.Name)
  @Index(IndexKind.FullText)
  @ReadOnly()
  declare name: string

  @Prop(TypeBoolean(), documents.string.Readonly)
  @ReadOnly()
  @Hidden()
  declare readonly: boolean
}

export interface TDocumentMeta extends Doc {}
@Type(documents.class.DocumentMeta, core.class.Doc, DOMAIN_DOCUMENTS)
@UX(documents.string.ControlledDocument, documents.icon.Document)
export abstract class TDocumentMeta {
  // A collection of Document's versions
  @Prop(Collection(documents.class.Document), documents.string.Documents)
  declare documents: CollectionSize<Document>

  @Prop(TypeString(), documents.string.Title)
  @Index(IndexKind.FullText)
  declare title: string
}

export interface TProjectMeta extends Doc {}
@Type(documents.class.ProjectMeta, core.class.Doc, DOMAIN_DOCUMENTS)
@UX(documents.string.Project)
export abstract class TProjectMeta {
  @Prop(TypeRef(documents.class.Project), documents.string.Project)
  @Index(IndexKind.Indexed)
  declare project: Ref<Project>

  // Related document meta.
  @Prop(TypeRef(documents.class.DocumentMeta), documents.string.Document)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare meta: Ref<DocumentMeta>

  // Array of parent documents in the hierarchy. The first one is the direct parent, the last one is the hierarchy root.
  @Prop(ArrOf(TypeRef(documents.class.DocumentMeta)), documents.string.Path)
  declare path: Ref<DocumentMeta>[]

  // Direct parent in the hierarchy
  @Prop(TypeRef(documents.class.DocumentMeta), documents.string.Parent)
  @Index(IndexKind.Indexed)
  declare parent: Ref<DocumentMeta>

  // @Prop(TypeRef(documents.class.Document), documents.string.Document)
  // @Index(IndexKind.Indexed)
  //   head!: Ref<HierarchyDocument>

  // head: Ref<HierarchyDocument>
  @Prop(Collection(documents.class.ProjectDocument), documents.string.Documents)
  declare documents: CollectionSize<ProjectDocument>

  @Prop(TypeRank(), core.string.Rank)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare rank: Rank
}

export interface TProjectDocument extends AttachedDoc<ProjectMeta, 'documents', DocumentSpace> {}
@Type(documents.class.ProjectDocument, core.class.AttachedDoc, DOMAIN_DOCUMENTS)
@UX(documents.string.Document)
export abstract class TProjectDocument {
  @Prop(TypeRef(core.class.Space), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<DocumentSpace>

  @Prop(TypeRef(documents.class.ProjectMeta), documents.string.Project)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedTo: Ref<ProjectMeta>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'documents'

  @Prop(TypeRef(documents.class.Project), documents.string.Project)
  @Index(IndexKind.Indexed)
  declare project: Ref<Project>

  @Prop(TypeRef(documents.class.Project), documents.string.Project)
  @Hidden()
  declare initial: Ref<Project>

  @Prop(TypeRef(documents.class.Document), documents.string.Document)
  @Index(IndexKind.Indexed)
  declare document: Ref<HierarchyDocument>
}

export interface TDocument extends Doc<DocumentSpace> {}
@Type(documents.class.Document, core.class.Doc, DOMAIN_DOCUMENTS)
@UX(
  documents.string.Document,
  documents.icon.Document,
  undefined,
  undefined,
  undefined,
  documents.string.Documents,
  'title'
)
export abstract class TDocument {
  @Prop(TypeRef(core.class.Space), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<DocumentSpace>

  // Used as a starting point - as a default content/metadata for a document
  @Prop(TypeRef(documents.mixin.DocumentTemplate), documents.string.DocumentTemplate)
  @Hidden()
  declare template?: Ref<DocumentTemplate>

  @Prop(TypeString(), documents.string.Title)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeString(), documents.string.Title)
  @Index(IndexKind.FullText)
  declare code: string

  @Prop(TypeString(), documents.string.Code)
  @Index(IndexKind.FullText)
  declare prefix: string

  @Prop(TypeNumber(), documents.string.Number)
  @Hidden()
  declare seqNumber: number

  @Prop(TypeNumber(), documents.string.Major)
  declare major: number

  @Prop(TypeNumber(), documents.string.Minor)
  declare minor: number

  @Prop(TypeRef(documents.class.DocumentCategory), documents.string.Category)
  declare category?: Ref<DocumentCategory>

  // Employee who created/released the document
  @Prop(TypeRef(contact.mixin.Employee), documents.string.Author)
  declare author?: Ref<Employee>

  // Employee responsible for working on the document
  @Prop(TypeRef(contact.mixin.Employee), documents.string.Owner)
  declare owner?: Ref<Employee>

  @Prop(TypeDocumentState(), documents.string.Status)
  declare state: DocumentState

  @Prop(TypeCollaborativeDoc(), documents.string.CollaborativeDocument)
  declare content: MarkupBlobRef | null

  // A collection of attached tags(labels)
  @Prop(Collection(tags.class.TagReference), documents.string.Labels)
  declare labels?: CollectionSize<TagReference>

  @Prop(TypeString(), documents.string.MetaAbstract)
  @Index(IndexKind.FullText)
  declare abstract?: string

  // Used to enumerate the comments across revisions of the working copy of the document
  @Prop(TypeNumber(), documents.string.Number)
  @Hidden()
  declare commentSequence: number

  // A collection of document comments to the working copy of the document
  @Prop(Collection(documents.class.DocumentComment), chunter.string.Comments)
  declare comments?: CollectionSize<DocumentComment>

  // A collection of document snapshots
  @Prop(Collection(documents.class.DocumentSnapshot), documents.string.Snapshots)
  declare snapshots?: CollectionSize<DocumentSnapshot>

  // A collection of attachments inlined into the document. E.g. pictures/documents.
  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: CollectionSize<Attachment>
}

export interface THierarchyDocument extends Document, AttachedDoc<DocumentMeta, 'documents', DocumentSpace> {}
@Type(documents.class.HierarchyDocument, documents.class.Document)
@UX(
  documents.string.Document,
  documents.icon.Document,
  undefined,
  undefined,
  undefined,
  documents.string.Documents,
  'title'
)
export abstract class THierarchyDocument {
  @Prop(TypeRef(documents.class.DocumentMeta), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedTo: Ref<DocumentMeta>

  @Prop(TypeRef(core.class.Class), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedToClass: Ref<Class<DocumentMeta>>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'documents'
}

export interface TDocumentTemplate extends Document {}
@Mixin(documents.mixin.DocumentTemplate, documents.class.Document)
@UX(documents.string.DocumentTemplate, documents.icon.Document)
export abstract class TDocumentTemplate {
  @Prop(TypeNumber(), core.string.Collection)
  @Hidden()
  declare sequence: number

  @Prop(TypeString(), documents.string.DocumentPrefix)
  @Index(IndexKind.FullText)
  declare docPrefix: string
}

export interface TDocumentTraining extends Document {}
@Mixin(documents.mixin.DocumentTraining, documents.class.Document)
@UX(training.string.Training, training.icon.Training)
export abstract class TDocumentTraining {
  @Prop(TypeBoolean(), documents.string.DocumentTrainingEnabled, { defaultValue: false })
  declare enabled: boolean

  @Prop(TypeRef(training.class.Training), training.string.Training, { defaultValue: null })
  declare training: Ref<Training> | null

  @Prop(ArrOf(TypeRef(core.class.Role)), training.string.TrainingRequestRoles, { defaultValue: [] })
  declare roles: Array<Ref<Role>>

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), training.string.TrainingRequestTrainees, { defaultValue: [] })
  declare trainees: TrainingRequest['trainees']

  @Prop(TypeNumber(), training.string.TrainingRequestMaxAttempts, { defaultValue: null })
  declare maxAttempts: TrainingRequest['maxAttempts']

  @Prop(TypeNumber(), documents.string.DocumentTrainingDueDays, { defaultValue: null })
  declare dueDays: number | null
}

export interface TDocumentAttachment extends Attachment {}
@Mixin(documents.mixin.DocumentAttachment, attachment.class.Attachment)
export abstract class TDocumentAttachment {
  // 'new' - added in the current version, can be removed instantly
  // 'referenced' - copied from a previous version/template, removal is a soft mark
  @Prop(TypeString(), getEmbeddedLabel('State'))
  @Hidden()
  declare state?: DocumentAttachmentState

  // null clears a prior soft-delete mark (restore); all reads use `deletedIn != null`.
  @Prop(TypeRecord(), getEmbeddedLabel('DeletedIn'))
  @Hidden()
  declare deletedIn?: { major: number, minor: number } | null
}

export interface TDocumentCategory extends Doc<TypedSpace> {}
@Type(documents.class.DocumentCategory, core.class.Doc, DOMAIN_DOCUMENTS)
@UX(documents.string.Category, undefined, undefined, undefined, undefined, undefined, 'title')
export abstract class TDocumentCategory {
  @Prop(TypeRef(core.class.TypedSpace), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TypedSpace>

  // Category code used as an acronym of the category and visible to the end user
  @Prop(TypeString(), documents.string.Code)
  @Index(IndexKind.FullText)
  declare code: string

  @Prop(TypeString(), documents.string.Title)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeMarkup(), documents.string.Description)
  @Index(IndexKind.FullText)
  declare description?: Markup

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: CollectionSize<Attachment>
}

export interface TControlledDocument extends HierarchyDocument {}
@Type(documents.class.ControlledDocument, documents.class.HierarchyDocument)
@UX(
  documents.string.ControlledDocument,
  documents.icon.Document,
  undefined,
  undefined,
  undefined,
  documents.string.ControlledDocuments,
  'title'
)
export abstract class TControlledDocument {
  // A collection of attached review and approval requests for the document
  @Prop(Collection(documents.class.DocumentRequest), documents.string.Requests)
  @Hidden()
  declare requests: CollectionSize<DocumentRequest>

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), documents.string.Reviewers)
  declare reviewers: Ref<Employee>[]

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), documents.string.Approvers)
  declare approvers: Ref<Employee>[]

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), documents.string.ExternalApprovers)
  declare externalApprovers: Ref<Employee>[]

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), documents.string.CoAuthors)
  declare coAuthors: Ref<Employee>[]

  // A period (in months) after which the released document must be reviewed again
  @Prop(TypeNumber(), documents.string.ReviewInterval)
  declare reviewInterval?: number

  @Prop(TypeControlledDocumentState(), documents.string.ControlledStatus)
  declare controlledState?: ControlledDocumentState

  // A date when the document was released
  @Prop(TypeDate(DateRangeMode.DATE), documents.string.EffectiveDate)
  declare effectiveDate?: Timestamp

  // A date when the document is planned to be released as an effective document
  @Prop(TypeDate(DateRangeMode.DATE), documents.string.PlannedEffectiveDate)
  @Hidden()
  declare plannedEffectiveDate?: Timestamp

  // An entitiy describing the reason for this document (version)
  @Prop(TypeRef(documents.class.Document), documents.string.ChangeControl)
  @Hidden()
  declare changeControl: Ref<ChangeControl>

  @Prop(Collection(time.class.ToDo), getEmbeddedLabel('Action Items'))
  declare todos?: CollectionSize<ToDo>
}

export interface TChangeControl extends Doc {}
@Type(documents.class.ChangeControl, core.class.Doc, DOMAIN_DOCUMENTS)
@UX(documents.string.ChangeControl)
export abstract class TChangeControl {
  @Prop(TypeString(), documents.string.Description)
  @Index(IndexKind.FullText)
  declare description: string

  @Prop(TypeString(), documents.string.Reason)
  @Index(IndexKind.FullText)
  declare reason: string

  @Prop(TypeString(), documents.string.ImpactAnalysis)
  declare impact: string

  @Prop(ArrOf(TypeRef(documents.class.Document)), documents.string.ImpactedDocuments)
  declare impactedDocuments: Ref<Document>[]
}

export interface TDocumentSnapshot extends AttachedDoc {}
@Type(documents.class.DocumentSnapshot, core.class.AttachedDoc, DOMAIN_DOCUMENTS)
@UX(documents.string.Snapshot)
export abstract class TDocumentSnapshot {
  @Prop(TypeString(), documents.string.Name)
  declare name?: string

  @Prop(TypeCollaborativeDoc(), documents.string.CollaborativeDocument)
  @Hidden()
  declare content: MarkupBlobRef | null

  @Prop(TypeDocumentState(), documents.string.Status)
  declare state?: DocumentState
}

export interface TControlledDocumentSnapshot extends DocumentSnapshot {}
@Type(documents.class.ControlledDocumentSnapshot, documents.class.DocumentSnapshot)
@UX(documents.string.ControlledSnapshot)
export abstract class TControlledDocumentSnapshot {
  @Prop(TypeControlledDocumentState(), documents.string.Status)
  declare controlledState?: ControlledDocumentState
}

export interface TDocumentComment extends ChatMessage {}
@Type(documents.class.DocumentComment, chunter.class.ChatMessage)
export abstract class TDocumentComment {
  // If empty - attached to the whole document
  @Prop(TypeString(), documents.string.ID)
  declare nodeId?: string

  @Prop(TypeBoolean(), documents.string.Resolve)
  declare resolved?: boolean

  @Prop(TypeNumber(), documents.string.Index)
  declare index?: number
}

export interface TDocumentRequest extends DocumentRequest {}
@Type(documents.class.DocumentRequest, request.class.Request)
@UX(documents.string.DocumentRequest)
export abstract class TDocumentRequest {}

export interface TDocumentReviewRequest extends DocumentReviewRequest {}
@Type(documents.class.DocumentReviewRequest, documents.class.DocumentRequest)
@UX(documents.string.DocumentReviewRequest, documents.icon.Document)
export abstract class TDocumentReviewRequest {}

export interface TDocumentApprovalRequest extends DocumentApprovalRequest {}
@Type(documents.class.DocumentApprovalRequest, documents.class.DocumentRequest)
@UX(documents.string.DocumentApprovalRequest, documents.icon.Document)
export abstract class TDocumentApprovalRequest {}

export interface TDocumentSpaceTypeData extends TDocumentSpace, RolesAssignment {}
@Mixin(documents.mixin.DocumentSpaceTypeData, documents.class.DocumentSpace)
@UX(getEmbeddedLabel('Default Documents'), documents.icon.Document)
export abstract class TDocumentSpaceTypeData {}

/**
 * @public
 */
export function TypeDocumentState (): CoreType<DocumentState> {
  return { _class: documents.class.TypeDocumentState, label: documents.string.Status }
}

export interface TTypeDocumentState extends CoreType<any> {}
@UX(documents.string.Status)
@Type(documents.class.TypeDocumentState, core.class.Type)
export abstract class TTypeDocumentState {}

/**
 * @public
 */
export function TypeControlledDocumentState (): CoreType<ControlledDocumentState> {
  return { _class: documents.class.TypeControlledDocumentState, label: documents.string.ControlledStatus }
}

export interface TTypeControlledDocumentState extends CoreType<any> {}
@UX(documents.string.ControlledStatus)
@Type(documents.class.TypeControlledDocumentState, core.class.Type)
export abstract class TTypeControlledDocumentState {}
