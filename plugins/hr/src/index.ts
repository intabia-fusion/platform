//
// Copyright © 2022 Hardcore Engineering Inc.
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

import type {
  TDepartment as Department,
  TStaff as Staff,
  TRequestType as RequestType,
  TRequest as Request,
  TPublicHoliday as PublicHoliday
} from './model'

import type { Class, Doc, Mixin, Ref, Type } from '@hcengineering/core'
import { NotificationType, type NotificationGroup } from '@hcengineering/notification'
import type { Asset, IntlString, Plugin } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import { Viewlet, type Action, type ActionCategory, type ViewAction } from '@hcengineering/view'

/**
 * @public
 */
export type { TDepartment as Department } from './model'

/**
 * @public
 */
export type { TStaff as Staff } from './model'

/**
 * @public
 */
export type { TRequestType as RequestType } from './model'

/**
 * @public
 */
export interface TzDate {
  year: number
  month: number
  day: number
  offset: number
}

/**
 * @public
 */
export type { TPublicHoliday as PublicHoliday } from './model'

/**
 * @public
 */
export type { TRequest as Request } from './model'

/**
 * @public
 */
export const hrId = 'hr' as Plugin

/**
 * @public
 */
const hr = plugin(hrId, {
  actionImpl: {
    EditRequestType: '' as ViewAction
  },
  action: {
    CreateDepartment: '' as Ref<Action<Doc, any>>,
    EditDepartment: '' as Ref<Action>,
    ArchiveDepartment: '' as Ref<Action>,
    EditRequest: '' as Ref<Action>,
    EditRequestType: '' as Ref<Action>,
    DeleteRequest: '' as Ref<Action>
  },
  category: {
    HR: '' as Ref<ActionCategory>
  },
  component: {
    Structure: '' as AnyComponent,
    CreateDepartment: '' as AnyComponent,
    EditDepartment: '' as AnyComponent,
    DepartmentStaff: '' as AnyComponent,
    DepartmentEditor: '' as AnyComponent,
    Schedule: '' as AnyComponent,
    EditRequest: '' as AnyComponent,
    TzDatePresenter: '' as AnyComponent,
    TzDateEditor: '' as AnyComponent,
    RequestPresenter: '' as AnyComponent,
    DepartmentPresenter: '' as AnyComponent,
    DepartmentRefPresenter: '' as AnyComponent
  },
  string: {
    HRApplication: '' as IntlString,
    Department: '' as IntlString,
    Departments: '' as IntlString,
    ParentDepartmentLabel: '' as IntlString,
    Structure: '' as IntlString,
    CreateDepartment: '' as IntlString,
    CreateDepartmentLabel: '' as IntlString,
    DepartmentPlaceholder: '' as IntlString,
    TeamLead: '' as IntlString,
    SelectEmployee: '' as IntlString,
    UnAssignLead: '' as IntlString,
    MemberCount: '' as IntlString,
    AssignLead: '' as IntlString,
    TeamLeadTooltip: '' as IntlString,
    MoveStaff: '' as IntlString,
    MoveStaffDescr: '' as IntlString,
    AddEmployee: '' as IntlString,
    RequestType: '' as IntlString,
    Schedule: '' as IntlString,
    EditRequest: '' as IntlString,
    EditRequestType: '' as IntlString,
    ChooseNewType: '' as IntlString,
    UnchangeableType: '' as IntlString,
    CreateRequest: '' as IntlString,
    ExistingRequests: '' as IntlString,
    Today: '' as IntlString,
    NoEmployeesInDepartment: '' as IntlString,
    Summary: '' as IntlString,
    Staff: '' as IntlString,
    Members: '' as IntlString,
    NoMembers: '' as IntlString,
    AddMember: '' as IntlString,
    Title: '' as IntlString,
    Description: '' as IntlString,
    PublicHoliday: '' as IntlString,
    PublicHolidays: '' as IntlString,
    MarkAsPublicHoliday: '' as IntlString,
    EditPublicHoliday: '' as IntlString,
    Managers: '' as IntlString,
    Export: '' as IntlString,
    Separator: '' as IntlString,
    ChooseSeparator: '' as IntlString,
    Positions: '' as IntlString,
    WorkingDays: '' as IntlString,
    ReportedDays: '' as IntlString,
    Tasks: '' as IntlString,
    PTOs: '' as IntlString,
    TPD: '' as IntlString,
    EXTRa: '' as IntlString,
    Request: '' as IntlString,
    Vacation: '' as IntlString,
    Sick: '' as IntlString,
    PTO: '' as IntlString,
    PTO2: '' as IntlString,
    Remote: '' as IntlString,
    Overtime: '' as IntlString,
    Overtime2: '' as IntlString,
    Subscribers: '' as IntlString,
    RequestCreated: '' as IntlString,
    RequestUpdated: '' as IntlString,
    RequestRemoved: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString
  },
  app: {
    HR: '' as Ref<Doc>
  },
  class: {
    Department: '' as Ref<Class<Department>>,
    Request: '' as Ref<Class<Request>>,
    RequestType: '' as Ref<Class<RequestType>>,
    TzDate: '' as Ref<Class<Type<TzDate>>>,
    PublicHoliday: '' as Ref<Class<PublicHoliday>>
  },
  mixin: {
    Staff: '' as Ref<Mixin<Staff>>
  },
  icon: {
    HR: '' as Asset,
    Department: '' as Asset,
    Structure: '' as Asset,
    Members: '' as Asset,
    Vacation: '' as Asset,
    Sick: '' as Asset,
    PTO: '' as Asset,
    PTO2: '' as Asset,
    Remote: '' as Asset,
    Overtime: '' as Asset,
    Overtime2: '' as Asset
  },
  ids: {
    Head: '' as Ref<Department>,
    Vacation: '' as Ref<RequestType>,
    Leave: '' as Ref<RequestType>,
    Sick: '' as Ref<RequestType>,
    PTO: '' as Ref<RequestType>,
    PTO2: '' as Ref<RequestType>,
    Remote: '' as Ref<RequestType>,
    Overtime: '' as Ref<RequestType>,
    Overtime2: '' as Ref<RequestType>,
    CreateRequestNotification: '' as Ref<NotificationType>,
    UpdateRequestNotification: '' as Ref<NotificationType>,
    RemoveRequestNotification: '' as Ref<NotificationType>,
    CreatePublicHolidayNotification: '' as Ref<NotificationType>,
    HRNotificationGroup: '' as Ref<NotificationGroup>
  },
  viewlet: {
    TableMember: '' as Ref<Viewlet>,
    StaffStats: '' as Ref<Viewlet>
  }
})

export * from './utils'
export * from './analytics'

/**
 * @public
 */
export default hr
