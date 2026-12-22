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

import activity from '@hcengineering/activity'
import attachment, { type Attachment } from '@hcengineering/attachment'
import chunter from '@hcengineering/chunter'
import contact, { type Employee } from '@hcengineering/contact'
import core, {
  DateRangeMode,
  IndexKind,
  SortingOrder,
  type AccountUuid,
  type AttachedDoc,
  type Class,
  type CollectionSize,
  type Doc,
  type Domain,
  type FindOptions,
  type Markup,
  type MarkupBlobRef,
  type Ref,
  type Role,
  type RolesAssignment,
  type Timestamp,
  type Type as PropertyType,
  type TypedSpace
} from '@hcengineering/core'
import {
  Collection,
  Hidden,
  Index,
  Mixin,
  Prop,
  ReadOnly,
  Type,
  TypeCollaborativeDoc,
  TypeDate,
  TypeMarkup,
  TypeRef,
  TypeString,
  UX,
  type Builder
} from '@hcengineering/model'
import { getEmbeddedLabel } from '@hcengineering/platform'
import print from '@hcengineering/print'
import view, { type Action, type IconProps, type ViewOptionsModel } from '@hcengineering/view'
import workbench from '@hcengineering/workbench'

import testManagement, { testManagementId } from './plugin'
import type { TestCasePriority, TestCaseStatus, TestCaseType, TestPlan, TestRunStatus } from './types'

export { testManagementId }

export interface TTypeTestCaseType extends PropertyType<TestCaseType> {}
export interface TTypeTestCasePriority extends PropertyType<TestCasePriority> {}
export interface TTypeTestCaseStatus extends PropertyType<TestCaseStatus> {}
export interface TTypeTestRunStatus extends PropertyType<TestRunStatus> {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Preserve both public project base types in the declaration merge.
export interface TestProject extends TypedSpace, IconProps {}
export interface TestSuite extends Doc {}
export interface TestCase extends AttachedDoc<TestSuite, 'testCases', TestProject> {}
export interface TestRun extends Doc {}
export interface TestResult extends AttachedDoc<TestRun, 'results', TestProject> {}
export interface TestPlanModel extends Doc {}
export interface TestPlanItem extends AttachedDoc<TestPlan, 'items', TestProject> {}

export const DOMAIN_TEST_MANAGEMENT = 'test-management' as Domain

/** @public */
export function TypeTestCaseType (): PropertyType<TestCaseType> {
  return { _class: testManagement.class.TypeTestCaseType, label: testManagement.string.TestCaseType }
}

@Type(testManagement.class.TypeTestCaseType, core.class.Type, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestCaseType)
export abstract class TTypeTestCaseType {}

/** @public */
export function TypeTestCasePriority (): PropertyType<TestCasePriority> {
  return { _class: testManagement.class.TypeTestCasePriority, label: testManagement.string.TestCasePriority }
}

@Type(testManagement.class.TypeTestCasePriority, core.class.Type, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestCasePriority)
export abstract class TTypeTestCasePriority {}

/** @public */
export function TypeTestCaseStatus (): PropertyType<TestCaseStatus> {
  return { _class: testManagement.class.TypeTestCaseStatus, label: testManagement.string.TestCaseStatus }
}

@Type(testManagement.class.TypeTestCaseStatus, core.class.Type, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestCaseStatus)
export abstract class TTypeTestCaseStatus {}

@Type(testManagement.class.TestProject, core.class.TypedSpace)
@UX(testManagement.string.TestProject)
export abstract class TestProject {
  @Prop(TypeMarkup(), testManagement.string.FullDescription)
  @Index(IndexKind.FullText)
  declare fullDescription?: Markup
}

@Mixin(testManagement.mixin.DefaultProjectTypeData, testManagement.class.TestProject)
@UX(getEmbeddedLabel('Default project'), testManagement.icon.TestProject)
export abstract class TDefaultProjectTypeData extends TestProject implements RolesAssignment {
  [key: Ref<Role>]: AccountUuid[]
}

/**
 * @public
 */
@Type(testManagement.class.TestSuite, core.class.Doc, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestSuite, testManagement.icon.TestSuite, testManagement.string.TestSuite)
export abstract class TestSuite {
  @Prop(TypeString(), testManagement.string.SuiteName)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeMarkup(), testManagement.string.SuiteDescription)
  @Index(IndexKind.FullText)
  declare description?: string

