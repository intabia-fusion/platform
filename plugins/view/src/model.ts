//
// Copyright © 2020 Anticrm Platform Contributors.
//
// Copyright © 2025 Hardcore Engineering Inc.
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

import core, { type Class, DOMAIN_MODEL, type Data, type Doc, type Domain, type Ref } from '@hcengineering/core'
import { type Builder, Mixin, Type, Prop, TypeRecord, TypeRef, TypeString, UX } from '@hcengineering/model'
import { type Resource, getEmbeddedLabel } from '@hcengineering/platform'
import { type AnyComponent, type ComponentExtensionId } from '@hcengineering/platform/ui'
import preference from '@hcengineering/preference'
import {
  type Action,
  type ActionCategory,
  type ActionMenu,
  type ActivityAttributePresenter,
  type Aggregation,
  type AllValuesFunc,
  type ArrayEditor,
  type AttrApplier,
  type AttrPresenter,
  type AttributeApplierFn,
  type AttributeCategory,
  type AttributeEditor,
  type AttributeFilter,
  type AttributeFilterPresenter,
  type AttributePresenter,
  type BaseQuery,
  type ClassFilters,
  type ClassSortFuncs,
  type CollectionEditor,
  type CollectionPresenter,
  type CustomObjectLinkProvider,
  type FilterMode,
  type FilteredView,
  type FilteredViewPreference,
  type Groupping,
  type IgnoreActions,
  type InlineAttributEditor,
  type LinkIdProvider,
  type LinkPresenter,
  type LinkProvider,
  type ListHeaderExtra,
  type ListItemPresenter,
  type ObjectEditor,
  type ObjectEditorFooter,
  type ObjectEditorHeader,
  type ObjectFactory,
  type ObjectIcon,
  type ObjectIdentifier,
  type ObjectLabel,
  type ObjectPanel,
  type ObjectPanelFooter,
  type ObjectPresenter,
  type ObjectTitle,
  type ObjectTooltip,
  type ObjectValidator,
  type PreviewPresenter,
  type ReferenceObjectProvider,
  type ReferenceVersionsProvider,
  type SidebarObjectPreview,
  type SpaceHeader,
  type SpaceName,
  type SpacePresenter,
  type TypeEditor,
  type ViewAction,
  type ViewOptionModel,
  type Viewlet,
  type ViewletDescriptor,
  type ViewletPreference,
  textContentTypes
} from '@hcengineering/view'
import presentation from '@hcengineering/view/presentation'

import view from './index'

export { viewId } from '@hcengineering/view'

export type { ViewAction, Viewlet }

export const DOMAIN_VIEW = 'view' as Domain

export interface TFilteredView extends FilteredView {}
@Type(view.class.FilteredView, core.class.Doc, DOMAIN_VIEW)
@UX(view.string.FilteredViews)
export abstract class TFilteredView {}

export interface TFilteredViewPreference extends FilteredViewPreference {}
@Type(view.class.FilteredViewPreference, preference.class.Preference)
export abstract class TFilteredViewPreference {}

export interface TFilterMode extends FilterMode {}
@Type(view.class.FilterMode, core.class.Doc, DOMAIN_MODEL)
export abstract class TFilterMode {}

export interface TClassFilters extends ClassFilters {}
@Mixin(view.mixin.ClassFilters, core.class.Class)
export abstract class TClassFilters {}

export interface TAttributeFilter extends AttributeFilter {}
@Mixin(view.mixin.AttributeFilter, core.class.Class)
export abstract class TAttributeFilter {}

export interface TAttributeEditor extends AttributeEditor {}
@Mixin(view.mixin.AttributeEditor, core.class.Class)
export abstract class TAttributeEditor {}

export interface TCollectionPresenter extends CollectionPresenter {}
@Mixin(view.mixin.CollectionPresenter, core.class.Class)
export abstract class TCollectionPresenter {}

export interface TCollectionEditor extends CollectionEditor {}
@Mixin(view.mixin.CollectionEditor, core.class.Class)
export abstract class TCollectionEditor {}

export interface TInlineAttributEditor extends InlineAttributEditor {}
@Mixin(view.mixin.InlineAttributEditor, core.class.Class)
export abstract class TInlineAttributEditor {}

export interface TArrayEditor extends ArrayEditor {}
@Mixin(view.mixin.ArrayEditor, core.class.Class)
export abstract class TArrayEditor {}

export interface TAttributePresenter extends AttributePresenter {}
@Mixin(view.mixin.AttributePresenter, core.class.Class)
export abstract class TAttributePresenter {}

export interface TAttributeFilterPresenter extends AttributeFilterPresenter {}
@Mixin(view.mixin.AttributeFilterPresenter, core.class.Class)
export abstract class TAttributeFilterPresenter {}

