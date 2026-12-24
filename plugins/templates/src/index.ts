//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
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

import type { Class, Doc, Ref } from '@hcengineering/core'
import type { IntlString, Plugin, Resource, Asset } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { SettingsCategory } from '@hcengineering/view/presentation'
import type { Action, ActionCategory } from '@hcengineering/view'
import type { RefInputAction, RefInputActionItem } from '@hcengineering/text-editor'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { MessageTemplate, TemplateCategory, TemplateField, TemplateFieldCategory } from './model'

export type { MessageTemplate, TemplateCategory, TemplateField, TemplateFieldCategory } from './model'

/**
 * @public
 */
export interface TemplateData {
  owner: string
  data: any
}

/**
 * @public
 */
export interface TemplateDataProvider {
  set: (key: Ref<Class<Doc>>, value: any) => void
  get: (key: Ref<Class<Doc>>) => any | undefined
  fillTemplate: (message: string) => Promise<string>
  destroy: () => void
}

/**
 * @public
 */
export declare type TemplateFieldFunc = (provider: TemplateDataProvider) => Promise<string | undefined>

export const templateFieldRegexp = /\$\{(\S+?)}/gi

/**
 * @public
 */
export const templatesId = 'templates' as Plugin

export default plugin(templatesId, {
  category: {
    MessageTemplate: '' as Ref<ActionCategory>
  },
  action: {
    Copy: '' as Ref<Action<Doc, any>>,
    Move: '' as Ref<Action<Doc, any>>,
    EditGroup: '' as Ref<Action<Doc, any>>,
    ShowTemplates: '' as Resource<RefInputAction>
  },
  ids: {
    Templates: '' as Ref<SettingsCategory>,
    TemplatePopupAction: '' as Ref<RefInputActionItem>
  },
  class: {
    MessageTemplate: '' as Ref<Class<MessageTemplate>>,
    TemplateCategory: '' as Ref<Class<TemplateCategory>>,
    TemplateField: '' as Ref<Class<TemplateField>>,
    TemplateFieldCategory: '' as Ref<Class<TemplateFieldCategory>>
  },
  component: {
    TemplatePopup: '' as AnyComponent,
    Templates: '' as AnyComponent,
    CreateTemplateCategory: '' as AnyComponent,
    Move: '' as AnyComponent,
    Copy: '' as AnyComponent,
    EditGroup: '' as AnyComponent
  },
  string: {
    Template: '' as IntlString,
    Cancel: '' as IntlString,
    Templates: '' as IntlString,
    TemplatesHeader: '' as IntlString,
    CreateTemplate: '' as IntlString,
    ViewTemplate: '' as IntlString,
    EditTemplate: '' as IntlString,
    SaveTemplate: '' as IntlString,
    Suggested: '' as IntlString,
    SearchTemplate: '' as IntlString,
    TemplatePlaceholder: '' as IntlString,
    Field: '' as IntlString,
    TemplateCategory: '' as IntlString,
    CreateTemplateCategory: '' as IntlString,
    Copy: '' as IntlString,
    Title: '' as IntlString,
    Message: '' as IntlString
  },
  space: {
    Templates: '' as Ref<TemplateCategory>
  },
  icon: {
    Templates: '' as Asset,
    Template: '' as Asset,
    Copy: '' as Asset
  },
  function: {
    GetTemplateDataProvider: '' as Resource<() => TemplateDataProvider>
  }
})
