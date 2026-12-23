//
// Copyright © 2026 Intabia Fusion Inc.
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

import core, {
  AccountUuid,
  BlobType,
  TxCreateDoc,
  TxCUD,
  TxRemoveDoc,
  TxUpdateDoc,
  TxProcessor,
  DocumentUpdate,
  Doc,
  Ref,
  SortingOrder,
  Space,
  Timestamp,
  generateId,
  groupByArray
} from '@hcengineering/core'
import activity, { ActivityMessage, Applet, AppletSnapshot, DocUpdateMessage } from '@hcengineering/activity'
import document from '@hcengineering/document'
import notification, {
  DocNotifyContext,
  NotificationIntl,
  NotificationType,
  ReadState,
  UnreadMessage,
  UnreadMessageChunk,
  isUnreadMessageId,
  isUnreadMessageChunk,
  ContextNotification,
  appendAndCollapseUnreadMessages,
  isOversizedChatMessage,
  isOversizedMarkup
} from '@hcengineering/notification'
import { truncateMessage, Sender, Receiver } from '@hcengineering/server-notification'
import { isEmptyMarkup, markupToText } from '@hcengineering/text-core'
import chunter, { ChatMessage } from '@hcengineering/chunter'

import { hasUnreadMessage } from '../utils/context'
import {
  getBaseDisplayParams,
  getCollaboratorAccounts,
  getContextRefs,
  getNotificationsByMessage,
  getMessageNotifyProviders,
  getMode,
  getNotifiedUsers,
  hasMessageNotification,
  isMuted,
  toNotificationMessage,
  hasReactionNotificationByMessage,
  getLastNotify,
  hasMentionNotificationByMessage,
  getAttachments,
  getApplets,
  getCreateContextTx,
  getPushGroup,
  isSender
} from '../utils/utils'
import { capMarkup } from '../utils/misc'
import { Client, NotificationSettings, Result, TxCache, NotifyProviders } from '../types'
import { cancelHeldPushes, pushDismissMessage } from './dismiss'
import Cache from '../cache'
import { pushNotification as _pushNotification } from './notification'
import config from '../config'
import { translate } from '@hcengineering/platform'

export async function handleMessage (
  client: Client,
  cache: Cache,
  txCache: TxCache,
  result: Result,
  tx: TxCUD<ActivityMessage>
): Promise<void> {
  if (tx._class === core.class.TxCreateDoc) {
    await handleCreateMessage(client, cache, txCache, result, tx as TxCreateDoc<ActivityMessage>)
  } else if (tx._class === core.class.TxRemoveDoc) {
    await handleRemoveMessage(client, cache, result, tx as TxRemoveDoc<ActivityMessage>)
  } else if (tx._class === core.class.TxUpdateDoc) {
    await handleUpdateMessage(client, cache, txCache, result, tx as TxUpdateDoc<ActivityMessage>)
  }
}

async function getMessageRecipientAccounts (
  client: Client,
  cache: Cache,
  doc: Doc,
  space: Space,
  message: ActivityMessage,
  result: Result
): Promise<AccountUuid[]> {
  const notified = getNotifiedUsers(result)
  const collaborators = await getCollaboratorAccounts(client, cache, doc, space, notified)

  if (
    doc._class !== document.class.Document &&
    client.hierarchy.isDerived(message._class, activity.class.DocUpdateMessage)
  ) {
    const update = message as DocUpdateMessage
    if (update.objectClass === core.class.Collaborator) {
      const account = update.objectAttributes?.collaborator as AccountUuid | undefined
      if (account != null && !collaborators.includes(account)) collaborators.push(account)
    }
  }

  return collaborators
}

