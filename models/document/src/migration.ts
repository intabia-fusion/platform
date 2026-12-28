//
// Copyright © 2022-2024 Hardcore Engineering Inc.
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

import {
  DOMAIN_MODEL_TX,
  DOMAIN_TX,
  makeDocCollabId,
  type Ref,
  SortingOrder,
  groupByArray,
  type Class,
  type CollaborativeDoc,
  type Doc,
  type AccountUuid,
  type Domain
} from '@hcengineering/core'
import contact, { type Person, type SocialIdentity, type SocialIdentityRef } from '@hcengineering/contact'
import { type Document, type DocumentSnapshot, type Teamspace } from '@hcengineering/document'
import {
  migrateSpaceRanks,
  tryMigrate,
  type MigrateOperation,
  type MigrateUpdate,
  type MigrationClient,
  type MigrationDocumentQuery,
  type MigrationUpgradeClient
} from '@hcengineering/model'
import { DOMAIN_ACTIVITY } from '@hcengineering/model-activity'
import core, { DOMAIN_SPACE, getAccountUuidBySocialKey, getSocialKeyByOldAccount } from '@hcengineering/model-core'
import { type Asset } from '@hcengineering/platform'
import { makeRank } from '@hcengineering/rank'

import { loadCollabYdoc, saveCollabYdoc, yDocCopyXmlField } from '@hcengineering/collaboration'
import attachment, { DOMAIN_ATTACHMENT } from '@hcengineering/model-attachment'
import notification, { type NotificationType, type NotificationTypeSetting } from '@hcengineering/notification'
import document, { documentId, DOMAIN_DOCUMENT } from './index'

const DOMAIN_NOTIFICATION = 'notification' as Domain

async function migrateDocumentIcons (client: MigrationClient): Promise<void> {
  await client.update<Teamspace>(
    DOMAIN_SPACE,
    {
      _class: document.class.Teamspace,
      icon: 'document:icon:Library' as Asset
    },
    {
      icon: 'document:icon:Teamspace' as Asset
    }
  )

  await client.update<Document>(
    DOMAIN_DOCUMENT,
    {
      _class: document.class.Document,
      icon: 'document:icon:Library' as Asset
    },
    {
      icon: 'document:icon:Teamspace' as Asset
    }
  )
}

async function migrateTeamspaces (client: MigrationClient): Promise<void> {
  await client.update(
    DOMAIN_SPACE,
    {
      _class: document.class.Teamspace,
      type: { $exists: false }
    },
    {
      type: document.spaceType.DefaultTeamspaceType
    }
  )
}

async function migrateTeamspacesMixins (client: MigrationClient): Promise<void> {
  const oldSpaceTypeMixin = `${document.spaceType.DefaultTeamspaceType}:type:mixin`
  const newSpaceTypeMixin = document.mixin.DefaultTeamspaceTypeData

  await client.update(
    DOMAIN_MODEL_TX,
    {
      objectClass: core.class.Attribute,
      'attributes.attributeOf': oldSpaceTypeMixin
    },
    {
      'attributes.attributeOf': newSpaceTypeMixin
    }
  )

  await client.update(
    DOMAIN_SPACE,
    {
      _class: document.class.Teamspace,
      [oldSpaceTypeMixin]: { $exists: true }
    },
    {
      $rename: {
        [oldSpaceTypeMixin]: newSpaceTypeMixin
      }
    }
  )
}

async function migrateRank (client: MigrationClient): Promise<void> {
  const documents = await client.find<Document>(
    DOMAIN_DOCUMENT,
    {
      _class: document.class.Document,
      rank: { $exists: false }
    },
    { sort: { name: SortingOrder.Ascending } }
  )

  let rank = makeRank(undefined, undefined)
  const operations: { filter: MigrationDocumentQuery<Document>, update: MigrateUpdate<Document> }[] = []

  for (const doc of documents) {
    operations.push({
      filter: { _id: doc._id },
      update: { rank }
    })
    rank = makeRank(rank, undefined)
  }

  await client.bulk(DOMAIN_DOCUMENT, operations)
}

async function renameFields (client: MigrationClient): Promise<void> {
  const documents = await client.find<Document>(DOMAIN_DOCUMENT, {
    _class: document.class.Document,
    // Only the old schema has `name`; on Postgres `$rename` writes 'parent' into the attachedTo column.
    name: { $exists: true }
  })

  for (const document of documents) {
    await client.update(
      DOMAIN_DOCUMENT,
      { _id: document._id },
      {
        $rename: {
          attachedTo: 'parent',
          content: 'description',
          name: 'title'
        },
        $unset: {
          attachedToClass: '',
          collection: ''
        }
      }
    )
  }

  const spnapshots = await client.find<DocumentSnapshot>(DOMAIN_DOCUMENT, {
    _class: document.class.DocumentSnapshot,
    name: { $exists: true }
  })

  for (const snapshot of spnapshots) {
    await client.update(
      DOMAIN_DOCUMENT,
      { _id: snapshot._id },
      {
        $rename: {
          attachedTo: 'parent',
          content: 'description',
          name: 'title'
        },
        $unset: {
          attachedToClass: '',
          collection: ''
        }
      }
    )
  }
}

