//
// Copyright © 2023 Hardcore Engineering Inc.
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

import { type Builder, Mixin, Model } from '@hcengineering/model'
import serverCore from '@hcengineering/core/server-model'
import core, { DOMAIN_MODEL, type Class, type Doc, type Ref } from '@hcengineering/core'
import serverActivity, {
  type TitlePresenter,
  type LabelPresenter,
  type IdentifierPresenter,
  type UrlPresenter,
  type IconPresenter,
  type PropsPresenter,
  type NoPreview,
  type AttributePresenter
} from './server'
import activity from './index'

export { serverActivityId } from './server'

export interface TTitlePresenter extends TitlePresenter {}
@Mixin(serverActivity.mixin.TitlePresenter, core.class.Class)
export abstract class TTitlePresenter {}

export interface TLabelPresenter extends LabelPresenter {}
@Mixin(serverActivity.mixin.LabelPresenter, core.class.Class)
export abstract class TLabelPresenter {}

export interface TIdentifierPresenter extends IdentifierPresenter {}
@Mixin(serverActivity.mixin.IdentifierPresenter, core.class.Class)
export abstract class TIdentifierPresenter {}

export interface TUrlPresenter extends UrlPresenter {}
@Mixin(serverActivity.mixin.UrlPresenter, core.class.Class)
export abstract class TUrlPresenter {}

export interface TIconPresenter extends IconPresenter {}
@Mixin(serverActivity.mixin.IconPresenter, core.class.Class)
export abstract class TIconPresenter {}

export interface TPropsPresenter extends PropsPresenter {}
@Mixin(serverActivity.mixin.PropsPresenter, core.class.Class)
export abstract class TPropsPresenter {}

export interface TNoPreview extends NoPreview {}
@Mixin(serverActivity.mixin.NoPreview, core.class.Class)
export abstract class TNoPreview {}

export interface TAttributePresenter extends AttributePresenter {}
@Model(serverActivity.class.AttributePresenter, core.class.Doc, DOMAIN_MODEL)
export abstract class TAttributePresenter {}

export function createModel (
  builder: Builder,
  notificationClasses: {
    ReadState: Ref<Class<Doc>>
    DocNotifyContext: Ref<Class<Doc>>
    AppPushNotification: Ref<Class<Doc>>
  }
): void {
  builder.createModel(
    TIdentifierPresenter,
    TUrlPresenter,
    TTitlePresenter,
    TAttributePresenter,
    TIconPresenter,
    TLabelPresenter,
    TNoPreview,
    TPropsPresenter
  )

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnDocRemoved,
    isAsync: true
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnDocPreviewRemoved,
    txMatch: {
      _class: core.class.TxRemoveDoc
    },
    isAsync: false
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnDocCreated,
    txMatch: {
      _class: core.class.TxCreateDoc
    },
    isAsync: false
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnDocUpdated,
    txMatch: {
      _class: core.class.TxUpdateDoc
    },
    isAsync: true
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnDocPreviewMoved,
    txMatch: {
      _class: core.class.TxUpdateDoc
    },
    isAsync: false
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnActivityMessageRemoved,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: activity.class.ActivityMessage
    },
    isAsync: true
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnAppletRemoved,
    txMatch: {
      _class: core.class.TxRemoveDoc,
      objectClass: activity.class.AppletInstance
    },
    isAsync: true
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.OnDocClassChanged,
    txMatch: {
      _class: core.class.TxUpdateDoc
    },
    isAsync: true
  })

  builder.createDoc(serverCore.class.Trigger, core.space.Model, {
    trigger: serverActivity.trigger.ReferenceTrigger,
    txMatch: {
      objectClass: { $ne: activity.class.ActivityReference },
      attachedToClass: {
        $nin: [
          notificationClasses.ReadState,
          notificationClasses.DocNotifyContext,
          notificationClasses.AppPushNotification
        ]
      }
    },
    isAsync: true
  })
}
