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

import type { Contact, Employee } from '@hcengineering/contact'
import {
  IndexKind,
  type MarkupBlobRef,
  type RolesAssignment,
  type Ref,
  type Status,
  type Timestamp
} from '@hcengineering/core'
import { type Customer, type Funnel, type Lead } from '@hcengineering/lead'
import {
  Collection,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeCollaborativeDoc,
  TypeDate,
  TypeMarkup,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import chunter from '@hcengineering/chunter'
import contact from '@hcengineering/contact'

import core from '@hcengineering/core'
import task from '@hcengineering/task'

import tags from '@hcengineering/tags'
import tracker from '@hcengineering/tracker'

import lead from '../index'

export { leadId } from '@hcengineering/lead'
export { default } from '../index'

export interface TFunnel extends Funnel {}
@Type(lead.class.Funnel, task.class.Project)
@UX(lead.string.Funnel, lead.icon.Funnel)
export abstract class TFunnel {
  @Prop(TypeMarkup(), lead.string.FullDescription)
  @Index(IndexKind.FullText)
  declare fullDescription?: string

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number
}

export interface TLead extends Lead {}
@Type(lead.class.Lead, task.class.Task)
@UX(lead.string.Lead, lead.icon.Lead, 'LEAD', 'title', undefined, lead.string.Leads, 'title')
export abstract class TLead {
  @Prop(TypeRef(contact.class.Contact), lead.string.Customer)
  @ReadOnly()
  declare attachedTo: Ref<Customer>

  @Prop(TypeDate(), task.string.StartDate)
  declare startDate: Timestamp | null

  @Prop(TypeString(), lead.string.Title)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeRef(contact.mixin.Employee), lead.string.Assignee)
  declare assignee: Ref<Employee> | null

  @Prop(TypeRef(core.class.Status), task.string.TaskState, { _id: lead.attribute.State })
  declare status: Ref<Status>
}

export interface TCustomer extends Contact {}
@Mixin(lead.mixin.Customer, contact.class.Contact)
@UX(lead.string.Customer, lead.icon.LeadApplication, 'CUST', undefined, undefined, lead.string.Customers)
export abstract class TCustomer {
  @Prop(Collection(lead.class.Lead), lead.string.Leads)
  declare leads?: number

  @Prop(TypeCollaborativeDoc(), lead.string.Description)
  @Index(IndexKind.FullText)
  declare customerDescription: MarkupBlobRef | null

  @Prop(TypeString(), lead.string.Website)
  declare website?: string

  @Prop(TypeString(), lead.string.Industry)
  declare industry?: string

  @Prop(Collection(tags.class.TagReference, tracker.string.Label), tracker.string.Labels)
  declare labels?: number
}

export interface TDefaultFunnelTypeData extends TFunnel, RolesAssignment {}
@Mixin(lead.mixin.DefaultFunnelTypeData, lead.class.Funnel)
@UX(lead.string.DefaultFunnel, lead.icon.Funnel)
export abstract class TDefaultFunnelTypeData {}

export interface TLeadTaskType extends TLead {}
@Type(lead.class.LeadTaskType, lead.class.Lead)
@UX(lead.string.Lead, lead.icon.Lead, 'LEAD', 'title', undefined, lead.string.Leads, 'title')
export abstract class TLeadTaskType {}