async function renameFieldsRevert (client: MigrationClient): Promise<void> {
  const storage = client.storageAdapter

  type ExDocument = Document & {
    description: CollaborativeDoc
  }

  const documents = await client.find<ExDocument>(DOMAIN_DOCUMENT, {
    _class: document.class.Document,
    description: { $exists: true }
  })

  for (const document of documents) {
    await client.update(
      DOMAIN_DOCUMENT,
      { _id: document._id },
      {
        $rename: {
          description: 'content'
        }
      }
    )

    try {
      const collabId = makeDocCollabId(document, 'content')
      const ydoc = await loadCollabYdoc(client.ctx, storage, client.wsIds, collabId)
      if (ydoc === undefined) {
        continue
      }

      if (!ydoc.share.has('description') || ydoc.share.has('content')) {
        continue
      }

      yDocCopyXmlField(ydoc, 'description', 'content')

      await saveCollabYdoc(client.ctx, storage, client.wsIds, collabId, ydoc)
    } catch (err) {
      client.logger.error('error document content migration', { error: err, document: document.title })
    }
  }

  const snapshots = await client.find<DocumentSnapshot>(DOMAIN_DOCUMENT, {
    _class: document.class.DocumentSnapshot,
    description: { $exists: true }
  })

  for (const snapshot of snapshots) {
    await client.update(
      DOMAIN_DOCUMENT,
      { _id: snapshot._id },
      {
        $rename: {
          description: 'content'
        }
      }
    )
  }
}

async function restoreContentField (client: MigrationClient): Promise<void> {
  const storage = client.storageAdapter

  const documents = await client.find<Document>(DOMAIN_DOCUMENT, {
    _class: document.class.Document,
    content: { $exists: true }
  })

  for (const document of documents) {
    try {
      const collabId = makeDocCollabId(document, 'content')
      const ydoc = await loadCollabYdoc(client.ctx, storage, client.wsIds, collabId)
      if (ydoc === undefined) {
        client.logger.error('document content not found', { document: document.title })
        continue
      }

      // ignore if content is already present
      if (ydoc.share.has('content') || ydoc.share.has('description')) {
        continue
      }

      if (ydoc.share.has('')) {
        yDocCopyXmlField(ydoc, '', 'content')
        if (ydoc.share.has('content')) {
          await saveCollabYdoc(client.ctx, storage, client.wsIds, collabId, ydoc)
        } else {
          client.logger.error('document content still not found', { document: document.title })
        }
      }
    } catch (err) {
      client.logger.error('error document content migration', { error: err, document: document.title })
    }
  }
}

async function migrateRanks (client: MigrationClient): Promise<void> {
  const classes = client.hierarchy.getDescendants(document.class.Teamspace)
  for (const _class of classes) {
    const spaces = await client.find<Teamspace>(DOMAIN_SPACE, { _class })
    for (const space of spaces) {
      await migrateSpaceRanks(client, DOMAIN_DOCUMENT, space)
    }
  }
}

async function migrateAccountsToSocialIds (client: MigrationClient): Promise<void> {
  const socialKeyByAccount = await getSocialKeyByOldAccount(client)

  const iterator = await client.traverse(DOMAIN_DOCUMENT, { _class: document.class.Document })

  try {
    let processed = 0
    while (true) {
      const docs = await iterator.next(200)
      if (docs === null || docs.length === 0) {
        break
      }

      const operations: { filter: MigrationDocumentQuery<Document>, update: MigrateUpdate<Document> }[] = []

      for (const doc of docs) {
        const document = doc as Document
        const newLockedBy: any =
          document.lockedBy != null ? (socialKeyByAccount[document.lockedBy] ?? document.lockedBy) : document.lockedBy

        if (newLockedBy === document.lockedBy) continue

        operations.push({
          filter: { _id: document._id },
          update: {
            lockedBy: newLockedBy
          }
        })
      }

      if (operations.length > 0) {
        await client.bulk(DOMAIN_DOCUMENT, operations)
      }

      processed += docs.length
      client.logger.log('...processed', { count: processed })
    }
  } finally {
    await iterator.close()
  }
}

