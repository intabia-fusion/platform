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

import core, {
  AccountRole,
  clone,
  type Doc,
  type Domain,
  type Hierarchy,
  type MeasureContext,
  type Ref,
  type SessionData,
  type Space,
  systemAccount,
  systemAccountUuid,
  type Tx,
  type TxApplyIf,
  type TxCUD,
  type TxCreateDoc,
  type TxMixin,
  TxProcessor,
  type TxUpdateDoc
} from '@hcengineering/core'
import love from '@hcengineering/love'
import { ForbiddenKind } from '@hcengineering/platform'
import {
  BaseMiddleware,
  type Middleware,
  type PipelineContext,
  SessionDataImpl,
  type TxMiddlewareResult
} from '@hcengineering/server-core'

function touchesField (ops: object, key: string): boolean {
  const matches = (field: string): boolean =>
    field === key || field.startsWith(key + '.') || key.startsWith(field + '.')
  return Object.entries(ops).some(([op, value]: [string, unknown]) => {
    if (!op.startsWith('$')) return matches(op)
    if (typeof value !== 'object' || value === null) return false
    return (
      Object.keys(value).some(matches) ||
      (op === '$rename' && Object.values(value).some((v: unknown) => typeof v === 'string' && matches(v)))
    )
  })
}

const policyFields = ['meetingAccess', 'linkVersion', 'linkId']

function collectCheckedSpaces (
  txes: Tx[],
  checkName: boolean,
  ids: Set<Ref<Space>>,
  hierarchy: Hierarchy,
  spaceDomain: Domain | undefined
): void {
  for (const tx of txes) {
    if (tx._class === core.class.TxApplyIf) {
      collectCheckedSpaces((tx as TxApplyIf).txes, checkName, ids, hierarchy, spaceDomain)
      continue
    }
    if (tx._class !== core.class.TxUpdateDoc) continue
    const update = tx as TxUpdateDoc<Doc>
    if (hierarchy.findDomain(update.objectClass) !== spaceDomain) continue
    if (
      touchesField(update.operations, 'status') ||
      touchesField(update.operations, '_class') ||
      (checkName && touchesField(update.operations, 'name')) ||
      policyFields.some((key) => touchesField(update.operations, key))
    ) {
      ids.add(update.objectId as Ref<Space>)
    }
  }
}

export class LoveMiddleware extends BaseMiddleware {
  static async create (_ctx: MeasureContext, context: PipelineContext, next?: Middleware): Promise<Middleware> {
    return new LoveMiddleware(context, next)
  }

  async tx (ctx: MeasureContext<SessionData>, txes: Tx[]): Promise<TxMiddlewareResult> {
    if (ctx.contextData.account.uuid !== systemAccountUuid && ctx.contextData.isTriggerCtx !== true) {
      const staged = new Map<Ref<Space>, Space | null>()
      const checked = new Set<Ref<Space>>()
      const hierarchy = this.context.hierarchy
      const spaceDomain = hierarchy.findDomain(core.class.Space)
      collectCheckedSpaces(txes, ctx.contextData.account.role !== AccountRole.Owner, checked, hierarchy, spaceDomain)
      for (const tx of txes) await this.checkTx(ctx, tx, staged, checked, spaceDomain)
    }
    return await this.provideTx(ctx, txes)
  }

  private async checkTx (
    ctx: MeasureContext<SessionData>,
    tx: Tx,
    staged: Map<Ref<Space>, Space | null>,
    checked: Set<Ref<Space>>,
    spaceDomain: Domain | undefined
  ): Promise<void> {
    if (tx._class === core.class.TxApplyIf) {
      const conditional = new Map(staged)
      for (const inner of (tx as TxApplyIf).txes) await this.checkTx(ctx, inner, conditional, checked, spaceDomain)
      return
    }
    if (!TxProcessor.isExtendsCUD(tx._class)) return
    const cud = tx as TxCUD<Doc>
    const update = cud._class === core.class.TxUpdateDoc ? (cud as TxUpdateDoc<Doc>).operations : undefined
    const mixin = cud._class === core.class.TxMixin ? (cud as TxMixin<Doc, Doc>) : undefined
    if (
      (mixin?.mixin === love.mixin.MeetingEventLink &&
        policyFields.some((key) => touchesField(mixin.attributes, key))) ||
      (update !== undefined &&
        policyFields.some((key) => touchesField(update, `${love.mixin.MeetingEventLink}.${key}`)))
    ) {
      throw this.forbiddenTx(
        ctx,
        ForbiddenKind.SystemOnly,
        'Only the server can change meeting status or link policy',
        cud
      )
    }
    const id = cud.objectId as Ref<Space>
    if (!checked.has(id) || mixin !== undefined) return
    const hierarchy = this.context.hierarchy
    if (hierarchy.findDomain(cud.objectClass) !== spaceDomain) return
    if (tx._class === core.class.TxRemoveDoc) {
      staged.set(id, null)
      return
    }
    let space = staged.get(id)
    if (space === undefined) {
      const systemCtx = ctx.newChild('love-lookup', {}) as MeasureContext<SessionData>
      systemCtx.contextData = new SessionDataImpl(
        systemAccount,
        ctx.contextData.sessionId,
        true,
        { targets: {}, txes: [], queue: [], sessions: {} },
        this.context.workspace,
        true,
        undefined,
        undefined,
        this.context.modelDb,
        new Map(),
        'transactor'
      )
      space = (await this.provideFindAll(systemCtx, core.class.Space, { _id: id }, { limit: 1, showArchived: true }))[0]
    }
    if (tx._class === core.class.TxCreateDoc && hierarchy.isDerived(cud.objectClass, core.class.Space)) {
      staged.set(id, space ?? TxProcessor.createDoc2Doc(tx as TxCreateDoc<Space>))
      return
    }
    if (update === undefined) return
    const status = touchesField(update, 'status')
    const classChange = touchesField(update, '_class')
    const name = touchesField(update, 'name')
    const policy = policyFields.some((key) => touchesField(update, key))
    const declaredMeeting = hierarchy.isDerived(cud.objectClass, love.class.MeetingMinutes)
    const declaredPermanent = hierarchy.isDerived(cud.objectClass, love.class.PermanentMeeting)
    const meeting = declaredMeeting || (space != null && hierarchy.isDerived(space._class, love.class.MeetingMinutes))
    const permanent =
      declaredPermanent || (space != null && hierarchy.isDerived(space._class, love.class.PermanentMeeting))
    if (
      permanent &&
      name &&
      ctx.contextData.account.role !== AccountRole.Owner &&
      space?.owners?.includes(ctx.contextData.account.uuid) !== true
    ) {
      throw this.forbiddenTx(ctx, ForbiddenKind.SpaceOwnerOnly, 'Only meeting owners can rename a meeting', cud)
    }
    if ((meeting && status) || ((meeting || permanent) && classChange) || (permanent && policy)) {
      throw this.forbiddenTx(
        ctx,
        ForbiddenKind.SystemOnly,
        'Only the server can change meeting status or link policy',
        cud
      )
    }
    if (space != null) staged.set(id, TxProcessor.updateDoc2Doc(clone(space), tx as TxUpdateDoc<Space>))
  }
}
