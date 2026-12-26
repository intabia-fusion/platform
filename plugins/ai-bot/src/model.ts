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

import core, {
  AccountRole,
  IndexKind,
  type AccountUuid,
  type Blob,
  type Class,
  type Doc,
  type Domain,
  type Markup,
  type Ref,
  type Space
} from '@hcengineering/core'
import {
  type Builder,
  Index,
  Prop,
  Type,
  TypeBoolean,
  TypeMarkup,
  TypeNumber,
  TypeRef,
  TypeAny,
  TypeString
} from '@hcengineering/model'
import attachment, { type Attachment } from '@hcengineering/attachment'
import chunter, { type ChatMessage, type ThreadMessage } from '@hcengineering/chunter'
import preference, { type Preference } from '@hcengineering/preference'
import presentation from '@hcengineering/view/presentation'
import setting from '@hcengineering/setting'
import type { ComponentExtensionId } from '@hcengineering/platform/ui'
import view from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import aiBot, {
  type AIConversationPurpose,
  type AILevel,
  type AsrLevel,
  type AITaskProposal,
  type AIRequestStatus,
  type AudioTranscribeState
} from './index'

/** Domain for AI request status documents. */
export const DOMAIN_AI = 'ai' as Domain

/**
 * Per-user AI assistant memory, stored as a Preference owned by the user.
 * The ai-bot writes it on the user's behalf; the user sees and edits it in settings.
 */
export interface AIPersonalData extends Preference {}
@Type(aiBot.class.AIPersonalData, preference.class.Preference)
export abstract class AIPersonalData {
  declare attachedTo: AccountUuid

  @Prop(TypeString(), core.string.String)
  declare personalContext: string

  // Preferred language for the bot's replies in the user's DIRECT chat. Overrides the
  // space/workspace language there only; group chats keep the space language.
  @Prop(TypeString(), core.string.String)
  declare language?: string
}

/** Status of one AI request, stored in the chat's space; the pod updates it as the request progresses. */
export interface AIRequest extends Doc {}
@Type(aiBot.class.AIRequest, core.class.Doc, DOMAIN_AI)
export abstract class AIRequest {
  @Prop(TypeString(), core.string.String)
  declare status: AIRequestStatus

  @Prop(TypeString(), core.string.String)
  declare level: AILevel

  @Prop(TypeString(), core.string.String)
  declare modelId: string

  @Prop(TypeString(), core.string.String)
  declare kind: string // 'chat' | 'text-op' | ... (request category)

  @Prop(TypeNumber(), core.string.Number)
  declare promptTokens: number

  @Prop(TypeNumber(), core.string.Number)
  declare completionTokens: number

  @Prop(TypeNumber(), core.string.Number)
  declare billedTokens: number // (prompt+completion) * model.tokenMultiplier

  @Prop(TypeString(), core.string.String)
  declare error?: string

  // Chat/thread the request answers: lets the UI show progress and a cancel button in that chat.
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  declare objectId?: Ref<Doc>

  // Model<->tool round trips done so far, surfaced as progress while the request runs.
  @Prop(TypeNumber(), core.string.Number)
  declare iteration?: number

  // How full the conversation context is, so the user can see compaction coming instead of being
  // surprised by it: tokens the assembled context took, and the level at which the older part gets
  // folded into a summary.
  @Prop(TypeNumber(), core.string.Number)
  declare contextTokens?: number

  @Prop(TypeNumber(), core.string.Number)
  declare contextCompactAt?: number

  // This request folded the older part of the conversation into a summary.
  @Prop(TypeBoolean(), core.string.Boolean)
  declare compacted?: boolean
}

/** Per-space (or workspace-wide when attachedTo is unset) AI settings: level ceiling and reply language. */
export interface AISpaceSettings extends Doc {}
@Type(aiBot.class.AISpaceSettings, core.class.Doc, DOMAIN_AI)
export abstract class AISpaceSettings {
  @Prop(TypeRef(core.class.Space), core.string.Space)
  declare attachedTo?: Ref<Space>

  @Prop(TypeString(), core.string.String)
  declare level: AILevel

  // Transcription (ASR) level for meetings in this space/workspace. Unset -> pod default.
  @Prop(TypeString(), core.string.String)
  declare asrLevel?: AsrLevel

  @Prop(TypeString(), core.string.String)
  declare language?: string

  @Prop(TypeString(), core.string.String)
  declare sharedPrompt?: string

