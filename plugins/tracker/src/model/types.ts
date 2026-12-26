//
// Copyright © 2023 Hardcore Engineering Inc.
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

import task, { type Task } from '@hcengineering/task'
import tracker, {
  type IssueParentInfo,
  type IssueChildInfo,
  type RelatedClassRule,
  type RelatedSpaceRule
} from '../index'
import core, {
  type AttachedDoc,
  type Doc,
  DOMAIN_MODEL,
  DateRangeMode,
  IndexKind,
  type MarkupBlobRef,
  type Domain,
  type Markup,
  type Obj,
  type Ref,
  type RelatedDocument,
  type Timestamp,
  type Type as CoreType,
  type RolesAssignment,
  type CollectionSize,
  type AccountUuid
} from '@hcengineering/core'
import preference, { type Preference } from '@hcengineering/preference'

import chunter from '@hcengineering/chunter'
import contact, { type Employee } from '@hcengineering/contact'
import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Activity,
  Prop,
  ReadOnly,
  TypeAccountUuid,
  TypeEnum,
  TypeCollaborativeDoc,
  TypeDate,
  TypeMarkup,
  TypeNumber,
  TypeRecord,
  TypeRef,
  TypeString,
  UX
} from '@hcengineering/model'
import attachment from '@hcengineering/attachment'

import { getEmbeddedLabel, type IntlString } from '@hcengineering/platform'
import tags from '@hcengineering/tags'
import time, { type ToDo, type WorkSlot } from '@hcengineering/time'
import {
  type Board,
  type BoardPreference,
  type BoardNavigationPreference,
  type BoardVisibility,
  type Component,
  type Issue,
  type IssuePriority,
  type IssueStatus,
  type IssueTemplate,
  type Milestone,
  type MilestoneStatus,
  type Project
} from '@hcengineering/tracker'

export const DOMAIN_TRACKER = 'tracker' as Domain

export interface TIssueStatus extends IssueStatus {}
@Type(tracker.class.IssueStatus, core.class.Status)
@UX(tracker.string.IssueStatus, undefined, undefined, 'rank', 'name')
export abstract class TIssueStatus {}
/**
 * @public
 */

export function TypeIssuePriority (): CoreType<IssuePriority> {
  return { _class: tracker.class.TypeIssuePriority, label: tracker.string.TypeIssuePriority }
}
/**
 * @public
 */

export interface TTypeIssuePriority extends Obj {
  label: IntlString
}
@Type(tracker.class.TypeIssuePriority, core.class.Type, DOMAIN_MODEL)
export abstract class TTypeIssuePriority {}
/**
 * @public
 */

export function TypeMilestoneStatus (): CoreType<MilestoneStatus> {
  return { _class: tracker.class.TypeMilestoneStatus, label: 'TypeMilestoneStatus' as IntlString }
}
/**
 * @public
 */

export interface TTypeMilestoneStatus extends Obj {
  label: IntlString
}
@Type(tracker.class.TypeMilestoneStatus, core.class.Type, DOMAIN_MODEL)
export abstract class TTypeMilestoneStatus {}
/**
 * @public
 */

export interface TProject extends Project {}
@Type(tracker.class.Project, task.class.Project)
@UX(tracker.string.Project, tracker.icon.Issues, 'Project', 'name')
export abstract class TProject {
  @Prop(TypeString(), tracker.string.ProjectIdentifier)
  @Index(IndexKind.FullText)
  declare identifier: Project['identifier']

  @Prop(TypeNumber(), tracker.string.Number)
  @Hidden()
  declare sequence: Project['sequence']

  @Prop(TypeRef(tracker.class.IssueStatus), tracker.string.DefaultIssueStatus)
  declare defaultIssueStatus?: Project['defaultIssueStatus']

  @Prop(TypeRef(contact.mixin.Employee), tracker.string.DefaultAssignee)
  declare defaultAssignee: Project['defaultAssignee']

  @Prop(Collection(tracker.class.RelatedIssueTarget), tracker.string.RelatedIssues)
  declare relatedIssueTargets: number
}
/**
 * @public
 */