export interface TActivityAttributePresenter extends ActivityAttributePresenter {}
@Mixin(view.mixin.ActivityAttributePresenter, core.class.Class)
export abstract class TActivityAttributePresenter {}

export interface TSpacePresenter extends SpacePresenter {}
@Mixin(view.mixin.SpacePresenter, core.class.Class)
export abstract class TSpacePresenter {}

export interface TObjectPresenter extends ObjectPresenter {}
@Mixin(view.mixin.ObjectPresenter, core.class.Class)
export abstract class TObjectPresenter {}

export interface TListItemPresenter extends ListItemPresenter {}
@Mixin(view.mixin.ListItemPresenter, core.class.Class)
export abstract class TListItemPresenter {}

export interface TObjectEditor extends ObjectEditor {}
@Mixin(view.mixin.ObjectEditor, core.class.Class)
export abstract class TObjectEditor {}

export interface TTypeEditor extends TypeEditor {}
@Mixin(view.mixin.TypeEditor, core.class.Class)
export abstract class TTypeEditor {}

export interface TObjectEditorHeader extends ObjectEditorHeader {}
@Mixin(view.mixin.ObjectEditorHeader, core.class.Class)
export abstract class TObjectEditorHeader {}

export interface TObjectEditorFooter extends ObjectEditorFooter {}
@Mixin(view.mixin.ObjectEditorFooter, core.class.Class)
export abstract class TObjectEditorFooter {}

export interface TObjectPanelFooter extends ObjectPanelFooter {}
@Mixin(view.mixin.ObjectPanelFooter, core.class.Class)
export abstract class TObjectPanelFooter {}

export interface TSpaceHeader extends SpaceHeader {}
@Mixin(view.mixin.SpaceHeader, core.class.Class)
export abstract class TSpaceHeader {}

export interface TSpaceName extends SpaceName {}
@Mixin(view.mixin.SpaceName, core.class.Class)
export abstract class TSpaceName {}

export interface TObjectValidator extends ObjectValidator {}
@Mixin(view.mixin.ObjectValidator, core.class.Class)
export abstract class TObjectValidator {}

export interface TObjectFactory extends ObjectFactory {}
@Mixin(view.mixin.ObjectFactory, core.class.Class)
export abstract class TObjectFactory {}

export interface TObjectTitle extends ObjectTitle {}
@Mixin(view.mixin.ObjectTitle, core.class.Class)
export abstract class TObjectTitle {}

export interface TObjectLabel extends ObjectLabel {}
@Mixin(view.mixin.ObjectLabel, core.class.Class)
export abstract class TObjectLabel {}

export interface TObjectIdentifier extends ObjectIdentifier {}
@Mixin(view.mixin.ObjectIdentifier, core.class.Class)
export abstract class TObjectIdentifier {}

export interface TReferenceObjectProvider extends ReferenceObjectProvider {}
@Mixin(view.mixin.ReferenceObjectProvider, core.class.Class)
export abstract class TReferenceObjectProvider {}

export interface TReferenceVersionsProvider extends ReferenceVersionsProvider {}
@Mixin(view.mixin.ReferenceVersionsProvider, core.class.Class)
export abstract class TReferenceVersionsProvider {}

export interface TObjectTooltip extends ObjectTooltip {}
@Mixin(view.mixin.ObjectTooltip, core.class.Class)
export abstract class TObjectTooltip {}

export interface TListHeaderExtra extends ListHeaderExtra {}
@Mixin(view.mixin.ListHeaderExtra, core.class.Class)
export abstract class TListHeaderExtra {}

export interface TSortFuncs extends ClassSortFuncs {}
@Mixin(view.mixin.SortFuncs, core.class.Class)
export abstract class TSortFuncs {}

export interface TAllValuesFunc extends AllValuesFunc {}
@Mixin(view.mixin.AllValuesFunc, core.class.Class)
export abstract class TAllValuesFunc {}

export interface TGroupping extends Groupping {}
@Mixin(view.mixin.Groupping, core.class.Class)
export abstract class TGroupping {}

export interface TAggregation extends Aggregation {}
@Mixin(view.mixin.Aggregation, core.class.Class)
export abstract class TAggregation {}

export interface TObjectIcon extends ObjectIcon {}
@Mixin(view.mixin.ObjectIcon, core.class.Class)
export abstract class TObjectIcon {}

export interface TViewletPreference extends ViewletPreference {}
@Type(view.class.ViewletPreference, preference.class.Preference)
export abstract class TViewletPreference {}

export interface TViewletDescriptor extends ViewletDescriptor {}
@Type(view.class.ViewletDescriptor, core.class.Doc, DOMAIN_MODEL)
export abstract class TViewletDescriptor {}

