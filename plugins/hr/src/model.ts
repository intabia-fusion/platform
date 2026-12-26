//
// Copyright © 2022, 2023 Hardcore Engineering Inc.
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

import {
  type AttachedDoc,
  type Doc,
  AccountRole,
  DOMAIN_MODEL,
  IndexKind,
  type Arr,
  type Class,
  type Domain,
  type Markup,
  type Ref,
  type Type as CoreType
} from '@hcengineering/core'
import type { Asset, IntlString } from '@hcengineering/platform'
import { type Contact, type Employee } from '@hcengineering/contact'
import { hrId, type Department, type RequestType, type Staff, type TzDate } from './index'
import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  TypeIntlString,
  TypeMarkup,
  TypeRef,
  TypeString,
  UX,
  type Builder
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'
import calendar from '@hcengineering/calendar'
import chunter from '@hcengineering/chunter'
import contact from '@hcengineering/contact'
import core from '@hcengineering/core'
import type { TType } from '@hcengineering/model/core'
import view from '@hcengineering/view'
import { classPresenter, createAction } from '@hcengineering/view/model'
import workbench from '@hcengineering/workbench'
import notification from '@hcengineering/notification'
import { PaletteColorIndexes } from '@hcengineering/platform/ui'
import hr from './index'

export { hrId } from '@hcengineering/hr'
export { default } from './index'

export const DOMAIN_HR = 'hr' as Domain

export interface TDepartment extends Doc {}
@Type(hr.class.Department, core.class.Doc, DOMAIN_HR)
@UX(hr.string.Department, hr.icon.Department, undefined, undefined, undefined, hr.string.Departments, 'name')
export abstract class TDepartment {
  @Prop(TypeRef(hr.class.Department), hr.string.ParentDepartmentLabel)
  @Index(IndexKind.Indexed)
  declare parent?: Ref<Department>

  @Prop(TypeString(), core.string.Name)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeString(), core.string.Description)
  @Index(IndexKind.FullText)
  declare description: string

  @Prop(Collection(contact.class.Channel), contact.string.ContactInfo)
  declare channels?: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number

  @Prop(TypeRef(contact.mixin.Employee), hr.string.TeamLead)
  declare teamLead: Ref<Employee> | null

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), contact.string.Members)
  declare members: Ref<Employee>[]

  @Prop(ArrOf(TypeRef(contact.class.Contact)), hr.string.Subscribers)
  declare subscribers?: Arr<Ref<Contact>>

  @Prop(ArrOf(TypeRef(contact.mixin.Employee)), hr.string.Managers)
  declare managers: Arr<Ref<Employee>>

  declare avatar?: string | null
}

export interface TStaff extends Employee {}
@Mixin(hr.mixin.Staff, contact.mixin.Employee)
@UX(hr.string.Staff, hr.icon.HR, 'STFF', 'name')
export abstract class TStaff {
  @Prop(TypeRef(hr.class.Department), hr.string.Department)
  declare department: Ref<Department>
}

export interface TRequestType extends Doc {}
@Type(hr.class.RequestType, core.class.Doc, DOMAIN_MODEL)
@UX(hr.string.RequestType)
export abstract class TRequestType {
  @Prop(TypeIntlString(), core.string.Name)
  declare label: IntlString

  declare icon: Asset

  declare value: number

  declare color: number
}

export interface TTzDate extends TType {}
@Type(hr.class.TzDate, core.class.Type)
@UX(core.string.Timestamp)
export abstract class TTzDate {
  declare year: number
  declare month: number
  declare day: number
  declare offset: number
}

/**
 * @public
 */
export function TypeTzDate (): CoreType<TzDate> {
  return { _class: hr.class.TzDate, label: core.string.Timestamp }
}

export interface TRequest extends AttachedDoc {}
@Type(hr.class.Request, core.class.AttachedDoc, DOMAIN_HR)
@UX(hr.string.Request, hr.icon.PTO)
export abstract class TRequest {
  @Prop(TypeRef(hr.mixin.Staff), contact.string.Employee)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<Staff>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  @Index(IndexKind.Indexed)
  declare attachedToClass: Ref<Class<Staff>>

  @Prop(TypeRef(hr.class.Department), hr.string.Department)
  @Index(IndexKind.Indexed)
  declare department: Ref<Department>

  @Prop(TypeRef(hr.class.RequestType), hr.string.RequestType)
  @Hidden()
  declare type: Ref<RequestType>

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(TypeMarkup(), core.string.Description)
  @Index(IndexKind.FullText)
  declare description: Markup

