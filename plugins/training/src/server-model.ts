//
// Copyright @ 2022 Hardcore Engineering Inc.
//
import { type Builder } from '@hcengineering/model'

import training from './index'
import serverTraining from './server'
import core from '@hcengineering/core'
import notification from '@hcengineering/notification'
import serverNotification from '@hcengineering/notification/server'
import serverActivity from '@hcengineering/activity/server'

export { serverTrainingId } from './server'

export function createModel (builder: Builder): void {
  builder.mixin(
    training.notification.TrainingRequest,
    notification.class.NotificationType,
    serverNotification.mixin.TypeMatch,
    {
      match: serverTraining.function.TrainingRequestNotificationTypeMatch
    }
  )

  builder.mixin(training.class.TrainingRequest, core.class.Class, serverActivity.mixin.TitlePresenter, {
    presenter: serverTraining.function.TrainingRequestTitlePresenter,
    triggerFields: ['title', 'name']
  })

  builder.mixin(training.class.TrainingRequest, core.class.Class, serverActivity.mixin.UrlPresenter, {
    presenter: serverTraining.function.TrainingRequestUrlPresenter
  })
}
