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

import type { WorkspaceLoginInfo } from '@hcengineering/account'
import { getClient as getAccountClient } from '@hcengineering/account-client'
import { createRestClient, type RestClient } from '@hcengineering/api-client'
import { ensureEmployee } from '@hcengineering/contact'
import {
  AccountRole,
  generateId,
  type AccountUuid,
  type AttachedDoc,
  type Class,
  type Doc,
  type MeasureContext,
  type PersonId,
  type Ref,
  type Space
} from '@hcengineering/core'
import { test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { appendFileSync } from 'node:fs'
import { type SignUpData } from '../model/common-types'
import { LocalUrl, loginByToken } from '../utils'

// Ids as strings: the suite does not depend on the chunter/activity/contact packages.
const chatMessageClass = 'chunter:class:ChatMessage' as Ref<Class<Doc>>
const chatClass = 'chunter:class:Chat' as Ref<Class<Doc>>
const threadMessageClass = 'chunter:class:ThreadMessage' as Ref<Class<Doc>>
const directMessageClass = 'chunter:class:DirectMessage' as Ref<Class<Doc>>
const channelClass = 'chunter:class:Channel' as Ref<Class<Doc>>
const reactionClass = 'activity:class:Reaction' as Ref<Class<Doc>>
const personClass = 'contact:class:Person' as Ref<Class<Doc>>
const personSpaceClass = 'contact:class:PersonSpace' as Ref<Class<Doc>>
const docNotifyContextClass = 'notification:class:DocNotifyContext' as Ref<Class<Doc>>
const readStateClass = 'notification:class:ReadState' as Ref<Class<Doc>>
const savedMessageClass = 'activity:class:SavedMessage' as Ref<Class<Doc>>
const readActionClass = 'notification:class:ReadNotificationAction' as Ref<Class<Doc>>
const docNotificationSettingClass = 'notification:class:DocNotificationSetting' as Ref<Class<Doc>>
const workspaceSpace = 'core:space:Workspace' as Ref<Space>
const spaceSpace = 'core:space:Space' as Ref<Space>

type Markup = Record<string, any>

function paragraph (content: Markup[]): string {
  return JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content }] })
}

interface ChannelDoc extends Doc {
  name: string
  members: AccountUuid[]
}

/**
 * A workspace member driven over REST instead of a second browser: a chat message is one request,
 * so a test can post dozens of them, and nothing of the other user's UI has to load.
 */
export class ChatMember {
  constructor (
    readonly client: RestClient,
    readonly account: AccountUuid,
    readonly socialId: PersonId,
    readonly name: string,
    // What a browser needs to open the workspace as this member; absent for the owner.
    readonly login?: { ws: WorkspaceLoginInfo, user: SignUpData }
  ) {}

  async findChannel (name: string): Promise<ChannelDoc> {
    const channel = await this.client.findOne(channelClass, { name } as any)
    if (channel === undefined) throw new Error(`Channel ${name} not found`)
    return channel as ChannelDoc
  }

  /** The document the "New channel" dialog creates. */
  async createChannel (name: string, members: AccountUuid[]): Promise<ChannelDoc> {
    await test.step('ChatApi.awaitPersonalSpace', async () => {
      await poll(
        async () => (await this.client.findOne(personSpaceClass, { account: this.account } as any)) !== undefined
      )
    })
    await this.client.createDoc(channelClass, spaceSpace, {
      name,
      description: '',
      private: false,
      archived: false,
      members: [this.account, ...members],
      topic: '',
      owners: [this.account]
    } as any)
    return await this.findChannel(name)
  }