export interface TRelatedIssueTarget extends Doc {}
@Type(tracker.class.RelatedIssueTarget, core.class.Doc, DOMAIN_TRACKER)
@UX(tracker.string.RelatedIssues)
export abstract class TRelatedIssueTarget {
  // Attached to project.
  @Prop(TypeRef(tracker.class.Project), tracker.string.Project)
  declare target?: Ref<Project> | null

  declare rule: RelatedClassRule | RelatedSpaceRule
}

/**
 * @public
 */
export function TypeReportedTime (): CoreType<number> {
  return { _class: tracker.class.TypeReportedTime, label: tracker.string.ReportedTime, icon: core.icon.Time }
}

/**
 * @public
 */
export function TypeRemainingTime (): CoreType<number> {
  return { _class: tracker.class.TypeRemainingTime, label: tracker.string.RemainingTime, icon: core.icon.Time }
}

/**
 * @public
 */
export function TypeEstimation (): CoreType<number> {
  return { _class: tracker.class.TypeEstimation, label: tracker.string.Estimation, icon: core.icon.Time }
}

/**
 * @public
 */
export interface TIssue extends Task {}
@Type(tracker.class.Issue, task.class.Task)
@UX(tracker.string.Issue, tracker.icon.Issue, 'TSK', 'title', undefined, tracker.string.Issues, 'title')
export abstract class TIssue {
  @Prop(TypeRef(tracker.class.Issue), tracker.string.Parent)
  @Activity({ set: tracker.string.ParentChangedTo, unset: tracker.string.ParentUnset })
  declare attachedTo: Ref<Issue>

  @Prop(TypeString(), tracker.string.Title)
  @Index(IndexKind.FullText)
  @Activity({ set: tracker.string.TitleChangedTo })
  declare title: string

  @Prop(TypeCollaborativeDoc(), tracker.string.Description)
  @Index(IndexKind.FullText)
  @Activity({ set: tracker.string.DescriptionChangedTo })
  declare description: MarkupBlobRef | null

  @Prop(TypeRef(tracker.class.IssueStatus), tracker.string.Status, {
    _id: tracker.attribute.IssueStatus,
    iconComponent: tracker.component.IssueStatusIcon
  })
  @Index(IndexKind.Indexed)
  @Activity({ set: tracker.string.StatusChangedTo })
  declare status: Ref<IssueStatus>

  @Prop(TypeIssuePriority(), tracker.string.Priority, {
    icon: tracker.icon.Priority,
    iconComponent: tracker.component.PriorityIconPresenter
  })
  @Index(IndexKind.Indexed)
  @Activity({ set: tracker.string.PriorityChangedTo })
  declare priority: IssuePriority

  @Prop(TypeNumber(), tracker.string.Number)
  @Index(IndexKind.FullText)
  @ReadOnly()
  declare number: Task['number']

  @Prop(TypeRef(contact.class.Person), tracker.string.Assignee)
  @Index(IndexKind.Indexed)
  @Activity({ set: tracker.string.AssigneeChangedTo, unset: tracker.string.AssigneeUnset })
  declare assignee: Task['assignee']

  @Prop(TypeRef(tracker.class.Component), tracker.string.Component, { icon: tracker.icon.Component })
  @Index(IndexKind.Indexed)
  @Activity({ set: tracker.string.ComponentChangedTo, unset: tracker.string.ComponentUnset })
  declare component: Ref<Component> | null

  // For subtasks
  @Prop(Collection(tracker.class.Issue), tracker.string.SubIssues)
  @Activity({ added: tracker.string.SubIssueAdded, removed: tracker.string.SubIssueRemoved })
  declare subIssues: CollectionSize<Issue>

  @Prop(ArrOf(TypeRef(core.class.TypeRelatedDocument)), tracker.string.BlockedBy)
  @Activity({ added: tracker.string.AddedBlocker, removed: tracker.string.RemovedBlocker })
  declare blockedBy?: RelatedDocument[]

