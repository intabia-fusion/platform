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

import type { Preference } from '@hcengineering/preference'
import core, { AccountRole, type Class, DOMAIN_MODEL, type Ref, type Space } from '@hcengineering/core'
import { type Builder, Mixin, Type, Prop, TypeRef, UX } from '@hcengineering/model'
import { getEmbeddedLabel, type IntlString } from '@hcengineering/platform'
import preference from '@hcengineering/preference'
import view, { type KeyBinding } from '@hcengineering/view'
import { createAction } from '@hcengineering/view/model'
import presentation from '@hcengineering/view/presentation'
import type {
  Application,
  ApplicationNavModel,
  SpaceView,
  Widget,
  WidgetPreference,
  WorkbenchTab
} from '@hcengineering/workbench'
import { WidgetType } from '@hcengineering/workbench'

import workbench from './index'

export { WidgetType, workbenchId } from '@hcengineering/workbench'
export { default } from './index'
export type { Application, Widget }

export interface TApplication extends Application {}
@Type(workbench.class.Application, core.class.Doc, DOMAIN_MODEL)
@UX(workbench.string.Application)
export abstract class TApplication {}

export interface TApplicationNavModel extends ApplicationNavModel {}
@Type(workbench.class.ApplicationNavModel, core.class.Doc, DOMAIN_MODEL)
@UX(workbench.string.Application)
export abstract class TApplicationNavModel {}

export interface THiddenApplication extends Preference {}
@Type(workbench.class.HiddenApplication, preference.class.Preference)
export abstract class THiddenApplication {
  @Prop(TypeRef(workbench.class.Application), workbench.string.HiddenApplication)
  declare attachedTo: Ref<Application>
}

export interface TSpaceView extends SpaceView {}
@Mixin(workbench.mixin.SpaceView, core.class.Class)
export abstract class TSpaceView {}

export interface TWidget extends Widget {}
@Type(workbench.class.Widget, core.class.Doc, DOMAIN_MODEL)
@UX(workbench.string.Widget)
export abstract class TWidget {}

export interface TWidgetPreference extends WidgetPreference {}
@Type(workbench.class.WidgetPreference, preference.class.Preference)
@UX(workbench.string.WidgetPreference)
export abstract class TWidgetPreference {
  @Prop(TypeRef(workbench.class.Widget), workbench.string.WidgetPreference)
  declare attachedTo: Ref<Widget>
}

export interface TWorkbenchTab extends WorkbenchTab {}
@Type(workbench.class.WorkbenchTab, preference.class.Preference)
@UX(workbench.string.Tab)
export abstract class TWorkbenchTab {}

export function createModel (builder: Builder): void {
  builder.createModel(
    TApplication,
    TSpaceView,
    THiddenApplication,
    TApplicationNavModel,
    TWidget,
    TWidgetPreference,
    TWorkbenchTab
  )

  builder.mixin(workbench.class.WorkbenchTab, core.class.Class, core.mixin.TxAccessLevel, {
    createAccessLevel: AccountRole.Guest,
    removeAccessLevel: AccountRole.Guest,
    updateAccessLevel: AccountRole.Guest
  })

  builder.mixin(workbench.class.Application, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: workbench.component.ApplicationPresenter
  })

  builder.mixin(workbench.class.Application, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Delete]
  })

  // Client-side statistics of the current session, available to everyone
  createAction(builder, {
    action: view.actionImpl.ShowPopup,
    actionProps: {
      component: workbench.component.ServerManager,
      element: 'content'
    },
    label: getEmbeddedLabel('Client statistics'),
    icon: view.icon.Configure,
    input: 'none',
    category: view.category.General,
    target: core.class.Doc,
    context: {
      mode: ['workbench']
    }
  })

  createAction(builder, {
    action: workbench.actionImpl.PinTab,
    label: view.string.Pin,
    icon: view.icon.Pin,
    input: 'focus',
    category: workbench.category.Workbench,
    target: workbench.class.WorkbenchTab,
    query: {
      isPinned: false
    },
    context: {
      mode: 'context',
      group: 'edit'
    }
  })

  createAction(builder, {
    action: workbench.actionImpl.UnpinTab,
    label: view.string.Unpin,
    icon: view.icon.Pin,
    input: 'focus',
    category: workbench.category.Workbench,
    target: workbench.class.WorkbenchTab,
    query: {
      isPinned: true
    },
    context: {
      mode: 'context',
      group: 'edit'
    }
  })

  createAction(builder, {
    action: workbench.actionImpl.CloseTab,
    label: presentation.string.Close,
    icon: view.icon.Delete,
    input: 'focus',
    category: workbench.category.Workbench,
    target: workbench.class.WorkbenchTab,
    visibilityTester: workbench.function.CanCloseTab,
    context: {
      mode: 'context',
      group: 'edit'
    }
  })

  createAction(
    builder,
    {
      action: workbench.actionImpl.CloseCurrentTab,
      label: presentation.string.Close,
      icon: view.icon.Delete,
      input: 'none',
      category: workbench.category.Workbench,
      allowedForEditableContent: 'always',
      target: core.class.Doc,
      context: { mode: ['workbench', 'browser', 'panel', 'editor', 'input'] }
    },
    workbench.action.CloseCurrentTab
  )

  builder.createDoc(
    workbench.class.Widget,
    core.space.Model,
    {
      label: view.string.Open,
      type: WidgetType.Flexible,
      icon: view.icon.Open,
      closeIfNoTabs: true,
      component: view.component.SidebarPreviewWidget
    },
    view.ids.PreviewWidget as Ref<Widget>
  )
}

export function createNavigateAction (
  builder: Builder,
  key: KeyBinding,
  label: IntlString,
  application: Ref<Application>,
  props: {
    mode: 'app' | 'special' | 'space'
    application?: string
    special?: string
    space?: Ref<Space>
    spaceClass?: Ref<Class<Space>>
    spaceSpecial?: string
    query?: Record<string, string | null>
  }
): void {
  createAction(builder, {
    action: workbench.actionImpl.Navigate,
    actionProps: props,
    label,
    icon: view.icon.ArrowRight,
    keyBinding: [key],
    input: 'none',
    category: view.category.Navigation,
    target: core.class.Doc,
    context: {
      mode: ['workbench', 'browser', 'editor', 'panel', 'popup'],
      application
    }
  })
}
