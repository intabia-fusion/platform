<!--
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
-->
<script lang="ts">
  import type {
    ActivityMessage,
    ActivityMessageViewType,
    DocUpdateMessage,
    DocUpdateMessageViewlet
  } from '@hcengineering/activity'
  import activity from '@hcengineering/activity'
  import { getPersonByPersonIdCb } from '@hcengineering/contact-resources'
  import type { Class, Doc, Ref, Space } from '@hcengineering/core'
  import { createQuery, getClient } from '@hcengineering/presentation'
  import type { Action } from '@hcengineering/ui'
  import { Component, ShowMore } from '@hcengineering/ui'
  import type { AttributeModel } from '@hcengineering/view'
  import { buildRemovedDoc, checkIsObjectRemoved } from '@hcengineering/view-resources'

  import ActivityMessageTemplate from '../activity-message/ActivityMessageTemplate.svelte'
  import DocUpdateMessageAttributes from './DocUpdateMessageAttributes.svelte'
  import DocUpdateMessageContent from './DocUpdateMessageContent.svelte'
  import DocUpdateMessageHeader from './DocUpdateMessageHeader.svelte'

  import {
    getAttributeModel,
    getCollectionAttribute,
    getMessageObjectQueryClass,
    hasAttributeValue,
    hasObjectValue
  } from '../../activityMessagesUtils'
  import { getIsTextType } from '../../utils'
  import type { Person } from '@hcengineering/contact'

  export let value: DocUpdateMessage
  export let doc: Doc | undefined = undefined
  export let showNotify: boolean = false
  export let isHighlighted: boolean = false
  export let isSelected: boolean = false
  export let shouldScroll: boolean = false
  export let embedded: boolean = false
  export let withActions: boolean = true
  export let showEmbedded = false
  export let hideFooter = false
  export let actions: Action[] = []
  export let skipLabel = false
  export let hoverable = true
  export let hoverStyles: 'filledHover' = 'filledHover'
  export let hideLink = false
  export let type: ActivityMessageViewType = 'default'
  export let readonly = false
  export let space: Ref<Space> | undefined = undefined
  export let timeFormat: 'time' | 'full' = 'time'
  export let onClick: (() => void) | undefined = undefined

  const client = getClient()
  const hierarchy = client.getHierarchy()

  const objectQuery = createQuery()
  const parentObjectQuery = createQuery()

  $: collectionAttribute = getCollectionAttribute(hierarchy, value.attachedToClass, value.updateCollection)
  $: clazz = hierarchy.findClass(value.objectClass) ?? hierarchy.findClass(value.attachedToClass)
  $: objectQueryClass = getMessageObjectQueryClass(hierarchy, value)

  let viewlet: DocUpdateMessageViewlet | undefined
  let attributeModel: AttributeModel | undefined = undefined
  let parentMessage: ActivityMessage | undefined = undefined
  let parentObject: Doc | undefined
  let object: Doc | undefined
  let isObjectMissing: boolean = false

  $: [viewlet] = client
    .getModel()
    .findAllSync(activity.class.DocUpdateMessageViewlet, { action: value.action, objectClass: value.objectClass })

  $: void getAttributeModel(client, value.attributeUpdates, value.objectClass).then((model) => {
    attributeModel = model
  })

  async function getParentMessage (
    _class: Ref<Class<Doc>>,
    _id: Ref<Doc>,
    space: Ref<Space>
  ): Promise<ActivityMessage | undefined> {
    if (hierarchy.isDerived(_class, activity.class.ActivityMessage)) {
      return await client.findOne(activity.class.ActivityMessage, { _id: _id as Ref<ActivityMessage>, space })
    }
  }

  $: void getParentMessage(value.attachedToClass, value.attachedTo, value.space).then((res) => {
    parentMessage = res
  })

  let person: Person | undefined
  $: if (value.createdBy !== undefined) {
    getPersonByPersonIdCb(value.createdBy, (p) => {
      person = p ?? undefined
    })
  } else {
    person = undefined
  }

  $: void loadObject(value.objectId, objectQueryClass, doc)
  $: void loadParentObject(value, parentMessage, doc)

  async function loadObject (_id: Ref<Doc>, _class: Ref<Class<Doc>>, doc?: Doc): Promise<void> {
    isObjectMissing = false
    if (doc?._id === _id) {
      object = doc
      return
    }

    if (await checkIsObjectRemoved(client, _id, _class)) {
      object = await buildRemovedDoc(client, _id, _class)
      isObjectMissing = object == null
    } else {
      objectQuery.query(_class, { _id }, (res) => {
        object = res[0]
      })
    }
  }

  async function loadParentObject (
    message: Pick<DocUpdateMessage, 'attachedTo' | 'attachedToClass' | 'objectId' | 'space'>,
    parentMessage?: Pick<ActivityMessage, 'attachedTo' | 'space' | 'attachedToClass'>,
    doc?: Doc
  ): Promise<void> {
    if (parentMessage === undefined && message.objectId === message.attachedTo) {
      return
    }

    const _id = parentMessage !== undefined ? parentMessage.attachedTo : message.attachedTo
    const _class = parentMessage !== undefined ? parentMessage.attachedToClass : message.attachedToClass
    const space = parentMessage !== undefined ? parentMessage.space : message.space

    if (doc?._id === _id) {
      parentObject = doc
      return
    }

    const isRemoved = await checkIsObjectRemoved(client, _id, client.getHierarchy().getParentClass(_class))

    if (isRemoved) {
      parentObject = await buildRemovedDoc(client, _id, _class)
      return
    }

    parentObjectQuery.query(_class, { _id, space }, (res) => {
      parentObject = res[0]
    })
  }

  // The object may legitimately have another class than the message if the doc changed class later
  // (a task type change), only the id has to match the message.
  $: if (object != null && object._id !== value.objectId) {
    object = undefined
  }

  let hasAttrValue = true
  $: if (value.attributeUpdates != null && attributeModel != null) {
    void hasAttributeValue(client, value.attributeUpdates, attributeModel._class).then((res) => {
      hasAttrValue = res
    })
  } else {
    hasAttrValue = true
  }

  $: isObjectRecord = value.action !== 'update' && value.objectId !== value.attachedTo && viewlet?.component == null
  $: isEmpty = !hasAttrValue || (isObjectRecord && isObjectMissing && !hasObjectValue(value))
  $: if (isEmpty) {
    console.error('Activity message has no value to show', value._id, value.objectClass)
  }
