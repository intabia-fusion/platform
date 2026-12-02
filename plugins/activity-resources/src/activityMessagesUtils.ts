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
import core, {
  type AttachedDoc,
  type Attribute,
  type Class,
  type Client,
  type Collection,
  type Doc,
  type Hierarchy,
  type Mixin,
  notEmpty,
  type Ref,
  SortingOrder
} from '@hcengineering/core'
import view, { type AttributeModel } from '@hcengineering/view'
import { getClient, getFiltredKeys } from '@hcengineering/presentation'
import {
  buildRemovedDoc,
  getAttributePresenter,
  getDocLinkTitle,
  hasAttributePresenter
} from '@hcengineering/view-resources'
import { type Person } from '@hcengineering/contact'
import { getResource, type IntlString } from '@hcengineering/platform'
import { type AnyComponent } from '@hcengineering/ui'
import activity, {
  type ActivityMessage,
  type ActivityMessagesFilter,
  type DocAttributeUpdates,
  type DocUpdateMessage
} from '@hcengineering/activity'

import { ActivityDirection } from './types'

export type DocRef = Pick<Doc, '_id' | '_class'>
export type AttributeValue = string | number | null | DocRef

export function isDocRef (value: unknown): value is DocRef {
  if (value == null || typeof value !== 'object') return false
  const ref = value as Record<string, unknown>
  return typeof ref._id === 'string' && typeof ref._class === 'string' && Object.keys(ref).length === 2
}

async function loadDocRefs (client: Client, refs: DocRef[]): Promise<Doc[]> {
  const hierarchy = client.getHierarchy()
  const idsByClass = new Map<Ref<Class<Doc>>, Array<Ref<Doc>>>()
  for (const { _id, _class } of refs) {
    if (!hierarchy.hasClass(_class) || hierarchy.findDomain(_class) == null) continue
    const baseClass = hierarchy.getParentClass(_class) as Ref<Class<Doc>>
    idsByClass.set(baseClass, [...(idsByClass.get(baseClass) ?? []), _id])
  }
  const found = await Promise.all(
    [...idsByClass].map(async ([_class, ids]) => await client.findAll(_class, { _id: { $in: ids } }))
  )
  const docs = new Map(found.flat().map((doc) => [doc._id, doc]))
  return refs.map((it) => docs.get(it._id)).filter(notEmpty)
}

export async function getAttributeValues (
  client: Client,
  values: AttributeValue[],
  attrClass: Ref<Class<Doc>>
): Promise<AttributeValue[] | Doc[]> {
  if (values.length > 0 && values.every(isDocRef)) {
    return await loadDocRefs(client, values)
  }

  const hierarchy = client.getHierarchy()
  const ids = values.filter((it): it is Ref<Doc> => typeof it === 'string')
  const isDocClass = hierarchy.hasClass(attrClass) && hierarchy.isDerived(attrClass, core.class.Doc)
  if (ids.length !== values.length || !isDocClass) {
    return values
  }

  const found = await client.findAll(attrClass, { _id: { $in: ids } })
  const docs = new Map(found.map((doc) => [doc._id, doc]))
  const loaded = await Promise.all(
    ids.map(async (id) => docs.get(id) ?? (await buildRemovedDoc(client, id, attrClass)))
  )
  const result = loaded.filter(notEmpty)

  return result.length > 0 ? result : values
}

// A record about an object keeps its title or its attributes to show it once the object is gone.
export function hasObjectValue (message: DocUpdateMessage): boolean {
  const items = message.history != null && message.history.length > 0 ? message.history : [message]
  return items.some((it) => (it.objectTitle ?? '') !== '' || it.objectAttributes != null)
}

// Refs to related documents are shown only while at least one of the documents can be loaded.
export async function hasAttributeValue (
  client: Client,
  updates: DocAttributeUpdates,
  attrClass: Ref<Class<Doc>>
): Promise<boolean> {
  const values = [...updates.added, ...updates.removed, ...updates.set]
  if (values.length === 0 || !values.every(isDocRef)) return true
  return (await getAttributeValues(client, values, attrClass)).length > 0
}

export interface ActivityPhrase {
  template: IntlString
  attrLabel?: IntlString
}

export function getAttributeActivityPhrase (
  attributeModel: AttributeModel,
  kind: 'set' | 'unset' | 'added' | 'removed'
): ActivityPhrase {
  const attrPhrase = attributeModel.attribute?.activity?.[kind]
  if (attrPhrase != null) {
    return { template: attrPhrase }
  }
  const attrLabel = attributeModel.label
  switch (kind) {
    case 'set':
      return attributeModel.attribute?.isCustom === true
        ? { template: activity.string.AttributeValue, attrLabel }
        : { template: activity.string.AttributeSet, attrLabel }
    case 'unset':
      return { template: activity.string.AttributeUnset, attrLabel }
    case 'added':
      return { template: activity.string.CollectionItemsAdded, attrLabel }
    case 'removed':
      return { template: activity.string.CollectionItemsRemoved, attrLabel }
  }
}

