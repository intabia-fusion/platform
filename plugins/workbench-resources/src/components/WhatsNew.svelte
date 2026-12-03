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
  import { getCurrentAccount } from '@hcengineering/core'
  import { getMetadata } from '@hcengineering/platform'
  import presentation from '@hcengineering/presentation'
  import { NotificationPosition, notificationsStore, showPopup, type PopupResult } from '@hcengineering/ui'
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { markReleaseHandled, normalizeRelease, observeRelease, readReleaseState, saveReleaseState } from '../whatsNew'
  import { loadPublishedReleaseNotes } from '../releaseNotesSource'
  import { releaseNotes } from '../workbench'
  import WhatsNewDialog from './WhatsNewDialog.svelte'
  import WhatsNewToast from './WhatsNewToast.svelte'

  onMount(() => {
    const version = normalizeRelease(getMetadata(presentation.metadata.FrontVersion))
    if (version === undefined) return

    const frontUrl = getMetadata(presentation.metadata.FrontUrl) ?? window.location.origin
    const key = `workbench:release-notes:${getCurrentAccount().uuid}`
    const { state } = observeRelease(readReleaseState(key), version)
    saveReleaseState(key, state)

    let active = true
    let popup: PopupResult | undefined
    let notificationId: string | undefined
    const group = `${key}:${version}`

    void loadPublishedReleaseNotes(frontUrl, version)
      .then((notes) => {
        if (!active || notes?.version !== version || !Object.values(notes.sections).some((items) => items.length > 0)) {
          return
        }

        releaseNotes.set(notes)
        if (!observeRelease(readReleaseState(key), version).pending) return

        const shownVersion = version
        function showNotes (): void {
          popup = showPopup(WhatsNewDialog, { notes }, 'center', () => {
            markReleaseHandled(key, shownVersion)
          })
        }

        if (notes.featured === true) {
          showNotes()
        } else {
          notificationsStore.addNotification({
            id: group,
            group,
            title: '',
            position: NotificationPosition.BottomLeft,
            component: WhatsNewToast,
            params: {
              version,
              open: showNotes,
              shown: () => {
                markReleaseHandled(key, version)
              }
            },
            closeTimeout: 10000
          })
          notificationId = get(notificationsStore).find((notification) => notification.group === group)?.id
        }
      })
      .catch(() => {
        // Keep the release pending for the next Workbench session.
      })

    return () => {
      active = false
      popup?.close()
      if (notificationId !== undefined) notificationsStore.removeNotification(notificationId)
      releaseNotes.set(undefined)
    }
  })
</script>