  // Date always in UTC
  @Prop(TypeTzDate(), calendar.string.Date)
  declare tzDate: TzDate

  @Prop(TypeTzDate(), calendar.string.DueTo)
  declare tzDueDate: TzDate
}

export interface TPublicHoliday extends Doc {}
@Type(hr.class.PublicHoliday, core.class.Doc, DOMAIN_HR)
@UX(hr.string.PublicHoliday)
export abstract class TPublicHoliday {
  declare title: string

  declare description: string

  declare date: TzDate

  declare department: Ref<Department>
}

export function createModel (builder: Builder): void {
  builder.createModel(TDepartment, TRequest, TRequestType, TPublicHoliday, TStaff, TTzDate)

  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: hr.string.HRApplication,
      icon: hr.icon.HR,
      accessLevel: AccountRole.User,
      alias: hrId,
      hidden: false,
      hasNavigator: true,
      component: hr.component.Schedule
    },
    hr.app.HR
  )

  builder.mixin(hr.class.Department, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: hr.component.DepartmentEditor
  })

  builder.mixin(hr.class.Department, core.class.Class, view.mixin.AttributePresenter, {
    presenter: hr.component.DepartmentRefPresenter
  })

  builder.mixin(hr.class.Department, core.class.Class, view.mixin.ObjectEditor, {
    editor: hr.component.EditDepartment
  })

  builder.mixin(hr.class.Department, core.class.Class, view.mixin.ArrayEditor, {
    inlineEditor: view.component.ArrayEditor
  })

  builder.mixin(hr.class.Request, core.class.Class, view.mixin.ObjectEditor, {
    editor: hr.component.EditRequest
  })

  classPresenter(builder, hr.class.TzDate, hr.component.TzDatePresenter, hr.component.TzDateEditor)

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.Vacation,
      icon: hr.icon.Vacation,
      color: 2,
      value: -1
    },
    hr.ids.Vacation
  )

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.Sick,
      icon: hr.icon.Sick,
      color: PaletteColorIndexes.Turquoise,
      value: -1
    },
    hr.ids.Sick
  )

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.PTO,
      icon: hr.icon.PTO,
      color: PaletteColorIndexes.Firework,
      value: -1
    },
    hr.ids.PTO
  )

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.PTO2,
      icon: hr.icon.PTO2,
      color: PaletteColorIndexes.Watermelon,
      value: -0.5
    },
    hr.ids.PTO2
  )

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.Overtime,
      icon: hr.icon.Overtime,
      color: PaletteColorIndexes.Waterway,
      value: 1
    },
    hr.ids.Overtime
  )

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.Overtime2,
      icon: hr.icon.Overtime2,
      color: PaletteColorIndexes.Cerulean,
      value: 0.5
    },
    hr.ids.Overtime2
  )

  builder.createDoc(
    hr.class.RequestType,
    core.space.Model,
    {
      label: hr.string.Remote,
      icon: hr.icon.Remote,
      color: PaletteColorIndexes.Coin,
      value: 0
    },
    hr.ids.Remote
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPanel,
      actionProps: { element: 'content' },
      label: view.string.Open,
      icon: view.icon.Open,
      keyBinding: ['e'],
      input: 'any',
      category: hr.category.HR,
      target: hr.class.Department,
      context: { mode: 'context', application: hr.app.HR, group: 'create' }
    },
    hr.action.EditDepartment
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: hr.component.CreateDepartment,
        element: 'top',
        fillProps: {
          _id: 'parent'
        }
      },
      label: hr.string.CreateDepartment,
      icon: hr.icon.Department,
      input: 'focus',
      category: hr.category.HR,
      target: hr.class.Department,
      context: { mode: 'context', application: hr.app.HR, group: 'create' }
    },
    hr.action.CreateDepartment
  )

  createAction(
    builder,
    {
      action: view.actionImpl.Delete,
      label: view.string.Delete,
      icon: view.icon.Delete,
      input: 'any',
      category: hr.category.HR,
      keyBinding: ['Meta + Backspace'],
      query: {
        'members.length': 0,
        _id: { $nin: [hr.ids.Head] }
      },
      target: hr.class.Department,
      context: { mode: ['context', 'browser'], group: 'tools' },
      override: [view.action.Delete]
    },
    hr.action.ArchiveDepartment
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPanel,
      actionProps: { element: 'content' },
      label: view.string.Open,
      icon: view.icon.Open,
      keyBinding: ['e'],
      input: 'any',
      category: hr.category.HR,
      target: hr.class.Request,
      context: { mode: 'context', application: hr.app.HR, group: 'create' },
      override: [view.action.Open]
    },
    hr.action.EditRequest
  )

  createAction(
    builder,
    {
      action: hr.actionImpl.EditRequestType,
      actionProps: {},
      label: hr.string.EditRequestType,
      icon: view.icon.Edit,
      input: 'any',
      category: hr.category.HR,
      target: hr.class.Request,
      context: { mode: 'context', application: hr.app.HR, group: 'edit' }
    },
    hr.action.EditRequestType
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: hr.mixin.Staff,
      descriptor: view.viewlet.Table,
      config: [
        '',
        {
          key: '$lookup.channels',
          label: contact.string.ContactInfo,
          sortingKey: ['$lookup.channels.lastMessage', 'channels']
        },
        'modifiedOn'
      ]
    },
    hr.viewlet.TableMember
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: hr.mixin.Staff,
      descriptor: view.viewlet.Table,
      config: ['']
    },
    hr.viewlet.StaffStats
  )

  createAction(builder, {
    action: view.actionImpl.ValueSelector,
    actionPopup: view.component.ValueSelector,
    actionProps: {
      attribute: 'department',
      _class: hr.class.Department,
      query: {},
      searchField: 'name',
      placeholder: hr.string.Department,
      castRequest: hr.mixin.Staff
    },
    label: hr.string.Department,
    icon: hr.icon.Department,
    input: 'none',
    category: hr.category.HR,
    target: hr.mixin.Staff,
    context: {
      mode: ['context'],
      application: hr.app.HR,
      group: 'associate'
    }
  })

  builder.mixin(hr.class.Request, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: hr.component.RequestPresenter
  })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: hr.string.HRApplication,
      icon: hr.icon.HR
    },
    hr.ids.HRNotificationGroup
  )

  // TODO: FIXME LATER
  // builder.createDoc(
  //   notification.class.NotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     generated: false,
  //     label: hr.string.RequestCreated,
  //     group: hr.ids.HRNotificationGroup,
  //     // will be created with different trigger
  //     txClasses: [],
  //     objectClass: hr.class.Request,
  //     defaultEnabled: true,
  //     templates: {
  //       textTemplate: 'New request: {doc}',
  //       htmlTemplate: 'New request: {doc}',
  //       subjectTemplate: 'New request'
  //     }
  //   },
  //   hr.ids.CreateRequestNotification
  // )

  // TODO: FIXME LATER
  // builder.createDoc(
  //   notification.class.NotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     generated: false,
  //     group: hr.ids.HRNotificationGroup,
  //     label: hr.string.RequestUpdated,
  //     // will be created with different trigger
  //     txClasses: [],
  //     objectClass: hr.class.Request,
  //     defaultEnabled: true,
  //     templates: {
  //       textTemplate: 'Request updated: {doc}',
  //       htmlTemplate: 'Request updated: {doc}',
  //       subjectTemplate: 'Request updated'
  //     }
  //   },
  //   hr.ids.UpdateRequestNotification
  // )

  // TODO: FIXME LATER
  // builder.createDoc(
  //   notification.class.NotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     group: hr.ids.HRNotificationGroup,
  //     generated: false,
  //     label: hr.string.RequestRemoved,
  //     // will be created with different trigger
  //     txClasses: [],
  //     objectClass: hr.class.Request,
  //     defaultEnabled: true,
  //     templates: {
  //       textTemplate: 'Request removed: {doc}',
  //       htmlTemplate: 'Request removed: {doc}',
  //       subjectTemplate: 'Request removed'
  //     }
  //   },
  //   hr.ids.RemoveRequestNotification
  // )

  // TODO: FIXME LATER
  // builder.createDoc(
  //   notification.class.NotificationType,
  //   core.space.Model,
  //   {
  //     hidden: false,
  //     generated: false,
  //     group: hr.ids.HRNotificationGroup,
  //     label: hr.string.PublicHoliday,
  //     // will be created with different trigger
  //     txClasses: [],
  //     objectClass: hr.class.PublicHoliday,
  //     defaultEnabled: true,
  //     templates: {
  //       textTemplate: 'New public holiday: {doc}',
  //       htmlTemplate: 'New public holiday: {doc}',
  //       subjectTemplate: 'New public holiday'
  //     }
  //   },
  //   hr.ids.CreatePublicHolidayNotification
  // )

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_HR,
    disabled: [{ modifiedOn: 1 }, { modifiedBy: 1 }, { createdBy: 1 }, { attachedToClass: 1 }, { createdOn: -1 }]
  })

  builder.mixin(hr.class.Department, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: hr.component.DepartmentPresenter
  })
}
