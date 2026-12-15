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

import { Buffer } from 'buffer'
import core, {
  TxProcessor,
  TxFactory,
  type TxCreateDoc,
  toFindResult,
  type Class,
  type Doc,
  type MeasureContext,
  type Ref,
  type SessionData,
  type Tx,
  type TxCUD,
  type TxUpdateDoc,
  type AttachedDoc,
  type DocumentQuery,
  type FindOptions,
  type Space
} from '@hcengineering/core'
import guest, { getPublicLinkSpace, type PublicLink } from '@hcengineering/guest'
import { PublicFileAccessClient, type PublicFileAccessState } from '@hcengineering/datalake'
import { getMetadata } from '@hcengineering/platform'
import serverCore, {
  BaseMiddleware,
  type Middleware,
  type MiddlewareCreator,
  type PipelineContext,
  type TxMiddlewareResult
} from '@hcengineering/server-core'
import { generateToken } from '@hcengineering/server-token'
import { systemAccountUuid } from '@hcengineering/core'
import { collectPublicFiles } from './publicFiles'
import { syncPublicFiles } from './publicFileSync'

/** Enabled by the pipeline when the primary STORAGE_CONFIG backend is Datalake. */
export class PublicFileMiddleware extends BaseMiddleware {
  private readonly client: PublicFileAccessClient
  private linkCreations = 0

  constructor (context: PipelineContext, next: Middleware | undefined, endpoint: string) {
    super(context, next)
    this.client = new PublicFileAccessClient(
      endpoint,
      generateToken(systemAccountUuid, undefined, { service: 'public-file-access' })
    )
  }

  private async sourceFiles (ctx: MeasureContext, link: PublicLink | undefined): Promise<string[] | undefined> {
    const { hierarchy, storageAdapter, workspace } = this.context
    if (link?.attachedToClass === undefined || !hierarchy.hasClass(link.attachedToClass)) return undefined
    const [doc] = await this.find(link.attachedToClass, { _id: link.attachedTo })
    if (doc === undefined || getPublicLinkSpace(hierarchy, doc) !== link.space) return undefined
    return await collectPublicFiles(
      {
        getHierarchy: () => hierarchy,
        findAll: async <T extends Doc>(clazz: Ref<Class<T>>, query: DocumentQuery<T>) =>
          toFindResult(await this.find(clazz, query))
      },
      doc,
      async (snapshot) => {
        if (storageAdapter === undefined) throw new Error('Missing storage adapter')
        return Buffer.concat(await storageAdapter.read(ctx, workspace, snapshot)).toString()
      },
      { filesUrl: getMetadata(serverCore.metadata.FilesUrl), workspace: workspace.uuid }
    )
  }

  static create (endpoint: string): MiddlewareCreator {
    return async (_ctx, context, next) => {
      if (!context.hierarchy.hasClass(guest.class.PublicLink)) {
        if (next === undefined) throw new Error('Missing middleware after public file synchronization')
        return next
      }
      return new PublicFileMiddleware(context, next, endpoint)
    }
  }

  private get workStorage (): NonNullable<PipelineContext['lowLevelStorage']> {
    if (this.context.lowLevelStorage === undefined) throw new Error('Missing low-level storage')
    return this.context.lowLevelStorage
  }

  private async find<T extends Doc>(
    _class: Ref<Class<T>>,
    query: DocumentQuery<T>,
    options?: FindOptions<T>
  ): Promise<T[]> {
    const h = this.context.hierarchy
    const filter = h.isMixin(_class) ? { [_class]: { $exists: true } } : { _class: { $in: h.getDescendants(_class) } }
    const scoped: DocumentQuery<T> = { ...query, ...filter }
    return await this.workStorage.rawFindAll(h.getDomain(_class), scoped, options)
  }

