//
// Copyright © 2023 Hardcore Engineering Inc.
//

import training from '@hcengineering/training'
import type { Resource } from '@hcengineering/platform'
import type { ComponentType } from 'svelte'
import type EmployeeEditor from './components/EmployeeEditor.svelte'
import type IncomingRequestPresenter from './components/IncomingRequestPresenter.svelte'
import type IncomingRequestStatePresenter from './components/IncomingRequestStatePresenter.svelte'
import type SentRequestCompletionPresenter from './components/SentRequestCompletionPresenter.svelte'
import type SentRequestPresenter from './components/SentRequestPresenter.svelte'
import type SentRequestStatePresenter from './components/SentRequestStatePresenter.svelte'
import type TrainingPresenter from './components/TrainingPresenter.svelte'
import type TrainingAttemptNumberPresenter from './components/TrainingAttemptNumberPresenter.svelte'
import type TrainingAttemptPanel from './components/TrainingAttemptPanel.svelte'
import type TrainingAttemptPresenter from './components/TrainingAttemptPresenter.svelte'
import type TrainingAttemptScorePresenter from './components/TrainingAttemptScorePresenter.svelte'
import type TrainingAttemptStateFilterPresenter from './components/TrainingAttemptStateFilterPresenter.svelte'
import type TrainingAttemptStatePresenter from './components/TrainingAttemptStatePresenter.svelte'
import type TrainingCodePresenter from './components/TrainingCodePresenter.svelte'
import type TrainingCreator from './components/TrainingCreator.svelte'
import type TrainingPanel from './components/TrainingPanel.svelte'
import type TrainingPassingScorePresenter from './components/TrainingPassingScorePresenter.svelte'
import type TrainingRequestDueDateEditor from './components/TrainingRequestDueDateEditor.svelte'
import type TrainingRequestMaxAttemptsEditor from './components/TrainingRequestMaxAttemptsEditor.svelte'
import type TrainingRequestMaxAttemptsPresenter from './components/TrainingRequestMaxAttemptsPresenter.svelte'
import type IncomingRequestAttemptsPresenter from './components/IncomingRequestAttemptsPresenter.svelte'
import type TrainingRequestNotificationPresenter from './components/TrainingRequestNotificationPresenter.svelte'
import type TrainingRequestPanel from './components/TrainingRequestPanel.svelte'
import type TrainingRequestTraineesEditor from './components/TrainingRequestTraineesEditor.svelte'
import type TrainingStateFilterPresenter from './components/TrainingStateFilterPresenter.svelte'
import type TrainingStatePresenter from './components/TrainingStatePresenter.svelte'
import type TrainingTitlePresenter from './components/TrainingTitlePresenter.svelte'
import type ViewAllTrainings from './components/ViewAllTrainings.svelte'
import type ViewIncomingRequests from './components/ViewIncomingRequests.svelte'
import type ViewMyResults from './components/ViewMyResults.svelte'
import type ViewMyTrainings from './components/ViewMyTrainings.svelte'
import type ViewSentRequests from './components/ViewSentRequests.svelte'
import type ViewTraineesResults from './components/ViewTraineesResults.svelte'

interface Components {
  EmployeeEditor: Resource<ComponentType<EmployeeEditor>>
  IncomingRequestAttemptsPresenter: Resource<ComponentType<IncomingRequestAttemptsPresenter>>
  IncomingRequestPresenter: Resource<ComponentType<IncomingRequestPresenter>>
  IncomingRequestStatePresenter: Resource<ComponentType<IncomingRequestStatePresenter>>
  SentRequestCompletionPresenter: Resource<ComponentType<SentRequestCompletionPresenter>>
  SentRequestPresenter: Resource<ComponentType<SentRequestPresenter>>
  SentRequestStatePresenter: Resource<ComponentType<SentRequestStatePresenter>>
  TrainingPresenter: Resource<ComponentType<TrainingPresenter>>
  TrainingAttemptNumberPresenter: Resource<ComponentType<TrainingAttemptNumberPresenter>>
  TrainingAttemptPanel: Resource<ComponentType<TrainingAttemptPanel>>
  TrainingAttemptPresenter: Resource<ComponentType<TrainingAttemptPresenter>>
  TrainingAttemptScorePresenter: Resource<ComponentType<TrainingAttemptScorePresenter>>
  TrainingAttemptStateFilterPresenter: Resource<ComponentType<TrainingAttemptStateFilterPresenter>>
  TrainingAttemptStatePresenter: Resource<ComponentType<TrainingAttemptStatePresenter>>
  TrainingCodePresenter: Resource<ComponentType<TrainingCodePresenter>>
  TrainingCreator: Resource<ComponentType<TrainingCreator>>
  TrainingPanel: Resource<ComponentType<TrainingPanel>>
  TrainingPassingScorePresenter: Resource<ComponentType<TrainingPassingScorePresenter>>
  TrainingRequestDueDateEditor: Resource<ComponentType<TrainingRequestDueDateEditor>>
  TrainingRequestMaxAttemptsEditor: Resource<ComponentType<TrainingRequestMaxAttemptsEditor>>
  TrainingRequestMaxAttemptsPresenter: Resource<ComponentType<TrainingRequestMaxAttemptsPresenter>>
  TrainingRequestNotificationPresenter: Resource<ComponentType<TrainingRequestNotificationPresenter>>
  TrainingRequestPanel: Resource<ComponentType<TrainingRequestPanel>>
  TrainingRequestTraineesEditor: Resource<ComponentType<TrainingRequestTraineesEditor>>
  TrainingStateFilterPresenter: Resource<ComponentType<TrainingStateFilterPresenter>>
  TrainingStatePresenter: Resource<ComponentType<TrainingStatePresenter>>
  TrainingTitlePresenter: Resource<ComponentType<TrainingTitlePresenter>>
  ViewAllTrainings: Resource<ComponentType<ViewAllTrainings>>
  ViewIncomingRequests: Resource<ComponentType<ViewIncomingRequests>>
  ViewMyTrainings: Resource<ComponentType<ViewMyTrainings>>
  ViewMyResults: Resource<ComponentType<ViewMyResults>>
  ViewSentRequests: Resource<ComponentType<ViewSentRequests>>
  ViewTraineesResults: Resource<ComponentType<ViewTraineesResults>>
}

export default training as Omit<typeof training, 'component'> & {
  component: Omit<typeof training.component, keyof Components> & Components
}
