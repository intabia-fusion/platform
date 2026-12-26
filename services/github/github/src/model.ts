//
// Copyright © 2023 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//

import {
  ArrOf,
  Collection,
  Hidden,
  Index,
  Mixin,
  Type,
  Prop,
  ReadOnly,
  TypeAny,
  TypeBoolean,
  TypeDate,
  TypeHyperlink,
  TypeMarkup,
  TypeNumber,
  TypeRecord,
  TypeRef,
  TypeString,
  UX,
  type Builder
} from '@hcengineering/model'
import core from '@hcengineering/core'
import github from './index'

import {
  AccountRole,
  DateRangeMode,
  IndexKind,
  type ClassCollaborators,
  type Domain,
  type Ref
} from '@hcengineering/core'

import {
  type DocSyncInfo,
  type GithubAuthentication,
  type GithubComponent,
  type GithubIntegration,
  type GithubIntegrationRepository,
  type GithubIssue,
  type GithubPatch,
  type GithubProject,
  type GithubPullRequest,
  type GithubPullRequestReview,
  type GithubReview,
  type GithubReviewComment,
  type GithubReviewThread,
  type GithubTodo,
  type GithubUser,
  type GithubUserInfo,
  githubIntegrationKind
} from './index'
import contact from '@hcengineering/contact'
import presentation from '@hcengineering/view/presentation'
import tracker from '@hcengineering/tracker'
import { issuesOptions } from '@hcengineering/tracker/model'
import view from '@hcengineering/view'
import { classPresenter } from '@hcengineering/view/model'
import workbench from '@hcengineering/workbench'
import { getEmbeddedLabel } from '@hcengineering/platform'
import setting from '@hcengineering/setting'
import tags from '@hcengineering/tags'
import task from '@hcengineering/task'
import { generateClassNotificationTypes } from '@hcengineering/notification/model'
import { type ActivityMessageControl } from '@hcengineering/activity'
import activity from '@hcengineering/activity'
import attachment from '@hcengineering/attachment'
import chunter from '@hcengineering/chunter'
import notification, { type MessageNotificationType } from '@hcengineering/notification'
import { DOMAIN_PREFERENCE } from '@hcengineering/preference'
import time from '@hcengineering/time'

export { githubId } from './index'
export { default } from './index'
export const DOMAIN_GITHUB = 'github' as Domain
export const DOMAIN_GITHUB_SYNC = 'github_sync' as Domain
export const DOMAIN_GITHUB_USER = 'github_user' as Domain
export const DOMAIN_GITHUB_COMMENTS = 'github_comments' as Domain

