import {
  BaseMiddleware,
  type Middleware,
  type PipelineContext,
  type TxMiddlewareResult
} from '@hcengineering/server-core'
import core, {
  AccountRole,
  type Doc,
  hasAccountRole,
  Tx,
  type TxCreateDoc,
  type TxCUD,
  TxProcessor,
  type TxMixin,
  type TxUpdateDoc,
  MeasureContext,
  TxFactory,
  Ref,
  type Domain,
  type SessionData,
  AccountUuid,
  type Class,
  type DocumentQuery,
  type FindOptions,
  type FindResult,
  combineAttributes,
  type LowLevelStorage,
  systemAccountUuid,
  DOMAIN_SPACE,
  type Space
} from '@hcengineering/core'
import chunter, { Chat, type ChatMessage, type ContentReportAction, type DirectMessage } from '@hcengineering/chunter'
import contact, { PersonSpace } from '@hcengineering/contact'
import { ForbiddenKind } from '@hcengineering/platform'
import { createHash } from 'crypto'
import { LRUCache } from 'lru-cache'
import notification, { ContextNotification, DocNotifyContext } from '@hcengineering/notification'
import activity, { ActivityInfoMessage } from '@hcengineering/activity'
import aiBot from '@hcengineering/ai-bot'
import attachment from '@hcengineering/attachment'
import { followsParent, getUpdatedFields } from '@hcengineering/server-activity-resources/middleware'

export const DOMAIN_CHUNTER_DOC = 'chunter_doc' as Domain

type ChatData = Pick<Chat, '_id' | '_class' | 'space' | 'attachedTo' | 'attachedToClass'>

export class ChunterMiddleware extends BaseMiddleware {
  private readonly hiddenChats = new Map<Ref<Doc>, ChatData[]>()
  private readonly archivedChannels = new LRUCache<Ref<Space>, boolean>({ max: 1000 })
  private readonly archivedUpdates = new Map<Ref<Space>, number>()
  private archivedVersion = 0

  static async create (ctx: MeasureContext, context: PipelineContext, next?: Middleware): Promise<Middleware> {
    return new ChunterMiddleware(context, next)
  }