export interface TViewletViewAction extends Doc {}
@Type(view.class.ViewletViewAction, core.class.Doc, DOMAIN_MODEL)
@UX(view.string.ViewletViewAction)
export abstract class TViewletViewAction {
  /** When set, action applies to this viewlet (and template viewlets). */
  @Prop(TypeRef(view.class.Viewlet), getEmbeddedLabel('Viewlet'))
  declare viewlet?: Ref<Viewlet>

  /** When set, action applies to viewlets with this descriptor; use applicableToClass / disabledForClass to scope. */
  @Prop(TypeRef(view.class.ViewletDescriptor), getEmbeddedLabel('Descriptor'))
  declare descriptor?: Ref<ViewletDescriptor>

  @Prop(TypeString(), getEmbeddedLabel('Extension'))
  declare extension: ComponentExtensionId

  @Prop(TypeRecord(), getEmbeddedLabel('Config'))
  declare config?: Record<string, any>

  /** When descriptor is set: show only when viewlet.attachTo is this class or a subclass. */
  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('ApplicableToClass'))
  declare applicableToClass?: Ref<Class<Doc>>

  /** When descriptor is set: hide when viewlet.attachTo is this class or a subclass. */
  @Prop(TypeRef(core.class.Class), getEmbeddedLabel('DisabledForClass'))
  declare disabledForClass?: Ref<Class<Doc>>

  /** Placement of the action in the header. Default is 'actions'. */
  declare location?: 'actions' | 'extra'
}

export interface TViewlet extends Viewlet {}
@Type(view.class.Viewlet, core.class.Doc, DOMAIN_MODEL)
export abstract class TViewlet {}

export interface TAction extends Action {}
@Type(view.class.Action, core.class.Doc, DOMAIN_MODEL)
export abstract class TAction {}

export interface TActionCategory extends ActionCategory {}
@Type(view.class.ActionCategory, core.class.Doc, DOMAIN_MODEL)
export abstract class TActionCategory {}

export interface TIgnoreActions extends IgnoreActions {}
@Mixin(view.mixin.IgnoreActions, core.class.Class)
export abstract class TIgnoreActions {}

export interface TPreviewPresenter extends PreviewPresenter {}
@Mixin(view.mixin.PreviewPresenter, core.class.Class)
export abstract class TPreviewPresenter {}

export interface TLinkPresenter extends LinkPresenter {}
@Type(view.class.LinkPresenter, core.class.Doc, DOMAIN_MODEL)
export abstract class TLinkPresenter {}

export interface TLinkProvider extends LinkProvider {}
@Mixin(view.mixin.LinkProvider, core.class.Class)
export abstract class TLinkProvider {}

export interface TLinkIdProvider extends LinkIdProvider {}
@Mixin(view.mixin.LinkIdProvider, core.class.Class)
export abstract class TLinkIdProvider {}

export interface TObjectPanel extends ObjectPanel {}
@Mixin(view.mixin.ObjectPanel, core.class.Class)
export abstract class TObjectPanel {}

export interface TActionMenu extends ActionMenu {}
@Mixin(view.mixin.ActionMenu, core.class.Class)
export abstract class TActionMenu {}

export interface TSidebarObjectPreview extends SidebarObjectPreview {}
@Mixin(view.mixin.SidebarObjectPreview, core.class.Class)
export abstract class TSidebarObjectPreview {}

export interface TAttrPresenter extends AttrPresenter {}
@Type(view.class.AttrPresenter, core.class.Doc, DOMAIN_MODEL)
export abstract class TAttrPresenter {}

export interface TAttrApplier extends AttrApplier {}
@Type(view.class.AttrApplier, core.class.Doc, DOMAIN_MODEL)
export abstract class TAttrApplier {}

export interface TCustomObjectLinkProvider extends CustomObjectLinkProvider {}
@Mixin(view.mixin.CustomObjectLinkProvider, core.class.Class)
export abstract class TCustomObjectLinkProvider {}

export interface TBaseQuery extends BaseQuery<Doc> {}
@Mixin(view.mixin.BaseQuery, core.class.Class)
export abstract class TBaseQuery {}

export type ActionTemplate = Partial<Data<Action>>

/**
 * @public
 */
export function template<N extends Record<string, ActionTemplate>> (t: N): N {
  return t
}

export const actionTemplates = template({
  move: {
    label: view.string.Move,
    action: view.actionImpl.Move,
    icon: view.icon.Move,
    input: 'focus',
    category: view.category.General
  },
  open: {
    action: view.actionImpl.Open,
    label: view.string.Open,
    icon: view.icon.Open,
    keyBinding: ['Enter'],
    input: 'focus',
    category: view.category.General
  },
  openInNewTab: {
    action: view.actionImpl.OpenInNewTab,
    label: view.string.OpenInNewTab,
    icon: view.icon.OpenInNewTab,
    input: 'focus',
    category: view.category.General
  }
})

