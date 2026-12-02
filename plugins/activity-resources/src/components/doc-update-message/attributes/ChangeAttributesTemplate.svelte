<!--
// Copyright © 2023 Hardcore Engineering Inc.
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
  import type { Asset } from '@hcengineering/platform'
  import ui, { type AnyComponent, Icon, Component } from '@hcengineering/ui'
  import { ObjectPresenter } from '@hcengineering/view-resources'
  import { getClient } from '@hcengineering/presentation'
  import core, { type ArrOf, type Doc, type PropertyType, type Ref, type Space } from '@hcengineering/core'
  import view, { type AttributeModel } from '@hcengineering/view'
  import type { DocAttributeUpdates, DocUpdateMessageViewlet } from '@hcengineering/activity'

  import { type ActivityPhrase, type AttributeValue, getAttributeValues } from '../../../activityMessagesUtils'
  import ActivityIntlTemplate from '../ActivityIntlTemplate.svelte'

  type Values = DocAttributeUpdates['set' | 'added' | 'removed']
  export let viewlet: DocUpdateMessageViewlet | undefined
  export let attributeModel: AttributeModel
  export let values: Values
  export let phrase: ActivityPhrase
  export let defaultIcon: Asset = ui.icon.PencilLine
  export let preview = false
  export let space: Ref<Space> | undefined = undefined

  const client = getClient()
  const hierarchy = client.getHierarchy()

  let attributeValues: AttributeValue[] | Doc[] = []

  $: void getAttributeValues(client, values, attributeModel._class).then((result) => {
    attributeValues = result
  })

  function isDoc (value: unknown): value is Doc {
    return value != null && typeof value === 'object'
  }

  function getActivityPresenter (value: unknown): AnyComponent | undefined {
    if (!isDoc(value) || !hierarchy.hasClass(value._class)) return undefined
    return hierarchy.classHierarchyMixin(value._class, view.mixin.ActivityAttributePresenter)?.presenter
  }

  // A multiselect of an enum is listed with dots, as its editor shows it.
  $: attrType = attributeModel.attribute?.type as ArrOf<PropertyType> | undefined
  $: isEnumArray = attrType?._class === core.class.ArrOf && attrType.of?._class === core.class.EnumOf

  $: viewletConfig = viewlet?.config?.[attributeModel.key]
  $: _icon = viewletConfig?.icon ?? attributeModel.attribute?.icon ?? attributeModel.icon ?? defaultIcon
  $: first = attributeValues[0]
  $: _space = space ?? (isDoc(first) ? first.space : undefined)
</script>

<div class="content overflow-label" class:preview>
  <span class="mr-1">
    {#if viewletConfig?.iconPresenter}
      <Component
        is={viewletConfig?.iconPresenter}
        props={{ value: attributeValues[0], space: _space, size: 'small' }}
      />
    {:else if attributeModel?.attribute?.iconComponent != null && attributeValues.length > 0}
      <Component
        is={attributeModel.attribute.iconComponent}
        props={{ value: attributeValues[0], size: 'small', space: _space }}
        showLoading={false}
      />
    {:else}
      <Icon icon={_icon} size="small" />
    {/if}
  </span>

  <ActivityIntlTemplate template={phrase.template} attrLabel={phrase.attrLabel} count={values.length}>
    {#each attributeValues as value, index}
      {@const activityPresenter = getActivityPresenter(value)}
      <span class="strong overflow-label" class:value={activityPresenter == null}>
        {#if activityPresenter != null}
          <Component is={activityPresenter} props={{ value }} />
        {:else if isDoc(value)}
          <ObjectPresenter {value} shouldShowAvatar={false} accent />
        {:else}
          <svelte:component
            this={attributeModel.presenter}
            {value}
            shouldShowAvatar={false}
            accent
            kind="list-header"
            readonly
            size="small"
          />
        {/if}
      </span>
      {#if index < attributeValues.length - 1 && activityPresenter == null}
        {#if isEnumArray}<span class="dot" />{:else}<span class="comma">,</span>{/if}
      {/if}
    {/each}
  </ActivityIntlTemplate>
</div>

<style lang="scss">
  .content {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem;
    color: var(--global-primary-TextColor);

    &.preview {
      flex-wrap: nowrap;
    }
  }

  .value {
    font-weight: 500;
  }

  .comma {
    margin-left: -0.25rem;
  }

  .dot {
    flex-shrink: 0;
    width: 0.25rem;
    height: 0.25rem;
    margin: 0 0.125rem;
    background-color: var(--dark-color);
    border-radius: 50%;
  }
</style>