async function handleCreateMessage (
  client: Client,
  cache: Cache,
  txCache: TxCache,
  result: Result,
  tx: TxCreateDoc<ActivityMessage>
): Promise<void> {
  const message = TxProcessor.createDoc2Doc(tx)

  const doc = await cache.getDoc(message.attachedTo, message.attachedToClass)
  if (doc === undefined) {
    client.ctx.warn('Document not found for message creation', {
      messageId: message._id,
      docId: message.attachedTo,
      docClass: message.attachedToClass
    })
    return
  }

  const space = await cache.getDocSpace(doc)
  if (space === undefined) {
    client.ctx.warn('Space not found for message creation', {
      messageId: message._id,
      docId: doc._id,
      docClass: doc._class
    })
    return
  }

  const readState = await cache.getDocReadState(doc._id)
  trackLatestMessage(client, result, readState, message._id, message.createdOn ?? message.modifiedOn)

  const accounts = await getMessageRecipientAccounts(client, cache, doc, space, message, result)
  if (accounts.length === 0) return

  const receivers = await cache.getReceivers(accounts)
  if (receivers.length === 0) {
    client.ctx.warn('No receivers resolved for message creation', {
      messageId: message._id,
      accounts
    })
    return
  }

  const settings = await cache.getSettings()
  const contexts = await cache.getContexts(doc._id)
  const docSettings = await cache.getDocSettings(doc._id)
  const sender = await cache.getSender(message.modifiedBy)

  const unreadMessage: UnreadMessage = {
    id: message._id,
    createdOn: message.createdOn ?? message.modifiedOn
  }
  const messageTimestamp = message.createdOn ?? message.modifiedOn

  const attachments = await getAttachments(message, client)
  // The counter of a new message is not raised yet: the lookup waits for a receiver who gets a notification.
  let applets: AppletSnapshot[] | undefined

  for (const receiver of receivers) {
    if (isSender(receiver, sender)) continue

    const readPosition = readState?.[receiver.account]
    const alreadyRead = readPosition != null && readPosition.timestamp >= messageTimestamp

    const mode = getMode(docSettings, receiver.account)

    const context = contexts.find((it) => it.user === receiver.account)
    const notifyResult = !isMuted(mode)
      ? await getMessageNotifyProviders(client, message, doc, receiver, settings, mode)
      : {}
    const type = (notifyResult[notification.providers.InboxNotificationProvider] ?? [])[0]

    if (type != null) {
      applets ??= await getApplets(message, client)
      await pushNotification(
        client,
        cache,
        receiver,
        doc,
        message,
        sender,
        alreadyRead ? undefined : unreadMessage,
        context,
        result,
        txCache,
        type,
        notifyResult,
        attachments,
        applets,
        alreadyRead,
        settings
      )
    } else if (!alreadyRead) {
      await addUnreadMessage(client, receiver, doc, unreadMessage, context, result, txCache, cache)
    }
  }
}

