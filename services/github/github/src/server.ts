//
// Copyright © 2021, 2023 Hardcore Engineering Inc.
// Copyright © 2026 Intabia Fusion.
//
//

import { Ref } from '@hcengineering/core'
import type { Metadata, Plugin, Resource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import { TodoDoneTester } from '@hcengineering/time'
import type { GithubProject } from './index'

/**
 * @public
 */
export const serverGithubId = 'server-github' as Plugin

/**
 * @public
 */
export default plugin(serverGithubId, {
  trigger: {
    OnProjectChanges: '' as Resource<unknown>,
    OnProjectRemove: '' as Resource<unknown>,
    OnGithubBroadcast: '' as Resource<unknown>
  },
  functions: {
    TodoDoneTester: '' as Resource<TodoDoneTester>
  },
  metadata: {
    GithubProjects: '' as Metadata<Set<Ref<GithubProject>>>
  }
})