  /** The document the chat UI creates for a direct with `members`; an existing one is reused. */
  async createDirect (members: AccountUuid[]): Promise<ChannelDoc> {
    const accounts = [this.account, ...members]
    const existing = (await this.client.findAll(directMessageClass, { members: { $all: accounts } } as any)).find(
      (it) => (it as ChannelDoc).members.length === accounts.length
    )
    if (existing !== undefined) return existing as ChannelDoc
    const id = await this.client.createDoc(directMessageClass, spaceSpace, {
      name: '',
      description: '',
      private: true,
      archived: false,
      members: accounts,
      type: accounts.length > 2 ? 'group' : 'person'
    } as any)
    const direct = await this.client.findOne(directMessageClass, { _id: id } as any)
    if (direct === undefined) throw new Error('Direct not found after creation')
    return direct as ChannelDoc
  }

  /** Both members and collaborators come from `members`, the same update the details panel sends. */
  async addMember (channel: ChannelDoc, account: AccountUuid): Promise<void> {
    await this.client.updateDoc(channel._class, channel.space, channel._id, { $push: { members: account } } as any)
  }

  /** Reverses addMember: a member reused across tests must leave each test's channel behind it. */
  async removeMember (channel: ChannelDoc, account: AccountUuid): Promise<void> {
    await this.client.updateDoc(channel._class, channel.space, channel._id, { $pull: { members: account } } as any)
  }

  async sendMessage (channel: ChannelDoc, text: string): Promise<Ref<Doc>> {
    return await this.send(channel, [{ type: 'text', text }])
  }

  /** A message in the chat of a document that is not a channel: a comment, in the document's space. */
  async sendComment (doc: Pick<Doc, '_id' | '_class' | 'space'>, text: string): Promise<Ref<Doc>> {
    const id = generateId<AttachedDoc>()
    await this.client.addCollection(
      chatMessageClass,
      doc.space,
      doc._id,
      doc._class,
      'comments',
      { message: paragraph([{ type: 'text', text }]) } as any,
      id
    )
    return id
  }

  async sendMention (channel: ChannelDoc, person: { _id: Ref<Doc>, name: string }, text: string): Promise<Ref<Doc>> {
    return await this.send(channel, [
      { type: 'reference', attrs: { id: person._id, label: person.name, objectclass: personClass } },
      { type: 'text', text: ' ' + text }
    ])
  }

  private async send (channel: ChannelDoc, content: Markup[]): Promise<Ref<Doc>> {
    const id = generateId<AttachedDoc>()
    await this.client.addCollection(
      chatMessageClass,
      channel._id as Ref<Space>,
      channel._id,
      channel._class,
      'messages',
      { message: paragraph(content) } as any,
      id
    )
    return id
  }

  async reply (channel: ChannelDoc, message: Ref<Doc>, text: string): Promise<Ref<Doc>> {
    const id = generateId<AttachedDoc>()
    await this.client.addCollection(
      threadMessageClass,
      channel._id as Ref<Space>,
      message,
      chatMessageClass,
      'replies',
      { message: paragraph([{ type: 'text', text }]), objectId: channel._id, objectClass: channel._class } as any,
      id
    )
    return id
  }

  /** A thread reply to a comment of a document that is not a channel, in the document's space. */
  async replyToComment (doc: Pick<Doc, '_id' | '_class' | 'space'>, message: Ref<Doc>, text: string): Promise<Ref<Doc>> {
    const id = generateId<AttachedDoc>()
    await this.client.addCollection(
      threadMessageClass,
      doc.space,
      message,
      chatMessageClass,
      'replies',
      { message: paragraph([{ type: 'text', text }]), objectId: doc._id, objectClass: doc._class } as any,
      id
    )
    return id
  }

  async removeReply (channel: ChannelDoc, message: Ref<Doc>, reply: Ref<Doc>): Promise<void> {
    await this.client.removeCollection(
      threadMessageClass,
      channel._id as Ref<Space>,
      reply as Ref<AttachedDoc>,
      message,
      chatMessageClass,
      'replies'
    )
  }

