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

import { AccountUuid, BlobType, Doc, type Hierarchy, type Markup, Space } from '@hcengineering/core'
import contact, { Employee } from '@hcengineering/contact'
import activity, { ActivityMessage, AppletSnapshot, toAppletSummary } from '@hcengineering/activity'
import {
  compactNotificationMessage,
  excerptMarkup,
  isOversizedMarkup,
  NotificationMessage
} from '@hcengineering/notification'
import { Receiver, Sender, TypeMatchClient } from '@hcengineering/server-notification-resources/types'
import chunter, { ChatMessage } from '@hcengineering/chunter'
import attachment, { Attachment } from '@hcengineering/attachment'

import { Client } from '../types'
import Cache from '../cache'

// ---- Collaborators ----

/**
 * Collects unique collaborator accounts for a document, filtering by space membership
 * for private spaces and excluding already-notified accounts.
 */
export async function getCollaboratorAccounts (
  client: Client,
  cache: Cache,
  doc: Doc,
  space: Space,
  notified: AccountUuid[] = []
): Promise<AccountUuid[]> {
  const collaborators = await cache.getCollaborators(doc._id, doc._class)

  const filtered = space.private ? collaborators.filter((it) => space.members.includes(it.collaborator)) : collaborators

  const accounts = new Set(filtered.map((it) => it.collaborator))

  // Employees are always collaborators on their own documents
  if (client.hierarchy.isDerived(doc._class, contact.mixin.Employee)) {
    const employeeAccount = (doc as Employee).personUuid
    if (employeeAccount != null) {
      accounts.add(employeeAccount)
    }
  }

  return Array.from(accounts).filter((it) => !notified.includes(it))
}

// ---- Client adapters ----

/**
 * Creates a TypeMatchClient adapter from the notification service Client.
 */
export function getTypeMatchClient (client: Client): TypeMatchClient {
  return {
    hierarchy: client.hierarchy,
    modelDb: client.model,
    txFactory: client.txFactory,
    ctx: client.ctx,
    branding: client.branding ?? null,
    findAll: (_ctx, _class, query, ops) => client.findAll(_class, query, ops)
  }
}

// ---- Message helpers ----

/**
 * Strips volatile activity-only fields from an ActivityMessage,
 * producing a stable NotificationMessage snapshot.
 */

export function toNotificationMessage (message: ActivityMessage, hierarchy: Hierarchy): NotificationMessage {
  return compactNotificationMessage(message, hierarchy)
}

// An embedded mention keeps the context doc small: an oversized body goes as an excerpt.
export function capMarkup (markup: Markup): Markup {
  return isOversizedMarkup(markup) ? excerptMarkup(markup) : markup
}

export function isChatMessage (message: ActivityMessage, hierarchy: Hierarchy): message is ChatMessage {
  return hierarchy.isDerived(message._class, chunter.class.ChatMessage)
}

/**
 * Fetches blob metadata for all file attachments of a chat message.
 */
export async function getAttachments (message: ActivityMessage, client: Client): Promise<BlobType[]> {
  if (!isChatMessage(message, client.hierarchy) || (message.attachments ?? 0) === 0) {
    return []
  }

  const attachments: Attachment[] = await client.findAll(attachment.class.Attachment, { attachedTo: message._id })
  return attachments.map((it) => ({
    file: it.file,
    type: it.type,
    name: it.name,
    size: it.size,
    metadata: it.metadata
  }))
}

/**
 * The author of a message never gets notified about it. The sender resolves to an account only
 * when its SocialIdentity is already in this database, so the social id is checked as well.
 */
export function isSender (receiver: Receiver, sender: Sender): boolean {
  if (sender.account != null && receiver.account === sender.account) return true
  return receiver.socialIds.includes(sender.socialId)
}

// trustCounter: skip the query at applets=0; not for a create-tx message, whose counter is not raised yet
export async function getApplets (
  message: ActivityMessage,
  client: Client,
  options: { trustCounter?: boolean } = {}
): Promise<AppletSnapshot[]> {
  if (!isChatMessage(message, client.hierarchy)) return []
  if (options.trustCounter === true && (message.applets ?? 0) === 0) return []
  const applets = await client.findAll(activity.class.AppletInstance, { attachedTo: message._id })
  return applets.map((it) => toAppletSummary(it, client.model.findObject(it.applet)))
}
