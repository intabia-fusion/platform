import { coreId } from '@hcengineering/core'
import { addStringsLoader, platformId } from '@hcengineering/platform'
import loginStrings from '@hcengineering/login/lang'
import activityStrings from '@hcengineering/activity/lang'
import attachmentStrings from '@hcengineering/attachment/lang'
import calendarStrings from '@hcengineering/calendar/lang'
import chunterStrings from '@hcengineering/chunter/lang'
import contactStrings from '@hcengineering/contact/lang'
import controlledDocumentsStrings from '@hcengineering/controlled-documents/lang'
import documentStrings from '@hcengineering/document/lang'
import exportStrings from '@hcengineering/export/lang'
import driveStrings from '@hcengineering/drive/lang'
import githubStrings from '@hcengineering/github/lang'
import gmailStrings from '@hcengineering/gmail/lang'
import hrStrings from '@hcengineering/hr/lang'
import inventoryStrings from '@hcengineering/inventory/lang'
import leadStrings from '@hcengineering/lead/lang'
import loveStrings from '@hcengineering/love/lang'
import notificationStrings from '@hcengineering/notification/lang'
import onboardStrings from '@hcengineering/onboard/lang'
import preferenceStrings from '@hcengineering/preference/lang'
import productsStrings from '@hcengineering/products/lang'
import recruitStrings from '@hcengineering/recruit/lang'
import requestStrings from '@hcengineering/request/lang'
import settingStrings from '@hcengineering/setting/lang'
import supportStrings from '@hcengineering/support/lang'
import tagsStrings from '@hcengineering/tags/lang'
import taskStrings from '@hcengineering/task/lang'
import telegramStrings from '@hcengineering/telegram/lang'
import templatesStrings from '@hcengineering/templates/lang'
import trackerStrings from '@hcengineering/tracker/lang'
import trainingStrings from '@hcengineering/training/lang'
import viewStrings from '@hcengineering/view/lang'
import workbenchStrings from '@hcengineering/workbench/lang'
import timeStrings from '@hcengineering/time/lang'
import surveyStrings from '@hcengineering/survey/lang'
import cardStrings from '@hcengineering/card/lang'
import mailStrings from '@hcengineering/mail/lang'
import workflowStrings from '@hcengineering/workflow/lang'

const coreLangs: Record<string, () => Promise<any>> = {
  cs: async () => await import('@hcengineering/core/lang/cs.json'),
  de: async () => await import('@hcengineering/core/lang/de.json'),
  en: async () => await import('@hcengineering/core/lang/en.json'),
  es: async () => await import('@hcengineering/core/lang/es.json'),
  fr: async () => await import('@hcengineering/core/lang/fr.json'),
  it: async () => await import('@hcengineering/core/lang/it.json'),
  ja: async () => await import('@hcengineering/core/lang/ja.json'),
  pt: async () => await import('@hcengineering/core/lang/pt.json'),
  'pt-br': async () => await import('@hcengineering/core/lang/pt-br.json'),
  ru: async () => await import('@hcengineering/core/lang/ru.json'),
  tr: async () => await import('@hcengineering/core/lang/tr.json'),
  zh: async () => await import('@hcengineering/core/lang/zh.json')
}

const platformLangs: Record<string, () => Promise<any>> = {
  cs: async () => await import('@hcengineering/platform/lang/cs.json'),
  de: async () => await import('@hcengineering/platform/lang/de.json'),
  en: async () => await import('@hcengineering/platform/lang/en.json'),
  es: async () => await import('@hcengineering/platform/lang/es.json'),
  fr: async () => await import('@hcengineering/platform/lang/fr.json'),
  it: async () => await import('@hcengineering/platform/lang/it.json'),
  ja: async () => await import('@hcengineering/platform/lang/ja.json'),
  pt: async () => await import('@hcengineering/platform/lang/pt.json'),
  'pt-br': async () => await import('@hcengineering/platform/lang/pt-br.json'),
  ru: async () => await import('@hcengineering/platform/lang/ru.json'),
  tr: async () => await import('@hcengineering/platform/lang/tr.json'),
  zh: async () => await import('@hcengineering/platform/lang/zh.json')
}

export function registerStringLoaders (): void {
  addStringsLoader(coreId, async (lang: string) => await (coreLangs[lang] ?? coreLangs.en)())
  addStringsLoader(platformId, async (lang: string) => await (platformLangs[lang] ?? platformLangs.en)())
  loginStrings()
  activityStrings()
  attachmentStrings()
  calendarStrings()
  chunterStrings()
  contactStrings()
  controlledDocumentsStrings()
  documentStrings()
  exportStrings()
  driveStrings()
  githubStrings()
  gmailStrings()
  hrStrings()
  inventoryStrings()
  leadStrings()
  loveStrings()
  notificationStrings()
  onboardStrings()
  preferenceStrings()
  productsStrings()
  recruitStrings()
  requestStrings()
  settingStrings()
  supportStrings()
  tagsStrings()
  taskStrings()
  telegramStrings()
  templatesStrings()
  trackerStrings()
  trainingStrings()
  viewStrings()
  workbenchStrings()
  timeStrings()
  surveyStrings()
  cardStrings()
  mailStrings()
  workflowStrings()
}