  // Summarize a meeting when it ends. Unset counts as enabled.
  @Prop(TypeBoolean(), core.string.Boolean)
  declare meetingSummary?: boolean
}

/** Root message of an object-linked "discuss with the assistant" thread for `objectId`; reused when the button reopens it. */
export interface AIContextMessage extends ChatMessage {}
@Type(aiBot.class.AIContextMessage, chunter.class.ChatMessage)
export abstract class AIContextMessage {
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  declare objectId: Ref<Doc>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare objectClass: Ref<Class<Doc>>

  // Direct space holding this conversation (for reopening in the sidebar).
  @Prop(TypeRef(core.class.Space), core.string.Space)
  declare direct: Ref<Space>

  // Datalake blob with the frozen context snapshot, when compacted (T18). Absent until then.
  @Prop(TypeRef(core.class.Blob), core.string.Object)
  declare snapshotBlob?: Ref<Blob>

  // Set when the user starts a fresh context: the "discuss" button and the pod both skip archived
  // roots, so the current (non-archived) root marks where the live context begins.
  @Prop(TypeBoolean(), core.string.Boolean)
  declare archived?: boolean

  // Per-thread AI level chosen by the user in the thread header. The server trigger forwards it
  // on every reply in this thread (overrides the space/workspace level); unset -> space default.
  @Prop(TypeString(), core.string.String)
  declare level?: AILevel

  // What this conversation is for. Unset = a plain "discuss this object" thread; 'issue-draft'
  // marks a thread started by the create-issue dialog's assistant, so history views can tell
  // assistant sessions apart from ordinary discussions.
  @Prop(TypeString(), core.string.String)
  declare purpose?: AIConversationPurpose

  // The issue that was finally created from this conversation (set by the dialog on save).
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  declare resultId?: Ref<Doc>

  // Working state the conversation is about (the create-issue dialog keeps the draft here).
  // Never rendered in chat: it is context for the model, not a message for people to read.
  @Prop(TypeString(), core.string.String)
  declare workingContext?: string
}

/** Bot's proposed edit to a document/issue, posted as a chat message the user reviews and applies via a button. */
export interface AIEditProposalMessage extends ThreadMessage {}
@Type(aiBot.class.AIEditProposalMessage, chunter.class.ThreadMessage)
export abstract class AIEditProposalMessage {
  // Target object whose collaborative attribute the edit applies to. Named target* to avoid
  // colliding with ThreadMessage.objectId/objectClass (which point at the thread's parent).
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  declare targetId: Ref<Doc>

  @Prop(TypeRef(core.class.Class), core.string.Class)
  declare targetClass: Ref<Class<Doc>>

  // Collaborative attribute being rewritten (e.g. 'description' for an issue, 'content' for a doc).
  @Prop(TypeString(), core.string.String)
  declare targetAttr: string

  // Whole proposed new content as Markup (JSON string). Absent when only the title is proposed.
  @Prop(TypeMarkup(), core.string.String)
  declare proposedMarkup?: Markup

  // Proposed new title. Renaming is a proposal like any other: the bot never writes it itself.
  @Prop(TypeString(), core.string.String)
  declare proposedTitle?: string

  // Set once the user applied it, to disable the button and mark the message.
  @Prop(TypeBoolean(), core.string.Boolean)
  declare applied?: boolean
}

/** Bot's proposed task (with optional sub-tasks), posted as an editable card; nothing is created until confirmed. */
export interface AITaskProposalMessage extends ThreadMessage {}
@Type(aiBot.class.AITaskProposalMessage, chunter.class.ThreadMessage)
export abstract class AITaskProposalMessage {
  @Prop(TypeString(), core.string.String)
  declare title: string

  // Markdown, converted to collaborative markup when the issue is created.
  @Prop(TypeString(), core.string.String)
  declare description?: string

  // Plain array of {title, description} - not a collection: the card edits them inline and they
  // become real issues only on confirm.
  @Prop(TypeAny(view.component.ObjectPresenter, core.string.Object), core.string.Object)
  declare subtasks?: AITaskProposal[]

  // Project the issue goes to. Ref<Space> and not Ref<Project>: ai-bot must not depend on tracker.
  @Prop(TypeRef(core.class.Space), core.string.Space)
  declare project?: Ref<Space>

  // Parent issue when the proposal splits an existing task into sub-tasks.
  @Prop(TypeRef(core.class.Doc), core.string.Object)
  declare parent?: Ref<Doc>

  // Created issues, set once the user confirmed; presence disables the button.
  @Prop(TypeAny(view.component.ObjectPresenter, core.string.Object), core.string.Object)
  declare createdIds?: Ref<Doc>[]