  async tx (ctx: MeasureContext<SessionData>, txes: Tx[]): Promise<TxMiddlewareResult> {
    const { hierarchy } = this.context
    const factory = new TxFactory(core.account.System, true)

    for (const _tx of txes) {
      if (!TxProcessor.isExtendsCUD(_tx._class)) continue
      const tx = _tx as TxCUD<Doc>
      if (tx._class === core.class.TxUpdateDoc && hierarchy.findDomain(tx.objectClass) === DOMAIN_SPACE) {
        await this.onSpaceUpdate(ctx, tx as TxUpdateDoc<Space>)
      } else if (tx._class === core.class.TxCreateDoc) {
        await this.onArchivedChannelPost(ctx, tx)
      }
      if (
        _tx._class === core.class.TxCreateDoc &&
        hierarchy.isDerived(tx.objectClass, notification.class.DocNotifyContext)
      ) {
        const tx = _tx as TxCreateDoc<DocNotifyContext>
        const context = TxProcessor.createDoc2Doc(tx)
        if (context.unreadMessages.length === 0 || context.latestNotifications.length === 0) continue

        const chats = await this.getHiddenChats(context.objectId)

        const ttxes = this.getUnhideChatsTx(factory, context.objectId, chats)
        if (ttxes.length > 0) {
          await this.context.derived?.tx(ctx, ttxes)
        }
      }

      if (
        _tx._class === core.class.TxUpdateDoc &&
        hierarchy.isDerived(tx.objectClass, notification.class.DocNotifyContext)
      ) {
        const tx = _tx as TxUpdateDoc<DocNotifyContext>
        const pushedNotifications: ContextNotification[] = combineAttributes(
          [tx.operations],
          'latestNotifications',
          '$push',
          '$each'
        )
        if (pushedNotifications.length === 0) continue
        const messageNotification = pushedNotifications.filter((it) => it.type === 'message')[0]
        if (messageNotification == null) continue

        const chats = await this.getHiddenChats(messageNotification.message.attachedTo)

        const ttxes = this.getUnhideChatsTx(factory, messageNotification.message.attachedTo, chats)
        if (ttxes.length > 0) {
          await this.context.derived?.tx(ctx, ttxes)
        }
      }

      if (hierarchy.isDerived(tx.objectClass, activity.class.ActivityInfoMessage)) {
        await this.onInfoMessage(ctx, tx as TxCUD<ActivityInfoMessage>)
      }
      if (hierarchy.findDomain(tx.objectClass) === hierarchy.findDomain(chunter.class.ChatMessage)) {
        await this.onMessageChange(ctx, tx, txes)
      }
      if (
        _tx._class === core.class.TxCreateDoc &&
        hierarchy.isDerived(tx.objectClass, chunter.class.ContentReportAction)
      ) {
        await this.onReportAction(ctx, _tx as TxCreateDoc<ContentReportAction>)
      }
      if (
        _tx._class === core.class.TxCreateDoc &&
        this.context.hierarchy.isDerived(tx.objectClass, chunter.class.DirectMessage)
      ) {
        await this.onDirectCreate(ctx, _tx as TxCreateDoc<DirectMessage>)
      }

      if (
        _tx._class === core.class.TxUpdateDoc &&
        this.context.hierarchy.isDerived(tx.objectClass, chunter.class.DirectMessage)
      ) {
        await this.onDirectUpdate(ctx, _tx as TxUpdateDoc<DirectMessage>)
      }

      if (_tx._class === core.class.TxCreateDoc && hierarchy.isDerived(tx.objectClass, chunter.class.Chat)) {
        const createTx = _tx as TxCreateDoc<Chat>
        const chat = TxProcessor.createDoc2Doc(createTx)

        if (chat.attachedTo == null) {
          this.throwForbidden(ctx, _tx, 'A chat must be attached to a document')
          continue
        }

        if (chat.hidden) {
          const current = this.hiddenChats.get(chat.attachedTo)
          if (current != null) current.push(chat)
        }
      }

      if (_tx._class === core.class.TxUpdateDoc && hierarchy.isDerived(tx.objectClass, chunter.class.Chat)) {
        const updateTx = _tx as TxUpdateDoc<Chat>
        if (updateTx.attachedTo == null || updateTx.attachedToClass == null) {
          this.throwForbidden(ctx, _tx, 'A chat must be attached to a document')
          continue
        }

        const hidden = updateTx.operations.hidden
        if (hidden === true) {
          const current = this.hiddenChats.get(updateTx.attachedTo)
          if (current != null) {
            current.push({
              _id: updateTx.objectId,
              _class: updateTx.objectClass,
              space: updateTx.objectSpace as Ref<PersonSpace>,
              attachedTo: updateTx.attachedTo,
              attachedToClass: updateTx.attachedToClass
            })
          }
        } else if (hidden === false) {
          const current = this.hiddenChats.get(updateTx.attachedTo)
          if (current == null) continue
          this.hiddenChats.set(
            updateTx.attachedTo,
            current.filter((chat) => chat._id !== updateTx.objectId)
          )
        }
      }
    }

    const updating = txes
      .filter(
        (tx) =>
          tx._class === core.class.TxUpdateDoc &&
          hierarchy.findDomain((tx as TxUpdateDoc<Space>).objectClass) === DOMAIN_SPACE &&
          getUpdatedFields((tx as TxUpdateDoc<Space>).operations).includes('archived')
      )
      .map((tx) => (tx as TxUpdateDoc<Space>).objectId)
    if (updating.length > 0) this.archivedVersion++
    for (const id of updating) {
      this.archivedUpdates.set(id, (this.archivedUpdates.get(id) ?? 0) + 1)
      this.archivedChannels.delete(id)
    }
    try {
      return await this.provideTx(ctx, txes)
    } finally {
      if (updating.length > 0) this.archivedVersion++
      for (const id of updating) {
        const pending = (this.archivedUpdates.get(id) ?? 1) - 1
        if (pending === 0) this.archivedUpdates.delete(id)
        else this.archivedUpdates.set(id, pending)
        this.archivedChannels.delete(id)
      }
    }
  }