export const showColorsViewOption: ViewOptionModel = {
  key: 'shouldShowColors',
  type: 'toggle',
  defaultValue: true,
  actionTarget: 'display',
  label: view.string.ShowColors
}

export function createModel (builder: Builder): void {
  builder.createModel(
    TLinkProvider,
    TObjectPanel,
    TActionMenu,
    TSidebarObjectPreview,
    TFilterMode,
    TClassFilters,
    TAttributeFilter,
    TAttributeEditor,
    TAttributePresenter,
    TAttributeFilterPresenter,
    TActivityAttributePresenter,
    TListItemPresenter,
    TCollectionEditor,
    TCollectionPresenter,
    TObjectEditor,
    TObjectPresenter,
    TSortFuncs,
    TListHeaderExtra,
    TViewletPreference,
    TViewletDescriptor,
    TViewlet,
    TViewletViewAction,
    TAction,
    TActionCategory,
    TObjectValidator,
    TObjectFactory,
    TObjectTitle,
    TObjectLabel,
    TObjectEditorHeader,
    TObjectEditorFooter,
    TObjectPanelFooter,
    TSpaceHeader,
    TSpaceName,
    TSpacePresenter,
    TIgnoreActions,
    TPreviewPresenter,
    TLinkPresenter,
    TArrayEditor,
    TInlineAttributEditor,
    TFilteredView,
    TFilteredViewPreference,
    TAllValuesFunc,
    TAggregation,
    TGroupping,
    TObjectIdentifier,
    TReferenceObjectProvider,
    TReferenceVersionsProvider,
    TObjectTooltip,
    TObjectIcon,
    TAttrPresenter,
    TAttrApplier,
    TLinkIdProvider,
    TCustomObjectLinkProvider,
    TBaseQuery,
    TTypeEditor
  )

  classPresenter(
    builder,
    core.class.TypeString,
    view.component.StringPresenter,
    view.component.StringEditor,
    view.component.StringEditorPopup
  )
  classPresenter(builder, core.class.TypeBlob, view.component.StringPresenter)
  classPresenter(
    builder,
    core.class.TypeHyperlink,
    view.component.HyperlinkPresenter,
    view.component.HyperlinkEditor,
    view.component.HyperlinkEditorPopup
  )
  classPresenter(builder, core.class.TypeIntlString, view.component.IntlStringPresenter)
  classPresenter(builder, core.class.TypeNumber, view.component.NumberPresenter, view.component.NumberEditor)
  classPresenter(builder, core.class.TypeIdentifier, view.component.IdPresenter, view.component.IdPresenter)
  classPresenter(
    builder,
    core.class.TypeMarkup,
    view.component.MarkupPresenter,
    view.component.MarkupEditor,
    view.component.MarkupEditorPopup,
    view.component.MarkupDiffPresenter
  )
  classPresenter(builder, core.class.TypeFileSize, view.component.FileSizePresenter, view.component.FileSizePresenter)

  builder.mixin(core.class.TypeMarkup, core.class.Class, view.mixin.InlineAttributEditor, {
    editor: view.component.HTMLEditor
  })

  builder.mixin(core.class.TypeCollaborativeDoc, core.class.Class, view.mixin.ActivityAttributePresenter, {
    presenter: view.component.MarkupDiffPresenter
  })

  builder.mixin(core.class.TypeCollaborativeDoc, core.class.Class, view.mixin.InlineAttributEditor, {
    editor: view.component.CollaborativeDocEditor
  })

  builder.mixin(core.class.TypeCollaborativeDoc, core.class.Class, view.mixin.ActivityAttributePresenter, {
    presenter: view.component.MarkupDiffPresenter
  })

  classPresenter(builder, core.class.TypeBoolean, view.component.BooleanPresenter, view.component.BooleanEditor)
  classPresenter(
    builder,
    core.class.TypeTimestamp,
    view.component.TimestampPresenter,
    view.component.TimestampPresenter
  )
  classPresenter(builder, core.class.TypeDate, view.component.DatePresenter, view.component.DateEditor)
  classPresenter(builder, core.class.Space, view.component.ObjectPresenter)
  classPresenter(builder, core.class.Class, view.component.ClassRefPresenter)
  builder.mixin(core.class.Space, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.SpacePresenter
  })

  builder.mixin(core.class.Class, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.ClassPresenter
  })
  builder.mixin(core.class.EnumOf, core.class.Class, view.mixin.ArrayEditor, {
    inlineEditor: view.component.EnumArrayEditor
  })

  classPresenter(builder, core.class.TypeRelatedDocument, view.component.ObjectPresenter)

  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: view.string.General, visible: true },
    view.category.General
  )
  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: view.string.General, visible: false },
    view.category.GeneralNavigation
  )
  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: view.string.Editor, visible: false },
    view.category.Editor
  )
  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: view.string.Navigation, visible: true },
    view.category.Navigation
  )
  builder.createDoc(
    view.class.ActionCategory,
    core.space.Model,
    { label: view.string.MarkdownFormatting, visible: false },
    view.category.MarkdownFormatting
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: view.string.Table,
      icon: view.icon.Table,
      component: view.component.TableBrowser
    },
    view.viewlet.Table
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: view.string.RelationshipTable,
      icon: view.icon.Table2,
      component: view.component.RelationshipTableBrowser
    },
    view.viewlet.RelationshipTable
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: view.string.List,
      icon: view.icon.List,
      component: view.component.ListView
    },
    view.viewlet.List
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: view.string.MasterDetail,
      icon: view.icon.MasterDetail,
      component: view.component.MasterDetailView
    },
    view.viewlet.MasterDetail
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: view.string.Tree,
      icon: view.icon.Tree,
      component: view.component.TreeView
    },
    view.viewlet.Tree
  )

  builder.createDoc(
    view.class.ViewletDescriptor,
    core.space.Model,
    {
      label: view.string.Document,
      icon: view.icon.Document,
      component: view.component.EditDoc
    },
    view.viewlet.Document
  )

  builder.createDoc(
    presentation.class.PresentationMiddlewareFactory,
    core.space.Model,
    {
      createPresentationMiddleware: view.function.CreateDocMiddleware
    },
    view.pipeline.PresentationMiddleware
  )

  builder.createDoc(
    presentation.class.PresentationMiddlewareFactory,
    core.space.Model,
    {
      createPresentationMiddleware: view.function.AnalyticsMiddleware
    },
    view.pipeline.AnalyticsMiddleware
  )

  builder.createDoc(
    presentation.class.PresentationMiddlewareFactory,
    core.space.Model,
    {
      createPresentationMiddleware: view.function.ReadOnlyAccessMiddleware
    },
    view.pipeline.ReadOnlyAccessMiddleware
  )

  builder.createDoc(
    presentation.class.FilePreviewExtension,
    core.space.Model,
    {
      contentType: ['audio/*'],
      alignment: 'centered',
      component: view.component.AudioViewer,
      extension: presentation.extension.FilePreviewExtension
    },
    view.extension.Audio
  )

  builder.createDoc(
    presentation.class.FilePreviewExtension,
    core.space.Model,
    {
      contentType: 'image/*',
      alignment: 'centered',
      component: view.component.ImageViewer,
      metadataProvider: view.function.BlobImageMetadata,
      extension: presentation.extension.FilePreviewExtension
    },
    view.extension.Image
  )

  builder.createDoc(
    presentation.class.FilePreviewExtension,
    core.space.Model,
    {
      contentType: ['video/*', 'application/x-mpegURL'],
      alignment: 'centered',
      component: view.component.VideoViewer,
      metadataProvider: view.function.BlobVideoMetadata,
      extension: presentation.extension.FilePreviewExtension
    },
    view.extension.Video
  )

  builder.createDoc(
    presentation.class.FilePreviewExtension,
    core.space.Model,
    {
      contentType: ['application/pdf'],
      alignment: 'float',
      component: view.component.PDFViewer,
      extension: presentation.extension.FilePreviewExtension
    },
    view.extension.PDF
  )

  builder.createDoc(
    presentation.class.FilePreviewExtension,
    core.space.Model,
    {
      contentType: textContentTypes,
      alignment: 'float',
      component: view.component.TextViewer,
      extension: presentation.extension.FilePreviewExtension
    },
    view.extension.Text
  )

  createAction(
    builder,
    {
      action: view.actionImpl.Delete,
      label: view.string.Delete,
      icon: view.icon.Delete,
      keyBinding: ['Meta + Backspace'],
      category: view.category.General,
      input: 'any',
      target: core.class.Doc,
      context: { mode: ['context', 'browser'], group: 'remove' },
      visibilityTester: view.function.CanDeleteObject
    },
    view.action.Delete
  )

  createAction(
    builder,
    {
      action: view.actionImpl.CopyTextToClipboard,
      actionProps: {
        textProvider: view.function.GetLink
      },
      label: view.string.CopyLink,
      icon: view.icon.CopyLink,
      category: view.category.General,
      input: 'any',
      target: core.class.Doc,
      context: { mode: ['context', 'browser'] },
      visibilityTester: view.function.CanCopyLink
    },
    view.action.CopyLink
  )

  createAction(
    builder,
    {
      action: view.actionImpl.Delete,
      actionProps: {
        confirmation: view.string.RemoveRelationConfirmation
      },
      label: view.string.RemoveRelation,
      icon: view.icon.Delete,
      keyBinding: ['Meta + Backspace'],
      category: view.category.General,
      override: [view.action.Delete],
      input: 'any',
      target: core.class.Relation,
      context: { mode: ['context', 'browser'], group: 'remove' }
    },
    view.action.RemoveRelation
  )

  createAction(
    builder,
    {
      action: view.actionImpl.Archive,
      label: view.string.Archive,
      icon: view.icon.Archive,
      category: view.category.General,
      input: 'any',
      query: {
        archived: false
      },
      target: core.class.Space,
      visibilityTester: view.function.CanArchiveSpace,
      context: { mode: ['context', 'browser'], group: 'remove', order: 20 },
      override: [view.action.Delete]
    },
    view.action.Archive
  )

  createAction(
    builder,
    {
      action: view.actionImpl.UnArchive,
      label: view.string.UnArchive,
      icon: view.icon.Archive,
      category: view.category.General,
      input: 'any',
      query: {
        archived: true
      },
      target: core.class.Space,
      visibilityTester: view.function.CanArchiveSpace,
      context: { mode: ['context', 'browser'], group: 'tools' }
    },
    view.action.UnArchive
  )

  createAction(
    builder,
    {
      action: view.actionImpl.Join,
      label: view.string.Join,
      icon: view.icon.Join,
      category: view.category.General,
      input: 'focus',
      target: core.class.Space,
      visibilityTester: view.function.CanJoinSpace,
      context: { mode: ['context', 'browser'], group: 'edit', order: 10 }
    },
    view.action.Join
  )

  createAction(builder, {
    action: view.actionImpl.ShowPopup,
    actionProps: {
      component: view.component.AddRelationPopup,
      fillProps: {
        _objects: 'value'
      }
    },
    label: core.string.AddRelation,
    input: 'any',
    icon: view.icon.CopyLink,
    category: view.category.Editor,
    target: core.class.Doc,
    feature: 'relation',
    context: {
      mode: ['context', 'browser'],
      group: 'associate'
    }
  })

  createAction(
    builder,
    {
      action: view.actionImpl.Leave,
      label: view.string.Leave,
      icon: view.icon.Leave,
      category: view.category.General,
      input: 'focus',
      target: core.class.Space,
      visibilityTester: view.function.CanLeaveSpace,
      context: { mode: ['context', 'browser'], group: 'remove', order: 10 }
    },
    view.action.Leave
  )

  // Keyboard actions.
  createAction(
    builder,
    {
      action: view.actionImpl.MoveUp,
      label: view.string.MoveUp,
      keyBinding: ['ArrowUp', 'keyK'],
      category: view.category.GeneralNavigation,
      input: 'none',
      target: core.class.Doc,
      context: { mode: 'browser' }
    },
    view.action.MoveUp
  )

  createAction(
    builder,
    {
      action: view.actionImpl.MoveDown,
      label: view.string.MoveDown,
      keyBinding: ['ArrowDown', 'keyJ'],
      category: view.category.GeneralNavigation,
      input: 'none',
      target: core.class.Doc,
      context: { mode: 'browser' }
    },
    view.action.MoveDown
  )

  createAction(
    builder,
    {
      action: view.actionImpl.MoveLeft,
      label: view.string.MoveLeft,
      keyBinding: ['ArrowLeft'],
      category: view.category.GeneralNavigation,
      input: 'none',
      target: core.class.Doc,
      context: { mode: ['browser'] }
    },
    view.action.MoveLeft
  )

  createAction(
    builder,
    {
      action: view.actionImpl.MoveRight,
      label: view.string.MoveRight,
      keyBinding: ['ArrowRight'],
      category: view.category.GeneralNavigation,
      input: 'none',
      target: core.class.Doc,
      context: { mode: ['browser'] }
    },
    view.action.MoveRight
  )

  builder.mixin(core.class.Space, core.class.Class, view.mixin.AttributePresenter, {
    presenter: view.component.SpaceRefPresenter
  })

  // Selection stuff
  createAction(
    builder,
    {
      label: view.string.SelectItem,
      action: view.actionImpl.SelectItem,
      keyBinding: ['keyX'],
      category: view.category.General,
      input: 'any',
      target: core.class.Doc,
      context: { mode: 'browser' }
    },
    view.action.SelectItem
  )

  createAction(
    builder,
    {
      label: view.string.SelectItemAll,
      action: view.actionImpl.SelectItemAll,
      keyBinding: ['Meta + keyA'],
      category: view.category.General,
      input: 'none',
      target: core.class.Doc,
      context: { mode: 'browser' }
    },
    view.action.SelectItemAll
  )

  createAction(
    builder,
    {
      action: view.actionImpl.SelectItemNone,
      label: view.string.SelectItemNone,
      keyBinding: ['escape'],
      category: view.category.General,
      input: 'selection',
      target: core.class.Doc,
      context: { mode: 'browser' }
    },
    view.action.SelectItemNone
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowActions,
      label: view.string.ShowActions,
      keyBinding: ['Meta + keyK'],
      category: view.category.GeneralNavigation,
      input: 'none',
      target: core.class.Doc,
      allowedForEditableContent: 'noSelection',
      context: {
        mode: ['workbench', 'browser', 'panel', 'editor', 'input']
      }
    },
    view.action.ShowActions
  )

  createAction(
    builder,
    {
      action: view.actionImpl.ShowPreview,
      label: view.string.ShowPreview,
      keyBinding: ['Space'],
      input: 'focus',
      category: view.category.General,
      target: core.class.Doc,
      context: { mode: 'browser' }
    },
    view.action.ShowPreview
  )

  builder.createDoc(view.class.LinkPresenter, core.space.Model, {
    pattern: '(www.)?youtube.(com|ru)',
    component: view.component.YoutubePresenter
  })

  builder.createDoc(view.class.LinkPresenter, core.space.Model, {
    pattern: '(www.)?github.com/',
    component: view.component.GithubPresenter
  })

  builder.mixin(core.class.TypeString, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.StringFilter
  })

  builder.mixin(core.class.TypeHyperlink, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ValueFilter
  })

  builder.mixin(core.class.TypeBoolean, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ValueFilter
  })

  builder.mixin(core.class.TypeNumber, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ValueFilter
  })

  builder.mixin(core.class.TypeDate, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.DateFilter,
    group: 'bottom'
  })

  builder.mixin(core.class.EnumOf, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ValueFilter
  })

  builder.mixin(core.class.ArrOf, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ArrayFilter
  })

  builder.mixin(core.class.RefTo, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ObjectFilter
  })

  builder.mixin(core.class.TypeTimestamp, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.DateFilter,
    group: 'bottom'
  })

  builder.mixin(core.class.TypeAccountUuid, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.ValueFilter
  })

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterArrayAll,
      result: view.function.FilterArrayAllResult
    },
    view.filter.FilterArrayAll
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterArrayAny,
      result: view.function.FilterArrayAnyResult
    },
    view.filter.FilterArrayAny
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterIsEither,
      selectedLabel: view.string.FilterIsEitherPlural,
      result: view.function.FilterValueInResult
    },
    view.filter.FilterValueIn
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterIsNot,
      result: view.function.FilterValueNinResult
    },
    view.filter.FilterValueNin
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterIsEither,
      selectedLabel: view.string.FilterIsEitherPlural,
      result: view.function.FilterObjectInResult
    },
    view.filter.FilterObjectIn
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.FilterIsNot,
      result: view.function.FilterObjectNinResult
    },
    view.filter.FilterObjectNin
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.Contains,
      result: view.function.FilterContainsResult
    },
    view.filter.FilterContains
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.MatchCriteria,
      result: view.function.FilterNestedMatchResult
    },
    view.filter.FilterNestedMatch
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.DontMatchCriteria,
      result: view.function.FilterNestedDontMatchResult
    },
    view.filter.FilterNestedDontMatch
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.Overdue,
      result: view.function.FilterDateOutdated,
      disableValueSelector: true
    },
    view.filter.FilterDateOutdated
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.Today,
      result: view.function.FilterDateToday,
      disableValueSelector: true
    },
    view.filter.FilterDateToday
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.Yesterday,
      result: view.function.FilterDateYesterday,
      disableValueSelector: true
    },
    view.filter.FilterDateYesterday
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.ThisWeek,
      result: view.function.FilterDateWeek,
      disableValueSelector: true
    },
    view.filter.FilterDateWeek
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.NextWeek,
      result: view.function.FilterDateNextWeek,
      disableValueSelector: true
    },
    view.filter.FilterDateNextW
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.ThisMonth,
      result: view.function.FilterDateMonth,
      disableValueSelector: true
    },
    view.filter.FilterDateM
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.NextMonth,
      result: view.function.FilterDateNextMonth,
      disableValueSelector: true
    },
    view.filter.FilterDateNextM
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.ExactDate,
      selectedLabel: view.string.FilterIsEitherPlural,
      result: view.function.FilterDateCustom
    },
    view.filter.FilterDateCustom
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.BeforeDate,
      selectedLabel: view.string.Before,
      result: view.function.FilterBeforeResult
    },
    view.filter.FilterBefore
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.AfterDate,
      selectedLabel: view.string.After,
      result: view.function.FilterAfterResult
    },
    view.filter.FilterAfter
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.BetweenDates,
      selectedLabel: view.string.Between,
      result: view.function.FilterDateCustom
    },
    view.filter.FilterDateBetween
  )

  builder.createDoc(
    view.class.FilterMode,
    core.space.Model,
    {
      label: view.string.NotSpecified,
      result: view.function.FilterDateNotSpecified,
      disableValueSelector: true
    },
    view.filter.FilterDateNotSpecified
  )

  builder.mixin(core.class.TypeDate, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: view.component.DateFilterPresenter
  })

  builder.mixin(core.class.TypeTimestamp, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: view.component.DateFilterPresenter
  })

  builder.mixin(core.class.TypeString, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: view.component.StringFilterPresenter
  })

  builder.mixin(core.class.TypeAccountUuid, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: view.component.StringFilterPresenter
  })

  classPresenter(builder, core.class.EnumOf, view.component.EnumPresenter, view.component.EnumEditor)

  createAction(
    builder,
    {
      ...actionTemplates.open,
      target: core.class.Doc,
      category: view.category.Editor,
      context: { mode: ['browser', 'context'], group: 'create', order: 1 }
    },
    view.action.Open
  )

  createAction(
    builder,
    {
      ...actionTemplates.openInNewTab,
      target: core.class.Doc,
      category: view.category.Editor,
      context: { mode: ['browser', 'context'], group: 'create', order: 3 }
    },
    view.action.OpenInNewTab
  )

  builder.mixin(core.class.Status, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.StatusPresenter
  })

  builder.mixin(core.class.Status, core.class.Class, view.mixin.AttributePresenter, {
    presenter: view.component.StatusRefPresenter
  })

  builder.createDoc(core.class.DomainIndexConfiguration, core.space.Model, {
    domain: DOMAIN_VIEW,
    disabled: [{ space: 1 }, { modifiedOn: 1 }, { modifiedBy: 1 }, { createdBy: 1 }, { createdOn: -1 }]
  })

  builder.mixin(core.class.Space, core.class.Class, view.mixin.IgnoreActions, {
    actions: [view.action.Open, view.action.OpenInNewTab, view.action.Delete]
  })
  builder.mixin(view.class.FilteredView, core.class.Class, core.mixin.IndexConfiguration, {
    indexes: [],
    searchDisabled: true
  })

  builder.mixin(core.class.TypePersonId, core.class.Class, view.mixin.AttributeEditor, {
    inlineEditor: view.component.PersonIdPresenter
  })

  builder.mixin(core.class.TypePersonId, core.class.Class, view.mixin.AttributePresenter, {
    presenter: view.component.PersonIdPresenter,
    arrayPresenter: view.component.PersonArrayEditor
  })

  builder.mixin(core.class.TypePersonId, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: view.component.PersonIdFilterValuePresenter
  })

  builder.mixin(core.class.TypePersonId, core.class.Class, view.mixin.AttributeFilter, {
    component: view.component.PersonIdFilter
  })

  builder.mixin(core.class.TypeAccountUuid, core.class.Class, view.mixin.AttributeFilterPresenter, {
    presenter: view.component.PersonIdFilterValuePresenter
  })

  builder.mixin(core.class.Association, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.AssociationPresenter
  })

  builder.mixin(view.class.ViewletDescriptor, core.class.Class, view.mixin.ObjectPresenter, {
    presenter: view.component.BaseDocPresenter
  })
}

