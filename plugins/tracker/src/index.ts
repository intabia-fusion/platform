//
// Copyright © 2022-2023 Hardcore Engineering Inc.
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
  type TIssue as Issue,
  type TRelatedIssueTarget as RelatedIssueTarget,
  type TTimeSpendReport as TimeSpendReport,
  type TComponent as Component,
  type TMilestone as Milestone,
  type TProjectTargetPreference as ProjectTargetPreference
} from './model/types'

import { Employee, Person } from '@hcengineering/contact'
import {
  Attribute,
  Class,
  type Client,
  type DocManager,
  type StatusCategory,
  MarkupBlobRef,
  Data,
  Doc,
  type Enum,
  Markup,
  type TxOperations,
  Mixin,
  Ref,
  RelatedDocument,
  Space,
  Status,
  Timestamp,
  Type,
  type Permission
} from '@hcengineering/core'
import { Asset, IntlString, Plugin, Resource, type Metadata, type StatusCode, plugin } from '@hcengineering/platform'

import { TagCategory, TagElement, TagReference } from '@hcengineering/tags'

import {
  ProjectType,
  ProjectTypeDescriptor,
  Project as TaskProject,
  TaskStatusFactory,
  TaskType,
  TaskTypeDescriptor
} from '@hcengineering/task'
import type { AnyComponent, ComponentExtensionId, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { DocUpdateMessage } from '@hcengineering/activity'
import type { NotificationGroup, MessageNotificationType } from '@hcengineering/notification'
import type { Application } from '@hcengineering/workbench'
import type { ValueFormatter } from '@hcengineering/converter'
import type { ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import {
  Action,
  ActionCategory,
  IconProps,
  type ViewAction,
  type Viewlet,
  type ViewletViewAction,
  type ViewletDescriptor,
  type AttributeApplierFn,
  type CreateAggregationManagerFunc,
  type GetAllValuesFunc,
  type GrouppingManagerResource,
  type KeyFilter,
  type SortFunc,
  type ViewQueryAction
} from '@hcengineering/view'
import type { Board, BoardNavigationPreference, BoardPreference } from './boards'

export * from './analytics'
export * from './boards'
export * from './boardStatusCondition'
export * from './duration'
export * from './ops'

/**
 * @public
 */
export type IssueStatus = Status

/**
 * @public
 */
export interface Project extends TaskProject, IconProps {
  identifier: string // Project identifier
  sequence: number
  defaultIssueStatus?: Ref<IssueStatus>
  defaultAssignee?: Ref<Employee>
  defaultTimeReportDay: TimeReportDayType
}

/**
 * @public
 */
export type { TProjectTargetPreference as ProjectTargetPreference } from './model/types'

export type RelatedIssueKind = 'classRule' | 'spaceRule'

export interface RelatedClassRule {
  kind: 'classRule'
  ofClass: Ref<Class<Doc>>
}

export interface RelatedSpaceRule {
  kind: 'spaceRule'
  space: Ref<Space>
}

/**
 * @public
 *
 * If defined, will be used to set a default project for this kind of document's related issues.
 */
export type { TRelatedIssueTarget as RelatedIssueTarget } from './model/types'

/**
 * @public
 */
export enum TimeReportDayType {
  CurrentWorkDay = 'CurrentWorkDay',
  PreviousWorkDay = 'PreviousWorkDay'
}

/**
 * @public
 */
export enum IssuePriority {
  NoPriority,
  Urgent,
  High,
  Medium,
  Low
}

/**
 * @public
 */
export enum IssuesGrouping {
  Status = 'status',
  Assignee = 'assignee',
  Priority = 'priority',
  Component = 'component',
  Milestone = 'milestone',
  NoGrouping = '#no_category'
}

/**
 * @public
 */
export enum IssuesOrdering {
  Status = 'status',
  Priority = 'priority',
  LastUpdated = 'modifiedOn',
  DueDate = 'dueDate',
  Manual = 'rank'
}

/**
 * @public
 */
export enum IssuesDateModificationPeriod {
  All = 'all',
  PastWeek = 'pastWeek',
  PastMonth = 'pastMonth'
}

/**
 * @public
 */
export enum MilestoneStatus {
  Planned,
  InProgress,
  Completed,
  Canceled
}

/**
 * @public
 */
export type { TMilestone as Milestone } from './model/types'

/**
 * @public
 */
export type { TIssue as Issue } from './model/types'

/**
 * @public
 */
export interface IssueDraft {
  kind: Ref<TaskType>
  _id: Ref<Issue>
  title: string
  description: Markup
  status?: Ref<IssueStatus>
  priority: IssuePriority
  assignee: Ref<Person> | null
  component: Ref<Component> | null
  space: Ref<Project>
  dueDate: Timestamp | null
  milestone?: Ref<Milestone> | null

  // Estimation in man days
  estimation: number
  parentIssue?: Ref<Issue>
  attachments?: number
  labels: TagReference[]
  subIssues: IssueDraft[]
  template?: {
    // A template issue is based on
    template: Ref<IssueTemplate>
    // Child id in template
    childId?: string
  }
  // Root message of the AI assistant conversation about this draft. Kept in the draft so coming
  // back to an unfinished issue restores the discussion with it, not just the fields.
  assistConversation?: Ref<Doc>
}

/**
 * @public
 */
export interface IssueTemplateData {
  title: string
  description: Markup
  priority: IssuePriority

  assignee: Ref<Person> | null
  component: Ref<Component> | null

  milestone?: Ref<Milestone> | null

  // Estimation in man days
  estimation: number

  labels?: Ref<TagElement>[]

  kind?: Ref<TaskType>
}

/**
 * @public
 */
export interface IssueTemplateChild extends IssueTemplateData {
  id: Ref<Issue>
}

/**
 * @public
 */
export interface IssueTemplate extends Doc, IssueTemplateData {
  space: Ref<Project>

  children: IssueTemplateChild[]

  // Discussion stuff
  comments: number
  attachments?: number

  relations?: RelatedDocument[]
}

/**
 * @public
 *
 * Declares time spend entry
 */
export type { TTimeSpendReport as TimeSpendReport } from './model/types'

/**
 * @public
 */
export interface IssueParentInfo {
  parentId: Ref<Issue>
  identifier: string
  parentTitle: string
  space: Ref<Space>
}

/**
 * @public
 */
export interface IssueChildInfo {
  childId: Ref<Issue>
  estimation: number
  reportedTime: number
  parentId?: Ref<Issue>
}

/**
 * Result of tree-based aggregation of child info.
 * @public
 */
export interface ChildInfoTreeResult {
  totalEstimation: number
  totalReportedTime: number
}

/**
 * A report that mirrors a planner work slot may still lie ahead of now: the slot end is restored
 * from date + value, and a slot in progress is split proportionally. A report entered by hand is
 * time already spent, whatever its duration, unless it is dated ahead.
 *
 * @public
 */
export function splitReportedTime (
  reports: Array<Pick<TimeSpendReport, 'date' | 'value' | 'workslot'>>,
  now: number = Date.now()
): { spent: number, planned: number } {
  let spent = 0
  let total = 0
  for (const report of reports) {
    total += report.value
    if (report.workslot === undefined) {
      if ((report.date ?? 0) <= now) {
        spent += report.value
      }
      continue
    }
    const elapsed = (now - (report.date ?? 0)) / (1000 * 60 * 60)
    spent += Math.min(Math.max(elapsed, 0), report.value)
  }
  return { spent, planned: total - spent }
}

/**
 * Aggregates estimation and reported time from a hierarchical childInfo array.
 *
 * - If childInfo is empty, returns own values.
 * - If any element lacks parentId (legacy data), falls back to flat summation.
 * - Otherwise builds a tree and aggregates bottom-up:
 *   effectiveEst(node) = max(node.estimation, sum(children.effectiveEst))
 *   effectiveReported(node) = node.reportedTime + sum(children.effectiveReported)
 *
 * @public
 */
export function reduceChildInfoTree (
  childInfo: IssueChildInfo[],
  ownEstimation: number,
  ownReportedTime: number
): ChildInfoTreeResult {
  if (childInfo.length === 0) {
    return { totalEstimation: ownEstimation, totalReportedTime: ownReportedTime }
  }

  // Legacy fallback: if any entry lacks parentId, use flat summation
  if (childInfo.some((it) => it.parentId === undefined)) {
    const childEst = childInfo.reduce((a, b) => a + b.estimation, 0)
    const childRep = childInfo.reduce((a, b) => a + b.reportedTime, 0)
    return {
      totalEstimation: ownEstimation + childEst,
      totalReportedTime: ownReportedTime + childRep
    }
  }

  // Build tree: parentId -> children
  const childrenMap = new Map<string, IssueChildInfo[]>()
  const nodeMap = new Map<string, IssueChildInfo>()

  for (const info of childInfo) {
    nodeMap.set(info.childId, info)
    const pid = info.parentId as string
    const arr = childrenMap.get(pid)
    if (arr !== undefined) {
      arr.push(info)
    } else {
      childrenMap.set(pid, [info])
    }
  }

  // Memoized bottom-up aggregation
  const estCache = new Map<string, number>()
  const repCache = new Map<string, number>()

  function effectiveEst (nodeId: string): number {
    const cached = estCache.get(nodeId)
    if (cached !== undefined) return cached
    const node = nodeMap.get(nodeId)
    const ownEst = node?.estimation ?? 0
    const children = childrenMap.get(nodeId) ?? []
    const childSum = children.reduce((acc, c) => acc + effectiveEst(c.childId), 0)
    const result = Math.max(ownEst, childSum)
    estCache.set(nodeId, result)
    return result
  }

  function effectiveRep (nodeId: string): number {
    const cached = repCache.get(nodeId)
    if (cached !== undefined) return cached
    const node = nodeMap.get(nodeId)
    const ownRep = node?.reportedTime ?? 0
    const children = childrenMap.get(nodeId) ?? []
    const childSum = children.reduce((acc, c) => acc + effectiveRep(c.childId), 0)
    const result = ownRep + childSum
    repCache.set(nodeId, result)
    return result
  }

  // Root children are those whose parentId is not in the childInfo set (i.e., they are direct children of the owner issue)
  const allChildIds = new Set(childInfo.map((it) => it.childId as string))
  const rootChildren = childInfo.filter((it) => !allChildIds.has(it.parentId as string))

  const rootChildEstSum = rootChildren.reduce((acc, c) => acc + effectiveEst(c.childId), 0)
  const rootChildRepSum = rootChildren.reduce((acc, c) => acc + effectiveRep(c.childId), 0)

  return {
    totalEstimation: Math.max(ownEstimation, rootChildEstSum),
    totalReportedTime: ownReportedTime + rootChildRepSum
  }
}

/**
 * @public
 */
export interface Document extends Doc {
  title: string
  icon: string | null
  color: number
  content?: Markup

  space: Ref<Project>
}

/**
 * @public
 */
export type { TComponent as Component } from './model/types'

/**
 * @public
 */
export const trackerId = 'tracker' as Plugin

/** @public */
export const projectSettingsId = 'project-settings'

export * from './analytics'

/** Input of the shared issue-creation helper (tracker.function.CreateIssue). */
export interface NewIssue {
  title: string
  description?: Markup
  /** Already-uploaded description; when set, `createIssue` skips `uploadMarkup`. */
  descriptionRef?: MarkupBlobRef
  priority?: IssuePriority
  // Effort in hours, as the estimation editor shows it.
  estimation?: number
  assignee?: Ref<Person> | null
  parent?: Issue
}

/** What the helper returns: enough to link to the created issue. */
export interface CreatedIssue {
  _id: Ref<Issue>
  _class: Ref<Class<Issue>>
  identifier: string
}

const pluginState = plugin(trackerId, {
  // For migration only
  issueStatusCategory: {
    Backlog: '' as Ref<StatusCategory>,
    Unstarted: '' as Ref<StatusCategory>,
    Started: '' as Ref<StatusCategory>,
    Completed: '' as Ref<StatusCategory>,
    Canceled: '' as Ref<StatusCategory>
  },
  actionImpl: {
    Move: '' as ViewAction,
    ChangeTaskType: '' as ViewAction,
    CopyToClipboard: '' as ViewAction,
    EditWorkflowStatuses: '' as ViewAction,
    EditProject: '' as ViewAction,
    DeleteProject: '' as ViewAction,
    DeleteIssue: '' as ViewAction,
    DeleteMilestone: '' as ViewAction
  },
  specialViewAction: {
    IssueList: '' as Ref<ViewletViewAction>
  },
  app: {
    Tracker: '' as Ref<Application>
  },
  aggregation: {
    CreateComponentAggregationManager: '' as CreateAggregationManagerFunc,
    GrouppingComponentManager: '' as GrouppingManagerResource
  },
  metadata: {
    CreateIssueDraft: '' as Metadata<IssueDraft>
  },
  completion: {
    IssueQuery: '' as Resource<ObjectSearchFactory>,
    IssueCategory: '' as Ref<ObjectSearchCategory>
  },
  viewlet: {
    SubIssues: '' as Ref<Viewlet>,
    ParentIssues: '' as Ref<Viewlet>,
    List: '' as Ref<ViewletDescriptor>,
    Kanban: '' as Ref<ViewletDescriptor>,
    MilestoneIssuesList: '' as Ref<Viewlet>,
    ComponentIssuesList: '' as Ref<Viewlet>,
    TimeSpendReportList: '' as Ref<ViewletDescriptor>,
    TimeSpendReportListVL: '' as Ref<Viewlet>,
    IssueList: '' as Ref<Viewlet>,
    IssueTemplateList: '' as Ref<Viewlet>,
    IssueKanban: '' as Ref<Viewlet>,
    MilestoneList: '' as Ref<Viewlet>,
    ComponentList: '' as Ref<Viewlet>,
    BoardList: '' as Ref<Viewlet>,
    ProjectList: '' as Ref<Viewlet>,
    ProjectListGrouped: '' as Ref<Viewlet>
  },
  class: {
    Project: '' as Ref<Class<Project>>,
    Issue: '' as Ref<Class<Issue>>,
    IssueTemplate: '' as Ref<Class<IssueTemplate>>,
    Component: '' as Ref<Class<Component>>,
    IssueStatus: '' as Ref<Class<IssueStatus>>,
    TypeIssuePriority: '' as Ref<Class<Type<IssuePriority>>>,
    Milestone: '' as Ref<Class<Milestone>>,
    TypeMilestoneStatus: '' as Ref<Class<Type<MilestoneStatus>>>,
    TimeSpendReport: '' as Ref<Class<TimeSpendReport>>,
    TypeReportedTime: '' as Ref<Class<Type<number>>>,
    TypeEstimation: '' as Ref<Class<Type<number>>>,
    TypeRemainingTime: '' as Ref<Class<Type<number>>>,
    RelatedIssueTarget: '' as Ref<Class<RelatedIssueTarget>>,
    ProjectTargetPreference: '' as Ref<Class<ProjectTargetPreference>>,
    Board: '' as Ref<Class<Board>>,
    BoardPreference: '' as Ref<Class<BoardPreference>>,
    BoardNavigationPreference: '' as Ref<Class<BoardNavigationPreference>>,
    IssueTaskType: '' as Ref<Class<Issue>>
  },
  mixin: {
    ClassicProjectTypeData: '' as Ref<Mixin<Project>>
  },
  ids: {
    NoParent: '' as Ref<Issue>,
    IssueDraft: '',
    IssueDraftChild: '',
    ClassingProjectType: '' as Ref<ProjectType>,
    TrackerNotificationGroup: '' as Ref<NotificationGroup>,
    AssigneeNotification: '' as Ref<MessageNotificationType<DocUpdateMessage>>,
    BaseProjectType: '' as Ref<ProjectType>,
    DefaultProjectType: '' as Ref<ProjectType>,
    KanbanSwimLaneActions: '' as Ref<Doc>,
    KanbanSwimLaneActionsExtension: '' as Ref<Doc>
  },
  enum: {
    BoardVisibility: '' as Ref<Enum>
  },
  status: {
    DuplicateColumnTitle: '' as StatusCode,
    Backlog: '' as Ref<Status>,
    Todo: '' as Ref<Status>,
    InProgress: '' as Ref<Status>,
    Coding: '' as Ref<Status>,
    UnderReview: '' as Ref<Status>,
    Done: '' as Ref<Status>,
    Canceled: '' as Ref<Status>
  },
  component: {
    SubtaskSection: '' as AnyComponent,
    Tracker: '' as AnyComponent,
    TrackerApp: '' as AnyComponent,
    RelatedIssues: '' as AnyComponent,
    RelatedIssuesSection: '' as AnyComponent,
    RelatedIssueSelector: '' as AnyComponent,
    RelatedIssueTemplates: '' as AnyComponent,
    EditIssue: '' as AnyComponent,
    CreateIssue: '' as AnyComponent,
    BoardCatalogPresenter: '' as AnyComponent,
    ProjectPresenter: '' as AnyComponent,
    CreateIssueTemplate: '' as AnyComponent,
    CreateProject: '' as AnyComponent,
    ProjectSettings: '' as AnyComponent,
    IssueStatusPresenter: '' as AnyComponent,
    LabelsView: '' as AnyComponent,
    NopeComponent: '' as AnyComponent,
    MyIssues: '' as AnyComponent,
    Views: '' as AnyComponent,
    Issues: '' as AnyComponent,
    Components: '' as AnyComponent,
    IssuePresenter: '' as AnyComponent,
    ComponentTitlePresenter: '' as AnyComponent,
    ComponentPresenter: '' as AnyComponent,
    ComponentRefPresenter: '' as AnyComponent,
    TitlePresenter: '' as AnyComponent,
    PriorityPresenter: '' as AnyComponent,
    PriorityFilterValuePresenter: '' as AnyComponent,
    StatusFilterValuePresenter: '' as AnyComponent,
    ProjectFilterValuePresenter: '' as AnyComponent,
    ComponentFilterValuePresenter: '' as AnyComponent,
    PriorityEditor: '' as AnyComponent,
    PriorityInlineEditor: '' as AnyComponent,
    PriorityRefPresenter: '' as AnyComponent,
    PriorityIconPresenter: '' as AnyComponent,
    ComponentEditor: '' as AnyComponent,
    MilestoneEditor: '' as AnyComponent,
    StatusPresenter: '' as AnyComponent,
    StatusRefPresenter: '' as AnyComponent,
    StatusEditor: '' as AnyComponent,
    AssigneeEditor: '' as AnyComponent,
    DueDatePresenter: '' as AnyComponent,
    EditIssueTemplate: '' as AnyComponent,
    ProjectSpacePresenter: '' as AnyComponent,
    NewIssueHeader: '' as AnyComponent,
    IconPresenter: '' as AnyComponent,
    LeadPresenter: '' as AnyComponent,
    SetDueDateActionPopup: '' as AnyComponent,
    SetParentIssueActionPopup: '' as AnyComponent,
    EditComponent: '' as AnyComponent,
    IssuesView: '' as AnyComponent,
    KanbanView: '' as AnyComponent,
    BoardPage: '' as AnyComponent,
    BoardsNav: '' as AnyComponent,
    KanbanSwimLaneActions: '' as AnyComponent,
    ProjectComponents: '' as AnyComponent,
    IssuePreview: '' as AnyComponent,
    RelationsPopup: '' as AnyComponent,
    MilestoneRefPresenter: '' as AnyComponent,
    Milestones: '' as AnyComponent,
    MilestonePresenter: '' as AnyComponent,
    MilestoneStatusPresenter: '' as AnyComponent,
    MilestoneStatusEditor: '' as AnyComponent,
    MilestoneTitlePresenter: '' as AnyComponent,
    MilestoneDatePresenter: '' as AnyComponent,
    EditMilestone: '' as AnyComponent,
    ReportedTimeEditor: '' as AnyComponent,
    TimePresenter: '' as AnyComponent,
    EstimationValueEditor: '' as AnyComponent,
    TimeSpendReport: '' as AnyComponent,
    TimeSpendReportActivityPresenter: '' as AnyComponent,
    TimeSpendReportList: '' as AnyComponent,
    EstimationEditor: '' as AnyComponent,
    ReportedTimeListPresenter: '' as AnyComponent,
    TemplateEstimationEditor: '' as AnyComponent,
    DeleteComponentPresenter: '' as AnyComponent,

    ComponentSelector: '' as AnyComponent,

    IssueTemplates: '' as AnyComponent,
    IssueTemplatePresenter: '' as AnyComponent,
    SubIssuesSelector: '' as AnyComponent,
    IconWithEmoji: '' as Asset,
    IssueStatusIcon: '' as AnyComponent,
    MilestoneStatusIcon: '' as AnyComponent,
    ParentIssuePresenter: '' as AnyComponent,
    ParentIssueSelector: '' as AnyComponent,
    RemoveRelationButton: '' as AnyComponent,
    MilestoneSelector: '' as AnyComponent,
    IssueStatistics: '' as AnyComponent,
    TimeSpendReportPopup: '' as AnyComponent,
    NotificationIssuePresenter: '' as AnyComponent,
    MilestoneFilter: '' as AnyComponent,
    EditRelatedTargets: '' as AnyComponent,
    EditRelatedTargetsPopup: '' as AnyComponent,
    SettingsRelatedTargets: '' as AnyComponent,
    IssueSearchIcon: '' as AnyComponent,
    MembersArrayEditor: '' as AnyComponent,
    IssueExtra: '' as AnyComponent
  },
  attribute: {
    IssueStatus: '' as Ref<Attribute<Status>>
  },
  icon: {
    TrackerApplication: '' as Asset,
    Component: '' as Asset,
    Issue: '' as Asset,
    Subissue: '' as Asset,
    Relations: '' as Asset,
    MyIssues: '' as Asset,
    Views: '' as Asset,
    Issues: '' as Asset,
    Components: '' as Asset,
    NewIssue: '' as Asset,
    Labels: '' as Asset,
    DueDate: '' as Asset,
    Parent: '' as Asset,
    UnsetParent: '' as Asset,
    Milestone: '' as Asset,
    IssueTemplates: '' as Asset,
    Start: '' as Asset,
    Stop: '' as Asset,

    CategoryBacklog: '' as Asset,
    CategoryCompleted: '' as Asset,
    CategoryCanceled: '' as Asset,

    PriorityNoPriority: '' as Asset,
    PriorityUrgent: '' as Asset,
    PriorityHigh: '' as Asset,
    PriorityMedium: '' as Asset,
    PriorityLow: '' as Asset,

    MilestoneStatusPlanned: '' as Asset,
    MilestoneStatusInProgress: '' as Asset,
    MilestoneStatusCompleted: '' as Asset,
    MilestoneStatusCanceled: '' as Asset,

    CopyBranch: '' as Asset,
    Duplicate: '' as Asset,

    TimeReport: '' as Asset,
    Estimation: '' as Asset,

    // Project icons
    Home: '' as Asset,
    RedCircle: '' as Asset,

    Priority: '' as Asset,
    Export: '' as Asset,
    More: '' as Asset,
    TimeReportDay: '' as Asset
  },
  category: {
    Other: '' as Ref<TagCategory>,
    Tracker: '' as Ref<ActionCategory>
  },
  descriptors: {
    ProjectType: '' as Ref<ProjectTypeDescriptor>,
    Issue: '' as Ref<TaskTypeDescriptor>
  },
  action: {
    NewRelatedIssue: '' as Ref<Action<Doc, any>>,
    CopyAsMarkdownTable: '' as Ref<Action<Doc, any>>,
    SetDueDate: '' as Ref<Action<Doc, any>>,
    SetParent: '' as Ref<Action<Doc, any>>,
    SetStatus: '' as Ref<Action>,
    SetPriority: '' as Ref<Action<Doc, any>>,
    SetAssignee: '' as Ref<Action<Doc, any>>,
    SetComponent: '' as Ref<Action<Doc, any>>,
    CopyIssueId: '' as Ref<Action<Doc, any>>,
    CopyIssueTitle: '' as Ref<Action<Doc, any>>,
    CopyIssueLink: '' as Ref<Action<Doc, any>>,
    CopyIssueMarkdown: '' as Ref<Action<Doc, any>>,
    OpenIssue: '' as Ref<Action<Doc, any>>,
    TimeSpendReportAdd: '' as Ref<Action<Doc, any>>,
    MoveToProject: '' as Ref<Action>,
    ChangeTaskType: '' as Ref<Action>,
    Duplicate: '' as Ref<Action<Doc, any>>,
    Relations: '' as Ref<Action<Doc, any>>,
    NewIssue: '' as Ref<Action<Doc, any>>,
    NewIssueGlobal: '' as Ref<Action<Doc, any>>,
    NewSubIssue: '' as Ref<Action<Doc, any>>,
    EditWorkflowStatuses: '' as Ref<Action>,
    EditProject: '' as Ref<Action>,
    SetMilestone: '' as Ref<Action<Doc, any>>,
    SetLabels: '' as Ref<Action<Doc, any>>,
    EditRelatedTargets: '' as Ref<Action<Doc, any>>,
    UnsetParent: '' as Ref<Action<Doc, any>>,
    DeleteMilestone: '' as Ref<Action<Doc, Record<string, any>>>,
    DeleteProject: '' as Ref<Action<Doc, Record<string, any>>>,
    DeleteProjectClean: '' as Ref<Action<Doc, Record<string, any>>>,
    DeleteIssue: '' as Ref<Action<Doc, Record<string, any>>>
  },
  project: {
    DefaultProject: '' as Ref<Project>
  },
  resolver: {
    Location: '' as Resource<(loc: Location) => Promise<ResolvedLocation | undefined>>
  },
  function: {
    // Shared issue creation, so other plugins do not depend on tracker-resources (import cycle).
    CreateIssue: '' as Resource<(client: TxOperations, project: Project, data: NewIssue) => Promise<CreatedIssue>>,
    CanChangeTaskType: '' as Resource<(doc: Doc | Doc[] | undefined) => Promise<boolean>>,
    IssueTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    IssueIdentifierProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    ComponentTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    MilestoneTitleProvider: '' as Resource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    TimeSpendReportTitlePresenter: '' as Resource<(doc: Doc, control: any) => Promise<string>>,
    GetIssueId: '' as Resource<(doc: Doc) => Promise<string>>,
    GetIssueLink: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<string>>,
    GetIssueLinkFragment: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    GetIssueTitle: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<string>>,
    IssueStatusSort: '' as SortFunc,
    IssuePrioritySort: '' as SortFunc,
    MilestoneSort: '' as SortFunc,
    SubIssueQuery: '' as ViewQueryAction,
    GetAllPriority: '' as GetAllValuesFunc,
    GetAllComponents: '' as GetAllValuesFunc,
    GetAllMilestones: '' as GetAllValuesFunc,
    GetAllStates: '' as GetAllValuesFunc,
    GetVisibleFilters: '' as Resource<(filters: KeyFilter[], space?: Ref<Space>) => Promise<KeyFilter[]>>,
    IsProjectJoined: '' as Resource<(space: Space) => Promise<boolean>>,
    IssueChatTitleProvider: '' as Resource<(object: Doc) => string>,
    GetIssueStatusCategories: '' as Resource<(project: ProjectType) => Array<Ref<StatusCategory>>>,
    GetIssueDefaultStatuses: '' as Resource<(project: ProjectType) => Array<Ref<Status>>>,
    GetIssueIdByIdentifier: '' as Resource<(id: string) => Promise<Ref<Issue> | undefined>>,
    OpenIssuesOfTaskType: '' as Resource<(taskType: TaskType) => Promise<void>>,
    FormatIssueMarkdownValue: '' as Resource<ValueFormatter>,
    ReportedTimeApplier: '' as Resource<AttributeApplierFn>,
    SetComponentStore: '' as Resource<(manager: DocManager<any>) => void>,
    ComponentFilterFunction: '' as Resource<(doc: Doc, target: Doc) => boolean>
  },
  string: {
    TrackerApplication: '' as IntlString,
    ConfigLabel: '' as IntlString,
    NewRelatedIssue: '' as IntlString,
    IssueNotificationTitle: '' as IntlString,
    IssueNotificationBody: '' as IntlString,
    IssueNotificationChanged: '' as IntlString,
    IssueNotificationChangedProperty: '' as IntlString,
    IssueNotificationMessage: '' as IntlString,
    IssueAssignedToYou: '' as IntlString,
    Project: '' as IntlString,
    RelatedIssues: '' as IntlString,
    Issue: '' as IntlString,
    NewProject: '' as IntlString,
    UnsetParentIssue: '' as IntlString,
    ForbidCreateProjectPermission: '' as IntlString,
    ForbidCreateProjectPermissionDescription: '' as IntlString,
    Priority: '' as IntlString,
    NoPriority: '' as IntlString,
    Urgent: '' as IntlString,
    High: '' as IntlString,
    Medium: '' as IntlString,
    Low: '' as IntlString,
    TimeSpendHours: '' as IntlString,
    StatusChangedTo: '' as IntlString,
    PriorityChangedTo: '' as IntlString,
    AssigneeChangedTo: '' as IntlString,
    AssigneeUnset: '' as IntlString,
    ComponentChangedTo: '' as IntlString,
    ComponentUnset: '' as IntlString,
    ParentChangedTo: '' as IntlString,
    ParentUnset: '' as IntlString,
    TitleChangedTo: '' as IntlString,
    DescriptionChangedTo: '' as IntlString,
    AddedLabel: '' as IntlString,
    RemovedLabel: '' as IntlString,
    Label: '' as IntlString,
    MilestoneChangedTo: '' as IntlString,
    MilestoneUnset: '' as IntlString,
    EstimationChangedTo: '' as IntlString,
    EstimationUnset: '' as IntlString,
    TimeSpentAdded: '' as IntlString,
    TimeSpentRemoved: '' as IntlString,
    SubIssueAdded: '' as IntlString,
    SubIssueRemoved: '' as IntlString,
    AddedBlocker: '' as IntlString,
    RemovedBlocker: '' as IntlString,
    AddedRelation: '' as IntlString,
    RemovedRelation: '' as IntlString,
    DueDateChangedTo: '' as IntlString,
    DueDateUnset: '' as IntlString,
    TargetDateChangedTo: '' as IntlString,
    ComponentLeadChangedTo: '' as IntlString,
    ComponentLeadUnset: '' as IntlString,
    ActivityIssueCreated: '' as IntlString,
    ActivityIssueRemoved: '' as IntlString,
    ActivityComponentCreated: '' as IntlString,
    ActivityComponentRemoved: '' as IntlString,
    ActivityMilestoneCreated: '' as IntlString,
    ActivityMilestoneRemoved: '' as IntlString,
    HoursValue: '' as IntlString,
    ActivityTemplateCreated: '' as IntlString,
    ActivityTemplateRemoved: '' as IntlString,
    PreventDuplicateColumnTitles: '' as IntlString,
    PreventDuplicateColumnTitlesHint: '' as IntlString,
    DuplicateColumnTitle: '' as IntlString,
    ResolveDuplicateColumnTitles: '' as IntlString,
    WarnOnClosedStatuses: '' as IntlString,
    WarnOnClosedStatusesHint: '' as IntlString,
    AllBoards: '' as IntlString,
    AddBoardToNavigation: '' as IntlString,
    RemoveBoardFromNavigation: '' as IntlString,
    ShareBoard: '' as IntlString,
    PersonalBoardShareHint: '' as IntlString,
    BoardCatalogAllOwners: '' as IntlString,
    BoardCatalogAllVisibility: '' as IntlString,
    BoardCatalogPersonal: '' as IntlString,
    BoardSearch: '' as IntlString,
    BoardPersonal: '' as IntlString,
    DensityDefault: '' as IntlString,
    BoardProjects: '' as IntlString,
    DeleteBoard: '' as IntlString,
    DeleteBoardConfirm: '' as IntlString,
    BoardNoRights: '' as IntlString,
    BoardTabGeneral: '' as IntlString,
    BoardTabColumns: '' as IntlString,
    BoardTabSwimlanes: '' as IntlString,
    BoardTabQuickFilters: '' as IntlString,
    BoardTabColorRules: '' as IntlString,
    BoardTabCard: '' as IntlString,
    BoardGeneralHint: '' as IntlString,
    BoardVisibility: '' as IntlString,
    BoardVisibilityAll: '' as IntlString,
    BoardVisibilityMe: '' as IntlString,
    BoardFilter: '' as IntlString,
    BoardStatusFiltersCleaned: '' as IntlString,
    BoardAuthor: '' as IntlString,
    BoardEditors: '' as IntlString,
    BoardEditorsNone: '' as IntlString,
    BoardEditorRole: '' as IntlString,
    NewColumn: '' as IntlString,
    AddColumn: '' as IntlString,
    ColumnTitle: '' as IntlString,
    ColumnStatuses: '' as IntlString,
    ColumnStatusesHint: '' as IntlString,
    WipLimit: '' as IntlString,
    WipLimitNone: '' as IntlString,
    BoardColumnsHint: '' as IntlString,
    StatusesWithoutColumnTitle: '' as IntlString,
    DropStatusToRemove: '' as IntlString,
    BoardSwimlanesHint: '' as IntlString,
    BoardQuickFiltersHint: '' as IntlString,
    BoardColorRulesHint: '' as IntlString,
    AddSwimlane: '' as IntlString,
    AddQuickFilter: '' as IntlString,
    AddColorRule: '' as IntlString,
    NewSwimlane: '' as IntlString,
    NewQuickFilter: '' as IntlString,
    AllOthers: '' as IntlString,
    AllOthersHint: '' as IntlString,
    RuleTitle: '' as IntlString,
    BoardProjectsHint: '' as IntlString,
    BoardFilterHint: '' as IntlString,
    BoardFilterCount: '' as IntlString,
    BoardCondition: '' as IntlString,
    BoardAdd: '' as IntlString,
    BoardVisibilityAllMembers: '' as IntlString,
    BoardVisibilityOnlyMe: '' as IntlString,
    BoardVisibilityOnlyMeHint: '' as IntlString,
    BoardEditorsHint: '' as IntlString,
    WipLimits: '' as IntlString,
    WipMax: '' as IntlString,
    BoardHideDoneOlder: '' as IntlString,
    BoardHideDoneOlderHint: '' as IntlString,
    BoardHideDoneValue: '' as IntlString,
    BoardCardOrder: '' as IntlString,
    WipMin: '' as IntlString,
    DaysInColumnToggle: '' as IntlString,
    DaysInColumn: '' as IntlString,
    SwimlanesByField: '' as IntlString,
    LaneExampleTitle: '' as IntlString,
    LaneExampleFits: '' as IntlString,
    LaneExampleMiss: '' as IntlString,
    LaneExampleSkipped: '' as IntlString,
    LaneExampleRest: '' as IntlString,
    QuickFilterOnBoard: '' as IntlString,
    ColorBy: '' as IntlString,
    ColorByRules: '' as IntlString,
    ColorByHint: '' as IntlString,
    ColorExample: '' as IntlString,
    ColorExampleNone: '' as IntlString,
    BoardColumnSummary: '' as IntlString,
    BoardColumnHidden: '' as IntlString,
    BoardHiddenIssues: '' as IntlString,
    ColumnMoveLeft: '' as IntlString,
    ColumnMoveRight: '' as IntlString,
    SwimlanesNone: '' as IntlString,
    SwimlanesByFilters: '' as IntlString,
    SwimlanesByFiltersHint: '' as IntlString,
    SwimlanesRemoveConfirm: '' as IntlString,
    Swimlane: '' as IntlString,
    RuleColor: '' as IntlString,
    BoardNoSampleIssue: '' as IntlString,
    CardDensityHint: '' as IntlString,
    BoardCardHint: '' as IntlString,
    CardSampleLabel: '' as IntlString,
    CardDensity: '' as IntlString,
    DensityDetailed: '' as IntlString,
    DensityNormal: '' as IntlString,
    DensityCompact: '' as IntlString,
    DensityDense: '' as IntlString,
    CreateBoard: '' as IntlString,
    MyColumn: '' as IntlString,
    BoardSettings: '' as IntlString,
    BackToBoard: '' as IntlString,
    PinBoard: '' as IntlString,
    UnpinBoard: '' as IntlString,
    NoBoards: '' as IntlString,
    BoardNotFound: '' as IntlString,
    StatusesWithoutColumn: '' as IntlString,
    StatusesWithoutColumnText: '' as IntlString,
    ProjectsUnavailable: '' as IntlString,
    ProjectsUnavailableHint: '' as IntlString,
    ProjectArchived: '' as IntlString,
    ProjectHidden: '' as IntlString,
    ShowIssues: '' as IntlString,
    AddToColumn: '' as IntlString,
    BoardFullscreen: '' as IntlString,
    BoardExitFullscreen: '' as IntlString,
    TaskBoard: '' as IntlString,
    TaskBoards: '' as IntlString,
    BoardTitle: '' as IntlString,
    ClassicProject: '' as IntlString,
    FindIssue: '' as IntlString,
    More: '' as IntlString,
    Delete: '' as IntlString,
    Open: '' as IntlString,
    Default: '' as IntlString,
    MakeDefault: '' as IntlString,
    Members: '' as IntlString,
    Inbox: '' as IntlString,
    MyIssues: '' as IntlString,
    ViewIssue: '' as IntlString,
    IssueCreated: '' as IntlString,
    Issues: '' as IntlString,
    Views: '' as IntlString,
    Active: '' as IntlString,
    AllIssues: '' as IntlString,
    ActiveIssues: '' as IntlString,
    BacklogIssues: '' as IntlString,
    Backlog: '' as IntlString,
    Board: '' as IntlString,
    Component: '' as IntlString,
    Components: '' as IntlString,
    AllComponents: '' as IntlString,
    BacklogComponents: '' as IntlString,
    ActiveComponents: '' as IntlString,
    ClosedComponents: '' as IntlString,
    NewComponent: '' as IntlString,
    CreateComponent: '' as IntlString,
    ComponentNamePlaceholder: '' as IntlString,
    ComponentDescriptionPlaceholder: '' as IntlString,
    ComponentLead: '' as IntlString,
    ComponentMembers: '' as IntlString,
    StartDate: '' as IntlString,
    TargetDate: '' as IntlString,
    Planned: '' as IntlString,
    InProgress: '' as IntlString,
    Paused: '' as IntlString,
    Completed: '' as IntlString,
    Canceled: '' as IntlString,
    CreateProject: '' as IntlString,
    ProjectTitlePlaceholder: '' as IntlString,
    ProjectIdentifierPlaceholder: '' as IntlString,
    ChooseIcon: '' as IntlString,
    AddIssue: '' as IntlString,
    NewIssue: '' as IntlString,
    NewIssuePlaceholder: '' as IntlString,
    ResumeDraft: '' as IntlString,
    NewSubIssue: '' as IntlString,
    SelectIssue: '' as IntlString,
    SelectProject: '' as IntlString,
    SaveIssue: '' as IntlString,
    CreateAndOpen: '' as IntlString,
    CreateAndNew: '' as IntlString,
    Todo: '' as IntlString,
    Done: '' as IntlString,
    SetPriority: '' as IntlString,
    SetStatus: '' as IntlString,
    Title: '' as IntlString,
    Identifier: '' as IntlString,
    Import: '' as IntlString,
    ProjectIdentifier: '' as IntlString,
    IdentifierExists: '' as IntlString,
    Description: '' as IntlString,
    Status: '' as IntlString,
    DefaultIssueStatus: '' as IntlString,
    IssueStatus: '' as IntlString,
    EditWorkflowStatuses: '' as IntlString,
    NoProjectTaskTypes: '' as IntlString,
    NoProjectTaskTypesText: '' as IntlString,
    NoProjectTaskTypesAskOwner: '' as IntlString,
    NoIssuesYet: '' as IntlString,
    NoIssuesYetText: '' as IntlString,
    NoIssuesFound: '' as IntlString,
    NoIssuesFoundText: '' as IntlString,
    ProjectSettings: '' as IntlString,
    BackToProject: '' as IntlString,
    ProjectSettingsGeneral: '' as IntlString,
    ProjectSettingsAccess: '' as IntlString,
    ProjectSettingsAccessDescription: '' as IntlString,
    ProjectSettingsIssues: '' as IntlString,
    ProjectSettingsIssuesDescription: '' as IntlString,
    ProjectSettingsStatuses: '' as IntlString,
    ProjectSettingsStatusesDescription: '' as IntlString,
    ProjectSettingsArchive: '' as IntlString,
    ProjectSettingsArchiveDescription: '' as IntlString,
    ProjectSettingsArchiveNotice: '' as IntlString,
    ProjectSettingsName: '' as IntlString,
    ProjectSettingsIcon: '' as IntlString,
    ProjectSettingsPrivate: '' as IntlString,
    ProjectSettingsPrivateHint: '' as IntlString,
    ProjectSettingsAutoJoin: '' as IntlString,
    ProjectSettingsAutoJoinHint: '' as IntlString,
    ProjectSettingsEmployee: '' as IntlString,
    ProjectSettingsRole: '' as IntlString,
    ProjectSettingsAddMember: '' as IntlString,
    ProjectSettingsOwnerRole: '' as IntlString,
    ProjectSettingsMemberRole: '' as IntlString,
    ProjectSettingsRemoveMember: '' as IntlString,
    ProjectSettingsMembersCount: '' as IntlString,
    ProjectSettingsDefaultAssignee: '' as IntlString,
    ProjectSettingsTemplates: '' as IntlString,
    ProjectSettingsWorkflow: '' as IntlString,
    ProjectSettingsWorkflowDescription: '' as IntlString,
    SavedAutomatically: '' as IntlString,
    ProjectTypeHint: '' as IntlString,
    OpenProjectType: '' as IntlString,
    IdentifierHint: '' as IntlString,
    OpenIssueTemplates: '' as IntlString,
    EditStatusesInProjectType: '' as IntlString,
    ConfigureWorkflows: '' as IntlString,
    OpenWorkflow: '' as IntlString,
    ArchiveProject: '' as IntlString,
    ProjectAccessInvalid: '' as IntlString,
    ProjectWizardWorkflowIntro: '' as IntlString,
    ProjectWizardWorkflowsInType: '' as IntlString,
    ProjectWizardNoWorkflows: '' as IntlString,
    ProjectWizardSummary: '' as IntlString,
    ProjectWizardOwnersCount: '' as IntlString,
    ProjectWizardMembersCount: '' as IntlString,
    ProjectWizardCopy: '' as IntlString,
    ProjectCreateMode: '' as IntlString,
    ProjectCreateEmpty: '' as IntlString,
    ProjectCreateBased: '' as IntlString,
    ProjectBase: '' as IntlString,
    ProjectBaseHint: '' as IntlString,
    ProjectBaseSelect: '' as IntlString,
    ProjectBaseSearch: '' as IntlString,
    ProjectBaseActive: '' as IntlString,
    ProjectBaseArchived: '' as IntlString,
    ProjectBaseShowArchived: '' as IntlString,
    ProjectArchivedChip: '' as IntlString,
    ProjectBaseTypeHint: '' as IntlString,
    ProjectBaseFilledHint: '' as IntlString,
    ProjectBaseIconHint: '' as IntlString,
    ProjectBaseFrom: '' as IntlString,
    ProjectBaseIdentifierType: '' as IntlString,
    ProjectCopySettings: '' as IntlString,
    ProjectCopyContent: '' as IntlString,
    ProjectCopyMembers: '' as IntlString,
    ProjectCopyPrivacy: '' as IntlString,
    ProjectCopyDefaults: '' as IntlString,
    ProjectCopyWorkflows: '' as IntlString,
    ProjectCopyTemplates: '' as IntlString,
    ProjectCopyComponents: '' as IntlString,
    ProjectCopyMilestones: '' as IntlString,
    ProjectCopyMembersCount: '' as IntlString,
    ProjectCopyPrivate: '' as IntlString,
    ProjectCopyPublic: '' as IntlString,
    ProjectCopyOfTypes: '' as IntlString,
    ProjectCopySelected: '' as IntlString,
    ProjectCopyOf: '' as IntlString,
    ProjectCopyNoTemplates: '' as IntlString,
    ProjectCopyNoWorkflows: '' as IntlString,
    ProjectCopyNoComponents: '' as IntlString,
    ProjectCopyNoMilestones: '' as IntlString,
    ProjectCopyMissingTemplates: '' as IntlString,
    ProjectCopyMissingWorkflows: '' as IntlString,
    ProjectCopyMissingBoth: '' as IntlString,
    ProjectCopyFootnote: '' as IntlString,
    ProjectMembersFromBase: '' as IntlString,
    ProjectSummaryBasedOn: '' as IntlString,
    ProjectSummaryBase: '' as IntlString,
    ProjectSummarySettings: '' as IntlString,
    ProjectSummaryNotCopied: '' as IntlString,
    ProjectCopyFailed: '' as IntlString,
    ProjectCopyFailedMessage: '' as IntlString,
    EditProject: '' as IntlString,
    DeleteProject: '' as IntlString,
    DeleteIssue: '' as IntlString,
    DeleteIssueConfirm: '' as IntlString,
    DeleteIssueWithSubIssuesConfirm: '' as IntlString,
    ArchiveProjectName: '' as IntlString,
    ArchiveProjectConfirm: '' as IntlString,
    DeleteProjectConfirm: '' as IntlString,
    ProjectHasIssues: '' as IntlString,
    ManageWorkflowStatuses: '' as IntlString,
    AddWorkflowStatus: '' as IntlString,
    EditWorkflowStatus: '' as IntlString,
    DeleteWorkflowStatus: '' as IntlString,
    DeleteWorkflowStatusConfirm: '' as IntlString,
    DeleteWorkflowStatusErrorDescription: '' as IntlString,
    Name: '' as IntlString,
    StatusCategory: '' as IntlString,
    CategoryBacklog: '' as IntlString,
    CategoryUnstarted: '' as IntlString,
    CategoryStarted: '' as IntlString,
    CategoryCompleted: '' as IntlString,
    CategoryCanceled: '' as IntlString,
    Number: '' as IntlString,
    Assignee: '' as IntlString,
    AssignTo: '' as IntlString,
    AssignedTo: '' as IntlString,
    SubIssues: '' as IntlString,
    ParentIssuesList: '' as IntlString,
    BlockedByIssuesList: '' as IntlString,
    RelatedToIssuesList: '' as IntlString,
    BlocksIssuesList: '' as IntlString,
    SubIssuesList: '' as IntlString,
    SetParent: '' as IntlString,
    ChangeParent: '' as IntlString,
    RemoveParent: '' as IntlString,
    OpenParent: '' as IntlString,
    ParentNotApplicable: '' as IntlString,
    NoParentIssuesExist: '' as IntlString,
    OpenSubIssues: '' as IntlString,
    AddSubIssues: '' as IntlString,
    AddExistingSubIssue: '' as IntlString,
    CreateSubIssue: '' as IntlString,
    BlockedBy: '' as IntlString,
    RelatedTo: '' as IntlString,
    Comments: '' as IntlString,
    Attachments: '' as IntlString,
    Labels: '' as IntlString,
    Space: '' as IntlString,
    SetDueDate: '' as IntlString,
    ChangeDueDate: '' as IntlString,
    ModificationDate: '' as IntlString,
    CreationDate: '' as IntlString,
    SubIssue: '' as IntlString,
    IssueTemplate: '' as IntlString,
    Document: '' as IntlString,
    DocumentIcon: '' as IntlString,
    DocumentColor: '' as IntlString,
    Rank: '' as IntlString,
    Grouping: '' as IntlString,
    SwimLaneBy: '' as IntlString,
    SwimLaneNone: '' as IntlString,
    CollapseAll: '' as IntlString,
    ExpandAll: '' as IntlString,
    CollapseColumn: '' as IntlString,
    MergeColumns: '' as IntlString,
    ResetMergedColumns: '' as IntlString,
    MergeColumnsByCategory: '' as IntlString,
    CompactMode: '' as IntlString,
    Ordering: '' as IntlString,
    CompletedIssues: '' as IntlString,
    NoGrouping: '' as IntlString,
    NoAssignee: '' as IntlString,
    NoParent: '' as IntlString,
    LastUpdated: '' as IntlString,
    DueDate: '' as IntlString,
    Manual: '' as IntlString,
    All: '' as IntlString,
    PastWeek: '' as IntlString,
    PastMonth: '' as IntlString,
    Back: '' as IntlString,
    AssetLabel: '' as IntlString,
    AddToComponent: '' as IntlString,
    MoveToComponent: '' as IntlString,
    NoComponent: '' as IntlString,
    ComponentLeadTitle: '' as IntlString,
    ComponentMembersTitle: '' as IntlString,
    ComponentLeadSearchPlaceholder: '' as IntlString,
    ComponentMembersSearchPlaceholder: '' as IntlString,
    List: '' as IntlString,
    NumberLabels: '' as IntlString,
    MoveToProject: '' as IntlString,
    Duplicate: '' as IntlString,
    MoveIssues: '' as IntlString,
    MoveIssuesDescription: '' as IntlString,
    ChangeTaskType: '' as IntlString,
    TaskTypeSettings: '' as IntlString,
    NewTaskType: '' as IntlString,
    SelectNewStatus: '' as IntlString,
    LostAttributesHint: '' as IntlString,
    ManageAttributes: '' as IntlString,
    KeepOriginalAttributes: '' as IntlString,
    KeepOriginalAttributesTooltip: '' as IntlString,
    SelectReplacement: '' as IntlString,
    MissingItem: '' as IntlString,
    Replacement: '' as IntlString,
    Original: '' as IntlString,
    OriginalDescription: '' as IntlString,

    TypeIssuePriority: '' as IntlString,
    IssueTitlePlaceholder: '' as IntlString,
    SubIssueTitlePlaceholder: '' as IntlString,
    IssueDescriptionPlaceholder: '' as IntlString,
    SubIssueDescriptionPlaceholder: '' as IntlString,
    Unassigned: '' as IntlString,
    AddIssueTooltip: '' as IntlString,
    NewIssueDialogClose: '' as IntlString,
    NewIssueDialogCloseNote: '' as IntlString,

    RemoveComponentDialogClose: '' as IntlString,
    RemoveComponentDialogCloseNote: '' as IntlString,

    CopyIssueUrl: '' as IntlString,
    CopyIssueId: '' as IntlString,
    CopyIssueBranch: '' as IntlString,
    CopyIssueTitle: '' as IntlString,

    EditIssue: '' as IntlString,

    Save: '' as IntlString,
    IncludeItemsThatMatch: '' as IntlString,
    AnyFilter: '' as IntlString,
    AllFilters: '' as IntlString,
    NoDescription: '' as IntlString,

    CreatedOne: '' as IntlString,

    Relations: '' as IntlString,
    RemoveRelation: '' as IntlString,
    AddBlockedBy: '' as IntlString,
    AddIsBlocking: '' as IntlString,
    AddRelatedIssue: '' as IntlString,
    RelatedIssuesNotFound: '' as IntlString,
    RelatedIssue: '' as IntlString,
    BlockedIssue: '' as IntlString,
    BlockingIssue: '' as IntlString,
    BlockedBySearchPlaceholder: '' as IntlString,
    IsBlockingSearchPlaceholder: '' as IntlString,
    RelatedIssueSearchPlaceholder: '' as IntlString,
    Blocks: '' as IntlString,
    Related: '' as IntlString,

    StatusHistory: '' as IntlString,
    AddLabel: '' as IntlString,

    Milestone: '' as IntlString,
    Milestones: '' as IntlString,
    AllMilestones: '' as IntlString,
    PlannedMilestones: '' as IntlString,
    ActiveMilestones: '' as IntlString,
    ClosedMilestones: '' as IntlString,
    MilestoneNamePlaceholder: '' as IntlString,

    NewMilestone: '' as IntlString,
    CreateMilestone: '' as IntlString,
    AddToMilestone: '' as IntlString,
    MoveToMilestone: '' as IntlString,
    NoMilestone: '' as IntlString,

    MoveAndDeleteMilestone: '' as IntlString,
    MoveAndDeleteMilestoneConfirm: '' as IntlString,

    Estimation: '' as IntlString,
    ReportedTime: '' as IntlString,
    RemainingTime: '' as IntlString,
    PlannedTime: '' as IntlString,
    TimeSpendReport: '' as IntlString,
    TimeSpendReportAdd: '' as IntlString,
    TimeSpendReports: '' as IntlString,
    TimeSpendReportDate: '' as IntlString,
    TimeSpendReportValue: '' as IntlString,
    TimeSpendReportDescription: '' as IntlString,
    TimeSpendDays: '' as IntlString,
    DurationParseError: '' as IntlString,
    TimeSpendMinutes: '' as IntlString,
    TimeRangeWeek: '' as IntlString,
    TimeRangeTwoWeeks: '' as IntlString,
    TimeRangeMonth: '' as IntlString,
    TimeRangePeriodTotal: '' as IntlString,

    ChildEstimation: '' as IntlString,
    ChildReportedTime: '' as IntlString,
    CapacityValue: '' as IntlString,
    AddedReference: '' as IntlString,
    AddedAsBlocked: '' as IntlString,
    AddedAsBlocking: '' as IntlString,

    IssueTemplates: '' as IntlString,
    NewProcess: '' as IntlString,
    SaveProcess: '' as IntlString,
    NoIssueTemplate: '' as IntlString,
    TemplateReplace: '' as IntlString,
    TemplateReplaceConfirm: '' as IntlString,
    Apply: '' as IntlString,

    CurrentWorkDay: '' as IntlString,
    PreviousWorkDay: '' as IntlString,
    TimeReportDayTypeLabel: '' as IntlString,
    DefaultAssignee: '' as IntlString,

    SevenHoursLength: '' as IntlString,
    EightHoursLength: '' as IntlString,
    HourLabel: '' as IntlString,
    MinuteLabel: '' as IntlString,
    AlreadyReportedThisDay: '' as IntlString,
    FixToEightHours: '' as IntlString,
    Saved: '' as IntlString,
    CreatedIssue: '' as IntlString,
    CreatedSubIssue: '' as IntlString,

    NoStatusFound: '' as IntlString,
    CreateMissingStatus: '' as IntlString,
    UnsetParent: '' as IntlString,
    PreviousAssigned: '' as IntlString,
    EditRelatedTargets: '' as IntlString,
    RelatedIssueTargetDescription: '' as IntlString,
    ClassicIssue: '' as IntlString,
    ClassicIssues: '' as IntlString,
    Parent: '' as IntlString,
    ExportToCSV: '' as IntlString,
    ExportToCSVTooltip: '' as IntlString,
    EstimationTask: '' as IntlString,
    EstimationSubtask: '' as IntlString,
    ReportedTaskTime: '' as IntlString,
    ReportedSubtaskTime: '' as IntlString,
    ReportedTotalTime: '' as IntlString,
    EstimationTotalTime: '' as IntlString,
    Projects: '' as IntlString,
    GotoIssues: '' as IntlString,
    GotoActive: '' as IntlString,
    GotoBacklog: '' as IntlString,
    GotoComponents: '' as IntlString,
    GotoTrackerApplication: '' as IntlString,
    GotoMyIssues: '' as IntlString,
    SearchIssue: '' as IntlString,
    CreatedDate: '' as IntlString,
    ChangeStatus: '' as IntlString,
    ConfigDescription: '' as IntlString,
    AllProjects: '' as IntlString,
    MapRelatedIssues: '' as IntlString,
    Extensions: '' as IntlString
  },
  emailTemplate: {
    AssigneeNotificationText: '' as IntlString,
    AssigneeNotificationHtml: '' as IntlString,
    AssigneeNotificationSubject: '' as IntlString
  },
  extensions: {
    IssueListHeader: '' as ComponentExtensionId,
    EditIssueHeader: '' as ComponentExtensionId,
    EditIssueTitle: '' as ComponentExtensionId,
    // Create-issue dialog: the AI assistant. The toggle sits in the header's right corner,
    // the panel itself slides out beside the dialog.
    CreateIssueAssist: '' as ComponentExtensionId,
    CreateIssueHeaderActions: '' as ComponentExtensionId,
    KanbanSwimLaneActions: '' as ComponentExtensionId
  },
  taskTypes: {
    Issue: '' as Ref<TaskType>,
    SubIssue: '' as Ref<TaskType>
  },
  permission: {
    ForbidCreateProject: '' as Ref<Permission>
  }
})
export default pluginState

/**
 * @public
 */
export function createStatesData (data: TaskStatusFactory[]): Omit<Data<Status>, 'rank'>[] {
  const states: Omit<Data<Status>, 'rank'>[] = []

  for (const category of data) {
    for (const sName of category.statuses) {
      states.push({
        ofAttribute: pluginState.attribute.IssueStatus,
        name: Array.isArray(sName) ? sName[0] : sName,
        color: Array.isArray(sName) ? sName[1] : undefined,
        category: category.category
      })
    }
  }
  return states
}
