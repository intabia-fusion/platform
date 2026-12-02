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
  import { Icon } from '@hcengineering/ui'
  import type { Asset } from '@hcengineering/platform'
  import type { DocUpdateMessage, DocUpdateMessageHistory, DocUpdateMessageViewlet } from '@hcengineering/activity'
  import activity from '@hcengineering/activity'
  import { createQuery, getClient, IconWithEmoji } from '@hcengineering/presentation'
  import type { AttachedDoc, Attribute, Collection, Doc } from '@hcengineering/core'
  import view from '@hcengineering/view'

  import ActivityIntlTemplate from './ActivityIntlTemplate.svelte'
  import DocUpdateMessageObjectValue from './DocUpdateMessageObjectValue.svelte'
  import { getMessageObjectQueryClass, getObjectActivityPhrase } from '../../activityMessagesUtils'

  export let message: DocUpdateMessage
  export let viewlet: DocUpdateMessageViewlet | undefined
  export let collectionAttribute: Attribute<Collection<AttachedDoc>> | undefined
  export let objectIcon: Asset | undefined
  export let preview = false

  const client = getClient()
  const hierarchy = client.getHierarchy()
  const objectsQuery = createQuery()

  const isOwn = message.objectId === message.attachedTo

  let valueMessages: DocUpdateMessageHistory[] = []
  let objects: Doc[] = []

  $: valueMessages = message.history?.length && !isOwn ? message.history : [message as DocUpdateMessageHistory]

  $: objectsQuery.query(
    getMessageObjectQueryClass(hierarchy, message),
    { _id: { $in: valueMessages.map((it) => it.objectId) } },
    (res) => {
      objects = res
    }
  )

  $: layout = hierarchy.hasClass(message.objectClass)
    ? hierarchy.classHierarchyMixin(message.objectClass, activity.mixin.ActivityObjectConfig, (it) => it.layout != null)
      ?.layout
    : undefined
  // Removed objects are gone and have no tile, their names fit one line.
  $: isTiles = layout === 'tiles' && !preview && message.action !== 'remove'
  $: isList = layout === 'column' && !preview && valueMessages.length > 1
  $: isColumn = isTiles || isList
  $: _icon = viewlet?.icon ?? objectIcon ?? activity.icon.Activity
  $: clazz = hierarchy.findClass(message.objectClass)
  $: phrase = getObjectActivityPhrase(hierarchy, message, collectionAttribute)
</script>

{#if isColumn}
  <span class="content column no-word-wrap flex-wrap">
    <span class="label flex-gap-1 no-word-wrap" class:h-10={isTiles}>
      <span class="icon mr-1">
        <Icon
          icon={_icon === view.ids.IconWithEmoji ? IconWithEmoji : _icon}
          iconProps={_icon === view.ids.IconWithEmoji ? { color: clazz?.color ?? 0 } : {}}
          size="small"
        />
      </span>
      <!-- The values go under the phrase, so its value stays empty. -->
      <ActivityIntlTemplate template={phrase.template} attrLabel={phrase.attrLabel} count={valueMessages.length} />
    </span>
    <!-- The gap alone spaces the tiles: a spacer element wrapped to the start of a row and shifted it. -->
    <span class="content no-word-wrap flex-wrap" class:tiles={isTiles} class:rows={isList}>
      {#each valueMessages as valueMessage}
        <DocUpdateMessageObjectValue
          message={valueMessage}
          space={message.space}
          createdBy={message.createdBy ?? message.modifiedBy}
          {viewlet}
          {preview}
          doc={objects.find((it) => it._id === valueMessage.objectId)}
        />
      {/each}
    </span>
  </span>
{:else}
  <div class="content overflow-label" class:preview>
    <span class="mr-1">
      <Icon
        icon={_icon === view.ids.IconWithEmoji ? IconWithEmoji : _icon}
        iconProps={_icon === view.ids.IconWithEmoji ? { icon: clazz?.color ?? 0 } : {}}
        size="small"
      />
    </span>
    <ActivityIntlTemplate template={phrase.template} attrLabel={phrase.attrLabel} count={valueMessages.length}>
      <span class="overflow-label values" class:preview>
        {#each valueMessages as valueMessage, index}
          <DocUpdateMessageObjectValue
            message={valueMessage}
            space={message.space}
            createdBy={message.createdBy ?? message.modifiedBy}
            {viewlet}
            {preview}
            doc={objects.find((it) => it._id === valueMessage.objectId)}
            separated={index < valueMessages.length - 1}
          />
        {/each}
      </span>
    </ActivityIntlTemplate>
  </div>
{/if}

<style lang="scss">
  .content {
    display: flex;
    gap: 0.25rem;
    align-items: center;
    flex-wrap: wrap;
    color: var(--global-primary-TextColor);

    &.column {
      align-items: start;
      flex-direction: column;
    }

    &.preview {
      flex-wrap: nowrap;
    }
  }

  .label {
    display: flex;
    align-items: center;
  }

  .values {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    row-gap: 0.5rem;

    &.preview {
      flex-wrap: nowrap;
    }
  }

  .tiles {
    gap: 0.5rem;
  }

  .rows {
    flex-direction: column;
    align-items: start;
    padding-left: 1.5rem;
  }
</style>