  @Prop(ArrOf(TypeRef(core.class.TypeRelatedDocument)), tracker.string.RelatedTo)
  @Index(IndexKind.Indexed)
  @Activity({ added: tracker.string.AddedRelation, removed: tracker.string.RemovedRelation })
  declare relations?: RelatedDocument[]

  @Prop(Collection(tags.class.TagReference, tracker.string.Label), tracker.string.Labels)
  @Activity({ added: tracker.string.AddedLabel, removed: tracker.string.RemovedLabel })
  declare labels?: Task['labels']

  @Prop(TypeRef(tracker.class.Project), tracker.string.Project, { icon: tracker.icon.Issues })
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare space: Ref<Project>

  @Prop(TypeDate(DateRangeMode.DATETIME), tracker.string.DueDate)
  @Activity({ set: tracker.string.DueDateChangedTo, unset: tracker.string.DueDateUnset })
  declare dueDate: Task['dueDate']

  @Prop(TypeRef(tracker.class.Milestone), tracker.string.Milestone, { icon: tracker.icon.Milestone })
  @Index(IndexKind.Indexed)
  @Activity({ set: tracker.string.MilestoneChangedTo, unset: tracker.string.MilestoneUnset })
  declare milestone?: Ref<Milestone> | null

  // Estimation in man hours
  @Prop(TypeEstimation(), tracker.string.Estimation, {
    icon: tracker.icon.Estimation
  })
  @Activity({ set: tracker.string.EstimationChangedTo, unset: tracker.string.EstimationUnset })
  declare estimation: number

  // ReportedTime time, auto updated using trigger.
  @Prop(TypeReportedTime(), tracker.string.ReportedTime)
  declare reportedTime: number

  // Remaining time in man hours
  @Prop(TypeRemainingTime(), tracker.string.RemainingTime)
  @ReadOnly()
  declare remainingTime: number

  // Collection of reportedTime entries, for proper time estimations per person.
  @Prop(Collection(tracker.class.TimeSpendReport), tracker.string.TimeSpendReports)
  @Activity({ added: tracker.string.TimeSpentAdded, removed: tracker.string.TimeSpentRemoved })
  declare reports: CollectionSize<TTimeSpendReport>

  @Prop(Collection(time.class.ToDo), getEmbeddedLabel('Action Items'))
  @Hidden()
  declare todos?: CollectionSize<ToDo>

  declare parents: IssueParentInfo[]

  declare childInfo: IssueChildInfo[]

  declare template?: {
    // A template issue is based on
    template: Ref<IssueTemplate>
    // Child id in template
    childId?: string
  }
}
/**
 * @public
 */

export interface TIssueTemplate extends IssueTemplate {}
@Type(tracker.class.IssueTemplate, core.class.Doc, DOMAIN_TRACKER)
@UX(
  tracker.string.IssueTemplate,
  tracker.icon.IssueTemplates,
  'PROCESS',
  undefined,
  undefined,
  tracker.string.IssueTemplates,
  'title'
)
export abstract class TIssueTemplate {
  @Prop(TypeString(), tracker.string.Title)
  @Activity({ set: tracker.string.TitleChangedTo })
  @Index(IndexKind.FullText)
  declare title: IssueTemplate['title']

  @Prop(TypeMarkup(), tracker.string.Description)
  @Index(IndexKind.FullText)
  declare description: IssueTemplate['description']

  @Prop(TypeIssuePriority(), tracker.string.Priority, {
    iconComponent: tracker.component.PriorityIconPresenter
  })
  @Activity({ set: tracker.string.PriorityChangedTo })
  declare priority: IssueTemplate['priority']

  @Prop(TypeRef(contact.class.Person), tracker.string.Assignee)
  @Activity({ set: tracker.string.AssigneeChangedTo, unset: tracker.string.AssigneeUnset })
  declare assignee: IssueTemplate['assignee']

  @Prop(TypeRef(tracker.class.Component), tracker.string.Component)
  @Activity({ set: tracker.string.ComponentChangedTo, unset: tracker.string.ComponentUnset })
  declare component: IssueTemplate['component']