type CollectionAttribute = Attribute<Collection<AttachedDoc>>

function getClassPhrase (
  hierarchy: Hierarchy,
  _class: Ref<Class<Doc>>,
  key: 'createdLabel' | 'removedLabel'
): IntlString | undefined {
  if (!hierarchy.hasClass(_class)) return undefined
  // The nearest ancestor that has the phrase: a custom type takes the one of its model class.
  return hierarchy.classHierarchyMixin(_class, activity.mixin.ActivityObjectConfig, (it) => it[key] != null)?.[key]
}

function getCreatedPhrase (
  hierarchy: Hierarchy,
  _class: Ref<Class<Doc>>,
  collection?: CollectionAttribute
): ActivityPhrase {
  const template = collection?.activity?.added ?? getClassPhrase(hierarchy, _class, 'createdLabel')
  if (template != null) return { template }
  if (collection != null) return { template: activity.string.CollectionItemsAdded, attrLabel: collection.label }
  return { template: activity.string.ObjectCreated }
}

function getRemovedPhrase (
  hierarchy: Hierarchy,
  _class: Ref<Class<Doc>>,
  collection?: CollectionAttribute
): ActivityPhrase {
  const template = collection?.activity?.removed ?? getClassPhrase(hierarchy, _class, 'removedLabel')
  if (template != null) return { template }
  if (collection != null) return { template: activity.string.CollectionItemsRemoved, attrLabel: collection.label }
  return { template: activity.string.ObjectRemoved }
}

export function getObjectActivityPhrase (
  hierarchy: Hierarchy,
  message: Pick<DocUpdateMessage, 'objectId' | 'attachedTo' | 'objectClass' | 'action'>,
  collectionAttribute?: CollectionAttribute
): ActivityPhrase {
  // A record about the document itself is not about an item of its collection.
  const collection = message.objectId === message.attachedTo ? undefined : collectionAttribute

  return message.action === 'remove'
    ? getRemovedPhrase(hierarchy, message.objectClass, collection)
    : getCreatedPhrase(hierarchy, message.objectClass, collection)
}

export function getCollectionAttribute (
  hierarchy: Hierarchy,
  objectClass: Ref<Class<Doc>>,
  collection?: string
): Attribute<Collection<AttachedDoc>> | undefined {
  if (collection === undefined) {
    return undefined
  }

  const descendants = hierarchy.getDescendants(objectClass)

  for (const descendant of descendants) {
    const collectionAttribute = hierarchy.findAttribute(descendant, collection)
    if (collectionAttribute !== undefined) {
      return collectionAttribute
    }
  }

  return undefined
}

async function getAttributePresenterSafe (
  client: Client,
  _class: Ref<Class<Doc>>,
  attrKey: string,
  mixin?: Ref<Mixin<Doc>>
): Promise<AttributeModel | undefined> {
  try {
    return await getAttributePresenter(client, _class, attrKey, { key: attrKey }, mixin)
  } catch (e) {
    console.error(e)
  }
}

export async function getAttributeModel (
  client: Client,
  attributeUpdates: DocAttributeUpdates | undefined,
  objectClass: Ref<Class<Doc>>
): Promise<AttributeModel | undefined> {
  if (attributeUpdates === undefined) {
    return undefined
  }

  const hierarchy = client.getHierarchy()

  const { attrKey, attrClass, isMixin } = attributeUpdates
  let attrObjectClass = objectClass

  if (isMixin) {
    const keyedAttribute = getFiltredKeys(hierarchy, attrClass, []).find(({ key }) => key === attrKey)
    if (keyedAttribute === undefined) {
      return undefined
    }
    attrObjectClass = keyedAttribute.attr.attributeOf
  }

  const model = await getAttributePresenterSafe(client, attrObjectClass, attrKey, view.mixin.ActivityAttributePresenter)

  if (model !== undefined) {
    return model
  }

  return await getAttributePresenterSafe(client, attrObjectClass, attrKey)
}

export function hasAttributeModel (
  client: Client,
  attributeUpdates: DocAttributeUpdates | undefined,
  objectClass: Ref<Class<Doc>>
): boolean {
  if (attributeUpdates === undefined) {
    return false
  }

  const hierarchy = client.getHierarchy()

  try {
    const { attrKey, attrClass, isMixin } = attributeUpdates
    let attrObjectClass = objectClass
    if (isMixin) {
      const keyedAttribute = getFiltredKeys(hierarchy, attrClass, []).find(({ key }) => key === attrKey)
      if (keyedAttribute === undefined) {
        return false
      }
      attrObjectClass = keyedAttribute.attr.attributeOf
    }

    const hasActivityAttrPresenter = hasAttributePresenter(
      client,
      attrObjectClass,
      attrKey,
      view.mixin.ActivityAttributePresenter
    )

    if (hasActivityAttrPresenter) {
      return true
    }
    return hasAttributePresenter(client, attrObjectClass, attrKey)
  } catch (e) {
    return false
  }
}