  async findAll<T extends Doc>(
    ctx: MeasureContext,
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Promise<FindResult<T>> {
    const { hierarchy } = this.context
    if (hierarchy.isDerived(_class, chunter.class.DirectMessage)) {
      if (query?.$search != null && query.$search !== '' && !query.$search.startsWith('*')) {
        query.$search = query.$search.startsWith('*') ? query.$search : '*' + query.$search
      }
    }

    return await this.provideFindAll(ctx, _class, query, options)
  }

  private getUnhideChatsTx (factory: TxFactory, attachedTo: Ref<Doc>, chats: ChatData[]): Tx[] {
    this.hiddenChats.set(attachedTo, [])
    return chats.map((chat) => {
      const updateTx = factory.createTxUpdateDoc(chat._class, chat.space, chat._id, { hidden: false })
      return factory.createTxCollectionCUD(chat.attachedToClass, chat.attachedTo, chat.space, 'chats', updateTx)
    })
  }

  private async getHiddenChats (doc: Ref<Doc>): Promise<ChatData[]> {
    if (this.hiddenChats.has(doc)) return this.hiddenChats.get(doc) ?? []

    const chats =
      (await this.context.lowLevelStorage?.rawFindAll<Chat>(DOMAIN_CHUNTER_DOC, { hidden: true, attachedTo: doc })) ??
      []
    this.hiddenChats.set(doc, chats)

    return chats
  }

  private async onInfoMessage (ctx: MeasureContext<SessionData>, tx: TxCUD<ActivityInfoMessage>): Promise<void> {
    if (ctx.contextData.isTriggerCtx === true || ctx.contextData.account.uuid === systemAccountUuid) return
    if (tx._class === core.class.TxCreateDoc) {
      const doc = TxProcessor.createDoc2Doc(tx as TxCreateDoc<ActivityInfoMessage>)
      if (doc.message !== chunter.string.ContentReport) return
      this.throwForbidden(ctx, tx, 'Content report messages are created by the system only')
    }
    if (tx._class === core.class.TxUpdateDoc) {
      const update = tx as TxUpdateDoc<ActivityInfoMessage>
      if (update.operations.message === chunter.string.ContentReport) {
        this.throwForbidden(ctx, tx, 'Content report messages are created by the system only')
      }
      const current = (await this.findAll(ctx, activity.class.ActivityInfoMessage, { _id: update.objectId }))[0]
      if (current?.message === chunter.string.ContentReport) {
        this.throwForbidden(ctx, tx, 'Content report messages are created by the system only')
      }
    }
  }

  private async onMessageChange (ctx: MeasureContext<SessionData>, tx: TxCUD<Doc>, batch: Tx[]): Promise<void> {
    if (ctx.contextData.isTriggerCtx === true || ctx.contextData.account.uuid === systemAccountUuid) return
    if (tx._class === core.class.TxUpdateDoc) {
      await this.onMessageUpdate(ctx, tx as TxUpdateDoc<Doc>, batch)
    } else if (tx._class === core.class.TxRemoveDoc) {
      await this.onMessageRemove(ctx, tx)
    } else if (tx._class === core.class.TxMixin) {
      this.onMessageMixin(ctx, tx as TxMixin<Doc, Doc>)
    }
  }

  private async onMessageUpdate (ctx: MeasureContext<SessionData>, tx: TxUpdateDoc<Doc>, batch: Tx[]): Promise<void> {
    const fields = getUpdatedFields(tx.operations)
    if (fields.some((it) => ['createdBy', 'createdOn'].includes(it))) {
      this.throwForbidden(ctx, tx, 'Message authorship cannot be changed', ForbiddenKind.SystemOnly)
    }

    if (this.isMaintainer(ctx)) return

    if (fields.every((it) => ['isPinned', 'resolved'].includes(it))) return

    const message = await this.findStoredMessage(tx.objectId)
    if (message == null || this.isAuthor(ctx, message) || this.isAiProposal(message)) return
    if (followsParent(this.context.hierarchy, tx, message, batch)) return

    this.throwForbidden(ctx, tx, 'Only the author can edit a message', ForbiddenKind.AuthorOnly)
  }

  private async onMessageRemove (ctx: MeasureContext<SessionData>, tx: TxCUD<Doc>): Promise<void> {
    if (this.isMaintainer(ctx)) return
    const message = await this.findStoredMessage(tx.objectId)
    if (message != null && !this.isAuthor(ctx, message)) {
      this.throwForbidden(ctx, tx, 'Only the author can delete a message', ForbiddenKind.AuthorOnly)
    }
  }

  private onMessageMixin (ctx: MeasureContext<SessionData>, tx: TxMixin<Doc, Doc>): void {
    if (!this.context.hierarchy.isMixin(tx.mixin)) {
      this.throwForbidden(ctx, tx, 'Unknown mixin', ForbiddenKind.SystemOnly)
    }
  }

  private isAuthor (ctx: MeasureContext<SessionData>, message: ChatMessage): boolean {
    return ctx.contextData.account.socialIds.includes(message.createdBy ?? message.modifiedBy)
  }

  private isAiProposal (message: ChatMessage): boolean {
    return [aiBot.class.AIEditProposalMessage, aiBot.class.AITaskProposalMessage].some((it) =>
      this.context.hierarchy.isDerived(message._class, it)
    )
  }

  private isMaintainer (ctx: MeasureContext<SessionData>): boolean {
    return hasAccountRole(ctx.contextData.account, AccountRole.Maintainer)
  }

  // Without the session's space filter: a message the sender cannot read is still someone's to protect.
  private async findStoredMessage (_id: Ref<Doc>): Promise<ChatMessage | undefined> {
    const { hierarchy, lowLevelStorage } = this.context
    const domain = hierarchy.getDomain(chunter.class.ChatMessage)
    const query = { _id: _id as Ref<ChatMessage> }
    const doc = (await (lowLevelStorage as LowLevelStorage).rawFindAll<ChatMessage>(domain, query, { limit: 1 }))[0]
    // The domain keeps other activity messages too, such as document updates.
    return doc != null && hierarchy.isDerived(doc._class, chunter.class.ChatMessage) ? doc : undefined
  }

  private async onReportAction (ctx: MeasureContext<SessionData>, tx: TxCreateDoc<ContentReportAction>): Promise<void> {
    const account = ctx.contextData.account
    if (account.uuid === systemAccountUuid) return
    const configs = await this.findAll(ctx, core.class.Configuration, { _id: chunter.ids.ContentReportsConfiguration })
    if (!configs.some((it) => it.enabled)) {
      this.throwForbidden(ctx, tx, 'Content reports are disabled in this workspace')
    }
    const space = (await this.findAll(ctx, contact.class.PersonSpace, { _id: tx.objectSpace as Ref<PersonSpace> }))[0]
    if (space?.account !== account.uuid) {
      this.throwForbidden(ctx, tx, 'Content reports can only be filed from your own personal space')
    }
  }

  private isUserTx (ctx: MeasureContext<SessionData>): boolean {
    return ctx.contextData.isTriggerCtx !== true && ctx.contextData.account.uuid !== systemAccountUuid
  }

  private async isArchivedChannel (_id: Ref<Space>): Promise<boolean> {
    const cached = this.archivedChannels.get(_id)
    if (cached != null && !this.archivedUpdates.has(_id)) return cached
    const version = this.archivedVersion
    const storage = this.context.lowLevelStorage as LowLevelStorage
    const space = (await storage.rawFindAll<Space>(DOMAIN_SPACE, { _id, archived: true }, { limit: 1 }))[0]
    const archived = space != null && this.context.hierarchy.isDerived(space._class, chunter.class.Channel)
    if (version === this.archivedVersion && !this.archivedUpdates.has(_id)) this.archivedChannels.set(_id, archived)
    return archived
  }

  // An archived channel takes no new messages and no files
  private async onArchivedChannelPost (ctx: MeasureContext<SessionData>, tx: TxCUD<Doc>): Promise<void> {
    const { hierarchy } = this.context
    const domain = hierarchy.findDomain(tx.objectClass)
    const posts = [
      activity.class.ActivityMessage,
      attachment.class.Attachment,
      activity.class.AppletInstance,
      activity.class.Reaction
    ]
    if (!this.isUserTx(ctx) || !posts.some((it) => hierarchy.findDomain(it) === domain)) return
    if (await this.isArchivedChannel(tx.objectSpace)) {
      this.throwForbidden(ctx, tx, 'An archived channel is read-only')
    }
  }

  private async onSpaceUpdate (ctx: MeasureContext<SessionData>, tx: TxUpdateDoc<Space>): Promise<void> {
    if (!getUpdatedFields(tx.operations).includes('archived')) return
    if (!this.isUserTx(ctx)) return

    const storage = this.context.lowLevelStorage as LowLevelStorage
    const space = (await storage.rawFindAll<Space>(DOMAIN_SPACE, { _id: tx.objectId }, { limit: 1 }))[0]
    const isChannel = space != null && this.context.hierarchy.isDerived(space._class, chunter.class.Channel)
    const account = ctx.contextData.account
    const isOwner = account.role === AccountRole.Owner || (space?.owners ?? []).includes(account.uuid)
    if (isChannel && !isOwner) {
      this.throwForbidden(ctx, tx, 'Only an owner archives or restores a channel', ForbiddenKind.SpaceOwnerOnly)
    }
  }

  private async onDirectCreate (ctx: MeasureContext<SessionData>, tx: TxCreateDoc<DirectMessage>): Promise<void> {
    const account = ctx.contextData.account

    tx.objectSpace = core.space.Space
    tx.attributes.archived = false
    tx.attributes.autoJoin = false
    tx.attributes.private = true
    if (account.uuid !== systemAccountUuid && ctx.contextData.isTriggerCtx !== true) {
      tx.attributes.members = Array.from(new Set([...tx.attributes.members, account.uuid]))
    }
    tx.attributes.type = tx.attributes.members.length > 2 ? 'group' : 'person'

    delete tx.attributes.referenceId

    if (tx.attributes.members.length <= 2) {
      const referenceId = getMembersHash(tx.attributes.members)

      const direct = await this.findAll(
        ctx,
        chunter.class.DirectMessage,
        { referenceId },
        { showArchived: true, limit: 1 }
      )
      if (direct.length > 0) {
        this.throwForbidden(ctx, tx, 'A direct message with these members already exists')
      }
      tx.attributes.referenceId = referenceId
    }
  }

  private async onDirectUpdate (ctx: MeasureContext<SessionData>, tx: TxUpdateDoc<DirectMessage>): Promise<void> {
    if (tx.operations.referenceId != null) {
      this.throwForbidden(ctx, tx, 'Direct message referenceId cannot be changed')
    }
    if (tx.operations?.$unset?.referenceId != null) {
      this.throwForbidden(ctx, tx, 'Direct message referenceId cannot be changed')
    }
    if (tx.operations.archived === true) {
      this.throwForbidden(ctx, tx, 'Direct message cannot be archived')
    }
    if (tx.operations.private != null) {
      this.throwForbidden(ctx, tx, 'Direct message privacy cannot be changed')
    }
    if (tx.operations?.$unset?.private != null) {
      this.throwForbidden(ctx, tx, 'Direct message privacy cannot be changed')
    }
    if (tx.operations.type != null) {
      this.throwForbidden(ctx, tx, 'Direct message type cannot be changed')
    }
    if (tx.operations?.$unset?.type != null) {
      this.throwForbidden(ctx, tx, 'Direct message type cannot be changed')
    }

    const hasMembersUpdates =
      tx.operations.members != null ||
      tx.operations.$unset?.members != null ||
      tx.operations.$pull?.members != null ||
      tx.operations.$push?.members != null

    if (!hasMembersUpdates) return

    const direct = (await this.findAll(ctx, chunter.class.DirectMessage, { _id: tx.objectId }))[0]
    if (direct?.referenceId != null || direct.type === 'person') {
      this.throwForbidden(ctx, tx, 'Members of a one-to-one direct message cannot be changed')
    }
  }

  private throwForbidden (
    ctx: MeasureContext<SessionData>,
    tx: Tx,
    message: string,
    kind = ForbiddenKind.DirectMessage
  ): void {
    throw this.forbiddenTx(ctx, kind, message, tx)
  }
}

function getMembersHash (uuids: AccountUuid[]): string | undefined {
  if (uuids.length === 0) return undefined

  return createHash('sha256').update(uuids.slice().sort().join('|')).digest().toString('base64url')
}