async function handleRemoveMessage (
  client: Client,
  cache: Cache,
  result: Result,
  tx: TxRemoveDoc<ActivityMessage>
): Promise<void> {
  if (tx.attachedTo == null) {
    client.ctx.error('Cannot remove message notification for null attachedTo', tx)
    return
  }
  if (tx.removedDoc == null) {
    client.ctx.error('Cannot process TxRemoveDoc for ActivityMessage, removedDoc is undefined', tx)
    return
  }

  const readState = await cache.getDocReadState(tx.attachedTo)
  if (readState?.latestMessageId === tx.objectId) {
    const newest = await client.findOne(
      activity.class.ActivityMessage,
      { attachedTo: tx.attachedTo },
      { sort: { createdOn: SortingOrder.Descending }, projection: { _id: 1, createdOn: 1, modifiedOn: 1 } }
    )
    trackLatestMessage(client, result, readState, newest?._id, newest?.createdOn ?? newest?.modifiedOn ?? 0, true)
  }

  const contexts = await cache.getContexts(tx.attachedTo)
  const author = await cache.getSender(tx.removedDoc.createdBy ?? tx.removedDoc.modifiedBy ?? tx.modifiedBy)

  for (const context of contexts) {
    let operations: DocumentUpdate<DocNotifyContext> = {}
    const idsToRemove: string[] = getNotificationsByMessage(context, tx.objectId).map((it) => it.id)
    // A push or a letter still waiting for this message, for a mention in it or for a reaction
    // on it, has nothing left to say.
    const gone = Array.from(new Set([tx.objectId, ...idsToRemove, ...unreadReactionIdsOf(context, tx.objectId)]))
    const cancelled = cancelHeldPushes(client, result, context, 0, gone)
    // The pushes that already reached the phone come down with the message. Only the tags: the
    // read position stays where it was, the other alerts of the chat are still unread.
    await pushDismissMessage(cache, result, context, {
      tags: pushedAbout(context, tx).filter((id) => !cancelled.has(id)),
      readUpTo: 0
    })

    if (idsToRemove.length > 0) {
      operations = {
        ...(await restoreLatestNotifications(client, context, idsToRemove))
      }
    }
    const unread = context.unreadMessages?.find((it) => isUnreadMessageId(it) && String(it.id) === String(tx.objectId))
    if (unread != null) {
      operations.$pull = {
        ...operations.$pull,
        unreadMessages: { id: tx.objectId }
      }
      if (isUnreadMessageId(unread) && unread.notified === true) {
        operations.$inc = {
          ...operations.$inc,
          unreadCount: (operations.$inc?.unreadCount ?? 0) - 1
        }
      }
    } else if (author.account !== context.user) {
      const createdOn = tx.removedDoc?.createdOn
      if (createdOn !== undefined) {
        // A copy: the cached context is updated only once the tx is applied.
        const unreadMessages = [...(context.unreadMessages ?? [])]
        const chunkIndex = unreadMessages.findIndex(
          (it) => isUnreadMessageChunk(it) && it.from <= createdOn && createdOn <= it.to
        )
        if (chunkIndex !== -1) {
          const chunk = { ...unreadMessages[chunkIndex] } as any as UnreadMessageChunk
          let decrease = 0
          if (chunk.count > 1) {
            chunk.count -= 1
            if (chunk.notifiedCount !== undefined && chunk.notifiedCount > 0) {
              chunk.notifiedCount -= 1
              decrease = 1
              if (chunk.notifiedCount === 0) {
                delete chunk.notifiedCount
              }
            }
            unreadMessages[chunkIndex] = chunk as any
          } else {
            if (chunk.notifiedCount === 1) {
              decrease = 1
            }
            unreadMessages.splice(chunkIndex, 1)
          }

          operations.unreadMessages = unreadMessages
          if (decrease > 0) {
            operations.$inc = {
              ...operations.$inc,
              unreadCount: (operations.$inc?.unreadCount ?? 0) - decrease
            }
          }
        }
      }
    }

    const matchingReactionsCount = context.unreadReactions?.filter((it) => it.attachedTo === tx.objectId).length ?? 0
    if (matchingReactionsCount > 0) {
      operations.$pull = {
        ...operations.$pull,
        unreadReactions: { attachedTo: tx.objectId }
      }
      operations.$inc = {
        ...operations.$inc,
        unreadCount: (operations.$inc?.unreadCount ?? 0) - matchingReactionsCount
      }
    }

    if (Object.keys(operations).length === 0) continue

    const updateTx = client.txFactory.createTxUpdateDoc(context._class, context.space, context._id, operations)
    const lastNotify = getLastNotify(TxProcessor.updateDoc2Doc(structuredClone(context), updateTx))

    if (lastNotify !== context.lastNotify) {
      updateTx.operations.lastNotify = lastNotify
    }
    result.updateContextTx.push(updateTx)
  }
}