  private async affected (txes: Tx[], retire: Set<string>, storedDocs: Map<Tx, Doc | undefined>): Promise<Set<string>> {
    const ids = new Set<string>()
    for (const outer of txes) {
      const tx = outer as TxCUD<Doc>
      if (!TxProcessor.isExtendsCUD(tx._class)) continue
      if (tx.objectClass === guest.class.PublicLink) {
        if (tx._class === core.class.TxRemoveDoc) {
          ids.add(tx.objectId)
          retire.add(tx.objectId)
        } else if (tx._class === core.class.TxUpdateDoc) {
          const fields = Object.keys((tx as TxUpdateDoc<PublicLink>).operations)
          // The URL trigger only fills in the token for a link already registered on create.
          if (fields.some((field) => field !== 'url')) ids.add(tx.objectId)
        }
        continue
      }
      const h = this.context.hierarchy
      const refs = new Set([tx.objectId])
      // Inspect the stored class; objectClass may name a base/sibling class in the same domain.
      if (!storedDocs.has(tx)) {
        const [stored] = await this.workStorage.rawFindAll<Doc>(h.getDomain(tx.objectClass), { _id: tx.objectId })
        storedDocs.set(tx, stored)
      }
      const stored = storedDocs.get(tx)
      const actual = stored?._class ?? tx.objectClass
      const carriesFiles = [...h.getAllAttributes(actual)].some(
        ([, attr]) =>
          attr.type._class === core.class.TypeBlob ||
          (attr.type._class === core.class.RefTo && (attr.type as any).to === core.class.Blob)
      )
      if (carriesFiles && h.isDerived(actual, core.class.AttachedDoc)) {
        if (stored !== undefined) {
          const child = stored as AttachedDoc
          refs.add(child.attachedTo)
          if (tx._class === core.class.TxUpdateDoc) {
            const updated = { ...child }
            TxProcessor.applyUpdate(updated, (tx as TxUpdateDoc<AttachedDoc>).operations)
            refs.add(updated.attachedTo)
          }
        }
        if (tx._class === core.class.TxCreateDoc) {
          refs.add((TxProcessor.createDoc2Doc(tx as any) as AttachedDoc).attachedTo)
        }
      }
      const contactChanged = ['contact:class:Person', 'contact:class:SocialIdentity'].some(
        (clazz) => h.hasClass(clazz as Ref<Class<Doc>>) && h.isDerived(actual, clazz as Ref<Class<Doc>>)
      )
      const links = await this.find(guest.class.PublicLink, { attachedTo: { $in: [...refs] } })
      const operations = tx._class === core.class.TxUpdateDoc ? (tx as TxUpdateDoc<Doc>).operations : undefined
      const contactFilesChanged =
        operations === undefined ||
        Object.keys(operations).some((field) => ['avatar', 'attachedTo', '$set', '$unset'].includes(field))
      if (contactChanged && contactFilesChanged) links.push(...(await this.contactLinks(actual, tx.objectId)))
      if (h.isDerived(actual, core.class.Space)) {
        links.push(...(await this.find(guest.class.PublicLink, { space: tx.objectId as Ref<Space> })))
      }
      if (links.length === 0) continue
      let target: Doc | undefined = stored
      if (tx._class === core.class.TxRemoveDoc) target = undefined
      if (stored !== undefined && tx._class === core.class.TxUpdateDoc) {
        target = { ...stored }
        TxProcessor.applyUpdate(target, (tx as TxUpdateDoc<Doc>).operations)
      }
      for (const link of links) {
        ids.add(link._id)
        if (
          stored?._id === link.attachedTo &&
          link.attachedToClass !== undefined &&
          h.hasClass(link.attachedToClass) &&
          h.isDerived(stored._class, link.attachedToClass) &&
          (target === undefined || getPublicLinkSpace(h, target) !== link.space)
        ) {
          retire.add(link._id)
        }
      }
    }
    return ids
  }

  private async contactLinks (actual: Ref<Class<Doc>>, id: Ref<Doc>): Promise<PublicLink[]> {
    const h = this.context.hierarchy
    const person = 'contact:class:Person' as Ref<Class<Doc>>
    const identity = 'contact:class:SocialIdentity' as Ref<Class<Doc>>
    const personChanged = h.hasClass(person) && h.isDerived(actual, person)
    const socialIds = new Set<string>(personChanged ? [] : [id])
    if (personChanged && h.hasClass(identity)) {
      for (const social of await this.find(identity, { attachedTo: id } as any)) socialIds.add(social._id)
    }
    const links = await this.find(guest.class.PublicLink, {})
    const classes = new Map<Ref<Class<Doc>>, PublicLink[]>()
    for (const link of links) {
      if (link.attachedToClass === undefined || !h.hasClass(link.attachedToClass)) continue
      const group = classes.get(link.attachedToClass) ?? []
      group.push(link)
      classes.set(link.attachedToClass, group)
    }
    const result: PublicLink[] = []
    for (const [clazz, group] of classes) {
      const targets = new Set<string>()
      for (const doc of await this.find(clazz, { _id: { $in: group.map((link) => link.attachedTo) } })) {
        let affected =
          (doc.createdBy !== undefined && socialIds.has(doc.createdBy)) ||
          (doc.modifiedBy !== undefined && socialIds.has(doc.modifiedBy))
        if (personChanged) {
          for (const [name, attr] of h.getAllAttributes(doc._class)) {
            const type = attr.type._class === core.class.ArrOf ? (attr.type as any).of : attr.type
            if (type._class !== core.class.RefTo || !h.isDerived(type.to, person)) continue
            const value = (doc as unknown as Record<string, unknown>)[name]
            if (value === id || (Array.isArray(value) && value.includes(id))) affected = true
          }
        }
        if (affected) targets.add(doc._id)
      }
      result.push(...group.filter((link) => targets.has(link.attachedTo)))
    }
    return result
  }

