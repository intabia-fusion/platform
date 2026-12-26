//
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

import serverActivity, {
  type AttributePresenter as ApiAttributePresenter,
  type IconPresenter as ApiIconPresenter,
  type IdentifierPresenter as ApiIdentifierPresenter,
  type LabelPresenter as ApiLabelPresenter,
  type NoPreview as ApiNoPreview,
  type PropsPresenter as ApiPropsPresenter,
  type TitlePresenter as ApiTitlePresenter,
  type UrlPresenter as ApiUrlPresenter
} from '@hcengineering/activity/server'
import type { AccountUuid, Class, Doc, Mixin, Ref } from '@hcengineering/core'
import { Asset, IntlString, Resource } from '@hcengineering/platform'
import type { TriggerControl, TriggerFunc } from '@hcengineering/server-core'

export type PresenterControl = Pick<
  TriggerControl,
  'hierarchy' | 'ctx' | 'modelDb' | 'findAll' | 'branding' | 'workspace'
>

export interface PresenterOptions {
  account?: AccountUuid
  lang?: string
}

export interface Icon {
  asset?: Asset
  emoji?: number | number[]
  props?: Record<string, any>
}

export type StringPresenterFn<T extends Doc = Doc> = (
  doc: T,
  control: PresenterControl,
  options?: PresenterOptions
) => Promise<string | undefined>
export type IntlStringPresenterFn<T extends Doc = Doc> = (
  doc: T,
  control: PresenterControl,
  options?: PresenterOptions
) => Promise<IntlString | undefined>

export type IconPresenterFn<T extends Doc = Doc> = (
  doc: T,
  control: PresenterControl,
  options?: PresenterOptions
) => Promise<Icon>

export type PropsPresenterFn<T extends Doc = Doc> = (
  doc: T,
  control: PresenterControl
) => Promise<Record<string, any> | undefined>

export type NoPreview<T extends Doc = Doc> = ApiNoPreview<T>
export type TitlePresenter<T extends Doc = Doc> = ApiTitlePresenter<T, StringPresenterFn<T>>
export type PropsPresenter<T extends Doc = Doc> = ApiPropsPresenter<T, PropsPresenterFn<T>>
export type LabelPresenter<T extends Doc = Doc> = ApiLabelPresenter<T, IntlStringPresenterFn<T>>
export type IdentifierPresenter<T extends Doc = Doc> = ApiIdentifierPresenter<T, StringPresenterFn<T>>
export type UrlPresenter<T extends Doc = Doc> = ApiUrlPresenter<T, StringPresenterFn<T>>
export type IconPresenter<T extends Doc = Doc> = ApiIconPresenter<T, IconPresenterFn<T>>

export type AttributePresenterFn<T extends Doc = Doc, V = any> = (
  doc: T,
  attributeValue: V,
  control: PresenterControl,
  lang?: string
) => Promise<
  | {
    intlString?: IntlString
    value: any
  }
  | undefined
>

export type AttributePresenter<T extends Doc = Doc> = ApiAttributePresenter<AttributePresenterFn<T>>

const typedServerActivity = serverActivity as Omit<
  typeof serverActivity,
  'trigger' | 'function' | 'class' | 'mixin'
> & {
  trigger: Record<keyof typeof serverActivity.trigger, Resource<TriggerFunc>>
  function: { FieldsIconPresenter: Resource<IconPresenterFn> }
  class: { AttributePresenter: Ref<Class<AttributePresenter>> }
  mixin: {
    TitlePresenter: Ref<Mixin<TitlePresenter>>
    LabelPresenter: Ref<Mixin<LabelPresenter>>
    UrlPresenter: Ref<Mixin<UrlPresenter>>
    IdentifierPresenter: Ref<Mixin<IdentifierPresenter>>
    IconPresenter: Ref<Mixin<IconPresenter>>
    NoPreview: Ref<Mixin<NoPreview>>
    PropsPresenter: Ref<Mixin<PropsPresenter>>
  }
}

export default typedServerActivity
