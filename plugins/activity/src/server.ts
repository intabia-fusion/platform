/**
 Copyright © 2026 Intabia Fusion.

 Licensed under the Eclipse Public License, Version 2.0 (the "License");
 you may not use this file except in compliance with the License. You may
 obtain a copy of the License at https://www.eclipse.org/legal/epl-2.0

 Unless required by applicable law or agreed to in writing, software
 distributed under the License is distributed on an "AS IS" BASIS,
 WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

 See the License for the specific language governing permissions and
 limitations under the License.
 */

import { type Plugin, type Resource, plugin } from '@hcengineering/platform'
import type { Class, Doc, Mixin, Ref } from '@hcengineering/core'

export interface TitlePresenter<T extends Doc = Doc, Presenter = unknown> extends Class<T> {
  presenter: Resource<Presenter>
  triggerFields: string[]
  personalized?: boolean
}

export interface LabelPresenter<T extends Doc = Doc, Presenter = unknown> extends Class<T> {
  presenter: Resource<Presenter>
  triggerFields: string[]
}

export interface UrlPresenter<T extends Doc = Doc, Presenter = unknown> extends Class<T> {
  presenter: Resource<Presenter>
}

export interface IdentifierPresenter<T extends Doc = Doc, Presenter = unknown> extends Class<T> {
  presenter: Resource<Presenter>
  triggerFields: string[]
}

export interface IconPresenter<T extends Doc = Doc, Presenter = unknown> extends Class<T> {
  presenter: Resource<Presenter>
  triggerFields: string[]
  personalized?: boolean
}

// A class shown neither in the chat nor in the inbox; a class with activity has a chat and keeps its preview anyway
export type NoPreview<T extends Doc = Doc> = Class<T>

// What a preview carries for its class beyond the shared fields (`DocPreview.props`)
export interface PropsPresenter<T extends Doc = Doc, Presenter = unknown> extends Class<T> {
  presenter: Resource<Presenter>
  triggerFields: string[]
}

export interface AttributePresenter<Presenter = unknown> extends Doc {
  attribute: string
  presenter: Resource<Presenter>
}

export const serverActivityId = 'server-activity' as Plugin

export const serverActivityPlugin = plugin(serverActivityId, {
  trigger: {
    OnDocRemoved: '' as Resource<unknown>,
    OnDocPreviewRemoved: '' as Resource<unknown>,
    OnDocCreated: '' as Resource<unknown>,
    OnDocUpdated: '' as Resource<unknown>,
    OnDocPreviewMoved: '' as Resource<unknown>,
    OnDocClassChanged: '' as Resource<unknown>,
    OnActivityMessageRemoved: '' as Resource<unknown>,
    OnAppletRemoved: '' as Resource<unknown>,
    ReferenceTrigger: '' as Resource<unknown>
  },
  function: {
    FieldsIconPresenter: '' as Resource<unknown>
  },
  class: {
    AttributePresenter: '' as Ref<Class<AttributePresenter>>
  },
  mixin: {
    TitlePresenter: '' as Ref<Mixin<TitlePresenter>>,
    LabelPresenter: '' as Ref<Mixin<LabelPresenter>>,
    UrlPresenter: '' as Ref<Mixin<UrlPresenter>>,
    IdentifierPresenter: '' as Ref<Mixin<IdentifierPresenter>>,
    IconPresenter: '' as Ref<Mixin<IconPresenter>>,
    NoPreview: '' as Ref<Mixin<NoPreview>>,
    PropsPresenter: '' as Ref<Mixin<PropsPresenter>>
  }
})

export default serverActivityPlugin