  @Prop(TypeRef(testManagement.class.TestSuite), testManagement.string.TestSuite)
  declare parent: Ref<TestSuite>

  @Prop(Collection(testManagement.class.TestCase), testManagement.string.TestCases, {
    shortLabel: testManagement.string.TestCase
  })
  declare testCases?: CollectionSize<TestCase>

  declare space: Ref<TestProject>
}

/**
 * @public
 */
@Type(testManagement.class.TestCase, core.class.AttachedDoc, DOMAIN_TEST_MANAGEMENT)
@UX(
  testManagement.string.TestCase,
  testManagement.icon.TestCase,
  testManagement.string.TestCase,
  undefined,
  undefined,
  testManagement.string.TestCases,
  'name'
)
export abstract class TestCase {
  @Prop(TypeRef(testManagement.class.TestProject), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TestProject>

  @Prop(TypeRef(testManagement.class.TestSuite), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<TestSuite>

  @Prop(TypeRef(testManagement.class.TestSuite), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedToClass: Ref<Class<TestSuite>>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'testCases'

  @Prop(TypeString(), testManagement.string.TestName)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeCollaborativeDoc(), testManagement.string.FullDescription)
  @Index(IndexKind.FullText)
  declare description: MarkupBlobRef | null

  @Prop(TypeTestCaseType(), testManagement.string.TestType)
  @ReadOnly()
  declare type: TestCaseType

  @Prop(TypeTestCasePriority(), testManagement.string.TestPriority)
  @ReadOnly()
  declare priority: TestCasePriority

  @Prop(TypeTestCaseStatus(), testManagement.string.TestStatus)
  @ReadOnly()
  declare status: TestCaseStatus

  @Prop(TypeRef(contact.mixin.Employee), testManagement.string.TestAssignee)
  declare assignee: Ref<Employee>

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: CollectionSize<Attachment>

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number
}

@Type(testManagement.class.TestRun, core.class.Doc, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestRun)
export abstract class TestRun {
  @Prop(TypeString(), testManagement.string.TestRunName)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeCollaborativeDoc(), testManagement.string.FullDescription)
  @Index(IndexKind.FullText)
  declare description: MarkupBlobRef | null

  @Prop(TypeDate(DateRangeMode.DATETIME), testManagement.string.DueDate)
  declare dueDate?: Timestamp

  @Prop(Collection(testManagement.class.TestResult), testManagement.string.TestResult, {
    shortLabel: testManagement.string.TestResult
  })
  declare results?: CollectionSize<TestResult>
}

/** @public */
export function TypeTestRunStatus (): PropertyType<TestRunStatus> {
  return { _class: testManagement.class.TypeTestRunStatus, label: testManagement.string.TestRunStatus }
}

@Type(testManagement.class.TypeTestRunStatus, core.class.Type, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestRunStatus)
export abstract class TTypeTestRunStatus {}

// TODO: Refactor to associations
@Type(testManagement.class.TestResult, core.class.AttachedDoc, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestResult)
export abstract class TestResult {
  @Prop(TypeRef(testManagement.class.TestRun), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<TestRun>

  @Prop(TypeRef(testManagement.class.TestRun), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedToClass: Ref<Class<TestRun>>

  @Prop(TypeRef(testManagement.class.TestProject), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TestProject>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'results'

  @Prop(TypeString(), testManagement.string.TestRunName)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeCollaborativeDoc(), testManagement.string.FullDescription)
  @Index(IndexKind.FullText)
  declare description: MarkupBlobRef | null

  @Prop(TypeRef(testManagement.class.TestCase), testManagement.string.TestCase)
  declare testCase: Ref<TestCase>

  @Prop(TypeRef(testManagement.class.TestSuite), testManagement.string.TestSuite)
  @Index(IndexKind.Indexed)
  declare testSuite?: Ref<TestSuite>

  @Prop(TypeTestRunStatus(), testManagement.string.TestRunStatus)
  @Index(IndexKind.Indexed)
  declare status?: TestRunStatus

  @Prop(TypeRef(contact.mixin.Employee), testManagement.string.TestAssignee)
  @Index(IndexKind.Indexed)
  declare assignee?: Ref<Employee>

  @Prop(Collection(attachment.class.Attachment), attachment.string.Attachments, { shortLabel: attachment.string.Files })
  declare attachments?: CollectionSize<Attachment>

  @Prop(Collection(chunter.class.ChatMessage, chunter.string.Comment), chunter.string.Comments)
  declare comments?: number
}

@Type(testManagement.class.TestPlan, core.class.Doc, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestPlan)
export abstract class TestPlanModel {
  @Prop(TypeString(), testManagement.string.Name)
  @Index(IndexKind.FullText)
  declare name: string

  @Prop(TypeCollaborativeDoc(), testManagement.string.FullDescription)
  @Index(IndexKind.FullText)
  declare description: MarkupBlobRef | null

  @Prop(Collection(testManagement.class.TestPlanItem), testManagement.string.TestCase, {
    shortLabel: testManagement.string.TestCase
  })
  declare results?: CollectionSize<TestPlanItem>

  declare items?: CollectionSize<TestPlanItem>
}

@Type(testManagement.class.TestPlanItem, core.class.AttachedDoc, DOMAIN_TEST_MANAGEMENT)
@UX(testManagement.string.TestCase)
export abstract class TestPlanItem {
  @Prop(TypeRef(testManagement.class.TestPlan), core.string.AttachedTo)
  @Index(IndexKind.Indexed)
  declare attachedTo: Ref<TestPlan>

  @Prop(TypeRef(testManagement.class.TestPlan), core.string.AttachedToClass)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare attachedToClass: Ref<Class<TestPlan>>

  @Prop(TypeRef(testManagement.class.TestProject), core.string.Space)
  @Index(IndexKind.Indexed)
  @Hidden()
  declare space: Ref<TestProject>

  @Prop(TypeString(), core.string.Collection)
  @Hidden()
  declare collection: 'items'

  @Prop(TypeRef(testManagement.class.TestCase), testManagement.string.TestCase)
  declare testCase: Ref<TestCase>

  @Prop(TypeRef(testManagement.class.TestSuite), testManagement.string.TestSuite)
  @Index(IndexKind.Indexed)
  declare testSuite?: Ref<TestSuite>

  @Prop(TypeRef(contact.mixin.Employee), testManagement.string.TestAssignee)
  @Index(IndexKind.Indexed)
  declare assignee?: Ref<Employee>
}

function defineApplication (builder: Builder): void {
  builder.createDoc(
    workbench.class.Application,
    core.space.Model,
    {
      label: testManagement.string.TestManagementApplication,
      icon: testManagement.icon.TestManagementApplication,
      alias: testManagementId,
      hidden: false,
      navigatorModel: {
        spaces: [
          {
            id: 'projects',
            label: testManagement.string.Projects,
            spaceClass: testManagement.class.TestProject,
            addSpaceLabel: testManagement.string.CreateProject,
            createComponent: testManagement.component.CreateProject,
            icon: testManagement.icon.Home,
            specials: [
              {
                id: 'library',
                label: testManagement.string.TestLibrary,
                icon: testManagement.icon.TestLibrary,
                component: workbench.component.SpecialView,
                componentProps: {
                  _class: testManagement.class.TestCase,
                  icon: testManagement.icon.TestLibrary,
                  label: testManagement.string.TestLibrary
                },
                navigationModel: {
                  navigationComponent: view.component.FoldersBrowser,
                  navigationComponentLabel: testManagement.string.TestSuites,
                  navigationComponentIcon: testManagement.icon.TestSuites,
                  mainComponentLabel: testManagement.string.TestCases,
                  mainComponentIcon: testManagement.icon.TestCases,
                  createComponent: testManagement.component.CreateTestSuite,
                  mainHeaderComponent: testManagement.component.RunButton,
                  navigationComponentProps: {
                    _class: testManagement.class.TestSuite,
                    icon: testManagement.icon.TestSuites,
                    title: testManagement.string.TestSuites,
                    createLabel: testManagement.string.CreateTestSuite,
                    createComponent: testManagement.component.CreateTestSuite,
                    titleKey: 'name',
                    parentKey: 'parent',
                    noParentId: testManagement.ids.NoParent,
                    getFolderLink: testManagement.function.GetTestSuiteLink,
                    allObjectsLabel: testManagement.string.AllTestSuites,
                    allObjectsIcon: testManagement.icon.TestSuites
                  },
                  syncWithLocationQuery: true
                }
              },
              {
                id: 'testPlans',
                label: testManagement.string.TestPlans,
                icon: testManagement.icon.TestPlans,
                component: workbench.component.SpecialView,
                componentProps: {
                  _class: testManagement.class.TestPlanItem,
                  icon: testManagement.icon.TestPlans,
                  label: testManagement.string.TestPlans,
                  createButton: testManagement.component.CreateTestPlanButton
                },
                navigationModel: {
                  navigationComponent: view.component.FoldersBrowser,
                  navigationComponentLabel: testManagement.string.TestPlan,
                  navigationComponentIcon: testManagement.icon.TestPlans,
                  mainComponentLabel: testManagement.string.TestCase,
                  mainComponentIcon: testManagement.icon.TestCase,
                  mainHeaderComponent: testManagement.component.RunTestPlanButton,
                  navigationComponentProps: {
                    _class: testManagement.class.TestPlan,
                    icon: testManagement.icon.TestPlans,
                    title: testManagement.string.TestPlans,
                    titleKey: 'name',
                    getFolderLink: testManagement.function.GetTestPlanLink,
                    plainList: true
                  },
                  syncWithLocationQuery: true
                }
              },
              {
                id: 'testRuns',
                label: testManagement.string.TestRuns,
                icon: testManagement.icon.TestRuns,
                component: workbench.component.SpecialView,
                componentProps: {
                  _class: testManagement.class.TestResult,
                  icon: testManagement.icon.TestRuns,
                  label: testManagement.string.TestRuns,
                  createButton: testManagement.component.CreateTestRunButton
                },
                navigationModel: {
                  navigationComponent: view.component.FoldersBrowser,
                  navigationComponentLabel: testManagement.string.TestRun,
                  navigationComponentIcon: testManagement.icon.TestRuns,
                  mainComponentLabel: testManagement.string.TestResults,
                  mainComponentIcon: testManagement.icon.TestResult,
                  mainHeaderComponent: testManagement.component.TestRunHeader,
                  navigationComponentProps: {
                    _class: testManagement.class.TestRun,
                    icon: testManagement.icon.TestRuns,
                    title: testManagement.string.TestSuites,
                    titleKey: 'name',
                    getFolderLink: testManagement.function.GetTestRunLink,
                    plainList: true
                  },
                  syncWithLocationQuery: true
                }
              }
            ]
          }
        ]
      },
      navHeaderComponent: testManagement.component.TestManagementSpaceHeader
    },
    testManagement.app.TestManagement
  )
}

export function createModel (
  builder: Builder,
  newRelatedIssue: Ref<Action<Doc, any>>,
  editRelatedTargets: Ref<Action<Doc, any>>
): void {
  builder.createModel(
    TTypeTestCaseType,
    TTypeTestCasePriority,
    TTypeTestCaseStatus,
    TestProject,
    TestSuite,
    TestCase,
    TDefaultProjectTypeData,
    TestRun,
    TTypeTestRunStatus,
    TestResult,
    TestPlanModel,
    TestPlanItem
  )

  builder.mixin(testManagement.class.TestProject, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: testManagement.class.TestProject,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  defineTestSuite(builder, newRelatedIssue, editRelatedTargets)
  defineTestCase(builder)
  defineTestRun(builder, newRelatedIssue, editRelatedTargets)
  defineTestResult(builder)
  defineTestPlan(builder, newRelatedIssue, editRelatedTargets)

  definePresenters(builder)

  defineApplication(builder)

  builder.mixin(testManagement.class.TestCase, core.class.Class, view.mixin.ObjectIcon, {
    component: testManagement.component.TestCaseStatusPresenter
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_TEST_MANAGEMENT,
    disabled: [
      { space: 1 },
      { attachedToClass: 1 },
      { status: 1 },
      { project: 1 },
      { priority: 1 },
      { assignee: 1 },
      { sprint: 1 },
      { component: 1 },
      { category: 1 },
      { modifiedOn: 1 },
      { modifiedBy: 1 },
      { createdBy: 1 },
      { relations: 1 },
      { milestone: 1 },
      { createdOn: -1 }
    ]
  })

  defineSpaceType(builder)
}

function defineSpaceType (builder: Builder): void {
  builder.createDoc(
    core.class.SpaceTypeDescriptor,
    core.space.Model,
    {
      name: testManagement.string.TestProject,
      description: testManagement.string.FullDescription,
      icon: testManagement.icon.TestProject,
      baseClass: testManagement.class.TestProject,
      availablePermissions: [
        core.permission.UpdateSpace,
        core.permission.ArchiveSpace,
        core.permission.ForbidDeleteObject
      ]
    },
    testManagement.descriptors.ProjectType
  )

  builder.createDoc(
    core.class.SpaceType,
    core.space.Model,
    {
      name: 'Default Test Management',
      descriptor: testManagement.descriptors.ProjectType,
      roles: 0,
      targetClass: testManagement.mixin.DefaultProjectTypeData
    },
    testManagement.spaceType.DefaultProject
  )
}

function defineTestSuite (
  builder: Builder,
  newRelatedIssue: Ref<Action<Doc, any>>,
  editRelatedTargets: Ref<Action<Doc, any>>
): void {
  builder.mixin(testManagement.class.TestSuite, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: testManagement.class.TestSuite,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.mixin(testManagement.class.TestSuite, core.class.Class, view.mixin.ObjectEditor, {
    editor: testManagement.component.EditTestSuite
  })

  builder.mixin(testManagement.class.TestSuite, core.class.Class, view.mixin.ObjectPanel, {
    component: testManagement.component.EditTestSuite
  })

  builder.mixin(testManagement.class.TestSuite, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestSuitePresenter
  })

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestSuite,
      descriptor: view.viewlet.Table,
      config: ['', 'description'],
      configOptions: {
        strict: true
      }
    },
    testManagement.viewlet.TableTestSuites
  )

  // Actions

  builder.mixin(testManagement.class.TestSuite, core.class.Class, view.mixin.IgnoreActions, {
    actions: [print.action.Print, editRelatedTargets, newRelatedIssue]
  })

  builder.createDoc<Action>(
    view.class.Action,
    core.space.Model,
    {
      label: testManagement.string.CreateTestSuite,
      action: testManagement.actionImpl.CreateChildTestSuite,
      icon: testManagement.icon.TestSuite,
      category: testManagement.category.TestSuite,
      input: 'none',
      target: testManagement.class.TestSuite,
      context: {
        mode: ['context', 'browser'],
        application: testManagement.app.TestManagement,
        group: 'create'
      }
    },
    testManagement.action.CreateChildTestSuite
  )

  builder.createDoc<Action>(
    view.class.Action,
    core.space.Model,
    {
      label: testManagement.string.RunTestCases,
      action: testManagement.actionImpl.RunSelectedTests,
      icon: testManagement.icon.Run,
      category: testManagement.category.TestCase,
      input: 'selection',
      target: testManagement.class.TestCase,
      context: {
        mode: ['context'],
        application: testManagement.app.TestManagement,
        group: 'create'
      }
    },
    testManagement.action.RunSelectedTests
  )

  builder.createDoc<Action>(
    view.class.Action,
    core.space.Model,
    {
      label: testManagement.string.EditProject,
      action: testManagement.actionImpl.EditProject,
      icon: contact.icon.Edit,
      input: 'focus',
      category: testManagement.category.TestProject,
      target: testManagement.class.TestProject,
      visibilityTester: view.function.CanEditSpace,
      query: {},
      context: {
        mode: ['context', 'browser'],
        group: 'edit'
      }
    },
    testManagement.action.EditProject
  )
}

function defineTestCase (builder: Builder): void {
  builder.mixin(testManagement.class.TestCase, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: testManagement.class.TestCase,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.mixin(testManagement.class.TestCase, core.class.Class, view.mixin.ObjectEditor, {
    editor: testManagement.component.EditTestCase
  })

  builder.mixin(testManagement.class.TestCase, core.class.Class, view.mixin.ObjectPanel, {
    component: testManagement.component.EditTestCase
  })

  builder.mixin(testManagement.class.TestCase, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestCasePresenter
  })

  builder.mixin(testManagement.class.TypeTestCaseStatus, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ValueFilter
  })

