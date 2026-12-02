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
  import type { AttributeModel } from '@hcengineering/view'
  import activity, { type DocAttributeUpdates, type DocUpdateMessageViewlet } from '@hcengineering/activity'

  import ChangeAttributesTemplate from './ChangeAttributesTemplate.svelte'
  import { getAttributeActivityPhrase } from '../../../activityMessagesUtils'

  export let viewlet: DocUpdateMessageViewlet | undefined
  export let attributeModel: AttributeModel
  export let values: DocAttributeUpdates['removed']
  export let preview = false

  $: phrase = getAttributeActivityPhrase(attributeModel, 'removed')
</script>

<ChangeAttributesTemplate {viewlet} {attributeModel} {values} {phrase} {preview} defaultIcon={activity.icon.Activity} />