  async editReply (channel: ChannelDoc, message: Ref<Doc>, reply: Ref<Doc>, text: string): Promise<void> {
    await this.client.updateCollection(
      threadMessageClass,
      channel._id as Ref<Space>,
      reply as Ref<AttachedDoc>,
      message,
      chatMessageClass,
      'replies',
      { message: paragraph([{ type: 'text', text }]), editedOn: Date.now() } as any
    )
  }

  /** A chat or thread message as the server has it: `lastReply`, `replies`, `createdOn`. */
  async getMessage (message: Ref<Doc>): Promise<Doc & Record<string, any>> {
    const found =
      (await this.client.findOne(chatMessageClass, { _id: message } as any)) ??
      (await this.client.findOne(threadMessageClass, { _id: message } as any))
    if (found === undefined) throw new Error(`Message ${message} not found`)
    return found as Doc & Record<string, any>
  }

  /** "Save for later", as the message action does it. */
  async saveMessage (message: Ref<Doc>): Promise<void> {
    await this.client.createDoc(savedMessageClass, workspaceSpace, { attachedTo: message } as any)
  }

  async react (channel: ChannelDoc, message: Ref<Doc>, emoji: string): Promise<Ref<Doc>> {
    const id = generateId<AttachedDoc>()
    await this.client.addCollection(
      reactionClass,
      channel._id as Ref<Space>,
      message,
      chatMessageClass,
      'reactions',
      { emoji, createBy: this.socialId } as any,
      id
    )
    return id
  }

  async removeReaction (channel: ChannelDoc, message: Ref<Doc>, reaction: Ref<Doc>): Promise<void> {
    await this.client.removeCollection(
      reactionClass,
      channel._id as Ref<Space>,
      reaction as Ref<AttachedDoc>,
      message,
      chatMessageClass,
      'reactions'
    )
  }

  async editMessage (channel: ChannelDoc, message: Ref<Doc>, text: string): Promise<void> {
    await this.client.updateCollection(
      chatMessageClass,
      channel._id as Ref<Space>,
      message as Ref<AttachedDoc>,
      channel._id,
      channel._class,
      'messages',
      { message: paragraph([{ type: 'text', text }]), editedOn: Date.now() } as any
    )
  }

  async removeMessage (channel: ChannelDoc, message: Ref<Doc>): Promise<void> {
    await this.client.removeCollection(
      chatMessageClass,
      channel._id as Ref<Space>,
      message as Ref<AttachedDoc>,
      channel._id,
      channel._class,
      'messages'
    )
  }

  async findMessage (channel: ChannelDoc, text: string): Promise<Ref<Doc>> {
    const messages = await this.client.findAll(chatMessageClass, { attachedTo: channel._id } as any)
    const found = messages.find((it) => ((it as any).message as string).includes(text))
    if (found === undefined) throw new Error(`Message "${text}" not found`)
    return found._id
  }

  async findPerson (account: AccountUuid): Promise<{ _id: Ref<Doc>, name: string }> {
    const person = await this.client.findOne(personClass, { personUuid: account } as any)
    if (person === undefined) throw new Error(`Person of ${account} not found`)
    return { _id: person._id, name: (person as any).name }
  }

  /**
   * The notifications service recounts a context from the queue, a while after the read state is written.
   * `undefined` while the service has not created the context yet.
   */
  async hasUnreadContext (doc: Ref<Doc>): Promise<boolean | undefined> {
    const context: any = await this.client.findOne(docNotifyContextClass, { user: this.account, objectId: doc } as any)
    if (context === undefined) return undefined
    return (context.unreadCount ?? 0) > 0 || (context.unreadMessagesCount ?? 0) > 0
  }