  builder.mixin(testManagement.class.TestSuite, core.class.Class, view.mixin.AttributePresenter, {
    presenter: testManagement.component.TestSuiteRefPresenter
  })

  builder.mixin(testManagement.class.TestCase, core.class.Class, view.mixin.ClassFilters, {
    filters: ['priority', 'status'],
    ignoreKeys: ['createdBy', 'modifiedBy', 'createdOn', 'modifiedOn', 'name']
  })

  const viewOptions: ViewOptionsModel = {
    groupBy: ['attachedTo'],
    orderBy: [
      ['status', SortingOrder.Ascending],
      ['modifiedOn', SortingOrder.Descending],
      ['createdOn', SortingOrder.Descending]
    ],
    other: [
      {
        key: 'shouldShowAll',
        type: 'toggle',
        defaultValue: false,
        actionTarget: 'category',
        action: view.function.ShowEmptyGroups,
        label: view.string.ShowEmptyGroups
      }
    ]
  }

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestCase,
      descriptor: view.viewlet.List,
      configOptions: {
        strict: true,
        hiddenKeys: ['title']
      },
      config: [
        { key: '', displayProps: { fixed: 'left' } },
        {
          key: 'status',
          props: { kind: 'list', size: 'small', shouldShowName: false },
          displayProps: { key: 'status', fixed: 'left' }
        },
        { key: '', displayProps: { grow: true } },
        { key: 'modifiedOn', displayProps: { key: 'modified', fixed: 'right', dividerBefore: true } },
        {
          key: 'assignee',
          props: { kind: 'list', shouldShowName: false, avatarSize: 'x-small' },
          displayProps: { key: 'assignee', fixed: 'right' }
        }
      ],
      viewOptions
    },
    testManagement.viewlet.ListTestCase
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestCase,
      descriptor: view.viewlet.Table,
      config: ['', { key: 'attachedTo', label: testManagement.string.TestSuite }, 'status', 'assignee'],
      configOptions: {
        strict: true
      }
    },
    testManagement.viewlet.TableTestCase
  )
}

