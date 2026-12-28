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
  AccountUuid,
  Doc,
  Ref,
  Space,
  TxCreateDoc,
  TxRemoveDoc,
  TxUpdateDoc,
  PersonId
} from '@hcengineering/core'
import activity, { ActivityMessage, DocUpdateMessage } from '@hcengineering/activity'
import document from '@hcengineering/document'
import notification, { DocNotifyContext, EMBEDDED_MARKUP_LIMIT, UnreadMessageId } from '@hcengineering/notification'
import { Receiver, Sender } from '@hcengineering/server-notification'
import { Employee, PersonSpace } from '@hcengineering/contact'

import { Result, TxCache } from '../../types'
import { handleMessage, addUnreadMessage } from '../message'
import { getCollaboratorAccounts } from '../../utils/misc'
import { getMessageNotifyProviders } from '../../utils/providers'

jest.mock('../../config', () => ({
  __esModule: true,
  default: {
    AllowedNotificationProviders: ['all'],
    LatestNotificationsSliceSize: 5
  },
  LatestNotificationsSliceSize: 5
}))

function createEmptyResult (): Result {
  return {
    updateContextTx: [],
    createContextTx: [],
    createAppPushNotificationTx: [],
    updateReadStateTx: [],
    queueMessages: [],
    timeMachine: [],
    heldPushes: [],
    notified: new Set(),
    createUserMentionInfoTx: [],
    updateUserMentionInfoTx: [],
    removeUserMentionInfoTx: []
  }
}

function createEmptyTxCache (): TxCache {
  return {
    titleByDoc: new Map(),
    urlByDoc: new Map(),
    identifierByDoc: new Map(),
    templates: new Map()
  }
}

const mockPushNotification = jest.fn()
jest.mock('../notification', () => ({
  pushNotification: (...args: any[]) => mockPushNotification(...args)
}))

jest.mock('@hcengineering/core', () => {
  let actual: any
  return new Proxy(
    {},
    {
      get: (target, prop) => {
        if (prop === 'generateId') {
          return (...args: any[]) => (global as any).mockGenerateId(...args)
        }
        if (prop === 'TxProcessor') {
          return {
            createDoc2Doc: (tx: any) => tx.attributes ?? tx,
            updateDoc2Doc: (doc: any, tx: any) => ({ ...doc, ...(tx.operations ?? {}) })
          }
        }
        if (prop === '__esModule') {
          return true
        }
        actual ??= jest.requireActual('@hcengineering/core')
        return actual[prop]
      }
    }
  ) as unknown as typeof import('@hcengineering/core')
})

const mockGetBaseDisplayParams = jest.fn()
const mockGetCollaboratorAccounts = jest.fn()
const mockGetContextRefs = jest.fn()
const mockGetNotificationsByMessage = jest.fn()
const mockGetMessageNotifyProviders = jest.fn()
const mockGetMode = jest.fn()
const mockGetNotifiedUsers = jest.fn()
const mockHasMessageNotification = jest.fn()
const mockIsMuted = jest.fn()
const mockToNotificationMessage = jest.fn()
const mockHasReactionNotificationByMessage = jest.fn()
const mockGetLastNotify = jest.fn()
const mockHasMentionNotificationByMessage = jest.fn()
const mockHasUnreadMentionByMessage = jest.fn()
const mockGetAttachments = jest.fn()
const mockGetApplets = jest.fn()
const mockGetCreateContextTx = jest.fn()
const mockGetPushGroup = jest.fn()

jest.mock('../../utils/utils', () => {
  return {
    getBaseDisplayParams: (...args: any[]) => mockGetBaseDisplayParams(...args),
    getCollaboratorAccounts: (...args: any[]) => mockGetCollaboratorAccounts(...args),
    getContextRefs: (...args: any[]) => mockGetContextRefs(...args),
    getNotificationsByMessage: (...args: any[]) => mockGetNotificationsByMessage(...args),
    getMessageNotifyProviders: (...args: any[]) => mockGetMessageNotifyProviders(...args),
    getMode: (...args: any[]) => mockGetMode(...args),
    getNotifiedUsers: (...args: any[]) => mockGetNotifiedUsers(...args),
    hasMessageNotification: (...args: any[]) => mockHasMessageNotification(...args),
    isMuted: (...args: any[]) => mockIsMuted(...args),
    toNotificationMessage: (...args: any[]) => mockToNotificationMessage(...args),
    hasReactionNotificationByMessage: (...args: any[]) => mockHasReactionNotificationByMessage(...args),
    getLastNotify: (...args: any[]) => mockGetLastNotify(...args),
    hasMentionNotificationByMessage: (...args: any[]) => mockHasMentionNotificationByMessage(...args),
    hasUnreadMentionByMessage: (...args: any[]) => mockHasUnreadMentionByMessage(...args),
    getAttachments: (...args: any[]) => mockGetAttachments(...args),
    getApplets: (...args: any[]) => mockGetApplets(...args),
    getCreateContextTx: (...args: any[]) => mockGetCreateContextTx(...args),
    getPushGroup: (...args: any[]) => mockGetPushGroup(...args),
    isSender: (receiver: Receiver, sender: Sender) => {
      if (sender.account != null && receiver.account === sender.account) return true
      return receiver.socialIds.includes(sender.socialId)
    }
  }
})

