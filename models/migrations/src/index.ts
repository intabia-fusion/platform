//
// Copyright © 2020 Anticrm Platform Contributors.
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

// Import migrate operations.
import { type MigrateOperation } from '@hcengineering/model'
import { activityOperation, activityServerOperation } from '@hcengineering/server-activity-resources/migration'
import { aiBotId } from '@hcengineering/ai-bot'
import { aiBotOperation } from '@hcengineering/server-ai-bot-resources/migration'
import { attachmentOperation } from '@hcengineering/server-attachment-resources/migration'
import { calendarOperation } from '@hcengineering/server-calendar-resources/migration'
import { cardOperation } from '@hcengineering/server-card-resources/migration'
import { chunterOperation } from '@hcengineering/server-chunter-resources/migration'
import { contactOperation } from '@hcengineering/server-contact-resources/migration'
import { documentsOperation } from '@hcengineering/server-controlled-documents-resources/migration'
import { coreOperation } from '@hcengineering/server-core-resources/migration'
import { documentOperation } from '@hcengineering/server-document-resources/migration'
import { driveOperation } from '@hcengineering/server-drive-resources/migration'
import { githubOperation, githubOperationPreTime } from '@hcengineering/server-github-resources/migration'
import { gmailOperation } from '@hcengineering/server-gmail-resources/migration'
import { guestOperation } from '@hcengineering/server-guest-resources/migration'
import { hrOperation } from '@hcengineering/server-hr-resources/migration'
import { inventoryOperation } from '@hcengineering/server-inventory-resources/migration'
import { leadOperation } from '@hcengineering/server-lead-resources/migration'
import { loveId } from '@hcengineering/love'
import { loveOperation } from '@hcengineering/server-love-resources/migration'
import { notificationOperation } from '@hcengineering/server-notification-resources/migration'
import { preferenceOperation } from '@hcengineering/server-preference-resources/migration'
import { processId } from '@hcengineering/process'
import { processOperation } from '@hcengineering/server-process-resources/migration'
import { productsOperation } from '@hcengineering/server-products-resources/migration'
import { ratingOperation } from '@hcengineering/server-rating-resources/migration'
import { recorderId } from '@hcengineering/recorder'
import { recorderOperation } from '@hcengineering/server-recorder-resources/migration'
import { recruitOperation } from '@hcengineering/server-recruit-resources/migration'
import { requestOperation } from '@hcengineering/server-request-resources/migration'
import { settingOperation } from '@hcengineering/server-setting-resources/migration'
import { surveyOperation } from '@hcengineering/server-survey-resources/migration'
import { tagsOperation } from '@hcengineering/server-tags-resources/migration'
import { taskOperation } from '@hcengineering/server-task-resources/migration'
import { telegramOperation } from '@hcengineering/server-telegram-resources/migration'
import { templatesOperation } from '@hcengineering/server-templates-resources/migration'
import { textEditorOperation } from '@hcengineering/server-text-editor-resources/migration'
import { timeOperation } from '@hcengineering/server-time-resources/migration'
import { trackerOperation } from '@hcengineering/server-tracker-resources/migration'
import { trainingOperation } from '@hcengineering/server-training-resources/migration'
import { viewOperation } from '@hcengineering/server-view-resources/migration'
import { workbenchOperation } from '@hcengineering/server-workbench-resources/migration'

// Export upgrade procedures
export const migrateOperations: [string, MigrateOperation][] = [
  ['core', coreOperation],
  ['rating', ratingOperation],
  ['activity', activityOperation],
  ['card', cardOperation],
  ['contact', contactOperation],
  ['chunter', chunterOperation],
  ['calendar', calendarOperation],
  ['gmail', gmailOperation],
  ['templates', templatesOperation],
  ['telegram', telegramOperation],
  ['task', taskOperation],
  ['attachment', attachmentOperation],
  ['lead', leadOperation],
  ['preference', preferenceOperation],
  ['recruit', recruitOperation],
  ['view', viewOperation],
  ['guest', guestOperation],
  ['tags', tagsOperation],
  ['setting', settingOperation],
  ['tracker', trackerOperation],
  ['documents', documentsOperation],
  ['training', trainingOperation],
  ['request', requestOperation],
  ['products', productsOperation],
  ['hr', hrOperation],
  ['document', documentOperation],
  ['drive', driveOperation],
  ['inventory', inventoryOperation],
  ['github', githubOperation],
  ['pre-time', githubOperationPreTime],
  ['time', timeOperation],
  [loveId, loveOperation],
  ['activityServer', activityServerOperation],
  ['textEditorOperation', textEditorOperation],
  // We should call notification migration after activityServer and chunter
  ['notification', notificationOperation],
  ['workbench', workbenchOperation],
  ['survey', surveyOperation],
  [aiBotId, aiBotOperation],
  [processId, processOperation],
  [recorderId, recorderOperation]
]