// What may be on the phone: the message if notified (a chunk is a guess, a stray tag is a no-op)
// and its reactions. Mentions are taken down by the mention module.
function pushedAbout (context: DocNotifyContext, tx: TxRemoveDoc<ActivityMessage>): string[] {
  const tags: string[] = []
  const unread = context.unreadMessages?.find((it) => isUnreadMessageId(it) && it.id === tx.objectId)
  const createdOn = tx.removedDoc?.createdOn
  const pushed =
    unread !== undefined
      ? isUnreadMessageId(unread) && unread.notified === true
      : createdOn !== undefined &&
        (context.unreadMessages ?? []).some(
          (it) => isUnreadMessageChunk(it) && it.from <= createdOn && createdOn <= it.to && (it.notifiedCount ?? 0) > 0
        )
  if (pushed) tags.push(tx.objectId)
  tags.push(...unreadReactionIdsOf(context, tx.objectId))
  return tags
}

function unreadReactionIdsOf (context: DocNotifyContext, messageId: Ref<ActivityMessage>): string[] {
  return (context.unreadReactions ?? []).filter((it) => it.attachedTo === messageId).map((it) => it.id)
}

// `ReadState.latestMessage*` feed the unread anchor on the clients and the "recent direct" check
// in the chunter server plugin; a migration filled them once, this keeps them moving.
function trackLatestMessage (
  client: Client,
  result: Result,
  readState: ReadState | undefined,
  messageId: Ref<ActivityMessage> | undefined,
  timestamp: Timestamp,
  force = false
): void {
  if (readState === undefined) return
  if (!force && timestamp <= readState.latestMessageTimestamp) return
  const update = client.txFactory.createTxUpdateDoc(readState._class, readState.space, readState._id, {
    // The id column is not nullable: an empty chat keeps the old id and a zero timestamp.
    ...(messageId !== undefined ? { latestMessageId: messageId } : {}),
    latestMessageTimestamp: timestamp
  })
  // By the collection: a subscriber without the state reads its document off the tx.
  result.updateReadStateTx.push(
    client.txFactory.createTxCollectionCUD(
      readState.attachedToClass,
      readState.attachedTo,
      readState.space,
      'readStates',
      update
    ) as TxUpdateDoc<ReadState>
  )
}

async function handleUpdateMessage (
  client: Client,
  cache: Cache,
  txCache: TxCache,
  result: Result,
  tx: TxUpdateDoc<ActivityMessage>
): Promise<void> {
  const isDUM = client.hierarchy.isDerived(tx.objectClass, activity.class.DocUpdateMessage)
  if (isDUM) {
    await handleUpdateDUM(client, cache, txCache, result, tx as TxUpdateDoc<DocUpdateMessage>)
  }

  const ops = tx.operations as any
  const contentChanged =
    ops.message != null ||
    ops.attachments != null ||
    ops.$inc?.attachments != null ||
    ops.applets != null ||
    ops.$inc?.applets != null
  if (!contentChanged && !isDUM) return

  // The cache (or the DB behind it) already holds this tx: applying it again doubles $push/$inc.
  const message = await cache.getDoc(tx.objectId, tx.objectClass)
  if (message === undefined) {
    client.ctx.warn('Message not found for update', { messageId: tx.objectId, messageClass: tx.objectClass })
    return
  }

  const doc = await cache.getDoc(message.attachedTo, message.attachedToClass)
  if (doc === undefined) {
    client.ctx.warn('Document not found for message update', {
      messageId: message._id,
      docId: message.attachedTo,
      docClass: message.attachedToClass
    })
    return
  }

  const contexts = await cache.getContexts(doc._id)
  const attachments = await getAttachments(message, client)
  const applets = await getApplets(message, client, { trustCounter: true })
  for (const context of contexts) {
    // Check if the notification exists in this context before emitting update
    const ops: DocumentUpdate<DocNotifyContext> = {}

    if (hasMessageNotification(context, tx.objectId) || hasReactionNotificationByMessage(context, tx.objectId)) {
      ops.$update = {
        ...ops.$update,
        latestNotifications: {
          $query: { messageId: tx.objectId },
          $update: {
            message: toNotificationMessage(message, client.hierarchy),
            attachments,
            applets
          }
        }
      }
    }

    if (Object.keys(ops).length > 0) {
      result.updateContextTx.push(client.txFactory.createTxUpdateDoc(context._class, context.space, context._id, ops))
    }

    // A mention entry keeps its own markup and can sit next to a message entry for the same
    // message, so it is refreshed on its own, not instead of the one above.
    if (hasMentionNotificationByMessage(context, tx.objectId)) {
      result.updateContextTx.push(
        client.txFactory.createTxUpdateDoc(context._class, context.space, context._id, {
          $update: {
            latestNotifications: {
              $query: { type: 'mention', messageId: tx.objectId },
              $update: {
                markup: message.message != null ? capMarkup(message.message) : undefined,
                truncated: message.message != null && isOversizedMarkup(message.message),
                attachments,
                applets
              }
            }
          }
        })
      )
    }
  }

  const threadContexts = await cache.getContexts(message._id)

  for (const context of threadContexts) {
    result.updateContextTx.push(
      client.txFactory.createTxUpdateDoc(context._class, context.space, context._id, {
        message: toNotificationMessage(message, client.hierarchy)
      })
    )
  }
}

