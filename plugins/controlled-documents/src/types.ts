//
// Copyright © 2022-2023 Hardcore Engineering Inc.
//
import { type TDocumentSpace as DocumentSpace } from './model-types'

import { type Doc } from '@hcengineering/core'

import { Request } from '@hcengineering/request'

/**
 * @public
 *
 * Space for non-document content
 */
export type { TDocumentSpace as DocumentSpace } from './model-types'

/**
 * @public
 */
export type { TDocumentSpaceType as DocumentSpaceType } from './model-types'

/**
 * @public
 */
export type { TDocumentSpaceTypeDescriptor as DocumentSpaceTypeDescriptor } from './model-types'

/**
 * @public
 *
 * Documents space for internal organization documents
 */
export type OrgSpace = DocumentSpace

/**
 * @public
 *
 * Documents space for external documents
 */
export type ExternalSpace = DocumentSpace

/**
 * @public
 */
export interface Project<T extends DocumentSpace = DocumentSpace> extends Doc<T> {
  name: string
  readonly: boolean
}

export type { TDocumentMeta as DocumentMeta } from './model-types'

/**
 * @public
 *
 * Specifies document in the project documents hierarchy
 */
export type { TProjectMeta as ProjectMeta } from './model-types'

/**
 * @public
 *
 * Reference between project meta and document version
 */
export type { TProjectDocument as ProjectDocument } from './model-types'

/**
 * @public
 *
 * Primary document class used to describe any (library) document in the system.
 * Attached to higher-order document.
 */
export type { TDocument as Document } from './model-types'

/**
 * @public
 *
 * Document snapshot attached to collaborative documents
 */
export type { TDocumentSnapshot as DocumentSnapshot } from './model-types'

/**
 * @public
 *
 * Document snapshot extended with collaborative state
 */
export type { TControlledDocumentSnapshot as ControlledDocumentSnapshot } from './model-types'

/**
 * @public
 * Document within a documents hierarchy.
 *
 */
export type { THierarchyDocument as HierarchyDocument } from './model-types'

/**
 * @public
 *
 * Document template mixin. Contains additional data for a document that is supposed
 * to be used as a template for other documents.
 */
export type { TDocumentTemplate as DocumentTemplate } from './model-types'

/**
 * @public
 *
 * Categorizes the document. Used for filtering/permissions.
 * Former "Domain".
 */
export type { TDocumentCategory as DocumentCategory } from './model-types'

/**
 * @public
 *
 * Reflects the state of the document - whether it is work in progress/released/etc.
 */
export enum DocumentState {
  Draft = 'draft',
  Effective = 'effective',
  Archived = 'archived',
  Deleted = 'deleted',
  Obsolete = 'obsolete'
}

/**
 * @public
 *
 * A document which lifecycle is strictly controlled
 */
export type { TControlledDocument as ControlledDocument } from './model-types'

/**
 * @public
 *
 * A
 */
export type { TChangeControl as ChangeControl } from './model-types'

/**
 * @public
 *
 * Extended document state with additional states for controlled documents
 */
export enum ControlledDocumentState {
  InReview = 'inReview',
  Reviewed = 'reviewed',
  InApproval = 'inApproval',
  Approved = 'approved',
  Rejected = 'rejected',
  ToReview = 'toReview'
}

/**
 * @public
 * Base class for all document related requests
 */
export type DocumentRequest = Request

/**
 * @public
 * Request to review a controlled document
 */
export type DocumentReviewRequest = DocumentRequest

/**
 * @public
 * Request for a controlled document approval
 */
export type DocumentApprovalRequest = DocumentRequest

/**
 * @public
 *
 * Attached to Document
 * Could be attached to particular node or the whole document
 */
export type { TDocumentComment as DocumentComment } from './model-types'

/**
 * @public
 *
 * Training mixin, contains additional data on a training bound to document.
 */
export type { TDocumentTraining as DocumentTraining } from './model-types'

/**
 * @public
 *
 * Mixin on attachments of a controlled document.
 * Marks the document version (major.minor) in which the attachment was removed.
 * Attachments are copied across versions; removal is a soft mark, not a physical delete.
 */
export type DocumentAttachmentState = 'new' | 'referenced'

export type { TDocumentAttachment as DocumentAttachment } from './model-types'