function defineTestRun (
  builder: Builder,
  newRelatedIssue: Ref<Action<Doc, any>>,
  editRelatedTargets: Ref<Action<Doc, any>>
): void {
  builder.mixin(testManagement.class.TestRun, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: testManagement.class.TestRun,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.mixin(testManagement.class.TestRun, core.class.Class, view.mixin.ObjectPanel, {
    component: testManagement.component.EditTestRun
  })

  builder.mixin(testManagement.class.TestRun, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestRunPresenter
  })

  builder.mixin(testManagement.class.TestRun, core.class.Class, view.mixin.ObjectIcon, {
    component: testManagement.component.TestResultStatusPresenter
  })

  builder.mixin(testManagement.class.TestRun, core.class.Class, view.mixin.IgnoreActions, {
    actions: [print.action.Print, editRelatedTargets, newRelatedIssue]
  })
}

function defineTestResult (builder: Builder): void {
  builder.mixin(testManagement.class.TestResult, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestResultPresenter
  })

  builder.mixin(testManagement.class.TestResult, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: testManagement.class.TestResult,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.mixin(testManagement.class.TestResult, core.class.Class, view.mixin.ObjectEditor, {
    editor: testManagement.component.EditTestResult
  })

  builder.mixin(testManagement.class.TestResult, core.class.Class, view.mixin.ObjectEditorHeader, {
    editor: testManagement.component.TestResultHeader
  })

  builder.mixin(testManagement.class.TestResult, core.class.Class, view.mixin.ObjectPanel, {
    component: testManagement.component.EditTestResult
  })

  builder.mixin(testManagement.class.TestResult, core.class.Class, view.mixin.ObjectPanelFooter, {
    editor: testManagement.component.TestResultFooter
  })

  builder.mixin(testManagement.class.TestResult, core.class.Class, view.mixin.ClassFilters, {
    filters: ['assignee', 'status', 'testSuite'],
    ignoreKeys: ['createdBy', 'modifiedBy', 'createdOn', 'modifiedOn', 'name', 'attachedTo']
  })

  const viewOptions: ViewOptionsModel = {
    groupBy: ['testSuite'],
    orderBy: [
      ['status', SortingOrder.Ascending],
      ['modifiedOn', SortingOrder.Descending],
      ['createdOn', SortingOrder.Descending]
    ],
    other: [
      {
        key: 'shouldShowAll',
        type: 'toggle',
        defaultValue: false,
        actionTarget: 'category',
        action: view.function.ShowEmptyGroups,
        label: view.string.ShowEmptyGroups
      }
    ]
  }

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestResult,
      descriptor: view.viewlet.List,
      configOptions: {
        strict: true,
        hiddenKeys: ['title', 'status', 'modifiedOn']
      },
      config: [
        { key: '', displayProps: { fixed: 'left' } },
        {
          key: 'status',
          props: { kind: 'list', size: 'small', shouldShowName: false }
        },
        { key: '', displayProps: { grow: true } },
        { key: 'modifiedOn', displayProps: { key: 'modified', fixed: 'right', dividerBefore: true } },
        {
          key: 'assignee',
          props: { kind: 'list', shouldShowName: false, avatarSize: 'x-small' },
          displayProps: { key: 'assignee', fixed: 'right' }
        }
      ],
      viewOptions,
      /* eslint-disable @typescript-eslint/consistent-type-assertions */
      options: {
        lookup: {
          testCase: testManagement.class.TestCase
        }
      } as FindOptions<TestResult>
    },
    testManagement.viewlet.TestResultList
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestResult,
      descriptor: view.viewlet.Table,
      config: ['', 'testSuite', 'status', 'assignee'],
      configOptions: {
        strict: true
      },
      options: {
        lookup: {
          testCase: testManagement.class.TestCase
        }
      } as FindOptions<TestResult>
    },
    testManagement.viewlet.TableTestResult
  )

  const testPlanViewOptions: ViewOptionsModel = {
    groupBy: ['testSuite'],
    orderBy: [['assignee', SortingOrder.Ascending]],
    other: [
      {
        key: 'shouldShowAll',
        type: 'toggle',
        defaultValue: false,
        actionTarget: 'category',
        action: view.function.ShowEmptyGroups,
        label: view.string.ShowEmptyGroups
      }
    ]
  }

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestPlanItem,
      descriptor: view.viewlet.List,
      configOptions: {
        strict: true
      },
      config: [
        {
          key: '$lookup.testCase',
          displayProps: { fixed: 'left' },
          presenter: testManagement.component.TestCasePresenter
        },
        { key: '', displayProps: { grow: true } },
        {
          key: 'assignee',
          props: { kind: 'list', shouldShowName: true, avatarSize: 'x-small', label: testManagement.string.Unassigned },
          displayProps: { key: 'assignee', fixed: 'right' }
        }
      ],
      viewOptions: testPlanViewOptions,
      /* eslint-disable @typescript-eslint/consistent-type-assertions */
      options: {
        lookup: {
          testCase: testManagement.class.TestCase
        }
      } as FindOptions<TestPlanItem>
    },
    testManagement.viewlet.TestPlanItemsList
  )

  builder.createDoc(
    view.class.Viewlet,
    core.space.Model,
    {
      attachTo: testManagement.class.TestPlanItem,
      descriptor: view.viewlet.Table,
      config: ['$lookup.testCase', 'assignee'],
      configOptions: {
        strict: true
      },
      options: {
        lookup: {
          testCase: testManagement.class.TestCase
        }
      } as FindOptions<TestResult>
    },
    testManagement.viewlet.TableTestPlanItems
  )
}