type ActivityMessageDate = Pick<ActivityMessage, 'createdOn' | 'modifiedOn'>
export function activityMessagesComparator<T extends ActivityMessageDate> (message1: T, message2: T): number {
  const time1 = getMessageTime(message1)
  const time2 = getMessageTime(message2)

  return time1 - time2
}

function getMessageTime<T extends ActivityMessageDate> (message: T): number {
  return message.createdOn ?? message.modifiedOn
}

export function sortActivityMessages<T extends ActivityMessageDate> (
  messages: T[],
  order: SortingOrder = SortingOrder.Ascending
): T[] {
  return messages.sort((message1, message2) =>
    order === SortingOrder.Ascending
      ? activityMessagesComparator(message1, message2)
      : activityMessagesComparator(message2, message1)
  )
}

export function referencesFilter (message: ActivityMessage, _class?: Ref<Doc>): boolean {
  return message._class === activity.class.ActivityReference
}

export function attributesFilter (message: ActivityMessage, _class?: Ref<Doc>): boolean {
  if (message._class === activity.class.DocUpdateMessage) {
    const { objectId, objectClass } = message as DocUpdateMessage
    // objectClass goes stale when the doc class changes (task type), so own updates match by id
    return objectId === message.attachedTo || objectClass === _class
  }

  return false
}

export function getMessageObjectQueryClass (
  hierarchy: Hierarchy,
  message: Pick<DocUpdateMessage, 'objectClass' | 'attachedToClass'>
): Ref<Class<Doc>> {
  const clazz = hierarchy.hasClass(message.objectClass) ? message.objectClass : message.attachedToClass
  return hierarchy.hasClass(clazz) ? hierarchy.getParentClass(clazz) : clazz
}

export function pinnedFilter (message: ActivityMessage, _class?: Ref<Doc>): boolean {
  return message.isPinned === true
}

export interface LinkData {
  title?: string
  preposition: IntlString
  panelComponent: AnyComponent
  object: Doc
}

export async function getLinkData (
  message: ActivityMessage,
  object: Doc | undefined,
  parentObject: Doc | undefined,
  person: Person | undefined,
  lang: string
): Promise<LinkData | undefined> {
  const client = getClient()
  const hierarchy = client.getHierarchy()

  let linkObject: Doc | undefined

  if (hierarchy.isDerived(message.attachedToClass, activity.class.ActivityMessage)) {
    linkObject = parentObject
  } else if (message._class === activity.class.DocUpdateMessage) {
    linkObject = (message as DocUpdateMessage).action === 'update' ? object : (parentObject ?? object)
  } else {
    linkObject = parentObject ?? object
  }

  if (linkObject === undefined) {
    return undefined
  }

  if (person?._id === linkObject._id) {
    return undefined
  }

  const title = await getDocLinkTitle(client, linkObject._id, linkObject._class, linkObject, lang)

  const preposition = hierarchy.classHierarchyMixin(linkObject._class, activity.mixin.ActivityDoc)?.preposition
  const panelComponent = hierarchy.classHierarchyMixin(linkObject._class, view.mixin.ObjectPanel)

  return {
    title,
    preposition: preposition ?? activity.string.In,
    panelComponent: panelComponent?.component ?? view.component.EditDoc,
    object: linkObject
  }
}

export function isActivityMessage (message?: Doc): message is ActivityMessage {
  if (message === undefined) {
    return false
  }

  return getClient().getHierarchy().isDerived(message._class, activity.class.ActivityMessage)
}

export function isActivityMessageClass (_class?: Ref<Class<Doc>>): boolean {
  if (_class === undefined) {
    return false
  }

  return getClient().getHierarchy().isDerived(_class, activity.class.ActivityMessage)
}

export async function filterMessages (
  _class: Ref<Class<Doc>>,
  messages: ActivityMessage[],
  filters: ActivityMessagesFilter[],
  enabledFilters: Array<Ref<ActivityMessagesFilter>>,
  direction: ActivityDirection
): Promise<ActivityMessage[]> {
  const sortOrder = direction === ActivityDirection.Backward ? SortingOrder.Descending : SortingOrder.Ascending
  const baseComparator = (m1: ActivityMessage, m2: ActivityMessage): number =>
    sortOrder === SortingOrder.Ascending ? activityMessagesComparator(m1, m2) : activityMessagesComparator(m2, m1)

  const sorted = messages.sort((message1, message2) => {
    const isPinned1 = message1.isPinned ?? false
    const isPinned2 = message2.isPinned ?? false
    return isPinned1 === isPinned2 ? baseComparator(message1, message2) : Number(isPinned2) - Number(isPinned1)
  })

  if (filters.every((it) => enabledFilters.includes(it._id))) return sorted

  const selectedFilters = filters.filter((filter) => enabledFilters.includes(filter._id))
  const filterActions: Array<(message: ActivityMessage, _class?: Ref<Doc>) => boolean> = []
  for (const filter of selectedFilters) {
    const fltr = await getResource(filter.filter)
    filterActions.push(fltr)
  }
  return sorted.filter((message) => filterActions.some((f) => f(message, _class)))
}