async function migrateSocialIdsToGlobalAccounts (client: MigrationClient): Promise<void> {
  const accountUuidBySocialKey = new Map<string, AccountUuid | null>()

  client.logger.log('processing document lockedBy ', {})
  const iterator = await client.traverse(DOMAIN_DOCUMENT, { _class: document.class.Document })

  try {
    let processed = 0
    while (true) {
      const docs = await iterator.next(200)
      if (docs === null || docs.length === 0) {
        break
      }

      const operations: { filter: MigrationDocumentQuery<Document>, update: MigrateUpdate<Document> }[] = []

      for (const doc of docs) {
        const document = doc as Document
        const newLockedBy =
          document.lockedBy != null
            ? ((await getAccountUuidBySocialKey(client, document.lockedBy, accountUuidBySocialKey)) ??
              document.lockedBy)
            : document.lockedBy

        if (newLockedBy === document.lockedBy) continue

        operations.push({
          filter: { _id: document._id },
          update: {
            lockedBy: newLockedBy
          }
        })
      }

      if (operations.length > 0) {
        await client.bulk(DOMAIN_DOCUMENT, operations)
      }

      processed += docs.length
      client.logger.log('...processed', { count: processed })
    }
  } finally {
    await iterator.close()
  }
}

async function removeOldClasses (client: MigrationClient): Promise<void> {
  const classes = [
    'document:class:DocumentContent',
    'document:class:DocumentSnapshot',
    'document:class:DocumentVersion',
    'document:class:DocumentRequest'
  ] as Ref<Class<Doc>>[]

  for (const _class of classes) {
    await client.deleteMany(DOMAIN_DOCUMENT, { _class })
    await client.deleteMany(DOMAIN_ACTIVITY, { attachedToClass: _class })
    await client.deleteMany(DOMAIN_ACTIVITY, { objectClass: _class })
    await client.deleteMany(DOMAIN_NOTIFICATION, { attachedToClass: _class })
    await client.deleteMany(DOMAIN_TX, { objectClass: _class })
    await client.deleteMany(DOMAIN_TX, { 'tx.objectClass': _class })
  }
}

export async function mergeContentNotificationSettings (client: MigrationClient): Promise<void> {
  const _class = notification.class.NotificationTypeSetting
  const domain = client.hierarchy.getDomain(_class)
  const legacyType =
    `${notification.class.MessageNotificationType}_${document.class.Document}_content` as Ref<NotificationType>
  const canonicalType = document.ids.ContentNotification
  const legacy = { _class, type: legacyType }
  const settings = await client.find<NotificationTypeSetting>(domain, {
    _class,
    type: { $in: [canonicalType, legacyType] }
  })
  if (!settings.some((setting) => setting.type === legacyType)) return

  const identityIds = Array.from(
    new Set(settings.flatMap((setting) => (setting.createdBy == null ? [] : [setting.createdBy as SocialIdentityRef])))
  )
  const identities = await client.find<SocialIdentity>(client.hierarchy.getDomain(contact.class.SocialIdentity), {
    _class: contact.class.SocialIdentity,
    _id: { $in: identityIds }
  })
  const persons = await client.find<Person>(client.hierarchy.getDomain(contact.class.Person), {
    _id: { $in: Array.from(new Set(identities.map((identity) => identity.attachedTo))) }
  })
  const accountByPerson = new Map(persons.map((person) => [person._id, person.personUuid]))
  const ownerByIdentity = new Map(
    identities.map((identity) => [identity._id, accountByPerson.get(identity.attachedTo) ?? identity.attachedTo])
  )

  const employees = await client.find<Person>(client.hierarchy.getDomain(contact.class.Person), {
    personUuid: {
      $in: Array.from(new Set(persons.flatMap((person) => (person.personUuid == null ? [] : [person.personUuid]))))
    },
    [`${contact.mixin.Employee}.active`]: true
  })
  const employeesByAccount = groupByArray(employees, (employee): string | undefined => employee.personUuid)
  const employeeIdentities =
    employees.length === 0
      ? []
      : await client.find<SocialIdentity>(client.hierarchy.getDomain(contact.class.SocialIdentity), {
        _class: contact.class.SocialIdentity,
        attachedTo: { $in: employees.map((employee) => employee._id) }
      })
  const identitiesByEmployee = groupByArray(employeeIdentities, (identity) => identity.attachedTo)

  const groups = groupByArray(
    settings.filter((setting) => setting.createdBy != null),
    (setting) =>
      JSON.stringify([
        ownerByIdentity.get(setting.createdBy as SocialIdentityRef) ?? setting.createdBy,
        setting.attachedTo
      ])
  )
  const updates: Array<{
    filter: MigrationDocumentQuery<NotificationTypeSetting>
    update: MigrateUpdate<NotificationTypeSetting>
  }> = []
  const duplicates: Array<Ref<NotificationTypeSetting>> = []
  for (const group of groups.values()) {
    if (!group.some((setting) => setting.type === legacyType && setting.enabled)) continue

    const account = ownerByIdentity.get(group[0].createdBy as SocialIdentityRef)
    const employees = employeesByAccount.get(account) ?? []
    // Match the identities delivery uses for each employee. With no active employee, keep each identity independent.
    const scopes =
      employees.length > 0
        ? employees.map((employee) => new Set(identitiesByEmployee.get(employee._id)?.map((identity) => identity._id)))
        : Array.from(
            new Set(group.map((setting) => setting.createdBy as SocialIdentityRef)),
            (identity) => new Set([identity])
          )

    for (const socialIds of scopes) {
      const visible = group.filter((setting) => socialIds.has(setting.createdBy as SocialIdentityRef))
      const legacy = visible.find((setting) => setting.type === legacyType)
      if (legacy?.enabled !== true) continue

      const canonical = visible.filter((setting) => setting.type === canonicalType)
      const target = canonical[0] ?? legacy
      if (target.type !== canonicalType || !target.enabled) {
        updates.push({ filter: { _id: target._id }, update: { type: canonicalType, enabled: true } })
      }
      duplicates.push(...canonical.slice(1).map((setting) => setting._id))
    }
  }

  if (duplicates.length > 0) await client.deleteMany<NotificationTypeSetting>(domain, { _id: { $in: duplicates } })
  if (updates.length > 0) await client.bulk(domain, updates)
  await client.deleteMany(domain, legacy)
}