async function handleUpdateDUM (
  client: Client,
  cache: Cache,
  txCache: TxCache,
  result: Result,
  tx: TxUpdateDoc<DocUpdateMessage>
): Promise<void> {
  const ops = tx.operations ?? {}
  const historyChanged =
    ops.history !== undefined || ops.$push?.history !== undefined || ops.$pull?.history !== undefined

  const isCombine = ops.$push?.history !== undefined && Object.keys(ops).length === 1
  const collaborativeEdit = ops.attributeUpdates != null && 'createdOn' in ops && typeof ops.createdOn === 'number'

  if ((!historyChanged && !collaborativeEdit) || isCombine) {
    return
  }

  const message = await cache.getDoc(tx.objectId, tx.objectClass)
  if (message === undefined) return

  const doc = await cache.getDoc(message.attachedTo, message.attachedToClass)
  if (doc === undefined) return
  const isDocument = doc._class === document.class.Document
  if (!historyChanged && !isDocument) return

  const space = await cache.getDocSpace(doc)
  if (space === undefined) return

  const accounts = await getMessageRecipientAccounts(client, cache, doc, space, message, result)
  if (accounts.length === 0) return

  const receivers = await cache.getReceivers(accounts)
  if (receivers.length === 0) return

  const sender = await cache.getSender(tx.modifiedBy)
  const settings = await cache.getSettings()
  const docSettings = await cache.getDocSettings(doc._id)
  const contexts = await cache.getContexts(doc._id)
  const readState = await cache.getDocReadState(doc._id)

  const messageTimestamp = isDocument ? tx.modifiedOn : (message.createdOn ?? message.modifiedOn)
  const unreadMessage: UnreadMessage = { id: message._id, createdOn: messageTimestamp }

  for (const receiver of receivers) {
    if (isSender(receiver, sender)) continue

    const cached = contexts.find((it) => it.user === receiver.account)
    if (
      isDocument &&
      cached?.latestNotifications?.some((it) => it.id === message._id && it.createdOn >= messageTimestamp) === true
    ) {
      continue
    }

    const readPosition = readState?.[receiver.account]
    const alreadyRead = readPosition != null && readPosition.timestamp >= messageTimestamp

    const mode = getMode(docSettings, receiver.account)
    const notifyResult = !isMuted(mode)
      ? await getMessageNotifyProviders(client, message, doc, receiver, settings, mode)
      : {}
    const type = (notifyResult[notification.providers.InboxNotificationProvider] ?? [])[0]

    if (cached != null) {
      pullDUMFromContext(client, cached, tx.objectId, result)
    }
    const context = cached != null ? withoutMessage(cached, tx.objectId) : undefined

    if (type != null) {
      await pushNotification(
        client,
        cache,
        receiver,
        doc,
        message,
        sender,
        alreadyRead ? undefined : unreadMessage,
        context,
        result,
        txCache,
        type,
        notifyResult,
        [],
        [],
        alreadyRead,
        settings,
        messageTimestamp
      )
    } else if (!alreadyRead) {
      await addUnreadMessage(client, receiver, doc, unreadMessage, context, result, txCache, cache)
    }
  }
}

