//
// Copyright © 2022 Hardcore Engineering Inc.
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

import core, { coreId, type Data, type PluginConfiguration, type Ref, type Tx, type Version } from '@hcengineering/core'

import { Builder } from '@hcengineering/model'
import activity, { activityId } from '@hcengineering/activity'
import { createModel as activityModel } from '@hcengineering/activity/model'
import { buildNotifications } from './activity-notifications'
import { aiBotId } from '@hcengineering/ai-bot'
import { createModel as aiBotModel } from '@hcengineering/ai-bot/model'
import { attachmentId } from '@hcengineering/attachment'
import { createModel as attachmentModel } from '@hcengineering/attachment/model'
import calendar, { calendarId } from '@hcengineering/calendar'
import { createModel as calendarModel } from '@hcengineering/calendar/model'
import card, { cardId } from '@hcengineering/card'
import { createModel as cardModel } from './card'
import chunter, { chunterId } from '@hcengineering/chunter'
import { createModel as chunterModel } from '@hcengineering/chunter/model'
import contact, { contactId } from '@hcengineering/contact'
import { createModel as contactModel } from './contact'
import { createModel as coreModel } from '@hcengineering/model/core'
import { desktopDownloadsId } from '@hcengineering/desktop-downloads'
import { createModel as desktopDownloadsModel } from '@hcengineering/desktop-downloads/model'
import { desktopPreferencesId } from '@hcengineering/desktop-preferences'
import { createModel as desktopPreferencesModel } from '@hcengineering/desktop-preferences/model'
import { driveId } from '@hcengineering/drive'
import { createModel as driveModel } from '@hcengineering/drive/model'
import gmail, { gmailId } from '@hcengineering/gmail'
import { createModel as gmailModel } from '@hcengineering/gmail/model'
import { guestId } from '@hcengineering/guest'
import { createModel as guestModel } from '@hcengineering/guest/model'
import hr, { hrId } from '@hcengineering/hr'
import { createModel as hrModel } from '@hcengineering/hr/model'
import inventory, { inventoryId } from '@hcengineering/inventory'
import { createModel as inventoryModel } from '@hcengineering/inventory/model'
import lead, { leadId } from '@hcengineering/lead'
import { createModel as leadModel } from '@hcengineering/lead/model'
import { mediaId } from '@hcengineering/media'
import { createModel as mediaModel } from '@hcengineering/media/model'
import notification, { notificationId } from '@hcengineering/notification'
import { createModel as notificationModel } from '@hcengineering/notification/model'
import { preferenceId } from '@hcengineering/preference'
import { createModel as preferenceModel } from '@hcengineering/preference/model'
import presentation, { presentationId } from '@hcengineering/view/presentation'
import { createModel as presentationModel } from '@hcengineering/view/presentation-model'
import rating, { ratingId } from '@hcengineering/rating'
import { createModel as ratingModel } from '@hcengineering/rating/model'
import { recorderId } from '@hcengineering/recorder'
import { createModel as recorderModel } from '@hcengineering/recorder/model'
import recruit, { recruitId } from '@hcengineering/recruit'
import { createModel as recruitModel } from '@hcengineering/recruit/model'
import { requestId } from '@hcengineering/request'
import { createModel as requestModel } from '@hcengineering/request/model'
import serverActivity, { serverActivityId } from '@hcengineering/activity/server'
import { createModel as serverActivityModel } from '@hcengineering/activity/server-model'
import { serverAiBotId } from '@hcengineering/ai-bot/server'
import { createModel as serverAiBotModel } from '@hcengineering/ai-bot/server-model'
import { serverAttachmentId } from '@hcengineering/attachment/server'
import { createModel as serverAttachmentModel } from '@hcengineering/attachment/server-model'
import { serverCalendarId } from '@hcengineering/calendar/server'
import { createModel as serverCalendarModel } from '@hcengineering/calendar/server-model'
import { serverCardId } from '@hcengineering/card/server'
import { createModel as serverCardModel } from '@hcengineering/card/server-model'
import { serverChunterId } from '@hcengineering/chunter/server'
import { createModel as serverChunterModel } from '@hcengineering/chunter/server-model'
import { serverCollaborationId } from '@hcengineering/core/collaboration-server'
import { serverContactId } from '@hcengineering/contact/server'
import { createModel as serverContactModel } from '@hcengineering/contact/server-model'
import {
  createCollaborationModel as serverCollaborationModel,
  createModel as serverCoreModel,
  serverCoreId
} from '@hcengineering/model/server-core'
import { serverDriveId } from '@hcengineering/drive/server'
import { createModel as serverDriveModel } from '@hcengineering/drive/server-model'
import { serverGmailId } from '@hcengineering/gmail/server'
import { createModel as serverGmailModel } from '@hcengineering/gmail/server-model'
import { serverGuestId } from '@hcengineering/guest/server'
import { createModel as serverGuestModel } from '@hcengineering/guest/server-model'
import { serverHrId } from '@hcengineering/hr/server'
import { createModel as serverHrModel } from '@hcengineering/hr/server-model'
import { serverInventoryId } from '@hcengineering/inventory/server'
import { createModel as serverInventoryModel } from '@hcengineering/inventory/server-model'
import { serverLeadId } from '@hcengineering/lead/server'
import { createModel as serverLeadModel } from '@hcengineering/lead/server-model'
import { serverNotificationId } from '@hcengineering/notification/server'
import { createModel as serverNotificationModel } from '@hcengineering/notification/server-model'
import { serverRecruitId } from '@hcengineering/recruit/server'
import { createModel as serverRecruitModel } from '@hcengineering/recruit/server-model'
import { serverRequestId } from '@hcengineering/request/server'
import { createModel as serverRequestModel } from '@hcengineering/request/server-model'
import { serverSettingId } from '@hcengineering/setting/server'
import { createModel as serveSettingModel } from '@hcengineering/setting/server-model'
import { serverTagsId } from '@hcengineering/tags/server'
import { createModel as serverTagsModel } from '@hcengineering/tags/server-model'
import { serverTaskId } from '@hcengineering/task/server'
import { createModel as serverTaskModel } from '@hcengineering/task/server-model'
import { serverWorkflowId } from '@hcengineering/workflow/server'
import { createModel as serverWorkflowModel } from '@hcengineering/workflow/server-model'
import { serverTelegramId } from '@hcengineering/telegram/server'
import { createModel as serverTelegramModel } from '@hcengineering/telegram/server-model'
import { serverTemplatesId } from '@hcengineering/templates/server'
import { createModel as serverTemplatesModel } from '@hcengineering/templates/server-model'
import { serverTrackerId } from '@hcengineering/tracker/server'
import { createModel as serverTrackerModel } from '@hcengineering/tracker/server-model'
import { serverViewId } from '@hcengineering/view/server'
import { createModel as serverViewModel } from '@hcengineering/view/server-model'
import setting, { settingId } from '@hcengineering/setting'
import { createModel as settingModel } from '@hcengineering/setting/model'
import { supportId } from '@hcengineering/support'
import { createModel as supportModel } from '@hcengineering/support/model'
import { tagsId } from '@hcengineering/tags'
import { createModel as tagsModel } from '@hcengineering/tags/model'
import { taskId } from '@hcengineering/task'
import { createModel as taskModel } from '@hcengineering/task/model'
import workflow, { workflowId } from '@hcengineering/workflow'
import { createModel as workflowModel } from '@hcengineering/workflow/model'
import telegram, { telegramId } from '@hcengineering/telegram'
import { createModel as telegramModel } from '@hcengineering/telegram/model'
import { templatesId } from '@hcengineering/templates'
import { createModel as templatesModel } from '@hcengineering/templates/model'
import { textEditorId } from '@hcengineering/text-editor'
import { createModel as textEditorModel } from '@hcengineering/text-editor/model'
import { timeId } from '@hcengineering/time'
import { createModel as timeModel } from '@hcengineering/time/model'
import tracker, { trackerId } from '@hcengineering/tracker'
import { createModel as trackerModel } from '@hcengineering/tracker/model'
import { uploaderId } from '@hcengineering/uploader'
import { createModel as uploaderModel } from '@hcengineering/uploader/model'
import view, { viewId } from '@hcengineering/view'
import { createModel as viewModel } from '@hcengineering/view/model'
import workbench, { workbenchId } from '@hcengineering/workbench'
import { createModel as workbenchModel } from '@hcengineering/workbench/model'
import { converterId } from '@hcengineering/converter'
import { createModel as converterModel } from '@hcengineering/converter/model'

