import { addLocation } from '@hcengineering/platform'
import { serverActivityId } from '@hcengineering/activity/server'
import { serverAttachmentId } from '@hcengineering/attachment/server'
import { serverCardId } from '@hcengineering/card/server'
import { serverCalendarId } from '@hcengineering/calendar/server'
import { serverChunterId } from '@hcengineering/chunter/server'
import { serverCollaborationId } from '@hcengineering/core/collaboration-server'
import { serverContactId } from '@hcengineering/contact/server'
import { serverDocumentsId } from '@hcengineering/controlled-documents/server'
import { serverDocumentId } from '@hcengineering/document/server'
import { serverDriveId } from '@hcengineering/drive/server'
import { serverGithubId } from '@hcengineering/github/server'
import { serverGmailId } from '@hcengineering/gmail/server'
import { serverGuestId } from '@hcengineering/guest/server'
import { serverHrId } from '@hcengineering/hr/server'
import { serverInventoryId } from '@hcengineering/inventory/server'
import { serverLeadId } from '@hcengineering/lead/server'
import { serverLoveId } from '@hcengineering/love/server'
import { serverNotificationId } from '@hcengineering/notification/server'
import { serverRecruitId } from '@hcengineering/recruit/server'
import { serverRequestId } from '@hcengineering/request/server'
import { serverSettingId } from '@hcengineering/setting/server'
import { serverTagsId } from '@hcengineering/tags/server'
import { serverTaskId } from '@hcengineering/task/server'
import { serverWorkflowId } from '@hcengineering/workflow/server'
import { serverTelegramId } from '@hcengineering/telegram/server'
import { serverTimeId } from '@hcengineering/time/server'
import { serverTrackerId } from '@hcengineering/tracker/server'
import { serverTrainingId } from '@hcengineering/training/server'
import { serverViewId } from '@hcengineering/view/server'
import { serverAiBotId } from '@hcengineering/ai-bot/server'
import { serverProcessId } from '@hcengineering/process/server'

export function registerServerPlugins (): void {
  addLocation(serverActivityId, () => import('@hcengineering/server-activity-resources'))
  addLocation(serverAttachmentId, () => import('@hcengineering/server-attachment-resources'))
  addLocation(serverCollaborationId, () => import('@hcengineering/server-collaboration-resources'))
  addLocation(serverContactId, () => import('@hcengineering/server-contact-resources'))
  addLocation(serverNotificationId, () => import('@hcengineering/server-notification-resources'))
  addLocation(serverSettingId, () => import('@hcengineering/server-setting-resources'))
  addLocation(serverChunterId, () => import('@hcengineering/server-chunter-resources'))
  addLocation(serverInventoryId, () => import('@hcengineering/server-inventory-resources'))
  addLocation(serverLeadId, () => import('@hcengineering/server-lead-resources'))
  addLocation(serverRecruitId, () => import('@hcengineering/server-recruit-resources'))
  addLocation(serverTaskId, () => import('@hcengineering/server-task-resources'))
  addLocation(serverWorkflowId, () => import('@hcengineering/server-workflow-resources'))
  addLocation(serverTrackerId, () => import('@hcengineering/server-tracker-resources'))
  addLocation(serverTagsId, () => import('@hcengineering/server-tags-resources'))
  addLocation(serverCardId, () => import('@hcengineering/server-card-resources'))
  addLocation(serverCalendarId, () => import('@hcengineering/server-calendar-resources'))
  addLocation(serverGmailId, () => import('@hcengineering/server-gmail-resources'))
  addLocation(serverTelegramId, () => import('@hcengineering/server-telegram-resources'))
  addLocation(serverRequestId, () => import('@hcengineering/server-request-resources'))
  addLocation(serverViewId, () => import('@hcengineering/server-view-resources'))
  addLocation(serverHrId, () => import('@hcengineering/server-hr-resources'))
  addLocation(serverLoveId, () => import('@hcengineering/server-love-resources'))
  addLocation(serverGuestId, () => import('@hcengineering/server-guest-resources'))
  addLocation(serverDocumentId, () => import('@hcengineering/server-document-resources'))
  addLocation(serverTimeId, () => import('@hcengineering/server-time-resources'))
  addLocation(serverDriveId, () => import('@hcengineering/server-drive-resources'))
  addLocation(serverDocumentsId, () => import('@hcengineering/server-controlled-documents-resources'))
  addLocation(serverTrainingId, () => import('@hcengineering/server-training-resources'))
  addLocation(serverGithubId, () => import('@hcengineering/server-github-resources'))
  addLocation(serverAiBotId, () => import('@hcengineering/server-ai-bot-resources'))
  addLocation(serverProcessId, () => import('@hcengineering/server-process-resources'))
}
