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
  import type { Ref } from '@hcengineering/core'
  import { IconWithEmoji, createQuery } from '@hcengineering/presentation'
  import type { Project } from '@hcengineering/tracker'
  import { Icon, getPaletteColorDef, getPlatformColorForTextDef, themeStore } from '@hcengineering/ui'
  import tracker from '../../plugin'
  import view from '@hcengineering/view'

  export let value: [Ref<Project>, Ref<Project>[]][]

  const projectsQuery = createQuery()

  let projects: Project[] = []

  $: projectsQuery.query(tracker.class.Project, { _id: { $in: value.map(([_, values]) => values[0]) } }, (res) => {
    projects = res
  })
  $: selected = value.flatMap(([_, ids]) => projects.filter((project) => project._id === ids[0]))
</script>

<div class="flex-presenter flex-gap-1-5 project-filter" title={selected.map((project) => project.name).join(', ')}>
  {#each selected.slice(0, 1) as project}
    {@const icon = project.icon === view.ids.IconWithEmoji ? IconWithEmoji : (project.icon ?? tracker.icon.Home)}
    {@const iconProps =
      project.icon === view.ids.IconWithEmoji
        ? { icon: project.color }
        : {
            fill:
              getPaletteColorDef(project.color, $themeStore.dark)?.icon ??
              getPlatformColorForTextDef(project.name ?? '', $themeStore.dark).icon
          }}
    <Icon {icon} {iconProps} size="small" />
    <span class="project-name">{project.name}</span>
  {/each}
  {#if selected.length > 1}
    <div>
      +{selected.length - 1}
    </div>
  {/if}
</div>

<style lang="scss">
  .project-filter {
    min-width: 0;
    max-width: 14rem;
  }
  .project-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
