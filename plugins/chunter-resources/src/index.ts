//
// Copyright © 2020 Anticrm Platform Contributors.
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

import { type ActivityMessage } from '@hcengineering/activity'
import { type Channel, type Chat as ChatState, type ChatMessage, type DirectMessage } from '@hcengineering/chunter'
import { type Doc, getCurrentAccount } from '@hcengineering/core'
import { type Resources } from '@hcengineering/platform'
import { MessageBox, getClient } from '@hcengineering/presentation'
import { getLocation, navigate, showPopup } from '@hcengineering/ui'
import { get, writable } from 'svelte/store'
import { type NotificationAppearancePreference } from '@hcengineering/notification'
import { parseChunterSpaceLinkId } from './linkId'
import { NotificationClientImpl } from '@hcengineering/notification-resources'

import chunter from './plugin'

import ChannelCreatedMessage from './components/activity/ChannelCreatedMessage.svelte'
import MembersChangedMessage from './components/activity/MembersChangedMessage.svelte'
import ChannelHeader from './components/ChannelHeader.svelte'
import ChannelIcon from './components/ChannelIcon.svelte'
import ChannelPanel from './components/ChannelPanel.svelte'
import ChannelPresenter from './components/ChannelPresenter.svelte'
import ChannelPreview from './components/ChannelPreview.svelte'
import ChatMessageInput from './components/chat-message/ChatMessageInput.svelte'
import ChatMessagePresenter from './components/chat-message/ChatMessagePresenter.svelte'
import ChatMessagePreview from './components/chat-message/ChatMessagePreview.svelte'
import ChatMessagesPresenter from './components/chat-message/ChatMessagesPresenter.svelte'
import Chat from './components/chat/Chat.svelte'
import CreateChannel from './components/chat/create/CreateChannel.svelte'
import CreateDirectChat from './components/chat/create/CreateDirectChat.svelte'
import ChunterBrowser from './components/chat/specials/ChunterBrowser.svelte'
import SavedMessages from './components/chat/specials/SavedMessages.svelte'
import DirectIcon from './components/DirectIcon.svelte'
import DmHeader from './components/DmHeader.svelte'
import DmPresenter from './components/DmPresenter.svelte'
import { canReportMessage, canReportPerson, reportMessage, reportPerson } from './report'
import ContentReportPresenter from './components/ContentReportPresenter.svelte'
import ReportReasonPopup from './components/ReportReasonPopup.svelte'
import EditChannel from './components/EditChannel.svelte'
import ChatMessageNotificationLabel from './components/notification/ChatMessageNotificationLabel.svelte'
import JoinChannelNotificationPresenter from './components/notification/JoinChannelNotificationPresenter.svelte'
import ThreadNotificationPresenter from './components/notification/ThreadNotificationPresenter.svelte'
import ThreadMessagePresenter from './components/threads/ThreadMessagePresenter.svelte'
import ThreadMessagePreview from './components/threads/ThreadMessagePreview.svelte'
import ThreadParentPresenter from './components/threads/ThreadParentPresenter.svelte'
import Threads from './components/threads/Threads.svelte'
import ThreadView from './components/threads/ThreadView.svelte'
import ThreadViewPanel from './components/threads/ThreadViewPanel.svelte'
import ChatWidget from './components/ChatWidget.svelte'
import ChatWidgetTab from './components/ChatWidgetTab.svelte'
import WorkbenchTabExtension from './components/WorkbenchTabExtension.svelte'
import AIChatButton from './components/AIChatButton.svelte'
import DirectMessageButton from './components/DirectMessageButton.svelte'
import EmployeePresenter from './components/ChunterEmployeePresenter.svelte'
import InlineCommentThread from './components/inline-comment/InlineCommentThread.svelte'
import ChannelsAndDMs from './components/chat/specials/ChannelsAndDMs.svelte'
import ForwardMessageDialog from './components/ForwardMessageDialog.svelte'