  /**
   * Marks everything unread read, returns the count; unread includes setup/bot/join noise and
   * leftovers from earlier tests. `except`: channels under test, which only the UI may read.
   */
  async readEverything (except: Array<Ref<Doc>> = []): Promise<number> {
    const contexts = await this.client.findAll(docNotifyContextClass, { user: this.account } as any)
    // A thread lives in the space of its channel.
    const candidates = contexts.filter((it: any) => !except.includes(it.objectId) && !except.includes(it.objectSpace))
    // One query, not one per context: callers loop this inside a 3s toPass, and contexts pile up over a run.
    const states = await this.client.findAll(readStateClass, {
      attachedTo: { $in: candidates.map((it: any) => it.objectId) }
    } as any)
    const stateByDoc = new Map(states.map((it: any) => [it.attachedTo, it]))
    let unread = 0
    for (const context of candidates as any[]) {
      const state = stateByDoc.get(context.objectId)
      // Date.now() can tie or run ahead of the createdOn of a message sent right after (same ms, or
      // another clock), marking it read: read up to the last existing message's own createdOn.
      // Without a state there is no position to move.
      const last =
        state === undefined
          ? undefined
          : await this.client.findOne(
            'activity:class:ActivityMessage' as Ref<Class<Doc>>,
            { attachedTo: context.objectId } as any,
            { sort: { createdOn: -1 } } as any
          )
      // By the read position too: the service counts a fresh message (the bot greeting) a while after
      // the app already shows it as unread, and a counter-only pass left it there.
      const behind = last !== undefined && ((state as any)?.[this.account]?.timestamp ?? 0) < (last as any).createdOn
      if (!(context.unreadCount > 0 || context.unreadMessagesCount > 0 || behind)) continue
      unread++
      const reactionIds = (context.unreadReactions ?? []).map((it: any) => it.id)
      const commonIds = (context.unreadCommons ?? []).map((it: any) => it.id)
      const mentionIds = (context.unreadMentions ?? []).map((it: any) => it.id)
      if (reactionIds.length > 0 || commonIds.length > 0 || mentionIds.length > 0) {
        await this.client.createDoc(readActionClass, context.space, {
          attachedTo: context.objectId,
          attachedToClass: context.objectClass,
          account: this.account,
          reactionIds,
          commonIds,
          mentionIds
        } as any)
      }
      if (state === undefined) continue
      const timestamp = (last as any)?.createdOn ?? Date.now()
      await this.client.updateDoc(state._class, state.space, state._id, {
        [this.account]: { messageId: generateId(), timestamp }
      } as any)
    }
    return unread
  }

  /**
   * The member has read the channel up to its last message. By the read position and not by the
   * unread counter: the counter is 0 both after the read and before the service has counted.
   */
  async hasReadChannel (channel: ChannelDoc): Promise<boolean> {
    const last = await this.client.findOne(
      'activity:class:ActivityMessage' as Ref<Class<Doc>>,
      { attachedTo: channel._id } as any,
      { sort: { createdOn: -1 } } as any
    )
    if (last === undefined) return true
    const state = await this.client.findOne(readStateClass, { attachedTo: channel._id } as any)
    const position = (state as any)?.[this.account]
    return (position?.timestamp ?? 0) >= (last.createdOn ?? last.modifiedOn)
  }

  /**
   * The person can be found by name, which is how the mention popup looks people up: the
   * full-text index learns about a new employee a while after the workspace does.
   */
  async waitUntilSearchable (name: string): Promise<void> {
    await poll(async () => {
      const found = await this.client.searchFulltext({ query: name, classes: [personClass] }, { limit: 1 })
      return found.docs.length > 0
    })
  }

  /**
   * `chunter:class:Chat` comes from the async `OnCollaboratorAdded` trigger, which lags past a UI timeout.
   * Matched by the doc's id: an application's Chat carries its task-type class, not `recruit:class:Applicant`.
   */
  async waitForLinkedChat (ofClass: string): Promise<void> {
    // Only for a fresh workspace, where the class has exactly one doc.
    const doc = await this.client.findOne(ofClass as Ref<Class<Doc>>, {})
    if (doc === undefined) throw new Error(`no ${ofClass} to wait a chat for`)
    await poll(
      async () =>
        (await this.client.findOne(chatClass, { account: this.account, attachedTo: doc._id } as any)) !== undefined
    )
  }