  override async tx (ctx: MeasureContext<SessionData>, txes: Tx[]): Promise<TxMiddlewareResult> {
    const workspace = this.context.workspace.uuid
    const retire = new Set<string>()
    const storedDocs = new Map<Tx, Doc | undefined>()
    const linkCreations = this.linkCreations
    const links = await this.affected(txes, retire, storedDocs)
    const documentChanged = txes.some((tx) => (tx as TxCUD<Doc>).objectClass !== guest.class.PublicLink)
    const states = new Map<string, PublicFileAccessState>()
    if (documentChanged) {
      // Do not save while the registry is already unavailable. The final sync
      // still reports failures that happen after this check and the write.
      for (const id of links) {
        states.set(id, await this.client.state(workspace, id))
      }
    }
    let created = false
    let result: TxMiddlewareResult
    const restricted = new Set<string>()
    try {
      for (const id of retire) {
        await syncPublicFiles(this.client, workspace, id, async () => [], true, states.get(id))
        restricted.add(id)
      }
      for (const tx of txes as Array<TxCUD<Doc>>) {
        if (tx.objectClass !== guest.class.PublicLink || tx._class !== core.class.TxCreateDoc) continue
        const link = TxProcessor.createDoc2Doc(tx as TxCreateDoc<PublicLink>)
        const files = await this.sourceFiles(ctx, link)
        if (files === undefined) throw new Error('Invalid public link target')
        // A new id starts at revision one. An existing or retired id cannot be overwritten.
        await this.client.replace(workspace, link._id, 1, files)
        restricted.add(link._id)
        links.add(link._id)
        created = true
      }

      result = await this.provideTx(ctx, txes).finally(() => {
        if (created) this.linkCreations++
      })
    } catch (error) {
      // A downstream failure may happen either before or after the storage write.
      const recoveryErrors: unknown[] = []
      for (const id of restricted) {
        try {
          await syncPublicFiles(
            this.client,
            workspace,
            id,
            async () => {
              const [link] = await this.find(guest.class.PublicLink, { _id: id as Ref<PublicLink> })
              return await this.sourceFiles(ctx, link)
            },
            true
          )
        } catch (recoveryError) {
          recoveryErrors.push(recoveryError)
        }
      }
      if (recoveryErrors.length > 0) {
        throw new AggregateError([error, ...recoveryErrors], 'Document write and public file recovery failed')
      }
      throw error
    }

    if (documentChanged && linkCreations !== this.linkCreations) {
      // A publication may have appeared after the first lookup while this write was in flight.
      for (const id of await this.affected(txes, retire, storedDocs)) links.add(id)
    }
    for (const id of links) {
      const readLink = async (): Promise<PublicLink | undefined> =>
        (await this.find(guest.class.PublicLink, { _id: id as Ref<PublicLink> }))[0]
      const revoked = await syncPublicFiles(
        this.client,
        workspace,
        id,
        async () => await this.sourceFiles(ctx, await readLink()),
        documentChanged,
        retire.has(id) ? undefined : states.get(id)
      )
      if (!revoked) continue
      const link = await readLink()
      if (link === undefined) continue
      const derived = this.context.derived ?? this.nextTx
      if (derived === undefined) throw new Error('Missing pipeline for retiring public link')
      const remove = new TxFactory(core.account.System, true).createTxRemoveDoc(link._class, link.space, link._id)
      await derived.tx(ctx, [remove])
    }
    return result
  }
}
