//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import core, {
  AccountRole,
  DOMAIN_MODEL,
  IndexKind,
  type Class,
  type Doc,
  type Domain,
  type Markup,
  type Ref,
  type Space
} from '@hcengineering/core'
import { type Builder, Index, Prop, Type, TypeString, UX, TypeMarkup } from '@hcengineering/model'
import { type IntlString, type Resource } from '@hcengineering/platform'
import textEditor from '@hcengineering/text-editor'
import view, { type Action } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import type { SettingsCategory } from '@hcengineering/view/presentation'
import templates, { type TemplateFieldFunc } from './index'

export const DOMAIN_TEMPLATES = 'templates' as Domain

/** @public */
export interface MessageTemplate extends Doc {}
@Type(templates.class.MessageTemplate, core.class.Doc, DOMAIN_TEMPLATES)
@UX(templates.string.Template)
export abstract class MessageTemplate {
  declare space: Ref<TemplateCategory>

  @Prop(TypeString(), templates.string.Title)
  @Index(IndexKind.FullText)
  declare title: string

  @Prop(TypeMarkup(), templates.string.Message)
  @Index(IndexKind.FullText)
  declare message: Markup
}

/** @public */
export interface TemplateCategory extends Space {}
@Type(templates.class.TemplateCategory, core.class.Space)
@UX(templates.string.TemplateCategory)
export abstract class TemplateCategory {}

/** @public */
export interface TemplateFieldCategory extends Doc {}
@Type(templates.class.TemplateFieldCategory, core.class.Doc, DOMAIN_MODEL)
export abstract class TemplateFieldCategory {
  declare label: IntlString
}

/** @public */
export interface TemplateField extends Doc {}
@Type(templates.class.TemplateField, core.class.Doc, DOMAIN_MODEL)
export abstract class TemplateField {
  declare category: Ref<TemplateFieldCategory>
  declare label: IntlString
  declare func: Resource<TemplateFieldFunc>
}

export function createModel (
  builder: Builder,
  workspaceSettingCategory: Ref<Class<SettingsCategory>>,
  newRelatedIssue: Ref<Action<Doc, any>>
): void {
  builder.createModel(MessageTemplate, TemplateFieldCategory, TemplateField, TemplateCategory)

  builder.createDoc(
    workspaceSettingCategory,
    core.space.Model,
    {
      name: 'message-templates',
      label: templates.string.Templates,
      icon: templates.icon.Templates,
      component: templates.component.Templates,
      group: 'settings-editor',
      feature: 'templates',
      role: AccountRole.User,
      order: 3500
    },
    templates.ids.Templates
  )

  builder.createDoc(
    textEditor.class.RefInputActionItem,
    core.space.Model,
    {
      label: templates.string.Templates,
      icon: templates.icon.Template,
      action: templates.action.ShowTemplates,
      order: 5000
    },
    templates.ids.TemplatePopupAction
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: templates.component.Copy,
        element: 'top',
        fillProps: {
          _object: 'value'
        }
      },
      label: templates.string.Copy,
      icon: templates.icon.Copy,
      input: 'focus',
      inline: true,
      category: templates.category.MessageTemplate,
      target: templates.class.MessageTemplate,
      context: { mode: 'context', group: 'create' }
    },
    templates.action.Copy
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        element: 'top',
        fillProps: {
          _object: 'object'
        },
        component: templates.component.EditGroup
      },
      label: view.string.Open,
      input: 'focus',
      icon: view.icon.Open,
      category: templates.category.MessageTemplate,
      target: templates.class.TemplateCategory,
      keyBinding: ['keyE'],
      context: {
        mode: ['browser', 'context'],
        group: 'create'
      },
      override: [view.action.Open]
    },
    templates.action.EditGroup
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPopup,
      actionProps: {
        component: templates.component.Move,
        element: 'top',
        fillProps: {
          _object: 'value'
        }
      },
      keyBinding: ['keyM'],
      label: view.string.Move,
      icon: view.icon.Move,
      input: 'focus',
      inline: true,
      category: templates.category.MessageTemplate,
      target: templates.class.MessageTemplate,
      context: { mode: 'context', group: 'create' }
    },
    templates.action.Move
  )

  builder.mixin(templates.class.MessageTemplate, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, newRelatedIssue]
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_TEMPLATES,
    disabled: [{ _class: 1 }, { space: 1 }, { modifiedBy: 1 }, { modifiedOn: 1 }, { createdBy: 1 }, { createdOn: -1 }]
  })
}