  /** The per-document notification mode of this member: what "Edit notifications" sets in the UI. */
  async setNotificationMode (channel: ChannelDoc, mode: 'all' | 'mentions' | 'mute'): Promise<void> {
    const current = await this.client.findOne(docNotificationSettingClass, {
      attachedTo: channel._id,
      account: this.account
    } as any)
    if (current !== undefined) {
      await this.client.updateDoc(current._class, current.space, current._id, { mode } as any)
    } else {
      await this.client.createDoc(docNotificationSettingClass, workspaceSpace, {
        attachedTo: channel._id,
        attachedToClass: channel._class,
        account: this.account,
        mode
      } as any)
    }
  }
}

async function connect (ws: WorkspaceLoginInfo, name: string, user?: SignUpData): Promise<ChatMember> {
  return await test.step('ChatApi.connect', async () => await connectRest(ws, name, user))
}

async function connectRest (ws: WorkspaceLoginInfo, name: string, user?: SignUpData): Promise<ChatMember> {
  if (ws.token === undefined) throw new Error('No workspace token')
  const client = createRestClient(ws.endpoint, ws.workspace, ws.token)
  const account = await client.getAccount()
  return new ChatMember(
    client,
    account.uuid,
    account.primarySocialId,
    name,
    user !== undefined ? { ws, user } : undefined
  )
}

/** The owner of a workspace created through the account API (`sharedWorkspace`). */
export async function connectOwner (ws: WorkspaceLoginInfo, name: string): Promise<ChatMember> {
  return await connect(ws, name)
}

/** Signs a new user up straight into the workspace, without the invite link and the join page. */
export async function joinWorkspace (owner: WorkspaceLoginInfo, user: SignUpData): Promise<ChatMember> {
  return await test.step('ChatApi.joinWorkspace', async () => await joinWorkspaceRest(owner, user))
}

async function joinWorkspaceRest (owner: WorkspaceLoginInfo, user: SignUpData): Promise<ChatMember> {
  // `exp` is how long the invite lives, not when it ends.
  const inviteId = await test.step('ChatApi.createInvite', async () =>
    await getAccountClient(LocalUrl, owner.token).createInvite(60 * 60 * 1000, 1, AccountRole.User))
  const accounts = getAccountClient(LocalUrl)
  // Some specs create the account up front, for the join page to log in with.
  const joined = await test.step('ChatApi.signUpJoin', async () =>
    await accounts
      .signUpJoin(user.email, user.password, user.firstName, user.lastName, inviteId, owner.workspaceUrl, {
        personalData: true,
        rules: true
      })
      .catch(async () => await accounts.join(user.email, user.password, inviteId, owner.workspaceUrl)))
  const member = await connect(joined, `${user.lastName} ${user.firstName}`, user)
  await test.step('ChatApi.createEmployee', async () => {
    await createEmployee(member, joined)
  })
  // The employee joins the contacts space a moment after it is created, and a client that loads
  // before that keeps an empty list of people: no direct chat, nobody to mention.
  await test.step('ChatApi.awaitOwnerPerson', async () => {
    await poll(
      async () => (await member.client.findOne(personClass, { personUuid: owner.account } as any)) !== undefined
    )
  })
  return member
}

async function poll (condition: () => Promise<boolean>, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the workspace to catch up')
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
}

/**
 * Browser for a REST-joined member; employee already exists, so first login writes nothing.
 * A first write racing a just-joined member with no seat yet is refused - fatal error page.
 */
export async function openMemberPage (
  browser: Browser,
  member: ChatMember,
  app?: string
): Promise<{ page: Page, context: BrowserContext }> {
  return await test.step('ChatApi.openMemberPage', async () => await openMember(browser, member, app))
}