import {
  chunterSpaceLinkFragmentProvider,
  closeChatWidgetTab,
  getMessageLink,
  getMessageLocation,
  getThreadLink,
  locationDataResolver,
  openChannelInSidebar,
  openThreadInSidebar,
  replyToThread,
  resetChunterLocIfEqual
} from './navigation'
import {
  ChannelTitleProvider,
  DirectTitleProvider,
  canCopyMessageLink,
  canDeleteMessage,
  canReplyToThread,
  getDmName,
  getTitle,
  getUnreadThreadsCountStore,
  translateMessage,
  showOriginalMessage,
  canTranslateMessage,
  startConversationAction,
  summarizeMessages,
  canSummarizeMessages,
  DirectLabelProvider,
  forwardMessage,
  replyToMessage,
  openDirectForPerson,
  getChunterSpaceLinkId,
  queryChannels,
  CommentsApplier
} from './utils'
import DeleteMessageConfirmationPopup from './components/DeleteMessageConfirmationPopup.svelte'
import { canDownloadAttachments, downloadAttachments } from './download'

export { summarizingStore, startSummarizing, stopSummarizing } from './stores'

export { default as ChannelHeader } from './components/ChannelHeader.svelte'
export { default as ChannelEmbeddedContent } from './components/ChannelEmbeddedContent.svelte'
export { default as ChatMessageInput } from './components/chat-message/ChatMessageInput.svelte'
export { default as ChatMessageInputLite } from './components/chat-message/ChatMessageInputLite.svelte'
export { default as ChatMessagePopup } from './components/chat-message/ChatMessagePopup.svelte'
export { default as ChatMessagesPresenter } from './components/chat-message/ChatMessagesPresenter.svelte'
export { default as Header } from './components/Header.svelte'
export { default as ThreadView } from './components/threads/ThreadView.svelte'
export { getChatTarget, type ChatTarget } from './utils'

export async function ArchiveChannel (channel: Channel, evt: any, props?: { afterArchive?: () => void }): Promise<void> {
  showPopup(MessageBox, {
    label: chunter.string.ArchiveChannel,
    message: chunter.string.ArchiveConfirm,
    richMessage: true,
    action: async () => {
      const client = getClient()

      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      await client.update(channel, { archived: true })
      if (props?.afterArchive != null) props.afterArchive()

      const loc = getLocation()
      if (loc.path[3] === channel._id) {
        loc.path.length = 3
        navigate(loc)
      }
    }
  })
}

async function findOwnChat (direct: Doc): Promise<ChatState | undefined> {
  return await getClient().findOne(chunter.class.Chat, { attachedTo: direct._id, account: getCurrentAccount().uuid })
}

async function canHideDirect (doc?: Doc | Doc[]): Promise<boolean> {
  if (doc == null || Array.isArray(doc)) return false
  return (await findOwnChat(doc))?.hidden === false
}

async function canShowDirect (doc?: Doc | Doc[]): Promise<boolean> {
  if (doc == null || Array.isArray(doc)) return false
  return (await findOwnChat(doc))?.hidden === true
}

async function setDirectHidden (direct: DirectMessage, hidden: boolean): Promise<void> {
  const chat = await findOwnChat(direct)
  if (chat == null || chat.hidden === hidden) return
  await getClient().updateCollection(
    chat._class,
    chat.space,
    chat._id,
    chat.attachedTo,
    chat.attachedToClass,
    'chats',
    {
      hidden
    }
  )
  if (hidden) await resetChunterLocIfEqual(direct._id)
}

async function HideDirect (direct: DirectMessage): Promise<void> {
  await setDirectHidden(direct, true)
}

async function ShowDirect (direct: DirectMessage): Promise<void> {
  await setDirectHidden(direct, false)
}

async function UnarchiveChannel (channel: Channel): Promise<void> {
  showPopup(MessageBox, {
    label: chunter.string.UnarchiveChannel,
    message: chunter.string.UnarchiveConfirm,
    action: async () => {
      const client = getClient()
      await client.update(channel, { archived: false })
    }
  })
}

export const userSearch = writable('')

export function chatMessagesFilter (message: ActivityMessage): boolean {
  return message._class === chunter.class.ChatMessage
}

