//
// Copyright © 2023 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//

import { type Asset, type IntlString, type Plugin, type Resource, plugin } from '@hcengineering/platform'
import {
  Doc,
  Mixin,
  type Class,
  type Permission,
  type Ref,
  type Role,
  type SpaceType,
  type SpaceTypeDescriptor,
  type Type,
  type TypedSpace
} from '@hcengineering/core'
import {
  type Training,
  type TrainingRequest,
  type TrainingAttempt,
  type TrainingAttemptState,
  TrainingState
} from './types'
import type { AnyComponent, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { MessageNotificationType } from '@hcengineering/notification'
import type { NotificationGroup } from '@hcengineering/view/presentation'
import type { Application } from '@hcengineering/workbench'
import type {
  Action,
  ActionCategory,
  GetAllValuesFunc,
  ObjectTitle,
  SortFunc,
  ViewActionAvailabilityFunction,
  ViewActionFunction,
  ViewletDescriptor
} from '@hcengineering/view'

/** @public */
export const trainingId = 'training' as Plugin

export * from './types'

/** @public */
export default plugin(trainingId, {
  resolver: {
    Location: '' as Resource<(location: Location) => Promise<ResolvedLocation | undefined>>
  },
  notification: {
    TrainingGroup: '' as Ref<NotificationGroup>,
    TrainingRequest: '' as Ref<MessageNotificationType>
  },
  actionCategory: {
    Training: '' as Ref<ActionCategory>
  },
  app: {
    Training: '' as Ref<Application>
  },
  viewlet: {
    IncomingRequests: '' as Ref<ViewletDescriptor>,
    SentRequests: '' as Ref<ViewletDescriptor>,
    TrainingAttempts: '' as Ref<ViewletDescriptor>,
    TrainingIncomingRequests: '' as Ref<ViewletDescriptor>,
    TrainingSentRequests: '' as Ref<ViewletDescriptor>,
    TrainingAttemptsNested: '' as Ref<ViewletDescriptor>
  },
  // TODO: Move function resources declarations to plugins/*-resources
  //  Currently, dependencies look like this:
  //    models/*/src/index.ts
  //      → models/*/src/plugin.ts
  //        → plugins/*-resources/src/plugin.ts
  //          → plugins/*/src/plugin.ts
  //  For unknown reasons in plugins/*-resources we can declare component resources that depend on Svelte,
  //  but not function (incl. location resolver) resources that depend on UI (particularly on Location and ResolvedLocation).
  //  The build fails saying:
  //    > The inferred type of 'default' cannot be named without a reference to '[..]/node_modules/@hcengineering/ui/src'.
  //    > This is likely not portable. A type annotation is necessary.
  function: {
    TrainingAttemptStateSort: '' as SortFunc,
    TrainingAttemptStateAllValues: '' as GetAllValuesFunc,
    TrainingRequestObjectTitleProvider: '' as ObjectTitle['titleProvider'],
    TrainingStateSort: '' as SortFunc,
    TrainingStateAllValues: '' as GetAllValuesFunc,
    TrainingAttemptLinkProviderEncode: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    TrainingLinkProviderEncode: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    TrainingRequestLinkProviderEncode: '' as Resource<(doc: Doc, props: Record<string, any>) => Promise<Location>>
  },
  action: {
    TrainingChangeOwner: '' as Ref<Action<Training>>,
    TrainingChangeOwnerAction: '' as Resource<ViewActionFunction<Training>>,
    TrainingChangeOwnerIsAvailable: '' as Resource<ViewActionAvailabilityFunction<Training>>,

    TrainingDelete: '' as Ref<Action<Training>>,
    TrainingDeleteAction: '' as Resource<ViewActionFunction<Training>>,
    TrainingDeleteIsAvailable: '' as Resource<ViewActionAvailabilityFunction<Training>>,

    TrainingDraft: '' as Ref<Action<Training>>,
    TrainingDraftAction: '' as Resource<ViewActionFunction<Training>>,
    TrainingDraftIsAvailable: '' as Resource<ViewActionAvailabilityFunction<Training>>,

    TrainingDuplicate: '' as Ref<Action<Training>>,
    TrainingDuplicateAction: '' as Resource<ViewActionFunction<Training>>,
    TrainingDuplicateIsAvailable: '' as Resource<ViewActionAvailabilityFunction<Training>>,

    TrainingRelease: '' as Ref<Action<Training>>,
    TrainingReleaseAction: '' as Resource<ViewActionFunction<Training>>,
    TrainingReleaseIsAvailable: '' as Resource<ViewActionAvailabilityFunction<Training>>,

    TrainingRequestCancel: '' as Ref<Action<TrainingRequest>>,
    TrainingRequestCancelAction: '' as Resource<ViewActionFunction<TrainingRequest>>,
    TrainingRequestCancelIsAvailable: '' as Resource<ViewActionAvailabilityFunction<TrainingRequest>>,

    TrainingRequestChangeOwner: '' as Ref<Action<TrainingRequest>>,
    TrainingRequestChangeOwnerAction: '' as Resource<ViewActionFunction<TrainingRequest>>,
    TrainingRequestChangeOwnerIsAvailable: '' as Resource<ViewActionAvailabilityFunction<TrainingRequest>>,

    TrainingRequestCreate: '' as Ref<Action<Training>>,
    TrainingRequestCreateAction: '' as Resource<ViewActionFunction<Training>>,
    TrainingRequestCreateIsAvailable: '' as Resource<ViewActionAvailabilityFunction<Training>>
  },
  string: {
    Active: '' as IntlString,
    All: '' as IntlString,
    Canceled: '' as IntlString,
    ChangeOwner: '' as IntlString,
    Completed: '' as IntlString,
    CreateNewVersion: '' as IntlString,
    Duplicate: '' as IntlString,
    IncomingRequestStateCanceled: '' as IntlString,
    IncomingRequestStateDraft: '' as IntlString,
    IncomingRequestStateFailed: '' as IntlString,
    IncomingRequestStatePassed: '' as IntlString,
    IncomingRequestStatePending: '' as IntlString,
    NotSelected: '' as IntlString,
    Owner: '' as IntlString,
    Permission_ChangeSomeoneElsesSentRequestOwner: '' as IntlString,
    Permission_ChangeSomeoneElsesSentRequestOwner_Description: '' as IntlString,
    Permission_ChangeSomeoneElsesTrainingOwner: '' as IntlString,
    Permission_ChangeSomeoneElsesTrainingOwner_Description: '' as IntlString,
    Permission_CreateRequestOnSomeoneElsesTraining: '' as IntlString,
    Permission_CreateRequestOnSomeoneElsesTraining_Description: '' as IntlString,
    Permission_CreateTraining: '' as IntlString,
    Permission_CreateTraining_Description: '' as IntlString,
    Permission_ViewSomeoneElsesSentRequest: '' as IntlString,
    Permission_ViewSomeoneElsesSentRequest_Description: '' as IntlString,
    Permission_ViewSomeoneElsesTraineesResults: '' as IntlString,
    Permission_ViewSomeoneElsesTraineesResults_Description: '' as IntlString,
    Permission_ViewSomeoneElsesTrainingOverview: '' as IntlString,
    Permission_ViewSomeoneElsesTrainingOverview_Description: '' as IntlString,
    Permission_ViewSomeoneElsesTrainingQuestions: '' as IntlString,
    Permission_ViewSomeoneElsesTrainingQuestions_Description: '' as IntlString,
    Revision: '' as IntlString,
    SentYouATrainingRequest: '' as IntlString,
    State: '' as IntlString,
    Training: '' as IntlString,
    TrainingApplication: '' as IntlString,
    TrainingAttempt: '' as IntlString,
    TrainingAttempts: '' as IntlString,
    TrainingAttemptAssessmentsPassed: '' as IntlString,
    TrainingAttemptAssessmentsTotal: '' as IntlString,
    TrainingAttemptMyCurrentDraft: '' as IntlString,
    TrainingAttemptMyLatestResult: '' as IntlString,
    TrainingAttemptStateDraft: '' as IntlString,
    TrainingAttemptStateFailed: '' as IntlString,
    TrainingAttemptStatePassed: '' as IntlString,
    TrainingAttemptSubmit: '' as IntlString,
    TrainingAttemptSubmittedBy: '' as IntlString,
    TrainingAttemptSubmittedDate: '' as IntlString,
    TrainingAuthor: '' as IntlString,
    TrainingCreate: '' as IntlString,
    TrainingCreated: '' as IntlString,
    TrainingDocuments: '' as IntlString,
    TrainingOverview: '' as IntlString,
    TrainingPassingScore: '' as IntlString,
    TrainingPrefix: '' as IntlString,
    TrainingQuestions: '' as IntlString,
    TrainingRelease: '' as IntlString,
    TrainingReleasedBy: '' as IntlString,
    TrainingReleasedOn: '' as IntlString,
    TrainingRequest: '' as IntlString,
    TrainingRequestAssign: '' as IntlString,
    TrainingRequestAttempt: '' as IntlString,
    TrainingRequestCancel: '' as IntlString,
    TrainingRequestCanceledBy: '' as IntlString,
    TrainingRequestCanceledDate: '' as IntlString,
    TrainingRequestCompletion: '' as IntlString,
    TrainingRequestDueDate: '' as IntlString,
    TrainingRequestMaxAttempts: '' as IntlString,
    TrainingRequestNoDueDate: '' as IntlString,
    TrainingRequestResults: '' as IntlString,
    TrainingRequestRoles: '' as IntlString,
    TrainingRequestRolesCount: '' as IntlString,
    TrainingRequests: '' as IntlString,
    TrainingRequestTrainee: '' as IntlString,
    TrainingRequestTrainees: '' as IntlString,
    TrainingRetake: '' as IntlString,
    TrainingSeqNumber: '' as IntlString,
    TrainingStart: '' as IntlString,
    TrainingStateArchived: '' as IntlString,
    TrainingStateDeleted: '' as IntlString,
    TrainingStateDraft: '' as IntlString,
    TrainingStateReleased: '' as IntlString,
    TrainingTake: '' as IntlString,
    TrainingTitle: '' as IntlString,
    Trainings: '' as IntlString,
    ViewAllTrainings: '' as IntlString,
    ViewAllTrainingsAll: '' as IntlString,
    ViewAllTrainingsArchived: '' as IntlString,
    ViewAllTrainingsDrafts: '' as IntlString,
    ViewAllTrainingsReleased: '' as IntlString,
    ViewIncomingRequests: '' as IntlString,
    ViewMyResults: '' as IntlString,
    ViewMyTrainings: '' as IntlString,
    ViewMyTrainingsAll: '' as IntlString,
    ViewMyTrainingsArchived: '' as IntlString,
    ViewMyTrainingsDrafts: '' as IntlString,
    ViewMyTrainingsReleased: '' as IntlString,
    ViewSentRequests: '' as IntlString,
    ViewSettings: '' as IntlString,
    ViewTraineesResults: '' as IntlString,
    ConfigLabel: '' as IntlString,
    ConfigDescription: '' as IntlString
  },
  emailTemplate: {
    TrainingRequestNotificationText: '' as IntlString,
    TrainingRequestNotificationHtml: '' as IntlString,
    TrainingRequestNotificationSubject: '' as IntlString
  },
  icon: {
    Cancel: '' as Asset,
    Duplicate: '' as Asset,
    Release: '' as Asset,
    Retry: '' as Asset,
    Training: '' as Asset,
    TrainingApplication: '' as Asset,
    TrainingRequest: '' as Asset,
    TrainingAttempt: '' as Asset,
    ViewAllTrainings: '' as Asset,
    ViewIncomingRequests: '' as Asset,
    ViewMyResults: '' as Asset,
    ViewMyTrainings: '' as Asset,
    ViewSentRequests: '' as Asset,
    ViewTraineesResults: '' as Asset
  },
  class: {
    Training: '' as Ref<Class<Training>>,
    TrainingRequest: '' as Ref<Class<TrainingRequest>>,
    TrainingAttempt: '' as Ref<Class<TrainingAttempt>>,
    TypeTrainingAttemptState: '' as Ref<Class<Type<TrainingAttemptState>>>,
    TypeTrainingState: '' as Ref<Class<Type<TrainingState>>>
  },
  permission: {
    ChangeSomeoneElsesSentRequestOwner: '' as Ref<Class<Permission>>,
    ChangeSomeoneElsesTrainingOwner: '' as Ref<Class<Permission>>,
    CreateRequestOnSomeoneElsesTraining: '' as Ref<Class<Permission>>,
    CreateTraining: '' as Ref<Class<Permission>>,
    ViewSomeoneElsesSentRequest: '' as Ref<Class<Permission>>,
    ViewSomeoneElsesTraineesResults: '' as Ref<Class<Permission>>,
    ViewSomeoneElsesTrainingOverview: '' as Ref<Class<Permission>>,
    ViewSomeoneElsesTrainingQuestions: '' as Ref<Class<Permission>>
  },
  mixin: {
    TrainingsTypeData: '' as Ref<Mixin<TypedSpace>>
  },
  space: {
    Trainings: '' as Ref<TypedSpace>
  },
  spaceType: {
    Trainings: '' as Ref<SpaceType>
  },
  spaceTypeDescriptor: {
    Trainings: '' as Ref<SpaceTypeDescriptor>
  },
  role: {
    QualifiedUser: '' as Ref<Role>,
    Manager: '' as Ref<Role>,
    QARA: '' as Ref<Role>
  },
  component: {
    Settings: '' as AnyComponent,
    EmployeeEditor: '' as AnyComponent,
    IncomingRequestAttemptsPresenter: '' as AnyComponent,
    IncomingRequestPresenter: '' as AnyComponent,
    IncomingRequestStatePresenter: '' as AnyComponent,
    SentRequestCompletionPresenter: '' as AnyComponent,
    SentRequestPresenter: '' as AnyComponent,
    SentRequestStatePresenter: '' as AnyComponent,
    TrainingPresenter: '' as AnyComponent,
    TrainingAttemptNumberPresenter: '' as AnyComponent,
    TrainingAttemptPanel: '' as AnyComponent,
    TrainingAttemptPresenter: '' as AnyComponent,
    TrainingAttemptScorePresenter: '' as AnyComponent,
    TrainingAttemptStateFilterPresenter: '' as AnyComponent,
    TrainingAttemptStatePresenter: '' as AnyComponent,
    TrainingCodePresenter: '' as AnyComponent,
    TrainingCreator: '' as AnyComponent,
    TrainingPanel: '' as AnyComponent,
    TrainingPassingScorePresenter: '' as AnyComponent,
    TrainingRequestDueDateEditor: '' as AnyComponent,
    TrainingRequestMaxAttemptsEditor: '' as AnyComponent,
    TrainingRequestMaxAttemptsPresenter: '' as AnyComponent,
    TrainingRequestNotificationPresenter: '' as AnyComponent,
    TrainingRequestPanel: '' as AnyComponent,
    TrainingRequestTraineesEditor: '' as AnyComponent,
    TrainingStateFilterPresenter: '' as AnyComponent,
    TrainingStatePresenter: '' as AnyComponent,
    TrainingTitlePresenter: '' as AnyComponent,
    ViewAllTrainings: '' as AnyComponent,
    ViewIncomingRequests: '' as AnyComponent,
    ViewMyTrainings: '' as AnyComponent,
    ViewMyResults: '' as AnyComponent,
    ViewSentRequests: '' as AnyComponent,
    ViewTraineesResults: '' as AnyComponent
  },
  setting: {
    Trainings: '' as Ref<Doc>
  }
})