</script>

{#if clazz != null && !isEmpty}
  <ActivityMessageTemplate
    message={value}
    {parentMessage}
    {person}
    {showNotify}
    {isHighlighted}
    {isSelected}
    {shouldScroll}
    {embedded}
    {withActions}
    {viewlet}
    {showEmbedded}
    {hideFooter}
    {actions}
    {skipLabel}
    {hoverable}
    {hoverStyles}
    {readonly}
    type={viewlet?.label || getIsTextType(attributeModel) ? 'default' : type}
    {timeFormat}
    {onClick}
  >
    <svelte:fragment slot="header">
      <DocUpdateMessageHeader message={value} {object} {parentObject} {viewlet} {person} {attributeModel} {hideLink} />
    </svelte:fragment>
    <svelte:fragment slot="content">
      {#if viewlet?.component && object}
        <ShowMore>
          <div class="customContent">
            {#each value?.history ?? [] as msg}
              {#if value.action === 'update' || msg.objectId !== value.objectId}
                <Component
                  is={viewlet.component}
                  props={{ message: msg, _id: msg.objectId, _class: msg.objectClass, onClick }}
                />
              {/if}
            {/each}
            <Component
              is={viewlet.component}
              props={{ message: value, _id: value.objectId, _class: value.objectClass, value: object, onClick }}
            />
          </div>
        </ShowMore>
      {:else if value.action === 'create' || value.action === 'remove'}
        <ShowMore>
          <DocUpdateMessageContent
            message={value}
            {viewlet}
            {collectionAttribute}
            objectIcon={collectionAttribute?.icon ?? clazz?.icon}
          />
        </ShowMore>
      {:else if value.attributeUpdates && attributeModel}
        <DocUpdateMessageAttributes
          attributeUpdates={value.attributeUpdates}
          {attributeModel}
          {viewlet}
          {space}
          {object}
          message={value}
        />
      {/if}
    </svelte:fragment>
  </ActivityMessageTemplate>
{/if}

<style lang="scss">
  .customContent {
    display: flex;
    flex-wrap: wrap;
    column-gap: 0.625rem;
    row-gap: 0.625rem;
  }
</style>