async function openMember (
  browser: Browser,
  member: ChatMember,
  app?: string
): Promise<{ page: Page, context: BrowserContext }> {
  if (member.login === undefined) throw new Error('Not a member created by joinWorkspace')
  const { ws, user } = member.login
  const accountToken = (await getAccountClient(LocalUrl).login(user.email, user.password)).token
  if (accountToken === undefined) throw new Error(`Cannot log in as ${user.email}`)
  const context = await browser.newContext()
  const page = await context.newPage()
  await loginByToken(page, accountToken, ws, app)
  return { page, context }
}

const employeeMetrics = {
  with: async (name: string, _params: unknown, op: (ctx: MeasureContext) => unknown) => {
    const started = Date.now()
    try {
      return await op(employeeMetrics)
    } finally {
      recordEmployeePhase(name, started)
    }
  }
} as unknown as MeasureContext

/**
 * What the web client does on the first login: the Person, the Employee and the social identities
 * of the account in the workspace. Without it the messages of the member are signed "System".
 */
export async function createEmployee (member: ChatMember, ws: WorkspaceLoginInfo): Promise<void> {
  const accountClient = getAccountClient(LocalUrl, ws.token)
  const account = await member.client.getAccount()
  const socialIds = await accountClient.getSocialIds()
  // The transactor learns about a new member a moment after the account service does, and until
  // then the first write of the member is Forbidden.
  // Same 4s budget as 4 x 1s, but a member that becomes writable after 200ms no longer waits a second.
  for (let attempt = 1; ; attempt++) {
    const started = Date.now()
    try {
      await ensureEmployee(employeeMetrics, account, member.client, socialIds, async () => {
        return await employeeMetrics.with('get-global-person', {}, async () => await accountClient.getPerson())
      })
      recordEmployeeAttempt(attempt, started)
      return
    } catch (err) {
      recordEmployeeAttempt(attempt, started, err)
      if (attempt === 21) throw err
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }
}

function recordEmployeePhase (name: string, started: number): void {
  recordEmployeeMeasurement(started, {
    status: 'done',
    depth: 2,
    category: 'measurement',
    title: `ChatApi.ensureEmployee ${name}`
  })
}

// A retried first write is invisible in the trace and in the step time: the failed attempt leaves
// no step behind, only a gap. One row per attempt turns "createEmployee took 1.8s" into "7 attempts,
// 6 x Forbidden" without adding steps to the report.
function recordEmployeeAttempt (attempt: number, started: number, err?: unknown): void {
  recordEmployeeMeasurement(started, {
    status: err === undefined ? 'ok' : 'retry',
    depth: 1,
    category: 'retry',
    title: `ChatApi.createEmployee attempt ${attempt}`,
    error: err === undefined ? undefined : describeError(err)
  })
}

function recordEmployeeMeasurement (
  started: number,
  measurement: {
    status: string
    depth: number
    category: string
    title: string
    error?: string
  }
): void {
  const info = test.info()
  appendFileSync(
    process.env.STEP_REPORT ?? 'step-report.ndjson',
    JSON.stringify({
      file: info.file.split('/tests/').pop(),
      test: info.title,
      retry: info.retry,
      ...measurement,
      ms: Date.now() - started,
      t: started
    }) + '\n'
  )
}

function describeError (err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 240)
  return typeof err === 'string' ? err.slice(0, 240) : 'non-error thrown'
}

/**
 * Drop-in for `getInviteLink` + `getSecondPageByInvite`: second user joins via API, browser opens
 * by token - skips the invite link and join page; employee exists before first login.
 */
export async function getSecondPageByApi (
  browser: Browser,
  owner: WorkspaceLoginInfo,
  user: SignUpData,
  app?: string
): Promise<{ page: Page, context: BrowserContext, member: ChatMember } & Disposable> {
  const member = await joinWorkspace(owner, user)
  const { page, context } = await openMemberPage(browser, member, app)
  return {
    page,
    context,
    member,
    [Symbol.dispose]: () => {
      void page
        .close()
        .finally(() => {
          void context.close().catch(() => {})
        })
        .catch(() => {})
    }
  }
}
