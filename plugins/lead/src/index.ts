//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import type { TCustomer as Customer } from './model/types'

import type { Attribute, Class, Client, Doc, Markup, Ref, Status, Timestamp, Permission } from '@hcengineering/core'
import { Mixin } from '@hcengineering/core'
import type { Asset, IntlString, Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { MessageNotificationType, NotificationGroup } from '@hcengineering/notification'
import type { Action, ActionCategory, Viewlet } from '@hcengineering/view'
import type {
  Project,
  ProjectType,
  ProjectTypeDescriptor,
  Task,
  TaskType,
  TaskTypeDescriptor
} from '@hcengineering/task'

/**
 * @public
 */
export interface Funnel extends Project {
  fullDescription?: Markup
  attachments?: number
}

/**
 * @public
 */

export type { TCustomer as Customer } from './model/types'

/**
 * @public
 */
export interface Lead extends Task {
  space: Ref<Funnel>
  attachedTo: Ref<Customer>
  status: Ref<Status>
  startDate: Timestamp | null
  title: string
}

/**
 * @public
 */
export const leadId = 'lead' as Plugin

/**
 * @public
 */
const lead = plugin(leadId, {
  taskTypeStatus: {
    Backlog: '' as Ref<Status>,
    Incoming: '' as Ref<Status>,
    Negotiation: '' as Ref<Status>,
    OfferPreparing: '' as Ref<Status>,
    MakeADecision: '' as Ref<Status>,
    ContractConclusion: '' as Ref<Status>,
    Won: '' as Ref<Status>,
    Lost: '' as Ref<Status>
  },
  ids: {
    LeadNotificationGroup: '' as Ref<NotificationGroup>,
    CustomerNotificationGroup: '' as Ref<NotificationGroup>,
    FunnelNotificationGroup: '' as Ref<NotificationGroup>,
    LeadCreateNotification: '' as Ref<MessageNotificationType>,
    AssigneeNotification: '' as Ref<MessageNotificationType>
  },
  action: {
    EditStatuses: '' as Ref<Action>,
    CreateGlobalLead: '' as Ref<Action<Doc, any>>
  },
  category: {
    Lead: '' as Ref<ActionCategory>
  },
  viewlet: {
    TableCustomer: '' as Ref<Viewlet>,
    TableFunnel: '' as Ref<Viewlet>,
    TableLead: '' as Ref<Viewlet>,
    ListLead: '' as Ref<Viewlet>,
    DashboardLead: '' as Ref<Viewlet>,
    KanbanLead: '' as Ref<Viewlet>
  },
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>
  },
  function: {
    LeadTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    LeadIdProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    GetObjectLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    GetIdObjectLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    IdProvider: '' as Resource<(doc: Doc) => Promise<string>>,
    ParseLinkId: '' as Resource<(id: string) => Promise<Ref<Doc> | undefined>>
  },
  component: {
    CreateCustomer: '' as AnyComponent,
    LeadsPresenter: '' as AnyComponent,
    CreateFunnel: '' as AnyComponent,
    EditFunnel: '' as AnyComponent,
    MyLeads: '' as AnyComponent,
    TitlePresenter: '' as AnyComponent,
    CreateLead: '' as AnyComponent,
    EditLead: '' as AnyComponent,
    KanbanCard: '' as AnyComponent,
    LeadPresenter: '' as AnyComponent,
    TemplatesIcon: '' as AnyComponent,
    Leads: '' as AnyComponent,
    NewItemsHeader: '' as AnyComponent
  },
  app: {
    Lead: '' as Ref<Doc>
  },
  class: {
    Lead: '' as Ref<Class<Lead>>,
    Funnel: '' as Ref<Class<Funnel>>,
    LeadTaskType: '' as Ref<Class<Lead>>
  },
  mixin: {
    Customer: '' as Ref<Mixin<Customer>>,
    DefaultFunnelTypeData: '' as Ref<Mixin<Funnel>>
  },
  string: {
    Lead: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ForbidCreateFunnelPermission: '' as IntlString,
    ForbidCreateFunnelPermissionDescription: '' as IntlString,
    FunnelName: '' as IntlString,
    DefaultFunnel: '' as IntlString,
    CreateFunnel: '' as IntlString,
    LeadName: '' as IntlString,
    More: '' as IntlString,
    SelectFunnel: '' as IntlString,
    CreateLead: '' as IntlString,
    LeadCreateLabel: '' as IntlString,
    Customer: '' as IntlString,
    SelectCustomer: '' as IntlString,
    Customers: '' as IntlString,
    Leads: '' as IntlString,
    MyLeads: '' as IntlString,
    NoLeadsForDocument: '' as IntlString,
    LeadPlaceholder: '' as IntlString,
    CreateCustomer: '' as IntlString,
    IssueDescriptionPlaceholder: '' as IntlString,
    CreateCustomerLabel: '' as IntlString,
    Description: '' as IntlString,
    FullDescription: '' as IntlString,
    FunnelPlaceholder: '' as IntlString,
    Members: '' as IntlString,
    Assignee: '' as IntlString,
    UnAssign: '' as IntlString,
    FunnelMembers: '' as IntlString,
    EditFunnel: '' as IntlString,
    Funnel: '' as IntlString,
    Funnels: '' as IntlString,
    LeadApplication: '' as IntlString,
    Title: '' as IntlString,
    ManageFunnelStatuses: '' as IntlString,
    GotoLeadApplication: '' as IntlString,
    ConfigDescription: '' as IntlString,
    Website: '' as IntlString,
    Industry: '' as IntlString
  },
  emailTemplate: {
    AssigneeNotificationText: '' as IntlString,
    AssigneeNotificationHtml: '' as IntlString,
    AssigneeNotificationSubject: '' as IntlString
  },
  attribute: {
    State: '' as Ref<Attribute<Status>>
  },
  icon: {
    Funnel: '' as Asset,
    Funnels: '' as Asset,
    Lead: '' as Asset,
    LeadApplication: '' as Asset,
    CreateCustomer: '' as Asset
  },
  descriptors: {
    FunnelType: '' as Ref<ProjectTypeDescriptor>,
    Lead: '' as Ref<TaskTypeDescriptor>
  },
  taskType: {
    Lead: '' as Ref<TaskType>
  },
  template: {
    DefaultFunnel: '' as Ref<ProjectType>
  },
  space: {
    DefaultFunnel: '' as Ref<Funnel>
  },
  permission: {
    ForbidCreateFunnel: '' as Ref<Permission>
  }
})

/**
 * @public
 */
export default lead

export * from './analytics'
