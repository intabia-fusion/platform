<!--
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
  import type { ButtonKind, ButtonSize } from '@hcengineering/ui'
  import { BooleanEditor } from '@hcengineering/view-resources'

  export let value: boolean | undefined
  export let onChange: (value: boolean) => void
  export let readonly = false
  export let disabled = false
  export let kind: ButtonKind = 'no-border'
  export let size: ButtonSize = 'small'
  export let justify: 'left' | 'center' = 'center'
  export let width: string | undefined = 'fit-content'
</script>

<BooleanEditor
  value={value ?? false}
  withoutUndefined
  disabled={readonly || disabled}
  {onChange}
  {kind}
  {size}
  {justify}
  {width}
/>
