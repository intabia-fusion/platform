//
// Copyright © 2022 Hardcore Engineering Inc.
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

import { prepareTools as prepareToolsRaw } from '@hcengineering/server-tool'

import { type Data, type Tx, type Version } from '@hcengineering/core'
import { type MigrateOperation } from '@hcengineering/model'
import builder, { getModelVersion } from '@hcengineering/model-all'
import { migrateOperations } from '@hcengineering/model-migrations'

import { addLocation } from '@hcengineering/platform'
import { serverActivityId } from '@hcengineering/activity/server'
import { serverAiBotId } from '@hcengineering/ai-bot/server'
import { serverAttachmentId } from '@hcengineering/attachment/server'
import { serverCalendarId } from '@hcengineering/calendar/server'
import { serverCardId } from '@hcengineering/card/server'
import { serverChunterId } from '@hcengineering/chunter/server'
import { serverCollaborationId } from '@hcengineering/core/collaboration-server'
import { serverContactId } from '@hcengineering/contact/server'
import { serverDocumentId } from '@hcengineering/document/server'
import { serverDriveId } from '@hcengineering/drive/server'
import { serverGmailId } from '@hcengineering/gmail/server'
import { serverGuestId } from '@hcengineering/guest/server'
import { serverHrId } from '@hcengineering/hr/server'
import { serverInventoryId } from '@hcengineering/inventory/server'
import { serverLeadId } from '@hcengineering/lead/server'
import { serverNotificationId } from '@hcengineering/notification/server'
import { serverRecruitId } from '@hcengineering/recruit/server'
import { serverRequestId } from '@hcengineering/request/server'
import { serverSettingId } from '@hcengineering/setting/server'
import { serverTagsId } from '@hcengineering/tags/server'
import { serverTaskId } from '@hcengineering/task/server'
import { serverTelegramId } from '@hcengineering/telegram/server'
import { serverTimeId } from '@hcengineering/time/server'
import { serverTrackerId } from '@hcengineering/tracker/server'
import { serverViewId } from '@hcengineering/view/server'
import { serverWorkflowId } from '@hcengineering/workflow/server'

let locationsRegistered = false

/**
 * Registers server resource locations required by the tool commands.
 * @public
 */
export function registerToolLocations (): void {
  if (locationsRegistered) return
  locationsRegistered = true

  addLocation(serverActivityId, () => import('@hcengineering/server-activity-resources'))
  addLocation(serverAttachmentId, () => import('@hcengineering/server-attachment-resources'))
  addLocation(serverCollaborationId, () => import('@hcengineering/server-collaboration-resources'))
  addLocation(serverContactId, () => import('@hcengineering/server-contact-resources'))
  addLocation(serverNotificationId, () => import('@hcengineering/server-notification-resources'))
  addLocation(serverChunterId, () => import('@hcengineering/server-chunter-resources'))
  addLocation(serverInventoryId, () => import('@hcengineering/server-inventory-resources'))
  addLocation(serverLeadId, () => import('@hcengineering/server-lead-resources'))
  addLocation(serverRecruitId, () => import('@hcengineering/server-recruit-resources'))
  addLocation(serverSettingId, () => import('@hcengineering/server-setting-resources'))
  addLocation(serverTaskId, () => import('@hcengineering/server-task-resources'))
  addLocation(serverWorkflowId, () => import('@hcengineering/server-workflow-resources'))
  addLocation(serverTrackerId, () => import('@hcengineering/server-tracker-resources'))
  addLocation(serverTagsId, () => import('@hcengineering/server-tags-resources'))
  addLocation(serverCardId, () => import('@hcengineering/server-card-resources'))
  addLocation(serverCalendarId, () => import('@hcengineering/server-calendar-resources'))
  addLocation(serverGmailId, () => import('@hcengineering/server-gmail-resources'))
  addLocation(serverTelegramId, () => import('@hcengineering/server-telegram-resources'))
  addLocation(serverHrId, () => import('@hcengineering/server-hr-resources'))
  addLocation(serverRequestId, () => import('@hcengineering/server-request-resources'))
  addLocation(serverViewId, () => import('@hcengineering/server-view-resources'))
  addLocation(serverDocumentId, () => import('@hcengineering/server-document-resources'))
  addLocation(serverTimeId, () => import('@hcengineering/server-time-resources'))
  addLocation(serverGuestId, () => import('@hcengineering/server-guest-resources'))
  addLocation(serverDriveId, () => import('@hcengineering/server-drive-resources'))
  addLocation(serverAiBotId, () => import('@hcengineering/server-ai-bot-resources'))
}

let modelTxes: Tx[] | undefined

/**
 * Building the model takes seconds, so it is built once per process. prepareToolsRaw still clones the
 * txes per call, so callers keep their own copy, and DB_URL is re-read every time - embedders switch
 * it between regions.
 * @public
 */
export function prepareTools (): {
  dbUrl: string
  txes: Tx[]
  version: Data<Version>
  migrateOperations: [string, MigrateOperation][]
} {
  modelTxes ??= builder().getTxes()
  return { ...prepareToolsRaw(modelTxes), version: getModelVersion(), migrateOperations }
}

/**
 * @public
 */
export function getMongoDBUrl (): string {
  const url = process.env.MONGO_URL
  if (url === undefined) {
    throw new Error('please provide MONGO_URL')
  }
  return url
}

/**
 * @public
 */
export function getAccountDBUrl (): string {
  const url = process.env.ACCOUNT_DB_URL
  if (url === undefined) {
    throw new Error('please provide ACCOUNT_DB_URL')
  }
  return url
}

/**
 * @public
 */
export function getKvsUrl (): string {
  const url = process.env.KVS_URL
  if (url === undefined) {
    throw new Error('please provide KVS_URL')
  }
  return url
}
