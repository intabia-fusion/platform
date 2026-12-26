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

import type { Attribute, Class, Client, Doc, Mixin, Permission, Ref, Status } from '@hcengineering/core'
import type {
  Asset,
  IntlString,
  Plugin,
  Resource,
  StatusCode,
  Status as OperationStatus
} from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { ProjectTypeDescriptor, TaskType, ProjectType, TaskTypeDescriptor } from '@hcengineering/task'
import type { AnyComponent, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { Applicant, ApplicantMatch, Candidate, Opinion, Review, Vacancy, VacancyList } from './types'
import type { MessageNotificationType, NotificationGroup } from '@hcengineering/notification'
import type { TagCategory } from '@hcengineering/tags'
import type { ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import {
  Action,
  type ActionCategory,
  type ViewAction,
  type ViewActionAvailabilityFunction,
  type ViewQueryAction,
  type Viewlet,
  type ViewletViewAction,
  type FilterFunction,
  type FilterMode
} from '@hcengineering/view'

export type * from './types'
export * from './analytics'

/**
 * @public
 */
export const recruitId = 'recruit' as Plugin

/**
 * @public
 */
const recruit = plugin(recruitId, {
  taskTypeStatus: {
    Backlog: '' as Ref<Status>,
    HRInterview: '' as Ref<Status>,
    TechnicalInterview: '' as Ref<Status>,
    TestTask: '' as Ref<Status>,
    Offer: '' as Ref<Status>,
    Won: '' as Ref<Status>,
    Lost: '' as Ref<Status>
  },
  specialViewAction: {
    TableCandidate: '' as Ref<ViewletViewAction>
  },
  template: {
    DefaultVacancy: '' as Ref<ProjectType>
  },
  ids: {
    VacancyNotificationGroup: '' as Ref<NotificationGroup>,
    CandidateNotificationGroup: '' as Ref<NotificationGroup>,
    ReviewNotificationGroup: '' as Ref<NotificationGroup>,
    ApplicationNotificationGroup: '' as Ref<NotificationGroup>,
    AssigneeNotification: '' as Ref<MessageNotificationType>,
    ApplicationCreateNotification: '' as Ref<MessageNotificationType>,
    ReviewCreateNotification: '' as Ref<MessageNotificationType>
  },
  validator: {
    ApplicantValidator: '' as Resource<<T extends Doc>(doc: T, client: Client) => Promise<OperationStatus>>
  },
  actionImpl: {
    CreateOpinion: '' as ViewAction,
    MoveApplicant: '' as ViewAction
  },
  filter: {
    HasActive: '' as Ref<FilterMode>,
    NoActive: '' as Ref<FilterMode>,
    None: '' as Ref<FilterMode>
  },
  function: {
    IdProvider: '' as Resource<(doc: Doc) => Promise<string>>,
    AppTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    AppIdentifierProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    VacancyIdentifierProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    ReviewIdentifierProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    VacTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    RevTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    HasActiveApplicant: '' as FilterFunction,
    HasNoActiveApplicant: '' as FilterFunction,
    NoneApplications: '' as FilterFunction,
    GetObjectLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    GetIdObjectLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    GetObjectLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<string>>,
    GetTalentId: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<string>>,
    HideDoneState: '' as ViewQueryAction,
    ApplicantHasEmail: '' as Resource<ViewActionAvailabilityFunction>,
    ParseLinkId: '' as Resource<(id: string) => Promise<Ref<Doc> | undefined>>
  },
  completion: {
    ApplicationQuery: '' as Resource<ObjectSearchFactory>,
    ApplicationCategory: '' as Ref<ObjectSearchCategory>,
    VacancyCategory: '' as Ref<ObjectSearchCategory>,
    VacancyQuery: '' as Resource<ObjectSearchFactory>
  },
  category: {
    Other: '' as Ref<TagCategory>,
    Category: '' as Ref<TagCategory>,
    Recruit: '' as Ref<ActionCategory>
  },
  status: {
    ApplicationExists: '' as StatusCode,
    TalentRequired: '' as StatusCode,
    VacancyRequired: '' as StatusCode
  },
  viewlet: {
    VacancyApplicationsShort: '' as Ref<Viewlet>,
    VacancyApplicationsEmbeddeed: '' as Ref<Viewlet>,
    TableCandidate: '' as Ref<Viewlet>,
    TableVacancy: '' as Ref<Viewlet>,
    ListVacancy: '' as Ref<Viewlet>,
    ApplicantTable: '' as Ref<Viewlet>,
    ApplicantKanban: '' as Ref<Viewlet>,
    ListApplicant: '' as Ref<Viewlet>,
    ListTalent: '' as Ref<Viewlet>,
    ListCompanies: '' as Ref<Viewlet>,
    TableApplicant: '' as Ref<Viewlet>,
    TableApplicantMatch: '' as Ref<Viewlet>,
    CalendarReview: '' as Ref<Viewlet>,
    TableReview: '' as Ref<Viewlet>,
    TableVacancyList: '' as Ref<Viewlet>,
    ApplicantDashboard: '' as Ref<Viewlet>
  },
  app: {
    Recruit: '' as Ref<Doc>
  },
  class: {
    Applicant: '' as Ref<Class<Applicant>>,
    ApplicantMatch: '' as Ref<Class<ApplicantMatch>>,
    Vacancy: '' as Ref<Class<Vacancy>>,
    Review: '' as Ref<Class<Review>>,
    Opinion: '' as Ref<Class<Opinion>>,
    ApplicantTaskType: '' as Ref<Class<Applicant>>
  },
  descriptors: {
    VacancyType: '' as Ref<ProjectTypeDescriptor>,
    Application: '' as Ref<TaskTypeDescriptor>
  },
  action: {
    CreateTalent: '' as Ref<Action<Doc, any>>,
    CreateOpinion: '' as Ref<Action>,
    CreateGlobalApplication: '' as Ref<Action<Doc, any>>,
    CopyApplicationId: '' as Ref<Action<Doc, any>>,
    CopyApplicationLink: '' as Ref<Action<Doc, any>>,
    CopyCandidateLink: '' as Ref<Action<Doc, any>>,
    MoveApplicant: '' as Ref<Action>,
    GetTalentIds: '' as Ref<Action<Doc, any>>,
    WriteEmail: '' as Ref<Action<Doc, any>>,
    EditStatuses: '' as Ref<Action>
  },
  mixin: {
    Candidate: '' as Ref<Mixin<Candidate>>,
    VacancyList: '' as Ref<Mixin<VacancyList>>,
    DefaultVacancyTypeData: '' as Ref<Mixin<Vacancy>>
  },
  attribute: {
    State: '' as Ref<Attribute<Status>>
  },
  component: {
    EditVacancy: '' as AnyComponent,
    VacancyItemPresenter: '' as AnyComponent,
    VacancyCountPresenter: '' as AnyComponent,
    OpinionsPresenter: '' as AnyComponent,
    VacancyModifiedPresenter: '' as AnyComponent,
    CreateVacancy: '' as AnyComponent,
    CreateCandidate: '' as AnyComponent,
    CreateApplication: '' as AnyComponent,
    KanbanCard: '' as AnyComponent,
    ApplicationPresenter: '' as AnyComponent,
    ApplicationsPresenter: '' as AnyComponent,
    VacancyPresenter: '' as AnyComponent,
    EditApplication: '' as AnyComponent,
    TemplatesIcon: '' as AnyComponent,
    Applications: '' as AnyComponent,
    SkillsView: '' as AnyComponent,
    Vacancies: '' as AnyComponent,
    Organizations: '' as AnyComponent,

    CreateReview: '' as AnyComponent,
    Reviews: '' as AnyComponent,
    KanbanReviewCard: '' as AnyComponent,
    EditReview: '' as AnyComponent,
    ReviewPresenter: '' as AnyComponent,
    Opinions: '' as AnyComponent,
    OpinionPresenter: '' as AnyComponent,
    NewCandidateHeader: '' as AnyComponent,
    ApplicantFilter: '' as AnyComponent,
    VacancyList: '' as AnyComponent,
    VacancyTemplateEditor: '' as AnyComponent,
    ApplicationMatchPresenter: '' as AnyComponent,

    NotificationApplicantPresenter: '' as AnyComponent,
    VacancyEditor: '' as AnyComponent,
    ApplicantNamePresenter: '' as AnyComponent
  },
  string: {
    ConfigLabel: '' as IntlString,
    RecruitApplication: '' as IntlString,
    Application: '' as IntlString,
    Vacancy: '' as IntlString,
    Review: '' as IntlString,
    Talent: '' as IntlString,
    ForbidCreateVacancyPermission: '' as IntlString,
    ForbidCreateVacancyPermissionDescription: '' as IntlString,
    CreateVacancy: '' as IntlString,
    VacancyName: '' as IntlString,
    VacancyPlaceholder: '' as IntlString,
    VacancyDescription: '' as IntlString,
    CandidatesDescription: '' as IntlString,
    CreateAnApplication: '' as IntlString,
    NoVacancies: '' as IntlString,
    NoApplicationsForTalent: '' as IntlString,
    NoApplicationsForVacancy: '' as IntlString,
    FirstName: '' as IntlString,
    LastName: '' as IntlString,
    Talents: '' as IntlString,
    CreateApplication: '' as IntlString,
    ApplicationCreateLabel: '' as IntlString,
    VacancyCreateLabel: '' as IntlString,
    DefaultVacancy: '' as IntlString,
    CompanyCreateLabel: '' as IntlString,
    SelectVacancy: '' as IntlString,
    TalentCreateLabel: '' as IntlString,
    CreateTalent: '' as IntlString,
    CreateTalentDialogClose: '' as IntlString,
    CreateTalentDialogCloseNote: '' as IntlString,
    ResumeDraft: '' as IntlString,
    AssignRecruiter: '' as IntlString,
    Recruiters: '' as IntlString,
    UnAssignRecruiter: '' as IntlString,
    UnAssignCompany: '' as IntlString,
    Create: '' as IntlString,
    Applications: '' as IntlString,
    ThisVacancyIsPrivate: '' as IntlString,
    Description: '' as IntlString,
    Verdict: '' as IntlString,
    Company: '' as IntlString,
    Edit: '' as IntlString,
    Delete: '' as IntlString,
    WorkLocationPreferences: '' as IntlString,
    Onsite: '' as IntlString,
    Remote: '' as IntlString,
    SkillLabel: '' as IntlString,
    SkillsLabel: '' as IntlString,
    SkillCreateLabel: '' as IntlString,
    General: '' as IntlString,
    Members: '' as IntlString,
    Yes: '' as IntlString,
    No: '' as IntlString,
    NA: '' as IntlString,
    PersonFirstNamePlaceholder: '' as IntlString,
    PersonLastNamePlaceholder: '' as IntlString,
    Location: '' as IntlString,
    Title: '' as IntlString,
    Vacancies: '' as IntlString,
    Organizations: '' as IntlString,

    CopyLink: '' as IntlString,
    CopyId: '' as IntlString,
    ReviewCreateLabel: '' as IntlString,
    NewReview: '' as IntlString,
    CreateReview: '' as IntlString,
    CreateReviewParams: '' as IntlString,
    Reviews: '' as IntlString,
    NoReviewForCandidate: '' as IntlString,
    CreateAnReview: '' as IntlString,
    CreateOpinion: '' as IntlString,
    Opinion: '' as IntlString,
    OpinionValue: '' as IntlString,
    OpinionValuePlaceholder: '' as IntlString,
    OpinionSave: '' as IntlString,
    Opinions: '' as IntlString,
    StartDate: '' as IntlString,
    DueDate: '' as IntlString,
    TalentReviews: '' as IntlString,
    AddDescription: '' as IntlString,
    NumberSkills: '' as IntlString,
    AddDropHere: '' as IntlString,
    Uploading: '' as IntlString,
    Parsing: '' as IntlString,
    TalentSelect: '' as IntlString,
    FullDescription: '' as IntlString,
    HasActiveApplicant: '' as IntlString,
    HasNoActiveApplicant: '' as IntlString,
    NoneApplications: '' as IntlString,

    VacancyMatching: '' as IntlString,
    Score: '' as IntlString,
    Match: '' as IntlString,
    PerformMatch: '' as IntlString,
    MoveApplication: '' as IntlString,
    MyApplications: '' as IntlString,

    TemplateReplace: '' as IntlString,
    TemplateReplaceConfirm: '' as IntlString,
    Apply: '' as IntlString,
    OpenVacancyList: '' as IntlString,
    Export: '' as IntlString,
    GetTalentIds: '' as IntlString,
    CreateNewSkills: '' as IntlString,
    SwapFirstAndLastNames: '' as IntlString,
    ApplicationsShort: '' as IntlString,
    TalentPools: '' as IntlString,
    SearchApplication: '' as IntlString,
    SearchVacancy: '' as IntlString,
    AssignedRecruiter: '' as IntlString,
    Due: '' as IntlString,
    Source: '' as IntlString,
    ManageVacancyStatuses: '' as IntlString,
    EditVacancy: '' as IntlString,
    GotoTalents: '' as IntlString,
    GotoVacancies: '' as IntlString,
    GotoSkills: '' as IntlString,
    GotoMyApplications: '' as IntlString,
    GotoApplicants: '' as IntlString,
    GotoRecruitApplication: '' as IntlString,
    VacancyList: '' as IntlString,
    ConfigDescription: '' as IntlString,
    ShowApplications: '' as IntlString,
    HideDoneState: '' as IntlString,
    HideArchivedVacancies: '' as IntlString,
    HideApplicantsFromArchivedVacancies: '' as IntlString
  },
  emailTemplate: {
    AssigneeNotificationText: '' as IntlString,
    AssigneeNotificationHtml: '' as IntlString,
    AssigneeNotificationSubject: '' as IntlString,
    ApplicationCreateNotificationText: '' as IntlString,
    ApplicationCreateNotificationHtml: '' as IntlString,
    ApplicationCreateNotificationSubject: '' as IntlString,
    ReviewCreateNotificationText: '' as IntlString,
    ReviewCreateNotificationHtml: '' as IntlString,
    ReviewCreateNotificationSubject: '' as IntlString
  },
  icon: {
    RecruitApplication: '' as Asset,
    Vacancy: '' as Asset,
    Location: '' as Asset,
    Calendar: '' as Asset,
    Create: '' as Asset,
    Application: '' as Asset,
    Review: '' as Asset,
    Opinion: '' as Asset,
    CreateCandidate: '' as Asset,
    AssignedToMe: '' as Asset,
    Reviews: '' as Asset,
    Skills: '' as Asset,
    Issue: '' as Asset,
    Schedule: '' as Asset,
    Talents: '' as Asset,
    Applications: '' as Asset
  },
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>
  },
  taskTypes: {
    Applicant: '' as Ref<TaskType>
  },
  permission: {
    ForbidCreateVacancy: '' as Ref<Permission>
  }
})

export default recruit
