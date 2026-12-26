//
// Copyright © 2024-2025 Hardcore Engineering Inc.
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
  aiBotAccountEmail,
  buildSocialIdString,
  type Class,
  type Doc,
  type Ref,
  SocialIdType
} from '@hcengineering/core'
import type { IntlString, Metadata, Plugin } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { Action, ViewAction } from '@hcengineering/view'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type {
  AIPersonalData,
  AIRequest,
  AISpaceSettings,
  AIContextMessage,
  AIEditProposalMessage,
  AITaskProposalMessage,
  AudioTranscribe
} from './model'

export type {
  AIPersonalData,
  AIRequest,
  AISpaceSettings,
  AIContextMessage,
  AIEditProposalMessage,
  AITaskProposalMessage,
  AudioTranscribe
} from './model'

export type * from './rest'

export const aiBotId = 'ai-bot' as Plugin

export const aiBotEmailSocialKey = buildSocialIdString({
  type: SocialIdType.EMAIL,
  value: aiBotAccountEmail
})

/** Lifecycle of a queued AI request, surfaced to the user for status/ETA. */
export type AIRequestStatus = 'queued' | 'processing' | 'done' | 'failed' | 'cancelled'

/** One proposed sub-task inside an AITaskProposalMessage. Bodies stay markdown until created. */
export interface AITaskProposal {
  title: string
  description?: string
  // Issue created from this row. Set on success so a retry after a partial failure skips it.
  createdId?: Ref<Doc>
  // tracker IssuePriority (0 none, 1 urgent, 2 high, 3 medium, 4 low). Ref-free to keep ai-bot
  // independent of tracker; the card maps it onto the real enum.
  priority?: number
  // Estimate in hours, as the tracker estimation editor shows it.
  estimation?: number
}

/** Lifecycle of a voice-note transcription. */
export type AudioTranscribeState = 'pending' | 'done' | 'failed'

const aiBot = plugin(aiBotId, {
  action: {
    DiscussWithAI: '' as Ref<Action<Doc, any>>
  },
  actionImpl: {
    DiscussWithAI: '' as ViewAction
  },
  metadata: {
    EndpointURL: '' as Metadata<string>
  },
  class: {
    AIPersonalData: '' as Ref<Class<AIPersonalData>>,
    AIRequest: '' as Ref<Class<AIRequest>>,
    AISpaceSettings: '' as Ref<Class<AISpaceSettings>>,
    AIContextMessage: '' as Ref<Class<AIContextMessage>>,
    AIEditProposalMessage: '' as Ref<Class<AIEditProposalMessage>>,
    AITaskProposalMessage: '' as Ref<Class<AITaskProposalMessage>>,
    AudioTranscribe: '' as Ref<Class<AudioTranscribe>>
  },
  component: {
    AIPersonalDataSettings: '' as AnyComponent,
    AISpaceSettingsEditor: '' as AnyComponent,
    AISettings: '' as AnyComponent,
    DiscussWithAI: '' as AnyComponent,
    EditProposalPresenter: '' as AnyComponent,
    TaskProposalPresenter: '' as AnyComponent,
    ThreadContextActions: '' as AnyComponent,
    IssueAssistPanel: '' as AnyComponent,
    IssueAssistToggle: '' as AnyComponent
  },
  string: {
    AISettings: '' as IntlString,
    TokenLimitReachedMonth: '' as IntlString,
    AIServiceUnavailable: '' as IntlString,
    AIEmptyResponse: '' as IntlString,
    AILevel: '' as IntlString,
    AILevelHint: '' as IntlString,
    AILevelCapabilities: '' as IntlString,
    AILevelCapabilitiesHint: '' as IntlString,
    AILevelChat: '' as IntlString,
    AILevelTalk: '' as IntlString,
    AILevelSummary: '' as IntlString,
    AILevelTasks: '' as IntlString,
    AsrLevel: '' as IntlString,
    AsrLevelHint: '' as IntlString,
    Language: '' as IntlString,
    LanguageHint: '' as IntlString,
    LanguageAuto: '' as IntlString,
    BasicTab: '' as IntlString,
    PersonalTab: '' as IntlString,
    SharedPrompt: '' as IntlString,
    SharedPromptHint: '' as IntlString,
    MeetingSummary: '' as IntlString,
    MeetingSummaryHint: '' as IntlString,
    PersonalContext: '' as IntlString,
    PersonalContextHint: '' as IntlString,
    DiscussWithAI: '' as IntlString,
    AssistIssue: '' as IntlString,
    AssistIssueThreadStart: '' as IntlString,
    AssistIssueApply: '' as IntlString,
    AssistIssueApplyAgain: '' as IntlString,
    AssistIssueAppliedMark: '' as IntlString,
    AssistIssueNewContext: '' as IntlString,

    DiscussFirstMessage: '' as IntlString,
    ProposedEdit: '' as IntlString,
    ProposedTask: '' as IntlString,
    TaskTitle: '' as IntlString,
    CreateTask: '' as IntlString,
    TaskCreated: '' as IntlString,
    CreateTaskFailed: '' as IntlString,
    SelectProject: '' as IntlString,
    ProposedEstimation: '' as IntlString,
    ApplyEdit: '' as IntlString,
    EditApplied: '' as IntlString,
    OpenDocument: '' as IntlString,
    PreviewDiff: '' as IntlString,
    HideDiff: '' as IntlString,
    NewContext: '' as IntlString,
    NewContextHint: '' as IntlString,
    NewContextConfirm: '' as IntlString,
    ExportChat: '' as IntlString,
    ExportChatHint: '' as IntlString
  }
})

export default aiBot