export interface TDocSyncInfo extends DocSyncInfo {}
@Type(github.class.DocSyncInfo, core.class.Doc, DOMAIN_GITHUB_SYNC)
export abstract class TDocSyncInfo {
  @Prop(TypeNumber(), getEmbeddedLabel('Github number'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare githubNumber: DocSyncInfo['githubNumber']

  @Prop(TypeString(), getEmbeddedLabel('URL'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare url: DocSyncInfo['url']

  @Prop(TypeString(), getEmbeddedLabel('Parent URL'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare parent?: DocSyncInfo['parent']

  @Prop(TypeNumber(), getEmbeddedLabel('ID'))
  @ReadOnly()
  declare id: number

  @Prop(TypeString(), getEmbeddedLabel('ObjectClass'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare objectClass: DocSyncInfo['objectClass']

  @Prop(TypeString(), getEmbeddedLabel('Sync request'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare needSync: DocSyncInfo['needSync']

  @Prop(TypeString(), getEmbeddedLabel('External Sync request'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare externalVersion?: DocSyncInfo['externalVersion']

  @Prop(TypeString(), getEmbeddedLabel('Derived request'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare derivedVersion?: DocSyncInfo['derivedVersion']

  @Prop(TypeRef(github.class.GithubIntegrationRepository), getEmbeddedLabel('Repository'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare repository: DocSyncInfo['repository']

  @Prop(TypeString(), getEmbeddedLabel('Deleted flag'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare deleted?: DocSyncInfo['deleted']
}

export interface TGithubUserInfo extends GithubUserInfo {}
@Type(github.class.GithubUserInfo, core.class.Doc, DOMAIN_GITHUB_USER)
export abstract class TGithubUserInfo {
  @Prop(TypeString(), getEmbeddedLabel('ID'))
  @ReadOnly()
  declare id: GithubUserInfo['id']

  @Prop(TypeString(), getEmbeddedLabel('login'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare login: GithubUserInfo['login']

  @Prop(TypeString(), getEmbeddedLabel('email'))
  @ReadOnly()
  @Index(IndexKind.Indexed)
  declare email?: GithubUserInfo['email']

  @Prop(TypeString(), getEmbeddedLabel('name'))
  @ReadOnly()
  declare name?: GithubUserInfo['name']

  @Prop(TypeString(), getEmbeddedLabel('avatarUrl'))
  @ReadOnly()
  declare avatarUrl?: GithubUserInfo['avatarUrl']
}

export interface TGithubIntegration extends GithubIntegration {}
@Type(github.class.GithubIntegration, core.class.Doc, DOMAIN_GITHUB)
@UX(github.string.Integrations)
export abstract class TGithubIntegration {
  // Unique identifier for the installation id, will be filled after installation redirect.

  // Technical details, will be filled by github integration service.
  @Prop(TypeString(), getEmbeddedLabel('Name'))
  @ReadOnly()
  declare name: GithubIntegration['name'] // Organization or individual user name

  @Prop(TypeBoolean(), getEmbeddedLabel('Alive'))
  @ReadOnly()
  declare alive: GithubIntegration['alive']

  @Prop(Collection(github.class.GithubIntegrationRepository), getEmbeddedLabel('Repositories'))
  @ReadOnly()
  declare repositories: GithubIntegration['repositories']

  @Prop(TypeBoolean(), getEmbeddedLabel('User Project'))
  declare useProject: boolean
}

export interface TGithubIntegrationRepository extends GithubIntegrationRepository {}
@Type(github.class.GithubIntegrationRepository, core.class.AttachedDoc, DOMAIN_GITHUB)
export abstract class TGithubIntegrationRepository {
  @Prop(TypeString(), getEmbeddedLabel('Name'))
  @ReadOnly()
  declare name: GithubIntegrationRepository['name']

  @Prop(TypeNumber(), getEmbeddedLabel('Repository ID'))
  @ReadOnly()
  declare repositoryId: GithubIntegrationRepository['repositoryId']

  @Prop(TypeBoolean(), getEmbeddedLabel('Alive'))
  @ReadOnly()
  declare enabled: GithubIntegrationRepository['enabled']

  @Prop(TypeRef(github.mixin.GithubProject), getEmbeddedLabel('Repository'))
  @ReadOnly()
  declare githubProject?: GithubIntegrationRepository['githubProject']

  @Prop(TypeNumber(), getEmbeddedLabel('ID'))
  @ReadOnly()
  declare id?: GithubIntegrationRepository['id']

  @Prop(TypeRecord(), getEmbeddedLabel('Owner'))
  @ReadOnly()
  declare owner?: GithubIntegrationRepository['owner']

  @Prop(TypeString(), getEmbeddedLabel('URL'))
  @ReadOnly()
  declare url?: GithubIntegrationRepository['url']

  @Prop(TypeString(), getEmbeddedLabel('HTMLURL'))
  @ReadOnly()
  declare htmlURL?: GithubIntegrationRepository['htmlURL']

  @Prop(TypeString(), getEmbeddedLabel('NodeID'))
  @ReadOnly()
  declare nodeId?: GithubIntegrationRepository['nodeId']

  @Prop(TypeString(), getEmbeddedLabel('Description'))
  @ReadOnly()
  declare description?: GithubIntegrationRepository['description']

  @Prop(TypeBoolean(), getEmbeddedLabel('Is Fork'))
  @ReadOnly()
  declare fork: GithubIntegrationRepository['fork']

  @Prop(TypeNumber(), getEmbeddedLabel('Forks'))
  @ReadOnly()
  declare forks: GithubIntegrationRepository['forks']

  @Prop(TypeBoolean(), getEmbeddedLabel('Private'))
  @ReadOnly()
  declare private: GithubIntegrationRepository['private']

  @Prop(TypeNumber(), getEmbeddedLabel('Stars'))
  @ReadOnly()
  declare stargazers: GithubIntegrationRepository['stargazers']

  @Prop(TypeBoolean(), getEmbeddedLabel('Has Issues'))
  @ReadOnly()
  declare hasIssues: GithubIntegrationRepository['hasIssues']

  @Prop(TypeBoolean(), getEmbeddedLabel('Has Projects'))
  @ReadOnly()
  declare hasProjects: GithubIntegrationRepository['hasProjects']

  @Prop(TypeBoolean(), getEmbeddedLabel('Has Downloads'))
  @ReadOnly()
  declare hasDownloads: GithubIntegrationRepository['hasDownloads']

  @Prop(TypeBoolean(), getEmbeddedLabel('Has Pages'))
  @ReadOnly()
  declare hasPages: GithubIntegrationRepository['hasPages']

  @Prop(TypeBoolean(), getEmbeddedLabel('Has Wiki'))
  @ReadOnly()
  declare hasWiki: GithubIntegrationRepository['hasWiki']

  @Prop(TypeBoolean(), getEmbeddedLabel('Has Discussions'))
  @ReadOnly()
  declare hasDiscussions: GithubIntegrationRepository['hasDiscussions']

  @Prop(TypeNumber(), getEmbeddedLabel('Open Issues'))
  @ReadOnly()
  declare openIssues: GithubIntegrationRepository['openIssues']

  @Prop(TypeNumber(), getEmbeddedLabel('Watchers'))
  @ReadOnly()
  declare watchers: GithubIntegrationRepository['watchers']

  @Prop(TypeBoolean(), getEmbeddedLabel('Archived'))
  @ReadOnly()
  declare archived: GithubIntegrationRepository['archived']

  @Prop(TypeNumber(), getEmbeddedLabel('Size'))
  @ReadOnly()
  declare size: GithubIntegrationRepository['size']

  @Prop(TypeString(), getEmbeddedLabel('Language'))
  @ReadOnly()
  declare language?: GithubIntegrationRepository['language']

  @Prop(TypeString(), getEmbeddedLabel('Visibility'))
  @ReadOnly()
  declare visibility?: GithubIntegrationRepository['visibility']
}

export interface TGithubAuthentication extends GithubAuthentication {}
@Type(github.class.GithubAuthentication, core.class.Doc, DOMAIN_PREFERENCE)
export abstract class TGithubAuthentication {
  // seconds
}

export interface TGithubProject extends GithubProject {}
@Mixin(github.mixin.GithubProject, tracker.class.Project)
@UX(github.string.Repository)
export abstract class TGithubProject {
  @Prop(TypeRef(github.class.GithubIntegration), getEmbeddedLabel('Integration'))
  @ReadOnly()
  @Hidden()
  declare integration: GithubProject['integration']

  @Prop(ArrOf(TypeRef(github.class.GithubIntegrationRepository)), getEmbeddedLabel('Repositories'))
  @ReadOnly()
  @Hidden()
  declare repositories: GithubProject['repositories']

  @Prop(TypeString(), getEmbeddedLabel('NodeID'))
  @ReadOnly()
  @Hidden()
  declare projectNodeId: string

  @Prop(TypeNumber(), getEmbeddedLabel('Number'))
  @ReadOnly()
  @Hidden()
  declare projectNumber: number
}

export interface TGithubIssue extends GithubIssue {}
@Mixin(github.mixin.GithubIssue, tracker.class.Issue)
@UX(github.string.GithubIssue, github.icon.Github)
export abstract class TGithubIssue {
  @Prop(TypeHyperlink(), getEmbeddedLabel('Github URL'))
  @Index(IndexKind.FullText)
  @ReadOnly()
  @Hidden()
  declare url: GithubIssue['url']

  @Prop(TypeNumber(), tracker.string.Number)
  @Index(IndexKind.FullText)
  @ReadOnly()
  @Hidden()
  declare githubNumber: GithubIssue['githubNumber']

  @Prop(TypeRef(github.class.GithubIntegrationRepository), getEmbeddedLabel('Repository'))
  declare repository: GithubIssue['repository']
}

export interface TGithubTodo extends GithubTodo {}
@Mixin(github.mixin.GithubTodo, time.class.ToDo)
export abstract class TGithubTodo {}

export interface TGithubUser extends GithubUser {}
@Mixin(github.mixin.GithubUser, contact.class.Contact)
@UX(github.string.GithubUser, github.icon.Github)
export abstract class TGithubUser {
  @Prop(TypeHyperlink(), getEmbeddedLabel('Github URL'))
  @Index(IndexKind.FullText)
  @ReadOnly()
  declare url: GithubUser['url']
}

export interface TGithubComponent extends GithubComponent {}
@Mixin(github.mixin.GithubComponent, tracker.class.Component)
@UX(github.string.Repository, github.icon.Github)
export abstract class TGithubComponent {
  @Prop(TypeRef(github.class.GithubIntegrationRepository), getEmbeddedLabel('Repository'))
  @ReadOnly()
  @Hidden()
  declare repository: GithubComponent['repository']

  @Prop(TypeBoolean(), getEmbeddedLabel('Represent'))
  @ReadOnly()
  @Hidden()
  declare represent?: GithubComponent['represent']
}

export interface TGithubPullRequest extends GithubPullRequest {}
@Type(github.class.GithubPullRequest, tracker.class.Issue)
@UX(github.string.PullRequest, github.icon.PullRequest, undefined, undefined, undefined, github.string.PullRequests)
export abstract class TGithubPullRequest {
  @Prop(ArrOf(TypeRef(contact.class.Person)), getEmbeddedLabel('Reviewers'))
  declare reviewers: GithubPullRequest['reviewers']

  @Prop(TypeRef(tracker.class.Project), tracker.string.Project, { icon: tracker.icon.Issues })
  @Index(IndexKind.Indexed)
  @ReadOnly()
  declare space: GithubPullRequest['space']

  @Prop(TypeBoolean(), github.string.PRDraft)
  @ReadOnly()
  declare draft: GithubPullRequest['draft']

  @Prop(TypeDate(DateRangeMode.DATETIME), github.string.PRMergedAt)
  @ReadOnly()
  declare mergedAt: GithubPullRequest['mergedAt']

  @Prop(TypeDate(DateRangeMode.DATETIME), github.string.PRClosedAt)
  @ReadOnly()
  declare closedAt: GithubPullRequest['closedAt']

  @Prop(TypeNumber(), github.string.PRFile)
  @ReadOnly()
  @Hidden()
  declare files: number

  @Prop(TypeNumber(), github.string.PRCommit)
  @ReadOnly()
  declare commits: GithubPullRequest['commits']

  @Prop(TypeAny(github.component.MergeableValuePresenter, github.string.Mergeable), github.string.Mergeable)
  @ReadOnly()
  declare mergeable: GithubPullRequest['mergeable']

  @Prop(
    TypeAny(github.component.PullRequestStateValuePresenter, github.string.PullRequestMergeState),
    github.string.PullRequestMergeState
  )
  @ReadOnly()
  declare state: GithubPullRequest['state']

  @Prop(
    TypeAny(github.component.PullRequestReviewDecisionValuePresenter, github.string.PullRequestReviewDecision),
    github.string.PullRequestReviewDecision
  )
  @ReadOnly()
  @Hidden()
  declare reviewDecision: GithubPullRequest['reviewDecision']

  @Prop(Collection(github.class.GithubPullRequestReview), github.string.PRReview)
  @Hidden()
  declare reviews: GithubPullRequest['reviews']

  @Prop(Collection(github.class.GithubReviewComment), getEmbeddedLabel('Review Comments'))
  @Hidden()
  declare reviewComments: GithubPullRequest['reviewComments']
}

export interface TGithubPullRequestReview extends GithubPullRequestReview {}
@Type(github.class.GithubPullRequestReview, core.class.AttachedDoc, DOMAIN_GITHUB)
export abstract class TGithubPullRequestReview {}

export interface TGithubReview extends GithubReview {}
@Type(github.class.GithubReview, activity.class.ActivityMessage)
export abstract class TGithubReview {
  @Prop(TypeString(), getEmbeddedLabel('State'))
  declare state: GithubReview['state']

  @Prop(TypeMarkup(), getEmbeddedLabel('Body'))
  declare body: GithubReview['body']

  @Prop(ArrOf(TypeString()), getEmbeddedLabel('Comment refs'))
  // Urls of comments
  declare comments: GithubReview['comments']
}

export interface TGithubReviewThread extends GithubReviewThread {}
@Type(github.class.GithubReviewThread, activity.class.ActivityMessage)
export abstract class TGithubReviewThread {}

export interface TGithubReviewComment extends GithubReviewComment {}
@Type(github.class.GithubReviewComment, core.class.AttachedDoc, DOMAIN_GITHUB_COMMENTS)
@UX(getEmbeddedLabel('Review Comment'))
export abstract class TGithubReviewComment {
  // Attached to review thread.
  // Used to identify comment for review, etc.
  // A review url.

  @Prop(TypeMarkup(), getEmbeddedLabel('Body'))
  declare body: GithubReviewComment['body']
}

export interface TGithubPatch extends GithubPatch {}
@Type(github.class.GithubPatch, attachment.class.Attachment)
export abstract class TGithubPatch {}

export function createModel (builder: Builder): void {
  builder.createModel(
    TDocSyncInfo,
    TGithubIssue,
    TGithubIntegration,
    TGithubProject,
    TGithubPullRequest,
    TGithubPullRequestReview,
    TGithubReview,
    TGithubReviewThread,
    TGithubReviewComment,
    TGithubAuthentication,
    TGithubIntegrationRepository,
    TGithubPatch,
    TGithubUserInfo,
    TGithubComponent,
    TGithubUser,
    TGithubTodo
  )

  builder.createDoc(
    setting.class.IntegrationType,
    core.space.Model,
    {
      label: github.string.Github,
      description: github.string.GithubDesc,
      icon: github.component.GithubIcon,
      allowMultiple: false,
      createComponent: github.component.Connect,
      configureComponent: github.component.Configure,
      stateComponent: github.component.IntegrationState,
      kind: githubIntegrationKind
    },
    github.integrationType.Github
  )

  builder.mixin(github.class.GithubPullRequest, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: github.component.PullRequestPresenter
  })

  builder.mixin(github.class.GithubPullRequest, core.class.Class, activity.mixin.ActivityDoc, {})

  classPresenter(
    builder,
    github.class.GithubIntegrationRepository,
    github.component.RepositoryPresenterRef,
    github.component.RepositoryPresenterRefEditor
  )

  builder.mixin(github.mixin.GithubIssue, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: github.component.GithubIssuePresenter
  })

  builder.mixin(github.class.GithubIntegrationRepository, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: github.component.RepositoryPresenter
  })

  builder.mixin(github.class.GithubPullRequest, core.class.Class, notification.mixin.NotificationObjectPresenter, {
    presenter: github.component.PullRequestNotificationPresenter
  })

  builder.mixin(github.class.GithubPullRequest, core.class.Class, view.mixin.ObjectEditorFooter, {
    editor: github.component.EditPullRequest
  })

  builder.createDoc<ClassCollaborators<GithubPullRequest>>(core.class.ClassCollaborators, core.space.Model, {
    attachedTo: github.class.GithubPullRequest,
    fields: ['createdBy', 'assignee', 'reviewers']
  })

  builder.createDoc(presentation.class.DocCreateExtension, core.space.Model, {
    ofClass: tracker.class.Issue,
    apply: github.functions.UpdateIssue,
    getAnalyticsProps: github.functions.GetCreateIssueAnalyticsProps,
    components: {
      createButton: github.component.GithubIssueInfoHeader
    }
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: github.class.GithubPullRequest, // Since it extends class, configuration will be merged with Issues;s one.
      descriptor: view.viewlet.List,
      viewOptions: issuesOptions(false),
      configOptions: {
        strict: true,
        hiddenKeys: [
          'title',
          'blockedBy',
          'relations',
          'description',
          'number',
          'reportedTime',
          'reports',
          'priority',
          'component',
          'milestone',
          'estimation',
          'remainingTime',
          'status',
          'dueDate',
          'attachedTo',
          'createdBy',
          'modifiedBy'
        ]
      },
      config: [
        {
          key: '',
          label: tracker.string.Priority,
          presenter: tracker.component.PriorityEditor,
          props: { type: 'priority', kind: 'list', size: 'small' },
          displayProps: { key: 'priority' }
        },
        {
          key: '',
          label: tracker.string.Identifier,
          presenter: tracker.component.IssuePresenter,
          displayProps: { key: 'issue', fixed: 'left' }
        },
        {
          key: '',
          label: tracker.string.Status,
          presenter: tracker.component.StatusEditor,
          props: { kind: 'list', size: 'small', justify: 'center' },
          displayProps: { key: 'status' }
        },
        {
          key: '',
          label: github.string.Mergeable,
          presenter: github.component.PullRequestMergeState,
          props: { small: true },
          displayProps: { key: 'merge_state' }
        },
        {
          key: '',
          label: tracker.string.Title,
          presenter: github.component.TitlePresenter,
          props: { shouldUseMargin: true, showParent: false },
          displayProps: { key: 'title' }
        },
        {
          key: '',
          label: tracker.string.SubIssues,
          presenter: tracker.component.SubIssuesSelector,
          props: {}
        },
        { key: 'comments', displayProps: { key: 'comments', suffix: true } },
        { key: 'attachments', displayProps: { key: 'attachments', suffix: true } },
        { key: '', displayProps: { grow: true } },
        {
          key: 'labels',
          presenter: tags.component.LabelsPresenter,
          displayProps: { compression: true },
          props: { kind: 'list', full: false }
        },
        {
          key: '',
          label: getEmbeddedLabel('*'),
          presenter: tracker.component.IssueExtra,
          displayProps: { compression: true },
          props: { kind: 'list', full: false }
        },
        {
          key: '',
          label: tracker.string.Milestone,
          presenter: tracker.component.MilestoneEditor,
          props: {
            kind: 'list',
            size: 'small',
            shouldShowPlaceholder: false
          },
          displayProps: {
            key: 'milestone',
            excludeByKey: 'milestone',
            compression: true
          }
        },
        {
          key: '',
          label: tracker.string.Component,
          presenter: tracker.component.ComponentEditor,
          props: {
            kind: 'list',
            size: 'small',
            shouldShowPlaceholder: false
          },
          displayProps: {
            key: 'component',
            excludeByKey: 'component',
            compression: true
          }
        },
        {
          key: '',
          label: tracker.string.DueDate,
          presenter: tracker.component.DueDatePresenter,
          displayProps: { key: 'dueDate', compression: true },
          props: { kind: 'list' }
        },
        {
          key: '',
          label: tracker.string.Estimation,
          presenter: tracker.component.EstimationEditor,
          props: { kind: 'list', size: 'small' },
          displayProps: { key: 'estimation', fixed: 'left', dividerBefore: true, optional: true }
        },
        {
          key: 'modifiedOn',
          presenter: view.component.TimestampLabel,
          displayProps: { key: 'submodified', fixed: 'left', dividerBefore: true },
          props: { label: tracker.string.ModificationDate }
        },
        {
          key: '',
          presenter: tracker.component.AssigneeEditor,
          displayProps: { key: 'assignee', fixed: 'right' },
          props: { kind: 'list', shouldShowName: false, avatarSize: 'x-small' }
        }
      ],
      options: {
        lookup: {
          space: tracker.class.Project
        }
      }
    },
    github.viewlet.PullRequests
  )

  builder.createDoc(workbench.class.ApplicationNavModel, core.space.Model, {
    extends: tracker.app.Tracker,
    spaces: [
      {
        id: 'projects',
        spaceClass: tracker.class.Project,
        specials: [
          {
            id: 'pulls',
            label: github.string.PullRequests,
            icon: tracker.icon.Issue,
            visibleIf: github.functions.ShowForRepositoryOnly,
            component: github.component.PullRequests,
            componentProps: {
              title: github.string.PullRequests,
              config: [
                ['all', github.string.All, {}],
                ['active', github.string.Active, {}],
                ['closed', github.string.Closed, {}]
              ]
            }
          }
        ]
      }
    ]
  })

  builder.createDoc(
    notification.class.NotificationGroup,
    core.space.Model,
    {
      label: github.string.Github,
      icon: github.icon.Github,
      objectClass: github.class.GithubPullRequest
    },
    github.ids.GithubNotificationGroup
  )

  builder.createDoc<MessageNotificationType>(
    notification.class.MessageNotificationType,
    core.space.Model,
    {
      hidden: false,
      generated: false,
      label: task.string.AssignedToMe,
      group: github.ids.GithubNotificationGroup,
      field: 'assignee',
      messageClass: activity.class.DocUpdateMessage,
      objectClass: github.class.GithubPullRequest,
      attachedToClass: github.class.GithubPullRequest,
      templates: {
        text: github.emailTemplate.AssigneeNotificationText,
        html: github.emailTemplate.AssigneeNotificationHtml,
        subject: github.emailTemplate.AssigneeNotificationSubject
      },
      priority: 200,
      defaultEnabled: true
    },
    github.ids.AssigneeNotification as Ref<MessageNotificationType>
  )

  generateClassNotificationTypes(
    builder,
    github.class.GithubPullRequest,
    github.ids.GithubNotificationGroup,
    [],
    ['comments', 'status', 'assignee', 'milestone']
  )

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: tracker.extensions.IssueListHeader,
    component: github.component.AuthenticationCheck,
    accessLevel: AccountRole.User
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: tracker.extensions.EditIssueHeader,
    component: github.component.AuthenticationCheck,
    accessLevel: AccountRole.User,
    props: {
      kind: 'ghost'
    }
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: tracker.extensions.EditIssueTitle,
    component: github.component.PullRequestMergeState,
    props: {
      kind: 'ghost'
    }
  })

  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: tracker.extensions.EditIssueTitle,
    component: github.component.GithubIssueHeader,
    props: {
      kind: 'ghost'
    }
  })

  builder.mixin(github.class.GithubPullRequest, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Delete, task.action.Move, tracker.action.MoveToProject]
  })

  // TODO: Need rework this functionality, we need to allow set any user,
  // and github integration will skip change of field if value is not have a proper mixin instead.

  builder.mixin(github.class.DocSyncInfo, core.class.Class, core.mixin.IndexConfiguration, {
    indexes: [],
    searchDisabled: true
  })

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: github.class.GithubPullRequest,
    components: {
      input: { component: chunter.component.ChatMessageInput }
    }
  })

  builder.createDoc(
    task.class.ProjectTypeDescriptor,
    core.space.Model,
    {
      baseClass: github.mixin.GithubProject,
      description: github.string.GithubDesc,
      icon: github.icon.Github,
      name: github.string.Github,
      availablePermissions: [core.permission.ForbidDeleteObject]
    },
    github.descriptors.GithubProject
  )

  builder.createDoc(
    task.class.TaskTypeDescriptor,
    core.space.Model,
    {
      baseClass: github.class.GithubPullRequest,
      allowCreate: false,
      description: github.string.PullRequest,
      icon: github.icon.PullRequest,
      name: github.string.Github
    },
    github.descriptors.PullRequest
  )

  builder.createDoc(
    presentation.class.ObjectSearchCategory,
    core.space.Model,
    {
      title: github.string.PullRequests,
      icon: github.icon.PullRequest,
      label: github.string.PullRequests,
      query: tracker.completion.IssueQuery,
      context: ['search', 'mention', 'spotlight'],
      classToSearch: github.class.GithubPullRequest,
      priority: 280
    },
    github.completion.PullRequestCategory
  )

  // Activity filters

  // We should skip activity github mixin stuff.
  builder.createDoc(activity.class.ActivityMessageControl, core.space.Model, {
    objectClass: tracker.class.Issue,
    skip: [{ _class: core.class.TxMixin, mixin: github.mixin.GithubIssue }]
  })

  builder.createDoc(activity.class.ActivityMessageControl, core.space.Model, {
    objectClass: contact.class.Person,
    skip: [{ _class: core.class.TxMixin, mixin: github.mixin.GithubUser }]
  })

  builder.mixin(github.class.GithubReviewComment, core.class.Class, activity.mixin.IgnoreActivity, {})
  builder.mixin(github.class.GithubPullRequestReview, core.class.Class, activity.mixin.IgnoreActivity, {})
  builder.mixin(github.class.GithubReview, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: github.component.GithubReviewPresenter
  })

  builder.mixin(github.class.GithubReviewThread, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: github.component.GithubReviewThreadPresenter
  })

  builder.createDoc<ActivityMessageControl<GithubPullRequest>>(
    activity.class.ActivityMessageControl,
    core.space.Model,
    {
      objectClass: github.class.GithubPullRequest,
      skip: [],
      skipFields: [
        'head',
        'base',
        'mergedAt',
        'closedAt',
        'commits',
        'mergeable',
        'reviews',
        'reviewComments',
        'latestReviews',
        'reviewDecision',
        'state'
      ]
    }
  )

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_GITHUB,
    disabled: [
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { attachedToClass: 1 },
      { createdOn: -1 },
      { repository: 1 },
      { deleted: 1 },
      { githubNumber: 1 }
    ]
  })
  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_GITHUB_COMMENTS,
    disabled: [{ modifiedOn: 1 }, { modifiedBy: 1 }, { createdBy: 1 }, { attachedToClass: 1 }, { createdOn: -1 }]
  })
}
