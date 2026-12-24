//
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

import contact from '@hcengineering/contact'
import document from '@hcengineering/document'
import type { MigrationClient } from '@hcengineering/model'
import notification from '@hcengineering/notification'
import { mergeContentNotificationSettings } from '../migration'

const canonicalType = document.ids.ContentNotification
const legacyType = `${notification.class.MessageNotificationType}_${document.class.Document}_content`
const inbox = notification.providers.InboxNotificationProvider
const push = notification.providers.PushNotificationProvider
const _class = notification.class.NotificationTypeSetting

describe('document content notification migration', () => {
  it.each([true, false])(
    'preserves active employee delivery only when legacy Push is visible: %s',
    async (hasActiveSetting) => {
      const rows = [
        { _id: 'old-inbox', type: legacyType, attachedTo: inbox, createdBy: 'alice', enabled: true },
        { _id: 'duplicate-old-inbox', type: legacyType, attachedTo: inbox, createdBy: 'alice', enabled: true },
        { _id: 'old-push', type: legacyType, attachedTo: push, createdBy: 'alice', enabled: true },
        { _id: 'current-push', type: canonicalType, attachedTo: push, createdBy: 'alice-second-id', enabled: false },
        { _id: 'duplicate-current-push', type: canonicalType, attachedTo: push, createdBy: 'alice', enabled: false },
        { _id: 'current-inbox-disabled', type: canonicalType, attachedTo: inbox, createdBy: 'bob', enabled: false },
        { _id: 'old-inbox-disabled', type: legacyType, attachedTo: inbox, createdBy: 'charlie', enabled: false },
        { _id: 'other', type: 'title', attachedTo: inbox, createdBy: 'alice', enabled: true }
      ].map((row) => ({ ...row, _class }))

      if (!hasActiveSetting) {
        const legacy = rows.find((row) => row._id === 'old-push')
        if (legacy !== undefined) legacy.createdBy = 'alice-second-id'
      }

      const bulk = jest.fn(async (_, updates) => {
        for (const { filter, update } of updates) {
          const row = rows.find((it) => it._id === filter._id)
          if (row !== undefined) Object.assign(row, update)
        }
      })
      const client = {
        hierarchy: { getDomain: (cls: string) => cls },
        find: async (domain: unknown, query: { _class?: string, type?: { $in: string[] }, [key: string]: unknown }) => {
          if (domain === contact.class.SocialIdentity) {
            return [
              { _id: 'alice', attachedTo: 'alice-person' },
              { _id: 'alice-second-id', attachedTo: 'alice-second-person' }
            ]
          }
          if (domain === contact.class.Person) {
            const active = { _id: 'alice-person', personUuid: 'alice-account' }
            if (query[`${contact.mixin.Employee}.active`] === true) return [active]
            return [{ _id: 'alice-second-person', personUuid: 'alice-account' }, active]
          }
          return rows.filter((it) => it._class === query._class && query.type?.$in.includes(it.type) === true)
        },
        bulk,
        deleteMany: async (_: unknown, query: { _class?: string, type?: string, _id?: { $in: string[] } }) => {
          for (const row of rows.filter(
            (it) => query._id?.$in.includes(it._id) ?? (it._class === query._class && it.type === query.type)
          )) {
            rows.splice(rows.indexOf(row), 1)
          }
        }
      } as unknown as MigrationClient

      await mergeContentNotificationSettings(client)
      await mergeContentNotificationSettings(client)

      expect(rows).toHaveLength(5)
      expect(rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ _id: 'old-inbox', type: canonicalType, enabled: true }),
          expect.objectContaining({
            type: canonicalType,
            attachedTo: push,
            createdBy: 'alice',
            enabled: hasActiveSetting
          }),
          expect.objectContaining({ _id: 'current-inbox-disabled', type: canonicalType, enabled: false }),
          expect.objectContaining({ _id: 'other', type: 'title', enabled: true })
        ])
      )
      const receiverSocialIds = ['alice']
      const visiblePush = rows.find(
        (row) => row.type === canonicalType && row.attachedTo === push && receiverSocialIds.includes(row.createdBy)
      )
      expect(visiblePush?.enabled).toBe(hasActiveSetting)
      expect(bulk).toHaveBeenCalledTimes(1)
    }
  )
})
