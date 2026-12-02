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
  import type { DocUpdateMessageHistory, DocUpdateMessageViewlet } from '@hcengineering/activity'
  import type { Class, Doc, PersonId, Ref, Space, TxCreateDoc } from '@hcengineering/core'
  import core, { generateId, Timestamp, TxProcessor } from '@hcengineering/core'
  import { getClient } from '@hcengineering/presentation'
  import type { AnyComponent } from '@hcengineering/ui'
  import { Component } from '@hcengineering/ui'
  import type { ObjectPanel } from '@hcengineering/view'
  import view from '@hcengineering/view'
  import { buildRemovedDoc, DocNavLink, getDocTitle, isAttachedDoc } from '@hcengineering/view-resources'
  import contact from '@hcengineering/contact'

  export let message: DocUpdateMessageHistory
  export let space: Ref<Space>
  export let createdBy: PersonId
  export let viewlet: DocUpdateMessageViewlet | undefined
  export let doc: Doc | undefined
  export let preview = false
  export let separated = false

  const client = getClient()
  const hierarchy = client.getHierarchy()

  let object: Doc | undefined = undefined
  let isRemoved = false

  $: objectPanel = hierarchy.hasClass(message.objectClass)
    ? hierarchy.classHierarchyMixin(message.objectClass, view.mixin.ObjectPanel)
    : undefined
  $: objectPresenter = hierarchy.hasClass(message.objectClass)
    ? hierarchy.classHierarchyMixin(message.objectClass, view.mixin.ObjectPresenter)
    : undefined
  $: activityPresenter = hierarchy.hasClass(message.objectClass)
    ? hierarchy.classHierarchyMixin(message.objectClass, view.mixin.ActivityAttributePresenter)
    : undefined
  $: clazz = hierarchy.findClass(message.objectClass)
  $: isCollaborator =
    hierarchy.hasClass(message.objectClass) && hierarchy.isDerived(message.objectClass, core.class.Collaborator)
  $: hasTitle = message.objectTitle != null && message.objectTitle !== ''
  $: hasAttributes = message.objectAttributes != null

  async function getValue (object: Doc, clazz?: Class<Doc>): Promise<string | undefined> {
    if (clazz?.titleKey != null && clazz.titleKey !== '') {
      return (object as any)[clazz.titleKey] ?? ''
    }

    return (await getDocTitle(client, object._id, object._class, object)) ?? ''
  }

  function buildObject (message: DocUpdateMessageHistory): Doc | undefined {
    if (message.objectAttributes == null) return undefined

    const createTx: TxCreateDoc<Doc> = {
      _id: generateId(),
      _class: core.class.TxCreateDoc,
      space: core.space.Workspace,
      objectId: message.objectId,
      objectClass: message.objectClass,
      objectSpace: space,
      attributes: message.objectAttributes ?? {},
      modifiedBy: createdBy,
      modifiedOn: message.createdOn
    }

    return TxProcessor.createDoc2Doc(createTx)
  }

  async function loadObject (_id: Ref<Doc>, _class: Ref<Class<Doc>>, doc?: Doc): Promise<void> {
    if (doc != null) {
      object = doc
      isRemoved = false
      return
    }

    isRemoved = true
    object = buildObject(message) ?? (await buildRemovedDoc(client, _id, _class))
  }

  $: void loadObject(message.objectId, message.objectClass, doc)

  function getPanelComponent (object: Doc, objectPanel?: ObjectPanel): AnyComponent {
    if (objectPanel !== undefined) {
      return objectPanel.component
    }

    if (isAttachedDoc(object)) {
      return view.component.AttachedDocPanel
    }

    return view.component.EditDoc
  }
</script>

{#if activityPresenter && object}
  <Component is={activityPresenter.presenter} props={{ value: object, disabled: message.action === 'remove' }} />
  {#if separated}<span class="ml-1" />{/if}
{:else if isRemoved && hasTitle && !hasAttributes}
  <span class="valueLink" class:plain={isCollaborator} class:separated>
    <DocNavLink
      object={undefined}
      disabled={true}
      colorInherit
      component={objectPanel?.component ?? view.component.EditDoc}
      shrink={1}>{message.objectTitle}</DocNavLink
    >{#if separated},{/if}
  </span>
{:else if object}
  {#await getValue(object, clazz) then value}
    {#if value !== ''}
      <span class="valueLink" class:separated>
        <DocNavLink
          {object}
          colorInherit
          disabled={message.action === 'remove'}
          component={getPanelComponent(object, objectPanel)}
          shrink={0}
        >
          <span class="overflow-label select-text"
            >{value}{#if separated},{/if}</span
          >
        </DocNavLink>
      </span>
    {:else if objectPresenter}
      <Component
        is={objectPresenter.presenter}
        disabled={message.action === 'remove'}
        props={{
          value: object,
          accent: true,
          shouldShowAvatar:
            hierarchy.isDerived(message.objectClass, core.class.Collaborator) ||
            hierarchy.isDerived(message.objectClass, contact.class.Person),
          preview,
          showPreview: message.action === 'create'
        }}
      />
      {#if separated}<span class="ml-1" />{/if}
    {/if}
  {/await}
{/if}

<style lang="scss">
  .valueLink {
    font-weight: 500;
    color: var(--global-primary-LinkColor);

    &.separated {
      margin-right: 0.375rem;
    }

    &.plain {
      color: var(--global-primary-TextColor);
    }
  }
</style>