export async function deleteChatMessage (message: ChatMessage): Promise<void> {
  showPopup(
    DeleteMessageConfirmationPopup,
    {
      message
    },
    'center'
  )
}

export { replyToThread } from './navigation'

export default async (): Promise<Resources> => ({
  filter: {
    ChatMessagesFilter: chatMessagesFilter
  },
  component: {
    CreateChannel,
    CreateDirectChat,
    ThreadParentPresenter,
    ThreadViewPanel,
    ChannelHeader,
    ChannelPanel,
    ChannelPresenter,
    ChannelPreview,
    ChunterBrowser,
    DmHeader,
    DmPresenter,
    ContentReportPresenter,
    ReportReasonPopup,
    EditChannel,
    ThreadView,
    SavedMessages,
    ChatMessagePresenter,
    ChatMessageInput,
    ChatMessagesPresenter,
    Chat,
    ThreadMessagePresenter,
    Threads,
    DirectIcon,
    ChannelIcon,
    ChatMessageNotificationLabel,
    ThreadNotificationPresenter,
    ThreadMessagePreview,
    ChatMessagePreview,
    JoinChannelNotificationPresenter,
    ChatWidget,
    ChatWidgetTab,
    AIChatButton,
    WorkbenchTabExtension,
    DirectMessageButton,
    EmployeePresenter,
    InlineCommentThread,
    ChannelsAndDMs,
    ForwardMessageDialog
  },
  activity: {
    ChannelCreatedMessage,
    MembersChangedMessage
  },
  function: {
    CommentsApplier,
    GetDmName: getDmName,
    GetFragment: getTitle,
    GetLink: getMessageLink,
    DirectTitleProvider,
    DirectLabelProvider,
    ChannelTitleProvider,
    CanDeleteMessage: canDeleteMessage,
    CanHideDirect: canHideDirect,
    CanShowDirect: canShowDirect,
    CanCopyMessageLink: canCopyMessageLink,
    CanReportMessage: canReportMessage,
    CanReportPerson: canReportPerson,
    CanDownloadAttachments: canDownloadAttachments,
    GetChunterSpaceLinkFragment: chunterSpaceLinkFragmentProvider,
    GetChunterSpaceLinkId: getChunterSpaceLinkId,
    ParseChunterSpaceLinkId: parseChunterSpaceLinkId,
    GetUnreadThreadsCountStore: getUnreadThreadsCountStore,
    GetThreadLink: getThreadLink,
    ReplyToThread: replyToThread,
    CanReplyToThread: canReplyToThread,
    GetMessageLink: getMessageLocation,
    CloseChatWidgetTab: closeChatWidgetTab,
    OpenChannelInSidebar: openChannelInSidebar,
    OpenDirectForPerson: openDirectForPerson,
    CanTranslateMessage: canTranslateMessage,
    CanSummarizeMessages: canSummarizeMessages,
    OpenThreadInSidebar: openThreadInSidebar,
    LocationDataResolver: locationDataResolver,
    ShowNotifyMarkerFn: async (
      unreadCount: number,
      preference?: NotificationAppearancePreference
    ): Promise<boolean> => {
      if (preference?.showChatBadge === false) return false
      if (unreadCount === 0) return false

      const unread = get(NotificationClientImpl.getClient().unreadByDoc).values()
      return Array.from(unread).some((it) => (it.notifiedMessagesCount ?? 0) > 0 && it.objectArchived !== true)
    }
  },
  completion: {
    ChannelQuery: queryChannels
  },
  actionImpl: {
    ArchiveChannel,
    UnarchiveChannel,
    HideDirect,
    ShowDirect,
    DeleteChatMessage: deleteChatMessage,
    ReplyToThread: replyToThread,
    TranslateMessage: translateMessage,
    SummarizeMessages: summarizeMessages,
    ShowOriginalMessage: showOriginalMessage,
    StartConversation: startConversationAction,
    ReplyToMessage: replyToMessage,
    ForwardMessage: forwardMessage,
    ReportMessage: reportMessage,
    ReportPerson: reportPerson,
    DownloadAttachments: downloadAttachments
  }
})