export { default } from './index'

export function createAction<T extends Doc = Doc, P = Record<string, any>> (
  builder: Builder,
  data: Data<Action<T, P>>,
  id?: Ref<Action<T, P>>
): void {
  const { label, ...adata } = data
  builder.createDoc<Action<T, P>>(view.class.Action, core.space.Model, { label, ...adata }, id)
}

export function createAttributeApplier<T extends Doc> (
  builder: Builder,
  _class: Ref<Class<T>>,
  key: keyof T | string,
  applier: Resource<AttributeApplierFn<T>>
): void {
  builder.createDoc(view.class.AttrApplier, core.space.Model, {
    objectClass: _class,
    key: key as string,
    applier
  })
}

export function classPresenter (
  builder: Builder,
  _class: Ref<Class<Doc>>,
  presenter: AnyComponent,
  editor?: AnyComponent,
  popup?: AnyComponent,
  activity?: AnyComponent
): void {
  builder.mixin(_class, core.class.Class, view.mixin.AttributePresenter, {
    presenter
  })
  if (editor !== undefined) {
    builder.mixin(_class, core.class.Class, view.mixin.AttributeEditor, {
      inlineEditor: editor,
      popup
    })
  }
  if (activity !== undefined) {
    builder.mixin(_class, core.class.Class, view.mixin.ActivityAttributePresenter, {
      presenter: activity
    })
  }
}

export function createAttributePresenter<T extends Doc> (
  builder: Builder,
  component: AnyComponent,
  _class: Ref<Class<T>>,
  key: keyof T,
  category: AttributeCategory
): void {
  const attr = builder.hierarchy.getAttribute(_class, key as string)
  builder.createDoc(view.class.AttrPresenter, core.space.Model, {
    component,
    attribute: attr._id,
    objectClass: _class,
    category
  })
}