describe('message module', () => {
  const pollApplet = { _id: activity.applet.Poll, label: activity.string.Poll, pluralLabel: activity.string.Polls }
  let mockClient: any
  let mockCache: any
  let txCache: TxCache
  let result: Result

  beforeAll(() => {
    ;(global as any).mockGenerateId = jest.fn()
  })

  beforeEach(() => {
    mockClient = {
      ctx: {
        error: jest.fn(),
        warn: jest.fn()
      },
      txFactory: {
        createTxUpdateDoc: jest.fn().mockImplementation((cls, space, id, payload) => ({
          _class: core.class.TxUpdateDoc,
          objectId: id,
          space,
          operations: payload
        })),
        createTxCreateDoc: jest.fn().mockImplementation((cls, space, payload) => ({
          _class: core.class.TxCreateDoc,
          space,
          attributes: payload
        })),
        createTxCollectionCUD: jest.fn().mockImplementation((cls, id, space, collection, tx) => ({
          ...tx,
          attachedTo: id,
          attachedToClass: cls,
          collection
        }))
      },
      hierarchy: {
        isDerived: jest.fn().mockReturnValue(false),
        getClass: jest.fn().mockReturnValue({ label: 'DocLabel' })
      },
      findOne: jest.fn(),
      findAll: jest.fn()
    }

    mockCache = {
      getDoc: jest.fn(),
      getDocPreviewId: jest.fn().mockResolvedValue('preview-1'),
      getDocSpace: jest.fn(),
      getReceivers: jest.fn(),
      getSettings: jest.fn(),
      getContexts: jest.fn(),
      getDocSettings: jest.fn(),
      getSender: jest.fn(),
      getPushSubscriptions: jest.fn(),
      getDocReadState: jest.fn()
    }

    txCache = createEmptyTxCache()
    result = createEmptyResult()
    ;(global as any).mockGenerateId.mockReset()
    mockPushNotification.mockReset()
    mockGetBaseDisplayParams.mockReset()
    mockGetCollaboratorAccounts.mockReset()
    mockGetContextRefs.mockReset()
    mockGetNotificationsByMessage.mockReset()
    mockGetMessageNotifyProviders.mockReset()
    mockGetMode.mockReset()
    mockGetNotifiedUsers.mockReset()
    mockHasMessageNotification.mockReset()
    mockIsMuted.mockReset()
    mockToNotificationMessage.mockReset()
    mockHasReactionNotificationByMessage.mockReset()
    mockGetLastNotify.mockReset()
    mockHasMentionNotificationByMessage.mockReset()
    mockHasUnreadMentionByMessage.mockReset()
    mockGetAttachments.mockReset()
    mockGetApplets.mockReset()
    mockGetCreateContextTx.mockReset()
    mockCache.getDocReadState.mockReset()

    // Default mock setups
    mockCache.getDocReadState.mockResolvedValue(undefined)
    mockCache.getPushSubscriptions.mockResolvedValue([])
    mockCache.getSender.mockResolvedValue({ socialId: 'author-social', account: 'author-account' })
    ;(global as any).mockGenerateId.mockReturnValue('gen-id')
    mockGetBaseDisplayParams.mockResolvedValue({ intlParams: { doc: 'doc' }, intlParamsNotLocalized: {} })
    mockGetCollaboratorAccounts.mockResolvedValue([])
    mockGetContextRefs.mockResolvedValue({ preview: 'preview-1' })
    mockGetNotificationsByMessage.mockReturnValue([])
    mockGetMessageNotifyProviders.mockResolvedValue({})
    mockGetMode.mockReturnValue('all')
    mockGetNotifiedUsers.mockReturnValue([])
    mockHasMessageNotification.mockReturnValue(false)
    mockIsMuted.mockReturnValue(false)
    mockToNotificationMessage.mockReturnValue({ text: 'NotifMsg' })
    mockHasReactionNotificationByMessage.mockReturnValue(false)
    mockGetLastNotify.mockReturnValue(100)
    mockHasMentionNotificationByMessage.mockReturnValue(false)
    mockHasUnreadMentionByMessage.mockReturnValue(false)
    mockGetAttachments.mockResolvedValue([])
    mockGetApplets.mockResolvedValue([])
    mockGetCreateContextTx.mockImplementation((id, objId, objCls, objSpace, receiver, res, factory, display) => {
      const tx = factory.createTxCreateDoc('DocNotifyContext', receiver.space, {
        unreadMessages: []
      })
      res.createContextTx.push(tx)
      return tx
    })
  })

  describe('handleMessage routing', () => {
    it('routes TxCreateDoc to handleCreateMessage', async () => {
      const tx = {
        _class: core.class.TxCreateDoc,
        objectId: 'msg-1',
        objectClass: 'MsgClass',
        attributes: {
          attachedTo: 'doc-1',
          attachedToClass: 'DocClass',
          modifiedBy: 'user-2'
        }
      } as unknown as TxCreateDoc<ActivityMessage>

      mockCache.getDoc.mockResolvedValue(undefined) // early exit

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(mockCache.getDoc).toHaveBeenCalledWith('doc-1', 'DocClass')
    })

    it('routes TxRemoveDoc to handleRemoveMessage', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: 'doc-1',
        removedDoc: {}
      } as unknown as TxRemoveDoc<ActivityMessage>

      mockCache.getContexts.mockResolvedValue([])

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(mockCache.getContexts).toHaveBeenCalledWith('doc-1')
    })

    it('routes TxUpdateDoc to handleUpdateMessage', async () => {
      const tx = {
        _class: core.class.TxUpdateDoc,
        objectId: 'msg-1',
        objectClass: 'MsgClass',
        operations: {
          message: null,
          attachments: null,
          applets: null
        }
      } as unknown as TxUpdateDoc<ActivityMessage>

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      // Since operations are empty, should return early
      expect(mockCache.getDoc).not.toHaveBeenCalled()
    })
  })

  describe('handleCreateMessage', () => {
    let mockTx: TxCreateDoc<ActivityMessage>
    let mockDoc: Doc
    let mockSpace: Space

    beforeEach(() => {
      mockTx = {
        _class: core.class.TxCreateDoc,
        objectId: 'msg-1',
        objectClass: 'MsgClass',
        attributes: {
          _id: 'msg-1',
          attachedTo: 'doc-1',
          attachedToClass: 'DocClass',
          modifiedBy: 'user-2',
          createdOn: 100
        }
      } as unknown as TxCreateDoc<ActivityMessage>

      mockDoc = {
        _id: 'doc-1',
        _class: 'DocClass',
        space: 'space-1' as Ref<Space>
      } as unknown as Doc

      mockSpace = {
        _id: 'space-1'
      } as unknown as Space
    })

    it('exits early if doc is not found in cache', async () => {
      mockCache.getDoc.mockResolvedValue(undefined)

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockCache.getDocSpace).not.toHaveBeenCalled()
    })

    it('exits early if space is not found in cache', async () => {
      mockCache.getDoc.mockResolvedValue(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(undefined)

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockGetCollaboratorAccounts).not.toHaveBeenCalled()
    })

    it('moves ReadState.latestMessage* forward for a newer message, by the collection', async () => {
      mockCache.getDoc.mockResolvedValue(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockCache.getDocReadState.mockResolvedValue({
        _id: 'rs-1',
        _class: 'ReadState',
        space: 'space-1',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        latestMessageId: 'msg-0',
        latestMessageTimestamp: 50
      })
      mockGetCollaboratorAccounts.mockResolvedValue([])

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(result.updateReadStateTx).toEqual([
        expect.objectContaining({
          operations: { latestMessageId: 'msg-1', latestMessageTimestamp: 100 },
          attachedTo: 'doc-1',
          attachedToClass: 'DocClass',
          collection: 'readStates'
        })
      ])
    })

    it('leaves ReadState.latestMessage* alone for an older message', async () => {
      mockCache.getDoc.mockResolvedValue(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockCache.getDocReadState.mockResolvedValue({
        _id: 'rs-1',
        latestMessageId: 'msg-2',
        latestMessageTimestamp: 200
      })
      mockGetCollaboratorAccounts.mockResolvedValue([])

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(result.updateReadStateTx).toHaveLength(0)
    })

    it('exits early if collaborators list is empty', async () => {
      mockCache.getDoc.mockResolvedValue(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockGetCollaboratorAccounts.mockResolvedValue([])

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockCache.getReceivers).not.toHaveBeenCalled()
    })

    it('exits early if receivers list is empty', async () => {
      mockCache.getDoc.mockResolvedValue(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockGetCollaboratorAccounts.mockResolvedValue(['user-1'])
      mockCache.getReceivers.mockResolvedValue([])

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockCache.getSettings).not.toHaveBeenCalled()
    })

    it('adds collaborator from DocUpdateMessage if class is Collaborator', async () => {
      mockClient.hierarchy.isDerived.mockReturnValue(true) // Message is derived from DocUpdateMessage
      ;(mockTx.attributes as any).objectClass = core.class.Collaborator
      ;(mockTx.attributes as any).objectAttributes = { collaborator: 'new-user' }

      mockCache.getDoc.mockResolvedValue(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockGetCollaboratorAccounts.mockResolvedValue(['user-1'])
      mockCache.getReceivers.mockResolvedValue([])

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockCache.getReceivers).toHaveBeenCalledWith(['user-1', 'new-user'])
    })

    describe('with receiver processing', () => {
      let receiver: Receiver
      let sender: Sender

      beforeEach(() => {
        receiver = {
          account: 'user-1' as AccountUuid,
          language: 'en',
          space: 'user-space' as Ref<PersonSpace>,
          online: true,
          away: false,
          socialIds: ['social1', 'social2'] as PersonId[],
          employeeRef: 'employee-ref' as Ref<Employee>
        }

        sender = {
          account: 'user-2' as AccountUuid,
          socialId: 'social3' as PersonId
        }

        mockCache.getDoc.mockResolvedValue(mockDoc)
        mockCache.getDocSpace.mockResolvedValue(mockSpace)
        mockGetCollaboratorAccounts.mockResolvedValue(['user-1'])
        mockCache.getReceivers.mockResolvedValue([receiver])
        mockCache.getSender.mockResolvedValue(sender)
        mockCache.getSettings.mockResolvedValue({})
        mockCache.getContexts.mockResolvedValue([])
        mockCache.getDocSettings.mockResolvedValue([])
      })

      describe('document collaborator notifications', () => {
        const inbox = notification.providers.InboxNotificationProvider
        const push = notification.providers.PushNotificationProvider
        const typeId = 'document-change'
        let memberSpace: Space
        let settings: { settingsByProvider: Map<string, any[]>, typesByProvider: Map<string, any[]> }

        function change (field: string): void {
          Object.assign(mockTx.attributes, {
            _class: activity.class.DocUpdateMessage,
            action: 'update',
            attachedToClass: document.class.Document,
            objectClass: document.class.Document,
            objectId: mockDoc._id,
            attributeUpdates: { attrKey: field }
          })
          mockClient.model.findAllSync.mockImplementation((cls: string) => {
            if (cls === notification.class.MessageNotificationType) {
              return [
                {
                  _id: typeId,
                  group: document.ids.DocumentNotificationGroup,
                  field,
                  messageClass: activity.class.DocUpdateMessage,
                  objectClass: document.class.Document,
                  attachedToClass: document.class.Document,
                  defaultEnabled: false
                }
              ]
            }
            if (cls === notification.class.NotificationProvider) {
              return [
                { _id: inbox, defaultEnabled: true },
                { _id: push, defaultEnabled: true }
              ]
            }
            if (field === 'content') return [{ provider: inbox, enabledTypes: [typeId], ignoredTypes: [] }]
            return []
          })
        }

        function setType (provider: string, enabled: boolean, type = typeId): void {
          const setting = { attachedTo: provider, type, enabled, createdBy: receiver.socialIds[0] }
          settings.typesByProvider.set(provider, [setting])
        }

        beforeEach(() => {
          memberSpace = {
            ...mockSpace,
            _class: document.class.Teamspace,
            private: true,
            members: [receiver.account, sender.account as AccountUuid]
          }
          settings = { settingsByProvider: new Map(), typesByProvider: new Map() }
          mockClient.model = { findAllSync: jest.fn() }
          Object.assign(mockClient.hierarchy, {
            isDerived: jest.fn((actual, expected) => actual === expected),
            hasClass: () => true,
            getBaseClass: (cls: string) => cls,
            hasMixin: () => false
          })
          mockCache.getDoc.mockResolvedValue({ ...mockDoc, _class: document.class.Document })
          mockCache.getDocSpace.mockResolvedValue(memberSpace)
          mockCache.getSettings.mockResolvedValue(settings)
          mockCache.getCollaborators = jest.fn().mockResolvedValue([{ collaborator: sender.account }])
          mockCache.getReceivers.mockImplementation(async (accounts: AccountUuid[]) =>
            accounts.map((account) =>
              account === receiver.account ? receiver : { ...receiver, account, socialIds: [sender.socialId] }
            )
          )
          mockGetCollaboratorAccounts.mockImplementation(getCollaboratorAccounts)
          mockGetMessageNotifyProviders.mockImplementation(getMessageNotifyProviders)
          change('content')
        })

        it('skips a space member with Inbox and Push enabled who is not a document collaborator', async () => {
          setType(inbox, true)
          setType(push, true)

          await handleMessage(mockClient, mockCache, txCache, result, mockTx)

          expect(mockCache.getReceivers).toHaveBeenCalledWith([sender.account])
          expect(mockPushNotification).not.toHaveBeenCalled()
          expect(mockGetCreateContextTx).not.toHaveBeenCalled()
        })

        it('preserves default inbox delivery for a document collaborator and notifies them once', async () => {
          mockCache.getCollaborators.mockResolvedValue([{ collaborator: receiver.account }])

          await handleMessage(mockClient, mockCache, txCache, result, mockTx)

          expect(mockPushNotification).toHaveBeenCalledTimes(1)
          expect(mockPushNotification.mock.calls[0][4].notifyProviders).toEqual({
            [inbox]: [expect.objectContaining({ _id: typeId })]
          })
        })

        it.each(['title', 'content'])(
          'notifies again when %s is edited after the first change was read',
          async (field) => {
            change(field)
            mockCache.getCollaborators.mockResolvedValue([{ collaborator: receiver.account }])
            setType(inbox, true)
            setType(push, true)
            const activityId = 'msg-1'
            const message = { ...mockTx.attributes, _id: activityId, createdOn: 100, modifiedOn: 300 }
            mockCache.getDoc.mockImplementation(async (id: string) =>
              id === activityId ? message : { ...mockDoc, _class: document.class.Document }
            )
            mockCache.getDocReadState.mockResolvedValue({ [receiver.account]: { timestamp: 200 } })
            const operations =
              field === 'title'
                ? { history: [], attributeUpdates: { attrKey: field } }
                : { createdOn: 300, attributeUpdates: { attrKey: field } }
            const tx = {
              _class: core.class.TxUpdateDoc,
              objectClass: activity.class.DocUpdateMessage,
              objectId: activityId,
              modifiedOn: 300,
              modifiedBy: sender.socialId,
              operations
            } as unknown as TxUpdateDoc<DocUpdateMessage>

            await handleMessage(mockClient, mockCache, txCache, result, tx)

            expect(mockPushNotification).toHaveBeenCalledTimes(1)
            expect(mockPushNotification.mock.calls[0][4]).toEqual(
              expect.objectContaining({
                receiver,
                alreadyRead: false,
                unreadMessage: { id: activityId, createdOn: 300, notified: true },
                notification: expect.objectContaining({ id: activityId, createdOn: 300 }),
                notifyProviders: expect.objectContaining({ [push]: [expect.objectContaining({ _id: typeId })] })
              })
            )
          }
        )
      })

      it('skips processing if receiver account is same as sender', async () => {
        receiver.account = sender.account as AccountUuid

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).not.toHaveBeenCalled()
        expect(mockGetCreateContextTx).not.toHaveBeenCalled()
      })

      it('skips processing if receiver socialIds includes sender socialId, even without a sender account', async () => {
        sender.account = undefined
        receiver.socialIds = [sender.socialId]
        mockCache.getSender.mockResolvedValue(sender)

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).not.toHaveBeenCalled()
        expect(mockGetCreateContextTx).not.toHaveBeenCalled()
      })

      it('calls pushNotification if inbox notification type exists for provider', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })

        mockCache.getPushSubscriptions.mockResolvedValue([])

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).toHaveBeenCalledWith(
          mockClient,
          txCache,
          result,
          undefined, // context
          expect.objectContaining({
            unreadMessage: { id: 'msg-1', createdOn: 100, notified: true },
            receiver,
            objectId: 'doc-1',
            objectClass: 'DocClass',
            notifyProviders: expect.any(Object)
          })
        )
      })

      it('looks applets up for a new message once a receiver gets a notification', async () => {
        await handleMessage(mockClient, mockCache, txCache, result, mockTx)
        expect(mockGetApplets).not.toHaveBeenCalled()

        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])
        await handleMessage(mockClient, mockCache, txCache, result, mockTx)
        expect(mockGetApplets).toHaveBeenCalledWith(expect.objectContaining({ _id: 'msg-1' }), mockClient)
      })

      it('names the applet in the push of a message without text', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])
        mockGetApplets.mockResolvedValue([{ _id: 'poll-1', applet: activity.applet.Poll }])
        mockClient.model = { findAllSync: () => [pollApplet] }

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        const data = mockPushNotification.mock.calls[0][4]
        expect(data.intl.intlParamsNotLocalized.message).toBe(activity.string.SentApplet)
        // No translations are loaded in tests: translate() returns the string id.
        expect(data.intl.intlParams.applet).toBe(activity.string.Poll)
        expect(data.notification.applets).toEqual([{ _id: 'poll-1', applet: activity.applet.Poll }])
      })

      it('names several polls with the plural label', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])
        mockGetApplets.mockResolvedValue([
          { _id: 'poll-1', applet: activity.applet.Poll },
          { _id: 'poll-2', applet: activity.applet.Poll }
        ])
        mockClient.model = { findAllSync: () => [pollApplet] }

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        // No translations are loaded in tests: translate() returns the string id.
        expect(mockPushNotification.mock.calls[0][4].intl.intlParams.applet).toBe(activity.string.Polls)
      })

      it('names the applet of a forwarded message without text', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])
        ;(mockTx.attributes as any).forwardedMessage = 'msg-0'
        ;(mockTx.attributes as any).forwardContent = {
          message: '',
          attachments: [],
          applets: [{ _id: 'poll-0', applet: activity.applet.Poll }]
        }
        mockClient.model = { findAllSync: () => [pollApplet] }

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification.mock.calls[0][4].intl.intlParamsNotLocalized.message).toBe(
          activity.string.SentApplet
        )
      })

      it('carries the applets of a message with text into the inbox at once', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])
        mockGetApplets.mockResolvedValue([{ _id: 'poll-1', applet: activity.applet.Poll }])
        ;(mockTx.attributes as any).message =
          '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"hi"}]}]}'

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        const data = mockPushNotification.mock.calls[0][4]
        expect(data.notification.applets).toEqual([{ _id: 'poll-1', applet: activity.applet.Poll }])
      })

      it('stacks the push with the conversation getPushGroup names', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])
        mockGetPushGroup.mockReturnValueOnce('channel-1')

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockGetPushGroup).toHaveBeenCalledWith(mockClient, expect.objectContaining({ _id: 'msg-1' }))
        expect(mockPushNotification.mock.calls[0][4]).toEqual(expect.objectContaining({ group: 'channel-1' }))
      })

      it('adds unread message if provider type does not exist', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({})

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).not.toHaveBeenCalled()
        expect(mockGetCreateContextTx).toHaveBeenCalled()
      })

      it('skips processing if receiver has already read up to or past message timestamp', async () => {
        mockCache.getDocReadState.mockResolvedValue({
          [receiver.account]: { timestamp: 150 }
        })

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).not.toHaveBeenCalled()
        expect(mockGetCreateContextTx).not.toHaveBeenCalled()
      })

      it('calls pushNotification even if receiver has already read up to or past message timestamp when provider exists', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getDocReadState.mockResolvedValue({
          [receiver.account]: { timestamp: 150 }
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).toHaveBeenCalledWith(
          mockClient,
          txCache,
          result,
          undefined,
          expect.objectContaining({
            unreadMessage: undefined,
            alreadyRead: true,
            receiver,
            objectId: 'doc-1',
            objectClass: 'DocClass',
            notifyProviders: expect.any(Object)
          })
        )
      })

      it('passes alreadyRead: false when the message is newer than the read position', async () => {
        mockGetMessageNotifyProviders.mockResolvedValue({
          [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
        })
        mockCache.getDocReadState.mockResolvedValue({
          [receiver.account]: { timestamp: 50 }
        })
        mockCache.getPushSubscriptions.mockResolvedValue([])

        await handleMessage(mockClient, mockCache, txCache, result, mockTx)

        expect(mockPushNotification).toHaveBeenCalledWith(
          mockClient,
          txCache,
          result,
          undefined,
          expect.objectContaining({
            unreadMessage: expect.objectContaining({ id: 'msg-1', notified: true }),
            alreadyRead: false
          })
        )
      })
    })
  })

  describe('handleRemoveMessage', () => {
    it('re-points ReadState.latestMessage* when the latest message is removed', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: 'doc-1',
        removedDoc: {}
      } as unknown as TxRemoveDoc<ActivityMessage>
      mockCache.getDocReadState.mockResolvedValue({
        _id: 'rs-1',
        latestMessageId: 'msg-1',
        latestMessageTimestamp: 100
      })
      mockCache.getContexts.mockResolvedValue([])
      mockClient.findOne.mockResolvedValueOnce({ _id: 'msg-0', createdOn: 50 })

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(mockClient.findOne).toHaveBeenCalledWith(
        expect.anything(),
        { attachedTo: 'doc-1' },
        expect.objectContaining({ sort: { createdOn: -1 } })
      )
      expect(result.updateReadStateTx.map((it) => it.operations)).toEqual([
        { latestMessageId: 'msg-0', latestMessageTimestamp: 50 }
      ])

      // Nothing left in the chat: only the timestamp is reset.
      mockClient.findOne.mockResolvedValueOnce(undefined)
      await handleMessage(mockClient, mockCache, txCache, result, tx)
      expect(result.updateReadStateTx[1].operations).toEqual({ latestMessageTimestamp: 0 })
    })

    it('does not shrink a chunk when the removed message was written by the context user', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-own',
        attachedTo: 'doc-1',
        removedDoc: { createdOn: 150, createdBy: 'own-social' }
      } as unknown as TxRemoveDoc<ActivityMessage>
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        user: 'user-1',
        unreadMessages: [{ from: 100, to: 200, count: 5, notifiedCount: 2 }]
      } as unknown as DocNotifyContext

      mockCache.getContexts.mockResolvedValue([context])
      mockCache.getSender.mockResolvedValue({ socialId: 'own-social', account: 'user-1' })

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(result.updateContextTx).toHaveLength(0)
    })

    it('logs error and returns if attachedTo is null', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: undefined
      } as unknown as TxRemoveDoc<ActivityMessage>

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(mockClient.ctx.error).toHaveBeenCalledWith('Cannot remove message notification for null attachedTo', tx)
      expect(mockCache.getContexts).not.toHaveBeenCalled()
    })

    it('performs cleanup on active contexts', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: 'doc-1',
        removedDoc: {}
      } as unknown as TxRemoveDoc<ActivityMessage>

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        user: 'user-1',
        unreadMessages: [{ id: 'msg-1', createdOn: 100, notified: true }],
        unreadReactions: [{ id: 'react-1', attachedTo: 'msg-1' }],
        unreadMentions: [{ messageId: 'msg-1' }],
        lastNotify: 50
      } as unknown as DocNotifyContext

      mockCache.getContexts.mockResolvedValue([context])
      mockGetNotificationsByMessage.mockReturnValue([{ id: 'msg-1' }])
      mockHasUnreadMentionByMessage.mockReturnValue(true)
      mockGetLastNotify.mockReturnValue(40) // lastNotify changed
      const pendingPush = { cancel: jest.fn() }
      ;(mockClient as any).pendingPush = pendingPush

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      // The push held for the receiver to read this message first is dropped with it, the letter too,
      // and the same for the reaction on it.
      expect(pendingPush.cancel).toHaveBeenCalledWith('user-1', 'msg-1')
      expect(pendingPush.cancel).toHaveBeenCalledWith('user-1', 'react-1')
      expect(result.timeMachine).toEqual([
        { type: 'cancel', id: 'letter:user-1:msg-1:%' },
        { type: 'cancel', id: 'letter:user-1:react-1:%' }
      ])
      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations).toEqual({
        $pull: {
          latestNotifications: { id: { $in: ['msg-1'] } },
          unreadMessages: { id: 'msg-1' },
          unreadReactions: { attachedTo: 'msg-1' }
        },
        $inc: {
          unreadCount: -2 // -1 for unreadMessage notified, -1 for reaction
        },
        lastNotify: 40
      })
    })

    describe('dismiss of the pushes already on the phone', () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: 'doc-1',
        removedDoc: { createdOn: 100 }
      } as unknown as TxRemoveDoc<ActivityMessage>
      const base = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        user: 'user-1',
        objectId: 'doc-1',
        objectClass: 'DocClass',
        objectSpace: 'obj-space',
        unreadCount: 2
      }

      beforeEach(() => {
        mockCache.getPushSubscriptions.mockResolvedValue([
          { _id: 'apns', endpoint: 'apns://a' },
          { _id: 'web', endpoint: 'https://push.example/x' }
        ])
      })

      it('takes the notified message and the reactions on it down, native subscriptions only', async () => {
        const context = {
          ...base,
          unreadMessages: [{ id: 'msg-1', createdOn: 100, notified: true }],
          unreadReactions: [
            { id: 'react-1', attachedTo: 'msg-1' },
            { id: 'react-2', attachedTo: 'msg-other' }
          ]
        } as unknown as DocNotifyContext
        mockCache.getContexts.mockResolvedValue([context])
        const pendingPush = { cancel: jest.fn().mockReturnValue(false) }
        ;(mockClient as any).pendingPush = pendingPush

        await handleMessage(mockClient, mockCache, txCache, result, tx)

        // The reaction on the message may still be waiting too, in a card or not.
        expect(pendingPush.cancel.mock.calls).toEqual([
          ['user-1', 'msg-1'],
          ['user-1', 'react-1']
        ])
        expect(result.queueMessages).toEqual([
          {
            kind: 'dismiss',
            id: 'dismiss:ctx-1:msg-1',
            account: 'user-1',
            objectId: 'doc-1',
            objectClass: 'DocClass',
            objectSpace: 'obj-space',
            pushSubscriptions: [{ _id: 'apns', endpoint: 'apns://a' }],
            tags: ['msg-1', 'react-1'],
            readUpTo: 0
          }
        ])
      })

      it('takes a message counted in a notified chunk down', async () => {
        const context = {
          ...base,
          unreadMessages: [{ from: 50, to: 150, count: 3, notifiedCount: 2 }]
        } as unknown as DocNotifyContext
        mockCache.getContexts.mockResolvedValue([context])
        ;(mockClient as any).pendingPush = { cancel: jest.fn().mockReturnValue(false) }

        await handleMessage(mockClient, mockCache, txCache, result, tx)

        expect(result.queueMessages.map((it) => (it as any).tags)).toEqual([['msg-1']])
      })

      it('sends nothing for a push still held: the cancel is enough', async () => {
        const context = {
          ...base,
          unreadMessages: [{ id: 'msg-1', createdOn: 100, notified: true }]
        } as unknown as DocNotifyContext
        mockCache.getContexts.mockResolvedValue([context])
        ;(mockClient as any).pendingPush = { cancel: jest.fn().mockReturnValue(true) }

        await handleMessage(mockClient, mockCache, txCache, result, tx)

        expect(result.queueMessages).toEqual([])
        expect(result.timeMachine).toEqual([{ type: 'cancel', id: 'letter:user-1:msg-1:%' }])
      })

      it('sends nothing for a message that was never pushed or is in a chunk nobody was told about', async () => {
        const context = {
          ...base,
          unreadMessages: [
            { id: 'msg-1', createdOn: 100 },
            { from: 200, to: 300, count: 2 }
          ]
        } as unknown as DocNotifyContext
        mockCache.getContexts.mockResolvedValue([context])
        ;(mockClient as any).pendingPush = { cancel: jest.fn().mockReturnValue(false) }

        await handleMessage(mockClient, mockCache, txCache, result, tx)

        expect(result.queueMessages).toEqual([])
        expect(mockCache.getPushSubscriptions).not.toHaveBeenCalled()
      })
    })

    it('decrements unread count and count of chunk if deleted message is inside a chunk', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-5',
        attachedTo: 'doc-1',
        removedDoc: {
          createdOn: 1005
        }
      } as unknown as TxRemoveDoc<ActivityMessage>

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        unreadMessages: [{ from: 1000, to: 1009, count: 10, notifiedCount: 10 }],
        unreadCount: 10
      } as unknown as DocNotifyContext

      mockCache.getContexts.mockResolvedValue([context])
      mockGetNotificationsByMessage.mockReturnValue([])

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations.unreadMessages).toEqual([
        { from: 1000, to: 1009, count: 9, notifiedCount: 9 }
      ])
      expect(result.updateContextTx[0].operations.$inc).toEqual({
        unreadCount: -1
      })
    })

    it('removes chunk entirely if deleted message was the last one in a chunk of count 1', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-5',
        attachedTo: 'doc-1',
        removedDoc: {
          createdOn: 1005
        }
      } as unknown as TxRemoveDoc<ActivityMessage>

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        unreadMessages: [{ from: 1005, to: 1005, count: 1, notifiedCount: 1 }],
        unreadCount: 1
      } as unknown as DocNotifyContext

      mockCache.getContexts.mockResolvedValue([context])
      mockGetNotificationsByMessage.mockReturnValue([])

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations.unreadMessages).toEqual([])
      expect(result.updateContextTx[0].operations.$inc).toEqual({
        unreadCount: -1
      })
    })

    it('restores next latest notifications if needed', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: 'doc-1',
        removedDoc: {}
      } as unknown as TxRemoveDoc<ActivityMessage>

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        latestNotifications: [
          { id: 'msg-1', createdOn: 100, type: 'message' },
          { id: 'msg-2', createdOn: 150, type: 'message' },
          { id: 'msg-3', createdOn: 160, type: 'message' },
          { id: 'msg-4', createdOn: 170, type: 'message' }
        ],
        unreadMessages: [
          { id: 'msg-1', createdOn: 100, notified: true },
          { id: 'msg-2', createdOn: 150, notified: true },
          { id: 'msg-5', createdOn: 200, notified: true },
          { id: 'msg-6', createdOn: 300, notified: true }
        ],
        unreadReactions: [],
        unreadMentions: []
      } as unknown as DocNotifyContext

      mockCache.getContexts.mockResolvedValue([context])
      mockGetNotificationsByMessage.mockReturnValue([{ id: 'msg-1', type: 'message' }])

      const msg5Doc = {
        _id: 'msg-5',
        createdBy: 'user-1',
        createdOn: 200,
        message: 'Hello 5'
      }
      const msg6Doc = {
        _id: 'msg-6',
        createdBy: 'user-2',
        createdOn: 300,
        message: 'Hello 6'
      }
      mockClient.findAll.mockResolvedValue([msg5Doc, msg6Doc])

      mockClient.findOne.mockImplementation(async (clazz: any, query: any) => {
        if (query._id === 'msg-5') return msg5Doc
        if (query._id === 'msg-6') return msg6Doc
        return null
      })

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(mockGetApplets).toHaveBeenCalledTimes(2)
      for (const call of mockGetApplets.mock.calls) {
        expect(call[2]).toEqual({ trustCounter: true })
      }
      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations.latestNotifications).toBeDefined()
      expect(result.updateContextTx[0].operations.latestNotifications).toHaveLength(5)
      expect(result.updateContextTx[0].operations.latestNotifications?.map((it: any) => it.id)).toEqual([
        'msg-6',
        'msg-5',
        'msg-4',
        'msg-3',
        'msg-2'
      ])
    })

    it('does not restore a message already shown through its mention entry', async () => {
      const tx = {
        _class: core.class.TxRemoveDoc,
        objectId: 'msg-1',
        attachedTo: 'doc-1',
        removedDoc: {}
      } as unknown as TxRemoveDoc<ActivityMessage>

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        latestNotifications: [
          { id: 'msg-1', messageId: 'msg-1', createdOn: 100, type: 'message' },
          { id: 'mention-2', messageId: 'msg-2', createdOn: 150, type: 'mention' }
        ],
        unreadMessages: [
          { id: 'msg-1', createdOn: 100, notified: true },
          { id: 'msg-2', createdOn: 150, notified: true, mentioned: true }
        ],
        unreadReactions: [],
        unreadMentions: []
      } as unknown as DocNotifyContext

      mockCache.getContexts.mockResolvedValue([context])
      mockGetNotificationsByMessage.mockReturnValue([{ id: 'msg-1', type: 'message' }])

      await handleMessage(mockClient, mockCache, txCache, result, tx)

      expect(mockClient.findAll).not.toHaveBeenCalled()
      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations.$pull).toEqual({
        latestNotifications: { id: { $in: ['msg-1'] } },
        unreadMessages: { id: 'msg-1' }
      })
    })
  })

  describe('handleUpdateMessage', () => {
    let mockTx: TxUpdateDoc<ActivityMessage>

    beforeEach(() => {
      mockTx = {
        _class: core.class.TxUpdateDoc,
        objectId: 'msg-1',
        objectClass: 'MsgClass',
        operations: {
          message: 'New Text'
        }
      } as unknown as TxUpdateDoc<ActivityMessage>
    })

    it('returns early if not DocUpdateMessage and neither message, attachments nor applets are updated', async () => {
      mockTx.operations = {
        message: null,
        attachments: null,
        applets: null
      } as any

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockCache.getDoc).not.toHaveBeenCalled()
    })

    it('returns early for counter updates that leave the text and attachments alone', async () => {
      mockTx.operations = { $inc: { replies: 1 }, lastReply: 123 } as any

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockCache.getDoc).not.toHaveBeenCalled()
      expect(result.updateContextTx).toHaveLength(0)
    })

    it('updates existing notification content inside active contexts', async () => {
      const messageDoc = {
        _id: 'msg-1',
        _class: 'MsgClass',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        message: 'New Text'
      } as unknown as ActivityMessage

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1'
      } as unknown as DocNotifyContext

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce({ _id: 'doc-1' })
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMessageNotification.mockReturnValue(true)

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(result.updateContextTx).toHaveLength(2)
      expect(result.updateContextTx[0].operations).toEqual({
        $update: {
          latestNotifications: {
            $query: { messageId: 'msg-1' },
            $update: {
              message: { text: 'NotifMsg' },
              attachments: [],
              applets: []
            }
          }
        }
      })
      expect(result.updateContextTx[1].operations).toEqual({
        message: { text: 'NotifMsg' }
      })
    })

    it('fills in the applets once their counter is raised', async () => {
      mockTx.operations = { $inc: { applets: 1 } } as any
      const messageDoc = {
        _id: 'msg-1',
        _class: 'MsgClass',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        message: 'Text',
        applets: 1
      } as unknown as ActivityMessage
      const context = { _id: 'ctx-1', _class: 'DocNotifyContext', space: 'space-1' } as unknown as DocNotifyContext

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce({ _id: 'doc-1' })
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMessageNotification.mockReturnValue(true)
      mockGetApplets.mockResolvedValue([{ _id: 'poll-1', applet: activity.applet.Poll }])

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(mockGetApplets).toHaveBeenCalledWith(messageDoc, mockClient, { trustCounter: true })
      expect((result.updateContextTx[0].operations as any).$update.latestNotifications.$update.applets).toEqual([
        { _id: 'poll-1', applet: activity.applet.Poll }
      ])
    })

    it('updates mention notifications if type is mention', async () => {
      const messageDoc = {
        _id: 'msg-1',
        _class: 'MsgClass',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        message: 'New Mention Text'
      } as unknown as ActivityMessage

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1'
      } as unknown as DocNotifyContext

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce({ _id: 'doc-1' })
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMentionNotificationByMessage.mockReturnValue(true)

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(result.updateContextTx).toHaveLength(2)
      expect(result.updateContextTx[0].operations).toEqual({
        $update: {
          latestNotifications: {
            $query: { type: 'mention', messageId: 'msg-1' },
            $update: {
              // The cached message already carries the edit, the tx is not applied a second time.
              markup: 'New Mention Text',
              truncated: false,
              attachments: [],
              applets: []
            }
          }
        }
      })
      expect(result.updateContextTx[1].operations).toEqual({
        message: { text: 'NotifMsg' }
      })
    })

    it('excerpts an oversized message in the mention entry, as its creation does', async () => {
      const longMarkup = JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(EMBEDDED_MARKUP_LIMIT + 1) }] }]
      })
      const messageDoc = {
        _id: 'msg-1',
        _class: 'MsgClass',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        message: longMarkup
      } as unknown as ActivityMessage
      const context = { _id: 'ctx-1', _class: 'DocNotifyContext', space: 'space-1' } as unknown as DocNotifyContext

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce({ _id: 'doc-1' })
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMentionNotificationByMessage.mockReturnValue(true)

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      const update = (result.updateContextTx[0].operations as any).$update.latestNotifications.$update
      expect(update.truncated).toBe(true)
      expect(update.markup.length).toBeLessThan(longMarkup.length)
    })

    it('refreshes both the message entry and the mention entry of one message', async () => {
      const messageDoc = {
        _id: 'msg-1',
        _class: 'MsgClass',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        message: 'New Text'
      } as unknown as ActivityMessage

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1'
      } as unknown as DocNotifyContext

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce({ _id: 'doc-1' })
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMessageNotification.mockReturnValue(true)
      mockHasMentionNotificationByMessage.mockReturnValue(true)

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      expect(result.updateContextTx.map((it) => it.operations)).toEqual([
        {
          $update: {
            latestNotifications: {
              $query: { messageId: 'msg-1' },
              $update: { message: { text: 'NotifMsg' }, attachments: [], applets: [] }
            }
          }
        },
        {
          $update: {
            latestNotifications: {
              $query: { type: 'mention', messageId: 'msg-1' },
              $update: { markup: 'New Text', truncated: false, attachments: [], applets: [] }
            }
          }
        },
        { message: { text: 'NotifMsg' } }
      ])
    })
  })

  describe('handleUpdateDUM', () => {
    let mockTx: TxUpdateDoc<DocUpdateMessage>
    let receiver: Receiver
    let sender: Sender
    let mockDoc: Doc
    let mockSpace: Space

    beforeEach(() => {
      mockClient.hierarchy.isDerived.mockReturnValue(true) // is DUM

      mockTx = {
        _class: core.class.TxUpdateDoc,
        objectId: 'msg-1',
        objectClass: 'DocUpdateMessageClass',
        operations: {
          history: ['item1']
        },
        modifiedBy: 'user-2'
      } as unknown as TxUpdateDoc<DocUpdateMessage>

      receiver = {
        account: 'user-1' as AccountUuid,
        language: 'en',
        space: 'user-space' as Ref<PersonSpace>,
        online: true,
        away: false,
        socialIds: ['social1', 'social2'] as PersonId[],
        employeeRef: 'employee-ref' as Ref<Employee>
      }

      sender = {
        account: 'user-2' as AccountUuid,
        socialId: 'social3' as PersonId
      }

      mockDoc = {
        _id: 'doc-1',
        _class: 'DocClass',
        space: 'space-1' as Ref<Space>
      } as unknown as Doc

      mockSpace = { _id: 'space-1' } as unknown as Space
    })

    it('returns early if history not changed or if operation is just history pushing', async () => {
      mockTx.operations = { other: '123' } as any // history not changed
      await handleMessage(mockClient, mockCache, txCache, result, mockTx)
      expect(mockCache.getDoc).toHaveBeenCalled()

      mockCache.getDoc.mockClear()
      mockTx.operations = { $push: { history: 'item' } } as any // combine operations (just pushing)
      await handleMessage(mockClient, mockCache, txCache, result, mockTx)
      expect(mockCache.getDoc).toHaveBeenCalled()
    })

    it('pulls DUM from context without making a read channel activity unread again', async () => {
      mockTx.modifiedOn = 300
      mockDoc._class = 'chunter:class:Channel' as typeof mockDoc._class
      mockCache.getDocReadState.mockResolvedValue({ [receiver.account]: { timestamp: 200 } })
      const messageDoc = {
        _id: 'msg-1',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        createdOn: 100
      } as unknown as DocUpdateMessage

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        user: 'user-1',
        unreadMessages: [{ id: 'msg-1', createdOn: 100, notified: true }]
      } as unknown as DocNotifyContext

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockGetCollaboratorAccounts.mockResolvedValue(['user-1'])
      mockCache.getReceivers.mockResolvedValue([receiver])
      mockCache.getSender.mockResolvedValue(sender)
      mockCache.getSettings.mockResolvedValue({})
      mockCache.getDocSettings.mockResolvedValue([])
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMessageNotification.mockReturnValue(true)

      mockGetMessageNotifyProviders.mockResolvedValue({
        [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
      })

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      // Should pull DUM from context
      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations).toEqual({
        $pull: {
          latestNotifications: { id: 'msg-1' },
          unreadMessages: { id: 'msg-1' }
        },
        $inc: { unreadCount: -1 }
      })

      // Should push new notification
      expect(mockPushNotification.mock.calls[0][4]).toEqual(
        expect.objectContaining({
          alreadyRead: true,
          unreadMessage: undefined,
          notification: expect.objectContaining({ createdOn: 100 })
        })
      )
    })

    it('pushes against a context without the pulled entry and leaves the cached context alone', async () => {
      const messageDoc = {
        _id: 'msg-1',
        attachedTo: 'doc-1',
        attachedToClass: 'DocClass',
        createdOn: 100
      } as unknown as DocUpdateMessage

      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContext',
        space: 'space-1',
        user: 'user-1',
        unreadCount: 2,
        latestNotifications: [
          { id: 'msg-1', type: 'message', messageId: 'msg-1', createdOn: 100 },
          { id: 'msg-0', type: 'message', messageId: 'msg-0', createdOn: 50 }
        ],
        unreadMessages: [
          { id: 'msg-0', createdOn: 50, notified: true },
          { id: 'msg-1', createdOn: 100, notified: true }
        ]
      } as unknown as DocNotifyContext
      const snapshot = JSON.parse(JSON.stringify(context))

      mockCache.getDoc.mockResolvedValueOnce(messageDoc).mockResolvedValueOnce(mockDoc)
      mockCache.getDocSpace.mockResolvedValue(mockSpace)
      mockGetCollaboratorAccounts.mockResolvedValue(['user-1'])
      mockCache.getReceivers.mockResolvedValue([receiver])
      mockCache.getSender.mockResolvedValue(sender)
      mockCache.getSettings.mockResolvedValue({})
      mockCache.getDocSettings.mockResolvedValue([])
      mockCache.getContexts.mockResolvedValue([context])
      mockHasMessageNotification.mockReturnValue(true)
      mockGetMessageNotifyProviders.mockResolvedValue({
        [notification.providers.InboxNotificationProvider]: [{ _id: 'inbox-type-1' }]
      })

      await handleMessage(mockClient, mockCache, txCache, result, mockTx)

      // Otherwise pushNotification takes the merged update for a redelivery and drops it.
      const pushedContext = mockPushNotification.mock.calls[0][3]
      expect(pushedContext.latestNotifications.map((it: any) => it.id)).toEqual(['msg-0'])
      expect(pushedContext.unreadMessages.map((it: any) => it.id)).toEqual(['msg-0'])
      expect(pushedContext.unreadCount).toBe(1)
      expect(context).toEqual(snapshot)
    })
  })

  describe('addUnreadMessage', () => {
    it('appends unreadMessage to context operations if context is present', async () => {
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContextClass',
        space: 'space-1'
      } as unknown as DocNotifyContext

      const doc = { _id: 'doc-1' }
      const receiver = { account: 'user-1' }
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 1, notified: false }

      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        context,
        result,
        txCache,
        mockCache
      )

      expect(result.updateContextTx[0].operations.$push).toEqual({
        unreadMessages: unreadMessage
      })
    })

    it('gives a context without a preview the ref, once its document has one', async () => {
      mockGetContextRefs.mockResolvedValueOnce({ preview: 'preview-1' })
      const context = { _id: 'ctx-1', _class: 'DocNotifyContextClass', space: 'space-1' } as unknown as DocNotifyContext
      const doc = { _id: 'doc-1' }
      const receiver = { account: 'user-1' }
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 1, notified: false }

      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        context,
        result,
        txCache,
        mockCache
      )

      expect(result.updateContextTx[0].operations.preview).toBe('preview-1')
    })

    it('does not look the refs up for a context that has its preview', async () => {
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContextClass',
        space: 'space-1',
        preview: 'preview-1'
      } as unknown as DocNotifyContext
      const doc = { _id: 'doc-1' }
      const receiver = { account: 'user-1' }
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 1, notified: false }

      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        context,
        result,
        txCache,
        mockCache
      )

      expect(mockGetContextRefs).not.toHaveBeenCalled()
      expect(result.updateContextTx[0].operations.preview).toBeUndefined()
    })

    it('creates context if context is undefined', async () => {
      const doc = { _id: 'doc-1', _class: 'DocClass', space: 'space-1' }
      const receiver = { account: 'user-1', space: 'user-space' }
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 1, notified: false }

      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        undefined,
        result,
        txCache,
        mockCache
      )

      expect(mockGetContextRefs).toHaveBeenCalledWith(mockClient, mockCache, doc)
      expect(mockGetCreateContextTx).toHaveBeenCalled()
      expect(result.createContextTx[0].attributes.unreadMessages).toEqual([unreadMessage])
    })

    it('returns early without pushing an update when the id is already in context.unreadMessages', async () => {
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContextClass',
        space: 'space-1',
        unreadMessages: [{ id: 'msg-1' as Ref<ActivityMessage>, createdOn: 1 }]
      } as unknown as DocNotifyContext

      const doc = { _id: 'doc-1' }
      const receiver = { account: 'user-1' }
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 5, notified: false }

      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        context,
        result,
        txCache,
        mockCache
      )

      expect(result.updateContextTx).toHaveLength(0)
      expect(result.createContextTx).toHaveLength(0)
      expect(mockClient.txFactory.createTxUpdateDoc).not.toHaveBeenCalled()
    })

    it('treats a chunk covering the message time as already counted', async () => {
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContextClass',
        space: 'space-1',
        unreadMessages: [{ from: 1, to: 10, count: 3 }]
      } as unknown as DocNotifyContext
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 5, notified: false }

      const receiver = { account: 'user-1' }
      const doc = { _id: 'doc-1' }
      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        context,
        result,
        txCache,
        mockCache
      )

      expect(result.updateContextTx).toHaveLength(0)
    })

    it('does not treat a chunk outside the message time as a match and still pushes the update', async () => {
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContextClass',
        space: 'space-1',
        unreadMessages: [{ from: 1, to: 10, count: 3 }]
      } as unknown as DocNotifyContext

      const doc = { _id: 'doc-1' }
      const receiver = { account: 'user-1' }
      const unreadMessage: UnreadMessageId = { id: 'msg-1' as Ref<ActivityMessage>, createdOn: 50, notified: false }

      await addUnreadMessage(
        mockClient,
        receiver as Receiver,
        doc as Doc,
        unreadMessage,
        context,
        result,
        txCache,
        mockCache
      )

      expect(result.updateContextTx).toHaveLength(1)
      expect(result.updateContextTx[0].operations.$push).toEqual({
        unreadMessages: unreadMessage
      })
    })

    it('collapses unreadMessages when adding causes the count to exceed 100', async () => {
      const unreadMessages: UnreadMessageId[] = Array.from({ length: 100 }, (_, i) => ({
        id: `msg-${i}` as Ref<ActivityMessage>,
        createdOn: 1000 + i,
        notified: true
      }))
      const context = {
        _id: 'ctx-1',
        _class: 'DocNotifyContextClass',
        space: 'space-1',
        unreadMessages
      } as unknown as DocNotifyContext

      const doc = { _id: 'doc-1' }
      const receiver = { account: 'user-1' }
      const newMsg: UnreadMessageId = { id: 'msg-100' as Ref<ActivityMessage>, createdOn: 1100, notified: true }

      await addUnreadMessage(mockClient, receiver as Receiver, doc as Doc, newMsg, context, result, txCache, mockCache)

      expect(result.updateContextTx[0].operations.unreadMessages).toBeDefined()
      expect(result.updateContextTx[0].operations.$push).toBeUndefined()
      expect(result.updateContextTx[0].operations.unreadMessages).toHaveLength(29)
    })
  })
})