export const documentOperation: MigrateOperation = {
  async migrate (client: MigrationClient, mode): Promise<void> {
    await tryMigrate(mode, client, documentId, [
      {
        state: 'updateDocumentIcons',
        mode: 'upgrade',
        func: migrateDocumentIcons
      },
      {
        state: 'migrate-timespaces',
        mode: 'upgrade',
        func: migrateTeamspaces
      },
      {
        state: 'migrate-teamspaces-mixins',
        mode: 'upgrade',
        func: migrateTeamspacesMixins
      },
      {
        state: 'migrateRank',
        mode: 'upgrade',
        func: migrateRank
      },
      {
        state: 'renameFields',
        mode: 'upgrade',
        func: renameFields
      },
      {
        state: 'renameFieldsRevert',
        mode: 'upgrade',
        func: renameFieldsRevert
      },
      {
        state: 'restoreContentField',
        mode: 'upgrade',
        func: restoreContentField
      },
      {
        state: 'migrateRanks',
        mode: 'upgrade',
        func: migrateRanks
      },
      {
        state: 'removeOldClasses',
        mode: 'upgrade',
        func: removeOldClasses
      },
      {
        state: 'migrateEmbeddings',
        mode: 'upgrade',
        func: migrateEmbeddings
      },
      {
        state: 'accounts-to-social-ids',
        func: migrateAccountsToSocialIds
      },
      {
        state: 'migrateEmbeddingsRefs',
        mode: 'upgrade',
        func: migrateEmbeddingsRefs
      },
      {
        state: 'social-ids-to-global-accounts',
        mode: 'upgrade',
        func: migrateSocialIdsToGlobalAccounts
      },
      {
        state: 'merge-content-notification-settings',
        mode: 'upgrade',
        func: mergeContentNotificationSettings
      }
    ])
  },

  async upgrade (state: Map<string, Set<string>>, client: () => Promise<MigrationUpgradeClient>): Promise<void> {}
}

async function migrateEmbeddings (client: MigrationClient): Promise<void> {
  await client.update(
    DOMAIN_DOCUMENT,
    { _class: 'document:class:DocumentEmbedding' as Ref<Class<Doc>> },
    { _class: attachment.class.Embedding }
  )
  await client.move(DOMAIN_DOCUMENT, { _class: attachment.class.Embedding }, DOMAIN_ATTACHMENT)
}

async function migrateEmbeddingsRefs (client: MigrationClient): Promise<void> {
  const _class = 'document:class:DocumentEmbedding'

  await client.update(DOMAIN_ACTIVITY, { attachedToClass: _class }, { attachedToClass: attachment.class.Embedding })
  await client.update(DOMAIN_ACTIVITY, { objectClass: _class }, { objectClass: attachment.class.Embedding })
  await client.update(DOMAIN_NOTIFICATION, { attachedToClass: _class }, { attachedToClass: attachment.class.Embedding })
  await client.update(DOMAIN_TX, { objectClass: _class }, { objectClass: attachment.class.Embedding })
  await client.update(DOMAIN_TX, { 'tx.objectClass': _class }, { 'tx.objectClass': attachment.class.Embedding })
}