import document, { documentId } from '@hcengineering/document'
import { createModel as documentModel } from '@hcengineering/document/model'
import { serverDocumentId } from '@hcengineering/document/server'
import { createModel as serverDocumentModel } from '@hcengineering/document/server-model'

import github, { githubId } from '@hcengineering/github'
import { createModel as githubModel } from '@hcengineering/github/model'
import { serverGithubId, createModel as serverGithubModel } from '@hcengineering/github/server-model'

import { exportId } from '@hcengineering/export'
import { createModel as exportModel } from '@hcengineering/export/model'
import love, { loveId } from '@hcengineering/love'
import { createModel as loveModel } from '@hcengineering/love/model'
import { printId } from '@hcengineering/print'
import { createModel as printModel } from '@hcengineering/print/model'
import { serverLoveId } from '@hcengineering/love/server'
import { createModel as serverLoveModel } from '@hcengineering/love/server-model'
import { serverProcessId } from '@hcengineering/process/server'
import { createModel as serverProcessModel } from '@hcengineering/process/server-model'
import { serverTimeId } from '@hcengineering/time/server'
import { createModel as serverTimeModel } from '@hcengineering/time/server-model'

import aiAssistant, { aiAssistantId } from '@hcengineering/ai-assistant'
import { createModel as aiAssistantModel } from '@hcengineering/ai-assistant/model'
import documents, { documentsId } from '@hcengineering/controlled-documents'
import { createModel as documentsModel } from '@hcengineering/controlled-documents/model'
import { hulyMailId } from '@hcengineering/huly-mail'
import { createModel as hulyMailModel } from '@hcengineering/huly-mail/model'
import { mailId } from '@hcengineering/mail'
import { createModel as mailModel } from '@hcengineering/mail/model'
import products, { productsId } from '@hcengineering/products'
import { createModel as productsModel } from '@hcengineering/products/model'
import { questionsId } from '@hcengineering/questions'
import { createModel as questionsModel } from '@hcengineering/questions/model'
import { serverProductsId } from '@hcengineering/products/server'
import { createModel as serverProductsModel } from '@hcengineering/products/server-model'
import { serverTrainingId } from '@hcengineering/training/server'
import { createModel as serverTrainingModel } from '@hcengineering/training/server-model'
import testManagement, { testManagementId } from '@hcengineering/test-management'
import { createModel as testManagementModel } from '@hcengineering/test-management/model'
import trainings, { trainingId } from '@hcengineering/training'
import { createModel as trainingModel } from '@hcengineering/training/model'