async function getAppletsLabel (
  client: Client,
  applets: Array<{ applet: Ref<Applet> }>,
  receiverLang: string
): Promise<string> {
  const models = client.model.findAllSync(activity.class.Applet, { _id: { $in: applets.map((it) => it.applet) } })
  const labels: string[] = []
  for (const [appletId, instances] of groupByArray(applets, (it) => it.applet).entries()) {
    const model = models.find((it) => it._id === appletId)
    if (model == null) continue
    labels.push(await translate(instances.length > 1 ? model.pluralLabel : model.label, {}, receiverLang))
  }
  return labels.length > 0 ? labels.join(', ') : await translate(activity.string.Applets, {}, receiverLang)
}

async function getMessageIntl (
  client: Client,
  txCache: TxCache,
  type: NotificationType,
  doc: Doc,
  message: ActivityMessage,
  applets: AppletSnapshot[],
  sender: Sender,
  receiver: Pick<Receiver, 'account' | 'language'>
): Promise<NotificationIntl> {
  const { hierarchy } = client
  const receiverLang = receiver.language
  const { intlParams, intlParamsNotLocalized = {} } = await getBaseDisplayParams(
    client,
    txCache,
    type,
    doc,
    sender,
    receiver
  )

  if (type.notificationMessage != null) {
    intlParamsNotLocalized.message = type.notificationMessage
  } else if (
    hierarchy.isDerived(message._class, activity.class.DocUpdateMessage) &&
    (message as DocUpdateMessage).messageIntl != null
  ) {
    const dum = message as DocUpdateMessage
    if (dum.messageIntl != null) {
      const params = { ...dum.intlParams }
      for (const [key, value] of Object.entries(dum.intlParamsNotLocalized ?? {})) {
        if (typeof value === 'string' && value.includes(':')) {
          params[key] = await translate(value, params, receiverLang)
        } else {
          params[key] = value
        }
      }
      intlParams.message = await translate(dum.messageIntl, params, receiverLang)
    }
  } else if (message.message != null && !isEmptyMarkup(message.message)) {
    intlParams.message = truncateMessage(markupToText(message.message))
  } else if (
    hierarchy.isDerived(message._class, chunter.class.ChatMessage) &&
    ((message as ChatMessage).attachments ?? 0) > 0
  ) {
    intlParamsNotLocalized.message = activity.string.SentAttachments
  } else if (applets.length > 0) {
    intlParamsNotLocalized.message = activity.string.SentApplet
    intlParams.applet = await getAppletsLabel(client, applets, receiverLang)
  } else if (
    message.forwardedMessage != null &&
    message.forwardContent?.message != null &&
    !isEmptyMarkup(message.forwardContent.message)
  ) {
    intlParams.message = truncateMessage(markupToText(message.forwardContent.message))
  } else if (message.forwardedMessage != null && (message.forwardContent?.attachments.length ?? 0) > 0) {
    intlParamsNotLocalized.message = activity.string.SentAttachments
  } else if (message.forwardedMessage != null && (message.forwardContent?.applets?.length ?? 0) > 0) {
    intlParamsNotLocalized.message = activity.string.SentApplet
    intlParams.applet = await getAppletsLabel(client, message.forwardContent?.applets ?? [], receiverLang)
  } else {
    intlParamsNotLocalized.object = hierarchy.getClass(doc._class).label
    intlParamsNotLocalized.message = activity.string.UpdatedObject
  }

  return {
    titleIntl:
      intlParams.identifier != null
        ? notification.string.CommonNotificationTitleWithIdentifier
        : notification.string.CommonNotificationTitle,
    bodyIntl: notification.string.MessageNotificationBody,
    intlParams,
    intlParamsNotLocalized
  }
}