  // The parent issue this proposal created (absent for a split, which reuses `parent`).
  declare createdRootId?: Ref<Doc>

  // tracker IssuePriority (0 none, 1 urgent, 2 high, 3 medium, 4 low), kept ref-free.
  declare priority?: number

  // Estimate in hours, as the tracker estimation editor shows it.
  declare estimation?: number

  // Due date, ISO-8601 (YYYY-MM-DD): the model has no notion of the workspace timezone.
  declare dueDate?: string

  // Label names. Only labels that already exist in the workspace are applied.
  declare labels?: string[]

  // Draft sessions: the user pushed this proposal into the create dialog. Nothing is created,
  // so this is the only way to tell an applied proposal from a pending one.
  declare applied?: boolean
}

/** A voice-note recorded in a chat: the audio blob plus its transcription, filled in by the stt-worker. */
export interface AudioTranscribe extends Attachment {}
@Type(aiBot.class.AudioTranscribe, attachment.class.Attachment)
export abstract class AudioTranscribe {
  @Prop(TypeString(), core.string.String)
  declare state: AudioTranscribeState

  // Corrected transcription text (markdown), set by the worker when state=done.
  @Prop(TypeString(), core.string.String)
  @Index(IndexKind.FullText)
  declare text?: string

  // Recording length in seconds, for billing and UI.
  @Prop(TypeNumber(), core.string.Number)
  declare durationSec?: number

  @Prop(TypeString(), core.string.String)
  declare lang?: string

  // True once the user edited the transcript inplace. The bot always reads `text`; the flag only
  // records that a human touched it.
  @Prop(TypeBoolean(), core.string.Boolean)
  declare edited?: boolean
}

export function createModel (
  builder: Builder,
  trackerExtensions: { CreateIssueHeaderActions: ComponentExtensionId, CreateIssueAssist: ComponentExtensionId }
): void {
  builder.createModel(
    AIPersonalData,
    AIRequest,
    AISpaceSettings,
    AIContextMessage,
    AIEditProposalMessage,
    AITaskProposalMessage,
    AudioTranscribe
  )

  // Render the proposal message with its own presenter (diff + apply button) instead of the
  // plain chat-message body. The activity feed resolves ObjectPresenter by _class.
  builder.mixin(aiBot.class.AIEditProposalMessage, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: aiBot.component.EditProposalPresenter
  })

  // The task proposal renders as an editable card with a "create" button.
  builder.mixin(aiBot.class.AITaskProposalMessage, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: aiBot.component.TaskProposalPresenter
  })

  // Voice-note attachment renders as a player + transcript (component lives in attachment-resources).
  builder.mixin(aiBot.class.AudioTranscribe, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: attachment.component.VoiceAttachmentPresenter
  })

  builder.mixin(aiBot.class.AISpaceSettings, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Owner,
    updateAccessLevel: AccountRole.Owner,
    removeAccessLevel: AccountRole.Owner
  })

  builder.createDoc(setting.class.SettingsCategory, core.space.Model, {
    name: 'ai-settings',
    label: aiBot.string.AISettings,
    icon: view.icon.AiStar,
    component: aiBot.component.AISettings,
    group: 'settings-account',
    role: AccountRole.Guest,
    order: 1700
  })

  // Assistant in the create-issue dialog: toggle in the header, panel beside the dialog.
  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: trackerExtensions.CreateIssueHeaderActions,
    component: aiBot.component.IssueAssistToggle
  })
  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: trackerExtensions.CreateIssueAssist,
    component: aiBot.component.IssueAssistPanel
  })

  // "Discuss with the assistant" button in the object header (issues, documents, etc.).
  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: view.extensions.EditDocTitleExtension,
    component: aiBot.component.DiscussWithAI
  })
  // The same, for the menu of a panel too narrow for the header button.
  createAction(
    builder,
    {
      action: aiBot.actionImpl.DiscussWithAI,
      label: aiBot.string.DiscussWithAI,
      icon: view.icon.AiStar,
      input: 'focus',
      category: view.category.General,
      target: core.class.Doc,
      context: { mode: ['header'], order: 1 }
    },
    aiBot.action.DiscussWithAI
  )

  // "New context" button in the thread header; renders only for AI context roots.
  builder.createDoc(presentation.class.ComponentPointExtension, core.space.Model, {
    extension: chunter.extensions.ThreadHeaderExtension,
    component: aiBot.component.ThreadContextActions
  })
}