import { achievementId } from '@hcengineering/achievement'
import { createModel as achievementModel } from '@hcengineering/achievement/model'
import { billingId } from '@hcengineering/billing'
import { createModel as billingModel } from '@hcengineering/billing/model'
import { emojiId } from '@hcengineering/emoji'
import { createModel as emojiModel } from '@hcengineering/emoji/model'
import { presenceId } from '@hcengineering/presence'
import { createModel as presenceModel } from '@hcengineering/presence/model'
import { pulseId } from '@hcengineering/pulse'
import { createModel as pulseModel } from '@hcengineering/pulse/model'
import processes, { processId } from '@hcengineering/process'
import { createModel as processModel } from '@hcengineering/process/model'
import { serverDocumentsId } from '@hcengineering/controlled-documents/server'
import { createModel as serverDocumentsModel } from '@hcengineering/controlled-documents/server-model'
import survey, { surveyId } from '@hcengineering/survey'
import { createModel as surveyModel } from '@hcengineering/survey/model'
import { type Plugin } from '@hcengineering/platform'

type ConfigurablePlugin = Omit<Data<PluginConfiguration>, 'pluginId' | 'transactions'>

type BuilderConfig = [(b: Builder) => void, Plugin] | [(b: Builder) => void, Plugin, ConfigurablePlugin | undefined]