export async function addUnreadMessage (
  client: Client,
  receiver: Receiver,
  doc: Doc,
  unreadMessage: UnreadMessage,
  context: DocNotifyContext | undefined,
  result: Result,
  txCache: TxCache,
  cache: Cache
): Promise<void> {
  if (context != null) {
    if (isUnreadMessageId(unreadMessage) && hasUnreadMessage(context, unreadMessage)) {
      // Redelivered tx: the message is already counted in this context.
      return
    }
    const { collapsed, didCollapse } = appendAndCollapseUnreadMessages(context.unreadMessages ?? [], unreadMessage)
    const operations: DocumentUpdate<DocNotifyContext> = {}
    if (didCollapse) {
      operations.unreadMessages = collapsed
    } else {
      operations.$push = {
        unreadMessages: unreadMessage
      }
    }
    // A context made before its document had a preview gets the ref with its next message, as with a notification
    if (context.preview == null) {
      const { preview } = await getContextRefs(client, cache, doc)
      if (preview != null) operations.preview = preview
    }
    const updateTx = client.txFactory.createTxUpdateDoc(context._class, context.space, context._id, operations)
    result.updateContextTx.push(updateTx)
  } else {
    const contextRefs = await getContextRefs(client, cache, doc)
    const createTx = getCreateContextTx(
      generateId(),
      doc._id,
      doc._class,
      doc.space,
      receiver,
      result,
      client.txFactory,
      contextRefs
    )
    createTx.attributes.unreadMessages = [unreadMessage]
    createTx.attributes.unreadCount = isUnreadMessageChunk(unreadMessage)
      ? (unreadMessage.notifiedCount ?? 0)
      : unreadMessage.notified === true
        ? 1
        : 0
  }
}

async function pushNotification (
  client: Client,
  cache: Cache,
  receiver: Receiver,
  doc: Doc,
  message: ActivityMessage,
  sender: Sender,
  unreadMessage: UnreadMessage | undefined,
  context: DocNotifyContext | undefined,
  result: Result,
  txCache: TxCache,
  type: NotificationType,
  notifyResult: NotifyProviders,
  attachments: BlobType[],
  applets: AppletSnapshot[],
  alreadyRead: boolean,
  settings: NotificationSettings,
  notificationTimestamp = message.createdOn ?? message.modifiedOn
): Promise<void> {
  const content = await getMessageIntl(client, txCache, type, doc, message, applets, sender, receiver)
  const contextRefs = await getContextRefs(client, cache, doc)
  const pushSubscriptions = await cache.getPushSubscriptions(receiver.account)
  await _pushNotification(client, txCache, result, context, {
    unreadMessage:
      unreadMessage == null
        ? undefined
        : {
            ...unreadMessage,
            notified: true
          },
    receiver,
    objectId: doc._id,
    objectClass: doc._class,
    objectSpace: doc.space,
    group: getPushGroup(client, message),
    contextRefs,
    notification: {
      id: message._id,
      type: 'message',
      messageId: message._id,
      intlMessage: type.notificationMessage,
      message: toNotificationMessage(message, client.hierarchy),
      truncated: isOversizedChatMessage(message) || undefined,
      attachments,
      applets,
      createdOn: notificationTimestamp,
      createdBy: message.createdBy ?? message.modifiedBy
    },
    intl: content,
    notifyProviders: notifyResult,
    pushSubscriptions,
    alreadyRead,
    settings,
    markup: (message as Partial<ChatMessage>).message
  })
}