  @Prop(ArrOf(TypeRef(tags.class.TagElement)), tracker.string.Labels)
  @Activity({ added: tracker.string.AddedLabel, removed: tracker.string.RemovedLabel })
  declare labels?: IssueTemplate['labels']

  @Prop(TypeRef(task.class.TaskType), task.string.TaskType)
  declare kind?: IssueTemplate['kind']

  @Prop(TypeDate(DateRangeMode.DATETIME), tracker.string.DueDate)
  @Activity({ set: tracker.string.DueDateChangedTo, unset: tracker.string.DueDateUnset })
  declare dueDate: Timestamp | null

  @Prop(TypeRef(tracker.class.Milestone), tracker.string.Milestone)
  @Activity({ set: tracker.string.MilestoneChangedTo, unset: tracker.string.MilestoneUnset })
  declare milestone: IssueTemplate['milestone']

  @Prop(TypeEstimation(), tracker.string.Estimation)
  @Activity({ set: tracker.string.EstimationChangedTo, unset: tracker.string.EstimationUnset })
  declare estimation: IssueTemplate['estimation']

  @Prop(ArrOf(TypeRef(tracker.class.IssueTemplate)), tracker.string.IssueTemplate)
  declare children: IssueTemplate['children']

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments: IssueTemplate['comments']

  @Prop(Collection(attachment.class.Attachment), tracker.string.Attachments)
  declare attachments: IssueTemplate['attachments']

  @Prop(ArrOf(TypeRef(core.class.TypeRelatedDocument)), tracker.string.RelatedTo)
  @Activity({ added: tracker.string.AddedRelation, removed: tracker.string.RemovedRelation })
  declare relations: IssueTemplate['relations']
}
/**
 * @public
 */

export interface TTimeSpendReport extends AttachedDoc {}
@Type(tracker.class.TimeSpendReport, core.class.AttachedDoc, DOMAIN_TRACKER)
@UX(tracker.string.TimeSpendReport, tracker.icon.TimeReport)
export abstract class TTimeSpendReport {
  @Prop(TypeRef(tracker.class.Issue), tracker.string.Issue)
  declare attachedTo: Ref<Issue>

  @Prop(TypeRef(contact.mixin.Employee), contact.string.Employee)
  declare employee: Ref<Employee> | null

  @Prop(TypeDate(), tracker.string.TimeSpendReportDate)
  declare date: Timestamp | null

  // Value in man hours
  @Prop(TypeNumber(), tracker.string.TimeSpendReportValue)
  declare value: number

  @Prop(TypeString(), tracker.string.TimeSpendReportDescription)
  declare description: string

  // Set when the report mirrors a planner work slot, kept in sync with it
  @Prop(TypeRef(time.class.WorkSlot), getEmbeddedLabel('Work slot'))
  @Hidden()
  declare workslot?: Ref<WorkSlot>
}
/**
 * @public
 */

export interface TComponent extends Doc {}
@Type(tracker.class.Component, core.class.Doc, DOMAIN_TRACKER)
@UX(
  tracker.string.Component,
  tracker.icon.Component,
  'COMPONENT',
  'label',
  undefined,
  tracker.string.Components,
  'label'
)
export abstract class TComponent {
  @Prop(TypeString(), tracker.string.Title)
  @Index(IndexKind.FullText)
  @Activity({ set: tracker.string.TitleChangedTo })
  declare label: string

  @Prop(TypeMarkup(), tracker.string.Description)
  declare description?: Markup

  @Prop(TypeRef(contact.mixin.Employee), tracker.string.ComponentLead)
  @Activity({ set: tracker.string.ComponentLeadChangedTo, unset: tracker.string.ComponentLeadUnset })
  declare lead: Ref<Employee> | null

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  declare space: Ref<Project>
}

/**
 * @public
 */