function defineTestPlan (
  builder: Builder,
  newRelatedIssue: Ref<Action<Doc, any>>,
  editRelatedTargets: Ref<Action<Doc, any>>
): void {
  builder.mixin(testManagement.class.TestPlan, core.class.Class, activity.mixin.ActivityDoc, {})

  builder.createDoc(activity.class.ActivityExtension, core.space.Model, {
    ofClass: testManagement.class.TestPlan,
    components: { input: { component: chunter.component.ChatMessageInput } }
  })

  builder.mixin(testManagement.class.TestPlan, core.class.Class, view.mixin.ObjectPanel, {
    component: view.component.EditDoc
  })

  builder.mixin(testManagement.class.TestPlan, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestPlanPresenter
  })

  builder.mixin(testManagement.class.TestPlan, core.class.Class, view.mixin.IgnoreActions, {
    actions: [print.action.Print, editRelatedTargets, newRelatedIssue]
  })

  builder.mixin(testManagement.class.TestPlanItem, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, view.action.OpenInNewTab, print.action.Print, editRelatedTargets, newRelatedIssue]
  })

  builder.mixin(testManagement.class.TestPlanItem, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestPlanItemPresenter
  })
}

/**
 * Define presenters
 */
export function definePresenters (builder: Builder): void {
  //
  // Project
  //
  builder.mixin(testManagement.class.TestProject, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.ProjectPresenter
  })

  builder.mixin(testManagement.class.TestProject, core.class.Class, view.mixin.SpacePresenter, {
    presenter: testManagement.component.ProjectSpacePresenter
  })

  //
  // Test Suite
  //
  builder.mixin(testManagement.class.TestSuite, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestSuitePresenter
  })

  //
  // Test Case
  //
  builder.mixin(testManagement.class.TestCase, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: testManagement.component.TestCasePresenter
  })

  //
  // Type Test Case Status
  //
  builder.mixin(testManagement.class.TypeTestCaseStatus, core.class.Class, view.mixin.AttributePresenter, {
    presenter: testManagement.component.TestCaseStatusPresenter
  })

  builder.mixin(testManagement.class.TypeTestRunStatus, core.class.Class, view.mixin.AttributePresenter, {
    presenter: testManagement.component.TestResultStatusPresenter
  })

  builder.mixin(testManagement.class.TypeTestRunStatus, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: testManagement.component.TestResultStatusEditor
  })
}

export default testManagement