export function getModelVersion (): Data<Version> {
  const rawVersion = (process.env.MODEL_VERSION ?? '0.6.0').replace('"', '').trim().replace('v', '').split('.')
  if (rawVersion.length === 3) {
    return {
      major: parseInt(rawVersion[0]),
      minor: parseInt(rawVersion[1]),
      patch: parseInt(rawVersion[2])
    }
  }
  return { major: 0, minor: 6, patch: 0 }
}

export type { MigrateOperation } from '@hcengineering/model'

/**
 * @public
 * @param enabled - a set of enabled plugins
 * @param disabled  - a set of disabled plugins
 * @returns
 */
export default function buildModel (): Builder {
  const builder = new Builder()

  const defaultFilter = [
    workbench.class.Application,
    presentation.class.ComponentPointExtension,
    presentation.class.ObjectSearchCategory,
    notification.class.NotificationGroup,
    notification.class.NotificationType,
    notification.class.TxNotificationType,
    notification.class.MessageNotificationType,
    view.class.Action,
    contact.class.ChannelProvider,
    setting.class.IntegrationType,
    setting.class.WorkspaceSettingCategory,
    setting.class.SettingsCategory,
    workbench.class.Widget,
    core.class.SpaceTypeDescriptor
  ]

  const defaultMixinFilter = [activity.mixin.ActivityDoc]

  const builders: BuilderConfig[] = [
    [coreModel, coreId],
    [
      (builder) => {
        activityModel(builder, buildNotifications)
      },
      activityId
    ],
    [attachmentModel, attachmentId],
    [guestModel, guestId],
    [tagsModel, tagsId],
    [viewModel, viewId],
    [workbenchModel, workbenchId],
    [
      cardModel,
      cardId,
      {
        label: card.string.Cards,
        description: card.string.ConfigDescription,
        enabled: false,
        beta: false,
        icon: card.icon.Card,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      contactModel,
      contactId,
      {
        label: contact.string.ConfigLabel,
        description: contact.string.ConfigDescription,
        enabled: true,
        system: true,
        beta: false,
        icon: contact.icon.ContactApplication,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      chunterModel,
      chunterId,
      {
        label: chunter.string.ConfigLabel,
        description: chunter.string.ConfigDescription,
        enabled: true,
        beta: false,
        icon: chunter.icon.Chunter,
        classFilter: [workbench.class.Application],
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        taskModel(builder, workflow)
      },
      taskId
    ],
    [workflowModel, workflowId],
    [
      calendarModel,
      calendarId,
      {
        label: calendar.string.ConfigLabel,
        description: calendar.string.ConfigDescription,
        enabled: true,
        beta: true,
        icon: calendar.icon.Calendar,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      recruitModel,
      recruitId,
      {
        label: recruit.string.ConfigLabel,
        description: recruit.string.ConfigDescription,
        enabled: false,
        beta: false,
        icon: recruit.icon.RecruitApplication,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [settingModel, settingId],
    [
      telegramModel,
      telegramId,
      {
        label: telegram.string.ConfigLabel,
        description: telegram.string.ConfigDescription,
        enabled: true,
        beta: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      leadModel,
      leadId,
      {
        label: lead.string.ConfigLabel,
        description: lead.string.ConfigDescription,
        enabled: false,
        beta: true,
        icon: lead.icon.LeadApplication,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      gmailModel,
      gmailId,
      {
        label: gmail.string.ConfigLabel,
        description: gmail.string.ConfigDescription,
        enabled: false,
        beta: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      inventoryModel,
      inventoryId,
      {
        label: inventory.string.ConfigLabel,
        description: inventory.string.ConfigDescription,
        enabled: false,
        beta: true,
        icon: inventory.icon.InventoryApplication,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [presentationModel, presentationId],
    [
      (builder) => {
        templatesModel(builder, setting.class.WorkspaceSettingCategory, tracker.action.NewRelatedIssue)
      },
      templatesId
    ],
    [textEditorModel, textEditorId],
    [uploaderModel, uploaderId],
    [recorderModel, recorderId],
    [mediaModel, mediaId],
    [
      (builder) => {
        notificationModel(builder, setting.class.SettingsCategory)
      },
      notificationId
    ],
    [preferenceModel, preferenceId],
    [
      hrModel,
      hrId,
      {
        label: hr.string.ConfigLabel,
        description: hr.string.ConfigDescription,
        enabled: false,
        beta: true,
        icon: hr.icon.Structure,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      trackerModel,
      trackerId,
      {
        label: tracker.string.ConfigLabel,
        description: tracker.string.ConfigDescription,
        enabled: true,
        beta: false,
        icon: tracker.icon.TrackerApplication,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        documentModel(builder, tracker.action.NewRelatedIssue, tracker.action.EditRelatedTargets)
      },
      documentId,
      {
        label: document.string.ConfigLabel,
        description: document.string.ConfigDescription,
        enabled: true,
        beta: false,
        icon: document.icon.DocumentApplication,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      requestModel,
      requestId,
      {
        label: setting.string.Configure,
        // description: request.string.ConfigDescription,
        enabled: false,
        beta: false,
        hidden: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        timeModel(builder, {
          issue: tracker.class.Issue,
          document: document.class.Document,
          lead: lead.class.Lead,
          applicant: recruit.class.Applicant,
          newRelatedIssue: tracker.action.NewRelatedIssue
        })
      },
      timeId
    ],
    [supportModel, supportId],
    [desktopPreferencesModel, desktopPreferencesId],
    [desktopDownloadsModel, desktopDownloadsId],

    [
      githubModel,
      githubId,
      {
        label: github.string.ConfigLabel,
        description: github.string.ConfigDescription,
        enabled: false,
        beta: false,
        icon: github.icon.Github
      }
    ],
    [
      loveModel,
      loveId,
      {
        label: love.string.Office,
        description: love.string.LoveDescription,
        enabled: true,
        beta: false,
        icon: love.icon.Love,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [printModel, printId],
    [exportModel, exportId],
    [
      (builder) => {
        aiBotModel(builder, tracker.extensions)
      },
      aiBotId
    ],
    [
      processModel,
      processId,
      {
        label: processes.string.ConfigLabel,
        description: processes.string.ConfigDescription,
        enabled: false,
        beta: false,
        icon: processes.icon.Process,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        driveModel(builder, tracker.action.NewRelatedIssue, tracker.action.EditRelatedTargets)
      },
      driveId
    ],
    [
      (builder) => {
        documentsModel(builder, tracker.action.NewRelatedIssue, tracker.action.EditRelatedTargets)
      },
      documentsId,
      {
        label: documents.string.ConfigLabel,
        description: documents.string.ConfigDescription,
        enabled: false,
        beta: false,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        questionsModel(builder, tracker.action.NewRelatedIssue)
      },
      questionsId,
      {
        label: setting.string.Configure,
        enabled: false,
        beta: false,
        hidden: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        trainingModel(builder, tracker.action.NewRelatedIssue)
      },
      trainingId,
      {
        label: trainings.string.ConfigLabel,
        description: trainings.string.ConfigDescription,
        enabled: false,
        beta: false,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        productsModel(builder, tracker.action.NewRelatedIssue)
      },
      productsId,
      {
        label: products.string.ConfigLabel,
        description: products.string.ConfigDescription,
        enabled: false,
        beta: false,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      (builder) => {
        testManagementModel(builder, tracker.action.NewRelatedIssue, tracker.action.EditRelatedTargets)
      },
      testManagementId,
      {
        label: testManagement.string.ConfigLabel,
        description: testManagement.string.ConfigDescription,
        enabled: false,
        beta: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      surveyModel,
      surveyId,
      {
        label: survey.string.ConfigLabel,
        description: survey.string.ConfigDescription,
        enabled: false,
        beta: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [presenceModel, presenceId],
    [pulseModel, pulseId],
    [achievementModel, achievementId],
    [
      (builder) => {
        emojiModel(builder, tracker.action.NewRelatedIssue)
      },
      emojiId
    ],
    [mailModel, mailId],
    [
      billingModel,
      billingId,
      {
        label: setting.string.Configure,
        beta: false,
        system: true,
        enabled: true
      }
    ],
    [hulyMailModel, hulyMailId],
    [
      aiAssistantModel,
      aiAssistantId,
      {
        label: aiAssistant.string.ConfigLabel,
        description: aiAssistant.string.ConfigDescription,
        hidden: true,
        enabled: false,
        beta: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [
      ratingModel,
      ratingId,
      {
        label: rating.string.Rating,
        description: rating.string.Rating,
        icon: rating.icon.Rating,
        hidden: false,
        enabled: false,
        beta: true,
        classFilter: defaultFilter,
        mixinFilter: defaultMixinFilter
      }
    ],
    [converterModel, converterId],

    [serverCoreModel, serverCoreId],
    [serverAttachmentModel, serverAttachmentId],
    [serverCollaborationModel, serverCollaborationId],
    [
      (builder) => {
        serverContactModel(builder, serverActivity)
      },
      serverContactId
    ],
    [serveSettingModel, serverSettingId],
    [serverChunterModel, serverChunterId],
    [serverInventoryModel, serverInventoryId],
    [serverLeadModel, serverLeadId],
    [serverTagsModel, serverTagsId],
    [serverTaskModel, serverTaskId],
    [serverWorkflowModel, serverWorkflowId],
    [serverTrackerModel, serverTrackerId],
    [
      (builder) => {
        serverCardModel(builder, serverActivity)
      },
      serverCardId
    ],
    [serverCalendarModel, serverCalendarId],
    [serverRecruitModel, serverRecruitId],
    [serverGmailModel, serverGmailId],
    [serverTemplatesModel, serverTemplatesId],
    [serverTelegramModel, serverTelegramId],
    [serverHrModel, serverHrId],
    [serverNotificationModel, serverNotificationId],
    [serverRequestModel, serverRequestId],
    [serverViewModel, serverViewId],
    [
      (builder) => {
        serverActivityModel(builder, notification.class)
      },
      serverActivityId
    ],
    [serverDocumentModel, serverDocumentId],
    [serverGithubModel, serverGithubId],
    [serverLoveModel, serverLoveId],
    [
      (builder) => {
        serverTimeModel(builder, tracker.class.Issue)
      },
      serverTimeId
    ],
    [serverGuestModel, serverGuestId],
    [serverDriveModel, serverDriveId],
    [serverProductsModel, serverProductsId],
    [serverTrainingModel, serverTrainingId],
    [serverDocumentsModel, serverDocumentsId],
    [serverAiBotModel, serverAiBotId],
    [serverProcessModel, serverProcessId]
  ]

  for (const [b, id, config] of builders) {
    const txes: Tx[] = []
    builder.onTx = (tx) => {
      txes.push(tx)
    }
    b(builder)
    builder.createDoc(
      core.class.PluginConfiguration,
      core.space.Model,
      {
        pluginId: id,
        transactions: txes.map((it) => it._id),
        ...config,
        label: config?.label ?? setting.string.Configure,
        hidden: config !== undefined ? config.hidden : true,
        enabled: (config?.enabled ?? true) && !(config?.hidden ?? false),
        beta: config?.beta ?? false
      },
      ('plugin-configuration-' + id) as Ref<PluginConfiguration>
    )
    builder.onTx = undefined
  }

  builder.createDoc(core.class.Version, core.space.Model, getModelVersion(), core.version.Model)
  return builder
}