export interface TMilestone extends Doc {}
@Type(tracker.class.Milestone, core.class.Doc, DOMAIN_TRACKER)
@UX(tracker.string.Milestone, tracker.icon.Milestone, '', 'label', undefined, tracker.string.Milestones, 'label')
export abstract class TMilestone {
  @Prop(TypeString(), tracker.string.Title)
  // @Index(IndexKind.FullText)
  @Activity({ set: tracker.string.TitleChangedTo })
  declare label: string

  @Prop(TypeMarkup(), tracker.string.Description)
  declare description?: Markup

  @Prop(TypeMilestoneStatus(), tracker.string.Status, {
    iconComponent: tracker.component.MilestoneStatusIcon
  })
  @Index(IndexKind.Indexed)
  @Activity({ set: tracker.string.StatusChangedTo })
  declare status: MilestoneStatus

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments: number

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: number

  @Prop(TypeDate(), tracker.string.TargetDate)
  @Activity({ set: tracker.string.TargetDateChangedTo })
  declare targetDate: Timestamp

  declare space: Ref<Project>
}

export interface TTypeReportedTime extends Obj {
  label: IntlString
}
@UX(core.string.Number)
@Type(tracker.class.TypeReportedTime, core.class.Type)
export abstract class TTypeReportedTime {}

export interface TTypeEstimation extends Obj {
  label: IntlString
}
@UX(core.string.Number)
@Type(tracker.class.TypeEstimation, core.class.Type)
export abstract class TTypeEstimation {}

export interface TTypeRemainingTime extends Obj {
  label: IntlString
}
@UX(core.string.Number)
@Type(tracker.class.TypeRemainingTime, core.class.Type)
export abstract class TTypeRemainingTime {}

export interface TProjectTargetPreference extends Preference {}
@Type(tracker.class.ProjectTargetPreference, preference.class.Preference)
export abstract class TProjectTargetPreference {
  // tracker.ids.ProjectPreferences
  @Prop(TypeRef(core.class.Space), core.string.Space)
  declare attachedTo: Ref<Project>

  @Prop(TypeDate(), tracker.string.LastUpdated)
  declare usedOn: Timestamp

  @Prop(TypeRecord(), getEmbeddedLabel('Properties'))
  declare props?: { key: string, value: any }[]
}

export interface TClassicProjectTypeData extends TProject, RolesAssignment {}
@Mixin(tracker.mixin.ClassicProjectTypeData, tracker.class.Project)
@UX(tracker.string.ClassicProject, tracker.icon.Issues)
export abstract class TClassicProjectTypeData {}

export interface TIssueTaskType extends TIssue {}
@Type(tracker.class.IssueTaskType, tracker.class.Issue)
@UX(tracker.string.ClassicIssue, tracker.icon.Issue, 'TSK', 'title', undefined, tracker.string.ClassicIssues, 'title')
export abstract class TIssueTaskType {}

export interface TBoard extends Board {}
@Type(tracker.class.Board, core.class.Doc, DOMAIN_TRACKER)
@UX(tracker.string.TaskBoard, tracker.icon.Issues, undefined, 'title')
export abstract class TBoard {
  @Prop(TypeString(), tracker.string.BoardTitle)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(ArrOf(TypeRef(tracker.class.Project)), tracker.string.Projects)
  declare projects: Ref<Project>[]

  @Prop(TypeEnum(tracker.enum.BoardVisibility), tracker.string.BoardVisibility)
  @ReadOnly()
  declare visibility: BoardVisibility

  @Prop(TypeAccountUuid(), tracker.string.BoardAuthor)
  @ReadOnly()
  declare author: AccountUuid
}

export interface TBoardPreference extends BoardPreference {}
@Type(tracker.class.BoardPreference, preference.class.Preference)
export abstract class TBoardPreference {
  @Prop(TypeRef(tracker.class.Board), tracker.string.TaskBoard)
  declare attachedTo: Ref<Board>
}

export interface TBoardNavigationPreference extends BoardNavigationPreference {}
@Type(tracker.class.BoardNavigationPreference, preference.class.Preference)
export abstract class TBoardNavigationPreference {}