// A copy of the context as it will be once pullDUMFromContext is applied; the cached one is untouched.
function withoutMessage (context: DocNotifyContext, objectId: Ref<ActivityMessage>): DocNotifyContext {
  const unreadMessages = context.unreadMessages ?? []
  const unread = unreadMessages.find((it) => isUnreadMessageId(it) && String(it.id) === String(objectId))
  const wasNotified = unread !== undefined && isUnreadMessageId(unread) && unread.notified === true
  return {
    ...context,
    latestNotifications: (context.latestNotifications ?? []).filter((it) => it.id !== objectId),
    unreadMessages: unreadMessages.filter((it) => it !== unread),
    unreadCount: wasNotified ? Math.max(context.unreadCount - 1, 0) : context.unreadCount
  }
}

function pullDUMFromContext (
  client: Client,
  context: DocNotifyContext,
  objectId: Ref<ActivityMessage>,
  result: Result
): void {
  const exists = hasMessageNotification(context, objectId)
  const unread = (context.unreadMessages ?? []).find(
    (it) => isUnreadMessageId(it) && String(it.id) === String(objectId)
  )

  if (exists || unread != null) {
    const updateOps: DocumentUpdate<DocNotifyContext> = { $pull: {} }
    if (exists) {
      updateOps.$pull = {
        ...updateOps.$pull,
        latestNotifications: { id: objectId }
      }
    }
    if (unread != null) {
      updateOps.$pull = {
        ...updateOps.$pull,
        unreadMessages: { id: objectId }
      }
      if (isUnreadMessageId(unread) && unread.notified === true) {
        updateOps.$inc = {
          ...updateOps.$inc,
          unreadCount: -1
        }
      }
    }

    result.updateContextTx.push(
      client.txFactory.createTxUpdateDoc(context._class, context.space, context._id, updateOps)
    )
  }
}

async function restoreLatestNotifications (
  client: Client,
  context: DocNotifyContext,
  idsToRemove: string[]
): Promise<DocumentUpdate<DocNotifyContext>> {
  const remaining = (context.latestNotifications ?? []).filter((n) => !idsToRemove.includes(n.id))
  const targetSize = config.LatestNotificationsSliceSize
  const needed = targetSize - remaining.length

  const operations: DocumentUpdate<DocNotifyContext> = {}

  if (needed <= 0) {
    if (idsToRemove.length > 0) {
      operations.$pull = {
        latestNotifications: { id: { $in: idsToRemove } }
      }
    }
    return operations
  }

  const candidates = (context.unreadMessages ?? []).filter(isUnreadMessageId).filter((it) => {
    return (
      it.notified === true &&
      !idsToRemove.includes(it.id) &&
      !remaining.some((n) => n.type !== 'common' && n.messageId === it.id)
    )
  })

  if (candidates.length === 0) {
    if (idsToRemove.length > 0) {
      operations.$pull = {
        latestNotifications: { id: { $in: idsToRemove } }
      }
    }
    return operations
  }

  candidates.sort((a, b) => b.createdOn - a.createdOn)

  const restoreCandidates = candidates.slice(0, needed)
  const restoredNotifications: ContextNotification[] = []

  const messages = await client.findAll(activity.class.ActivityMessage, {
    _id: { $in: restoreCandidates.map((it) => it.id) }
  })
  for (const message of messages) {
    restoredNotifications.push({
      id: message._id,
      type: 'message',
      messageId: message._id,
      message: toNotificationMessage(message, client.hierarchy),
      truncated: isOversizedChatMessage(message) || undefined,
      attachments: await getAttachments(message, client),
      applets: await getApplets(message, client, { trustCounter: true }),
      createdOn: message.createdOn ?? message.modifiedOn,
      createdBy: message.createdBy ?? message.modifiedBy
    })
  }

  if (restoredNotifications.length > 0) {
    const combined = [...remaining, ...restoredNotifications].sort((a, b) => b.createdOn - a.createdOn)
    operations.latestNotifications = combined.slice(0, targetSize)
  } else if (idsToRemove.length > 0) {
    operations.$pull = {
      latestNotifications: { id: { $in: idsToRemove } }
    }
  }

  return operations
}
