//
// Copyright © 2024 Hardcore Engineering Inc.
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

import calendar, { AccessLevel, Event, type ReccuringInstance } from '@hcengineering/calendar'
import contact, { Employee, formatName, Person, PersonSpace, type SocialIdentityRef } from '@hcengineering/contact'
import core, {
  AccountUuid,
  Class,
  combineAttributes,
  concatLink,
  Doc,
  DocumentQuery,
  DocumentUpdate,
  generateId,
  PersonId,
  Ref,
  Space,
  Tx,
  TxCreateDoc,
  TxCUD,
  TxMixin,
  TxProcessor,
  TxRemoveDoc,
  TxUpdateDoc,
  type Timestamp,
  type MixinUpdate,
  type UnsetOptions
} from '@hcengineering/core'
import love, {
  isOffice,
  loveId,
  MeetingMinutes,
  LIVE_MEETING_STATUSES,
  MeetingStatus,
  type Office,
  type MeetingGroup,
  type MeetingEventLink,
  type PermanentMeeting,
  ParticipantInfo,
  Room,
  RoomInfo,
  UserMeetingInvite
} from '@hcengineering/love'
import { getMetadata } from '@hcengineering/platform'
import serverCore, { QueueTopic, TriggerControl } from '@hcengineering/server-core'
import view from '@hcengineering/view'
import { workbenchId } from '@hcengineering/workbench'
import { getAccountBySocialId } from '@hcengineering/server-contact'
import notification, {
  CALL_RING_MS,
  isNativePushEndpoint,
  type QueueCallCancelMessage
} from '@hcengineering/notification'

import { StringPresenterFn, PresenterControl } from '@hcengineering/server-activity'

export { LoveMiddleware } from './middleware'

export async function OnEmployee (txes: Tx[], control: TriggerControl): Promise<Tx[]> {
  const result: Tx[] = []
  const assigned = new Set<Ref<Office>>()
  for (const tx of txes) {
    let employeeId: Ref<Person> | undefined
    let employee: Employee | undefined

    // Handle TxCreateDoc (direct Employee creation)
    if (tx._class === core.class.TxCreateDoc) {
      const createTx = tx as TxCreateDoc<Employee>
      if (createTx.objectClass === contact.mixin.Employee) {
        employee = TxProcessor.createDoc2Doc(createTx)
        employeeId = createTx.objectId
        if (!employee.active) continue
      }
    } else if (tx._class === core.class.TxMixin) {
      // Handle TxMixin (Employee added as mixin to Person) - used by AI bot
      const mixinTx = tx as TxMixin<Person, Employee>
      if (mixinTx.mixin === contact.mixin.Employee) {
        employeeId = mixinTx.objectId
        if (mixinTx.attributes.active === false) {
          const rooms = await control.findAll(control.ctx, love.class.Office, { person: employeeId })
          for (const room of rooms) {
            result.push(control.txFactory.createTxUpdateDoc(room._class, room.space, room._id, { person: null }))
          }
          continue
        }
        if (mixinTx.attributes.active !== true) {
          continue
        }
        // A mixin tx carries only the changed fields: the activation comes from the tx, the role from the stored employee
        employee = (
          await control.findAll(control.ctx, contact.mixin.Employee, { _id: employeeId as Ref<Employee> }, { limit: 1 })
        )[0]
      }
    }

    if (employeeId === undefined || employee === undefined) {
      continue
    }

    if (employee.role === 'GUEST') {
      continue
    }

    // Check if employee already has an office
    const existingRooms = await control.findAll(control.ctx, love.class.Office, { person: employeeId })

    if (existingRooms.length > 0) {
      continue
    }

    // Find a free office and assign it
    const freeRoom = (await control.findAll(control.ctx, love.class.Office, { person: null })).find(
      (it) => !assigned.has(it._id)
    )
    if (freeRoom !== undefined) {
      assigned.add(freeRoom._id)
      result.push(
        control.txFactory.createTxUpdateDoc(freeRoom._class, freeRoom.space, freeRoom._id, {
          person: employeeId
        })
      )
    }
  }
  return result
}

export async function OnUserStatus (txes: Tx[], control: TriggerControl): Promise<Tx[]> {
  return []
}

async function roomJoinHandler (info: ParticipantInfo, control: TriggerControl): Promise<Tx[]> {
  const res: Tx[] = []

  // Participants without a LiveKit sessionId (like AI bot) should not be added to RoomInfo.persons
  // to avoid triggering "room empty" logic when they disconnect (e.g., when stopping transcription)
  if (info.sessionId === null || info.sessionId === undefined) {
    return res
  }

  const roomInfos = await control.queryFind(control.ctx, love.class.RoomInfo, {})

  // Prefer MeetingMinutes association: if a ParticipantInfo references a meeting,
  // use the meeting's attached room as the canonical room for RoomInfo updates.
  let targetRoom = info.room
  if (info.meeting !== undefined) {
    const meeting = (await control.findAll(control.ctx, love.class.MeetingMinutes, { _id: info.meeting }))[0]
    if (meeting?.roomId !== undefined) {
      targetRoom = meeting.roomId
    }
  }

  const roomInfo = roomInfos.find((ri) => ri.room === targetRoom)
  if (roomInfo !== undefined) {
    if (!roomInfo.persons.includes(info.person)) {
      res.push(
        control.txFactory.createTxUpdateDoc(love.class.RoomInfo, core.space.Workspace, roomInfo._id, {
          $push: { persons: info.person }
        })
      )
    }
  } else {
    const room = (await control.findAll(control.ctx, love.class.Room, { _id: targetRoom }))[0]
    if (room === undefined) return []
    res.push(
      control.txFactory.createTxCreateDoc(love.class.RoomInfo, core.space.Workspace, {
        persons: [info.person],
        room: room._id,
        isOffice: isOffice(room)
      })
    )
  }
  if (info.account != null) {
    const meetingMinutes = (
      await control.findAll(control.ctx, love.class.MeetingMinutes, {
        roomId: info.room,
        status: MeetingStatus.Active
      })
    )[0]
    if (meetingMinutes !== undefined) {
      const colab = await control.findAll(control.ctx, core.class.Collaborator, {
        attachedTo: meetingMinutes._id,
        collaborator: info.account
      })
      if (colab.length === 0) {
        res.push(
          control.txFactory.createTxCreateDoc(core.class.Collaborator, core.space.Workspace, {
            attachedTo: meetingMinutes._id,
            attachedToClass: meetingMinutes._class,
            collection: 'collaborators',
            collaborator: info.account
          })
        )
      }
    }
  }
  return res
}

async function dropRoomInfoOnLeave (info: ParticipantInfo, control: TriggerControl): Promise<Tx[]> {
  const res: Tx[] = []
  const roomInfos = await control.queryFind(control.ctx, love.class.RoomInfo, {})
  const oldRoomInfo = roomInfos.find((ri) => ri.persons.includes(info.person))
  if (oldRoomInfo === undefined) return res
  if (oldRoomInfo.persons.length === 1 && oldRoomInfo.persons[0] === info.person) {
    res.push(control.txFactory.createTxRemoveDoc(oldRoomInfo._class, oldRoomInfo.space, oldRoomInfo._id))
  } else {
    res.push(
      control.txFactory.createTxUpdateDoc(love.class.RoomInfo, core.space.Workspace, oldRoomInfo._id, {
        $pull: { persons: info.person }
      })
    )
  }
  return res
}

export async function OnParticipantInfo (txes: Tx[], control: TriggerControl): Promise<Tx[]> {
  const result: Tx[] = []
  for (const tx of txes) {
    const actualTx = tx as TxCUD<ParticipantInfo>
    if (actualTx._class === core.class.TxCreateDoc) {
      const info = TxProcessor.createDoc2Doc(actualTx as TxCreateDoc<ParticipantInfo>)
      result.push(...(await roomJoinHandler(info, control)))
    }
    if (actualTx._class === core.class.TxRemoveDoc) {
      const removedInfo = control.removedMap.get(actualTx.objectId) as ParticipantInfo
      if (removedInfo === undefined) {
        continue
      }
      result.push(...(await dropRoomInfoOnLeave(removedInfo, control)))
      continue
    }
    if (actualTx._class === core.class.TxUpdateDoc) {
      const newRoom = (actualTx as TxUpdateDoc<ParticipantInfo>).operations.room
      const newMeeting = (actualTx as TxUpdateDoc<ParticipantInfo>).operations.meeting
      if (newRoom === undefined && newMeeting === undefined) {
        continue
      }
      const info = (
        await control.findAll(control.ctx, love.class.ParticipantInfo, { _id: actualTx.objectId }, { limit: 1 })
      )[0]
      if (info === undefined) {
        continue
      }
      result.push(...(await dropRoomInfoOnLeave(info, control)))
      result.push(...(await roomJoinHandler(info, control)))
    }
  }
  return result
}

const meetingMinutesUrlPresenter: StringPresenterFn = async (doc: Doc, control: PresenterControl): Promise<string> => {
  const meetingMinutes = doc as MeetingMinutes
  const front = control.branding?.front ?? getMetadata(serverCore.metadata.FrontUrl) ?? ''

  const panelProps = [view.component.EditDoc, meetingMinutes._id, meetingMinutes._class]
  const fragment = encodeURIComponent(panelProps.join('|'))
  const path = `${workbenchId}/${control.workspace.url}/${loveId}#${fragment}`
  return concatLink(front, path)
}

async function OnRoomInfo (txes: TxCUD<RoomInfo>[], control: TriggerControl): Promise<Tx[]> {
  const result: Tx[] = []
  const personsByRoom = new Map<Ref<RoomInfo>, Ref<Person>[]>()
  for (const tx of txes) {
    if (tx._class === core.class.TxRemoveDoc) {
      const roomInfo = control.removedMap.get(tx.objectId) as RoomInfo
      if (roomInfo === undefined) continue
      if (roomInfo.room === love.ids.Reception) continue
      personsByRoom.delete(tx.objectId)
      // Note: We no longer call finishRoomMeetings here on RoomInfo removal.
      // The love service handles room_finished webhook and finishes the specific meeting by meetingId.
      // Calling finishRoomMeetings here would incorrectly finish ALL active meetings for the room.
      continue
    }
    if (tx._class === core.class.TxUpdateDoc) {
      const updateTx = tx as TxUpdateDoc<RoomInfo>
      const pulled = combineAttributes([updateTx.operations], 'persons', '$pull', '$in')
      const pushed = combineAttributes([updateTx.operations], 'persons', '$push', '$each')

      if (pulled.length === 0 && pushed.length === 0) continue
      const roomInfos = await control.queryFind(control.ctx, love.class.RoomInfo, {})
      const roomInfo = roomInfos.find((r) => r._id === tx.objectId)
      if (roomInfo === undefined) continue
      if (roomInfo.room === love.ids.Reception) continue

      const currentPersons = personsByRoom.get(tx.objectId) ?? roomInfo.persons
      const newPersons = currentPersons.filter((p) => !pulled.includes(p)).concat(pushed)

      personsByRoom.set(tx.objectId, newPersons)
    }
  }
  return result
}

async function getPersonSpace (control: TriggerControl, person: Ref<Person>): Promise<PersonSpace> {
  // Find recipient's personal space (PersonSpace)
  return (await control.findAll(control.ctx, contact.class.PersonSpace, { person }, { limit: 1 }))[0]
}

async function findActivePrivateMeetingByRoom (
  control: TriggerControl,
  roomId: Ref<Room>
): Promise<MeetingMinutes | undefined> {
  const meetings = await control.findAll(
    control.ctx,
    love.class.MeetingMinutes,
    { roomId, status: { $in: [MeetingStatus.Active, MeetingStatus.Pending] }, private: true },
    { limit: 1 }
  )
  return meetings[0]
}

async function findResponsesForRequest (
  control: TriggerControl,
  request: UserMeetingInvite
): Promise<UserMeetingInvite[]> {
  if (request.room !== undefined) {
    return await control.findAll(control.ctx, love.class.UserMeetingInvite, {
      kind: 'invite-response',
      from: request.from,
      room: request.room
    })
  }
  return await control.findAll(control.ctx, love.class.UserMeetingInvite, {
    kind: 'invite-response',
    from: request.from,
    to: request.to,
    meeting: request.meeting
  })
}

async function findRequestForResponse (
  control: TriggerControl,
  response: UserMeetingInvite
): Promise<UserMeetingInvite | undefined> {
  if (response.room !== undefined) {
    const list = await control.findAll(
      control.ctx,
      love.class.UserMeetingInvite,
      { kind: 'invite-request', from: response.from, room: response.room },
      { limit: 1 }
    )
    return list[0]
  }
  const list = await control.findAll(
    control.ctx,
    love.class.UserMeetingInvite,
    {
      kind: 'invite-request',
      from: response.from,
      to: response.to,
      meeting: response.meeting
    },
    { limit: 1 }
  )
  return list[0]
}

async function loadInvite (control: TriggerControl, id: Ref<UserMeetingInvite>): Promise<UserMeetingInvite | undefined> {
  const found = (await control.findAll(control.ctx, love.class.UserMeetingInvite, { _id: id }, { limit: 1 }))[0]
  if (found !== undefined) return found
  return control.removedMap.get(id) as UserMeetingInvite | undefined
}

async function findPersonByAccount (control: TriggerControl, account: AccountUuid): Promise<Person | undefined> {
  const persons = await control.findAll<Person>(
    control.ctx,
    contact.class.Person,
    { personUuid: account },
    { limit: 1 }
  )
  return persons[0]
}

/**
 * The client dedups pending invite-requests via `notMatch`, but a request that
 * dies by TTL leaves its response behind, so a re-knock would stack a second
 * chip on the recipient. One pending response per (from, to, room/meeting).
 */
async function createInviteResponseTx (
  control: TriggerControl,
  recipientSpace: Ref<Space>,
  data: {
    from: Ref<Person>
    to: Ref<Person>
    meeting?: Ref<MeetingMinutes>
    room?: Ref<Room>
  }
): Promise<TxCreateDoc<UserMeetingInvite> | undefined> {
  const existing = await control.findAll(
    control.ctx,
    love.class.UserMeetingInvite,
    {
      kind: 'invite-response',
      from: data.from,
      to: data.to,
      status: 'pending',
      ...(data.room !== undefined ? { room: data.room } : { meeting: data.meeting })
    },
    { limit: 1 }
  )
  if (existing.length > 0) return undefined

  return control.txFactory.createTxCreateDoc(
    love.class.UserMeetingInvite,
    recipientSpace,
    {
      kind: 'invite-response',
      from: data.from,
      to: data.to,
      meeting: data.meeting,
      room: data.room,
      status: 'pending'
    },
    generateId<UserMeetingInvite>()
  )
}

async function createInviteNotificationTxs (
  control: TriggerControl,
  recipientPerson: Ref<Person>,
  recipientSpace: PersonSpace,
  sender: Person | undefined,
  source: UserMeetingInvite,
  response: TxCreateDoc<UserMeetingInvite>,
  modifiedOn: number
): Promise<Tx[]> {
  const result: Tx[] = []
  const employee = (
    await control.findAll(
      control.ctx,
      contact.mixin.Employee,
      { _id: recipientPerson as Ref<Employee>, active: true },
      { limit: 1 }
    )
  )[0]
  if (employee?.personUuid == null) return result
  const account = employee.personUuid

  let notificationObjectId: Ref<Doc>
  let notificationObjectClass: Ref<Class<Doc>>

  if (source.meeting !== undefined) {
    const meeting = (
      await control.findAll(control.ctx, love.class.MeetingMinutes, { _id: source.meeting }, { limit: 1 })
    )[0]
    notificationObjectId = meeting?._id ?? source._id
    notificationObjectClass = meeting?._class ?? source._class
  } else {
    notificationObjectId = source.from
    notificationObjectClass = contact.class.Person
  }

  const senderName = sender !== undefined ? formatName(sender.name, control.branding?.lastNameFirst) : 'System'
  // Б flow (knock-to-private-room) — `source.room !== undefined`. The
  // recipient is the meeting owner being asked to admit a stranger, so use
  // the JoinRequest copy ("{name} wants to join the meeting"). Scenario A
  // keeps the InvitingYou wording ("{name} is asking you to join").
  const isKnock = source.room !== undefined
  const messageLabel = isKnock ? love.string.JoinRequestBody : love.string.InvitingYou
  const titleLabel = isKnock ? love.string.JoinRequestTitle : love.string.MeetingRequest
  result.push(
    control.txFactory.createTxCreateDoc(
      notification.class.CreateNotificationAction,
      recipientSpace._id,
      {
        attachedTo: notificationObjectId,
        attachedToClass: notificationObjectClass,
        account,
        type: love.ids.InviteNotification,
        notification: {
          messageIntl: messageLabel,
          icon: love.icon.Invite
        },
        intl: {
          titleIntl: titleLabel,
          bodyIntl: messageLabel,
          intlParams: { name: senderName }
        },
        call: {
          inviteId: response.objectId,
          meetingId: response.attributes.meeting,
          roomId: response.attributes.room,
          callerName: senderName,
          callerPerson: source.from,
          expiresAt: modifiedOn + CALL_RING_MS
        }
      },
      undefined,
      modifiedOn
    )
  )
  return result
}

/**
 * Unified trigger for UserMeetingInvite.
 *
 * Three flows (see docs/knock.md):
 *   A1/A2 — caller invites a user: trigger fans the invite-request out to a
 *           single invite-response in recipient's PersonSpace + notification.
 *   Б     — caller knocks a private room: trigger looks up the meeting in that
 *           room, fans out one invite-response per owner (fallback: members).
 *   Heartbeat — sender's no-op TxUpdateDoc on invite-request resets TTL on
 *           every linked invite-response.
 *   Accept/Decline — recipient's TxUpdateDoc invite-response syncs status to
 *           the invite-request (and meeting on Б accept, plus $push members).
 *   Cancel  — sender's TxRemoveDoc invite-request removes every linked
 *           invite-response.
 */
export async function OnUserMeetingInvite (txes: Tx[], control: TriggerControl): Promise<Tx[]> {
  const result: Tx[] = []
  // Responses gone by cancel, accept or decline: their call stops ringing on the phones.
  const ended: UserMeetingInvite[] = []

  for (const tx of txes) {
    if (tx._class === core.class.TxCreateDoc) {
      const createTx = tx as TxCreateDoc<UserMeetingInvite>
      if (createTx.objectClass !== love.class.UserMeetingInvite) continue

      const invite = TxProcessor.createDoc2Doc(createTx)
      if (invite.kind !== 'invite-request') continue
      if (invite.status !== 'pending') continue
      // Self-invite is only legal for the Б flow (sender places `to = from`
      // because the real recipient is the owner of the locked room).
      if (invite.from === invite.to && invite.room === undefined) continue

      const sender = (await control.findAll(control.ctx, contact.class.Person, { _id: invite.from }, { limit: 1 }))[0]

      if (invite.room !== undefined) {
        // === Scenario B: knock fan-out to all owners ===
        const meeting = await findActivePrivateMeetingByRoom(control, invite.room)
        if (meeting === undefined) continue
        const targets = ((meeting.owners?.length ?? 0) > 0 ? meeting.owners : meeting.members) ?? []
        const seen = new Set<Ref<Person>>()
        for (const ownerAccount of targets) {
          const ownerPerson = await findPersonByAccount(control, ownerAccount)
          if (ownerPerson === undefined) continue
          if (ownerPerson._id === invite.from) continue
          if (seen.has(ownerPerson._id)) continue
          seen.add(ownerPerson._id)
          const ownerSpace = await getPersonSpace(control, ownerPerson._id)
          if (ownerSpace === undefined) continue
          const responseTx = await createInviteResponseTx(control, ownerSpace._id, {
            from: invite.from,
            to: ownerPerson._id,
            room: invite.room,
            meeting: meeting._id
          })
          if (responseTx === undefined) continue
          result.push(responseTx)
          result.push(
            ...(await createInviteNotificationTxs(
              control,
              ownerPerson._id,
              ownerSpace,
              sender,
              invite,
              responseTx,
              tx.modifiedOn
            ))
          )
        }
        continue
      }

      // === Scenario A: invite to user ===
      // If the sender references an existing meeting that's private, silently
      // drop the request unless the sender is one of its owners. This mirrors
      // SpaceSecurityMiddleware: only owners can grow members of a private
      // space, so anyone else trying to drag a new person in must use knock.
      if (invite.meeting !== undefined) {
        const target = (
          await control.findAll<MeetingMinutes>(
            control.ctx,
            love.class.MeetingMinutes,
            { _id: invite.meeting },
            { limit: 1 }
          )
        )[0]
        if (target?.private) {
          const senderAccount = sender?.personUuid as AccountUuid | undefined
          const owners = target.owners ?? []
          const isOwner = senderAccount !== undefined && owners.includes(senderAccount)
          if (!isOwner) continue
          // Grow members up-front so the recipient can see the private meeting
          // space immediately. The owner-caller is allowed to do this (mirrors
          // SpaceSecurityMiddleware), and without it the recipient's accept
          // races a membership write that never happens and the join times out
          // with "MeetingMinutes not found".
          const recipient = await control.findAll<Person>(
            control.ctx,
            contact.class.Person,
            { _id: invite.to },
            { limit: 1 }
          )
          const recipientAccount = recipient[0]?.personUuid as AccountUuid | undefined
          if (recipientAccount !== undefined && !target.members.includes(recipientAccount)) {
            result.push(
              control.txFactory.createTxUpdateDoc(love.class.MeetingMinutes, target.space, target._id, {
                $push: { members: recipientAccount }
              })
            )
          }
        }
      }

      const recipientSpace = await getPersonSpace(control, invite.to)
      if (recipientSpace === undefined) continue
      const responseTx = await createInviteResponseTx(control, recipientSpace._id, {
        from: invite.from,
        to: invite.to,
        meeting: invite.meeting
      })
      if (responseTx === undefined) continue
      result.push(responseTx)
      result.push(
        ...(await createInviteNotificationTxs(
          control,
          invite.to,
          recipientSpace,
          sender,
          invite,
          responseTx,
          tx.modifiedOn
        ))
      )
      continue
    }

    if (tx._class === core.class.TxRemoveDoc) {
      const removeTx = tx as TxCUD<UserMeetingInvite>
      if (removeTx.objectClass !== love.class.UserMeetingInvite) continue
      const sourceDoc = control.removedMap.get(removeTx.objectId) as UserMeetingInvite | undefined
      if (sourceDoc === undefined) continue
      if (sourceDoc.kind === 'invite-request') {
        // Cancel by sender — drop all linked invite-responses.
        const responses = await findResponsesForRequest(control, sourceDoc)
        for (const r of responses) {
          result.push(control.txFactory.createTxRemoveDoc(love.class.UserMeetingInvite, r.space, r._id))
        }
        ended.push(...responses)
      }
      continue
    }

    if (tx._class !== core.class.TxUpdateDoc) continue
    const updateTx = tx as TxUpdateDoc<UserMeetingInvite>
    if (updateTx.objectClass !== love.class.UserMeetingInvite) continue
    const sourceDoc = await loadInvite(control, updateTx.objectId)
    if (sourceDoc === undefined) continue

    if (sourceDoc.kind === 'invite-request') {
      // Heartbeat or other no-op update from sender — proxy a TTL touch to
      // every linked invite-response so they live as long as the request.
      const responses = await findResponsesForRequest(control, sourceDoc)
      for (const r of responses) {
        result.push(
          control.txFactory.createTxUpdateDoc<UserMeetingInvite>(love.class.UserMeetingInvite, r.space, r._id, {
            status: r.status
          })
        )
      }
      continue
    }

    // sourceDoc.kind === 'invite-response'
    const newStatus = updateTx.operations.status
    if (newStatus !== 'accepted' && newStatus !== 'declined') continue
    const newSid = updateTx.operations.acceptedSessionId

    if (sourceDoc.room !== undefined) {
      // === Scenario B: owner accepted or declined the knock ===
      const meeting =
        sourceDoc.meeting !== undefined
          ? (await control.findAll(control.ctx, love.class.MeetingMinutes, { _id: sourceDoc.meeting }, { limit: 1 }))[0]
          : undefined
      if (meeting === undefined) continue
      const actorAccount = await getAccountBySocialId(control, updateTx.modifiedBy)
      const owners = meeting.owners ?? []
      const authorized =
        actorAccount !== null &&
        (owners.length > 0 ? owners.includes(actorAccount) : meeting.members.includes(actorAccount))
      if (!authorized) continue

      const request = await findRequestForResponse(control, sourceDoc)

      if (newStatus === 'accepted') {
        const knockerPerson = (
          await control.findAll(control.ctx, contact.class.Person, { _id: sourceDoc.from }, { limit: 1 })
        )[0]
        const knockerAccount = knockerPerson?.personUuid as AccountUuid | undefined
        if (knockerAccount !== undefined && !meeting.members.includes(knockerAccount)) {
          result.push(
            control.txFactory.createTxUpdateDoc(love.class.MeetingMinutes, meeting.space, meeting._id, {
              $push: { members: knockerAccount }
            })
          )
        }
        // Drop every sibling invite-response for this knock — the room is open.
        const siblings = await findResponsesForRequest(control, sourceDoc)
        for (const s of siblings) {
          result.push(control.txFactory.createTxRemoveDoc(love.class.UserMeetingInvite, s.space, s._id))
        }
        ended.push(...siblings)
        if (request !== undefined) {
          const upd: DocumentUpdate<UserMeetingInvite> = { status: 'accepted', meeting: meeting._id }
          if (newSid !== undefined) upd.acceptedSessionId = newSid
          result.push(
            control.txFactory.createTxUpdateDoc(love.class.UserMeetingInvite, request.space, request._id, upd)
          )
        }
      } else {
        // decline by THIS owner — remove only this response.
        result.push(
          control.txFactory.createTxRemoveDoc(love.class.UserMeetingInvite, updateTx.objectSpace, updateTx.objectId)
        )
        ended.push(sourceDoc)
        // If no responses remain, sync request.status = declined for the knocker.
        if (request !== undefined) {
          const remaining = (await findResponsesForRequest(control, sourceDoc)).filter((r) => r._id !== sourceDoc._id)
          if (remaining.length === 0) {
            result.push(
              control.txFactory.createTxUpdateDoc(love.class.UserMeetingInvite, request.space, request._id, {
                status: 'declined'
              })
            )
          }
        }
      }
      continue
    }

    // === Scenario A: invite-response accept/decline ===
    // Per docs/knock.md: trigger removes the invite-response right away and
    // syncs status (+acceptedSessionId) onto the invite-request. Recipient
    // waits via a separate live-query on MeetingMinutes (members ⊇ [me, from]
    // in the caller's office) and auto-joins when the caller's A2 client
    // creates the meeting.
    result.push(
      control.txFactory.createTxRemoveDoc(love.class.UserMeetingInvite, updateTx.objectSpace, updateTx.objectId)
    )
    ended.push(sourceDoc)
    const requestA = await findRequestForResponse(control, sourceDoc)
    if (requestA !== undefined) {
      const upd: DocumentUpdate<UserMeetingInvite> = { status: newStatus }
      if (newSid !== undefined) upd.acceptedSessionId = newSid
      result.push(control.txFactory.createTxUpdateDoc(love.class.UserMeetingInvite, requestA.space, requestA._id, upd))
    }
  }

  await queueCallCancels(control, ended)
  return result
}

/**
 * Straight to the push queue, not through services/notifications: nothing there knows the call.
 * So a cancel can overtake its own call push; the app checks the invite once awake.
 * A response that dies by TTL sends nothing, the push's `expiresAt` stops the ringing then.
 */
async function queueCallCancels (control: TriggerControl, responses: UserMeetingInvite[]): Promise<void> {
  if (control.queue === undefined || responses.length === 0) return
  try {
    const persons = await control.findAll(control.ctx, contact.class.Person, {
      _id: { $in: responses.map((it) => it.to) }
    })
    const accounts = new Map(persons.map((it) => [it._id, it.personUuid as AccountUuid | undefined]))
    const subscriptions = (
      await control.findAll(control.ctx, notification.class.PushSubscription, {
        user: { $in: [...accounts.values()].filter((it) => it !== undefined) }
      })
    ).filter((it) => isNativePushEndpoint(it.endpoint))
    const messages: QueueCallCancelMessage[] = []
    for (const response of responses) {
      const account = accounts.get(response.to)
      const pushSubscriptions = subscriptions.filter((it) => it.user === account)
      if (account === undefined || pushSubscriptions.length === 0) continue
      messages.push({
        kind: 'call-cancel',
        id: `call-cancel:${response._id}`,
        account,
        objectId: response._id,
        objectClass: response._class,
        objectSpace: response.space,
        pushSubscriptions
      })
    }
    if (messages.length === 0) return
    const producer = control.queue.getProducer<QueueCallCancelMessage>(control.ctx, QueueTopic.UserNotifications)
    await producer.send(control.ctx, control.workspace.uuid, messages)
  } catch (err) {
    control.ctx.error('Could not queue call cancel', { err })
  }
}

/**
 * Ends the live sessions an edit made unreachable: the query names them exactly - a cancelled
 * occurrence has one, a deleted series all of them.
 */
async function finishLiveSessions (control: TriggerControl, query: DocumentQuery<MeetingMinutes>): Promise<Tx[]> {
  const live = await control.findAll(control.ctx, love.class.MeetingMinutes, {
    ...query,
    status: { $in: LIVE_MEETING_STATUSES }
  })
  const endTs = Date.now()
  return live.map((meetingDoc) =>
    control.txFactory.createTxUpdateDoc(
      love.class.MeetingMinutes,
      meetingDoc.space,
      meetingDoc._id,
      {
        status: MeetingStatus.Finished,
        meetingEnd: endTs
      },
      undefined,
      undefined,
      core.account.System
    )
  )
}

/** The meeting a document belongs to: the link mixin the calendar mirrors onto every copy. */
function meetingOfEvent (control: TriggerControl, event: Event | undefined): Ref<PermanentMeeting> | undefined {
  return control.hierarchy.asIf(event, love.mixin.MeetingEventLink)?.permanentMeeting
}

/** The meeting living off a master series: the back-reference on its mixin, else its own `event`. */
async function meetingOfSeries (control: TriggerControl, master: Event): Promise<Ref<PermanentMeeting> | undefined> {
  const linked = meetingOfEvent(control, master)
  if (linked !== undefined) return linked
  const own = await control.findAll(control.ctx, love.class.PermanentMeeting, { event: master._id }, { limit: 1 })
  return own[0]?._id
}

/**
 * Sessions are filed by `meeting` + `occurrence`, so a cancelled occurrence reaches the
 * meeting through the master. One session per occurrence, so the others stay.
 */
async function finishMeetingOccurrenceSessions (
  control: TriggerControl,
  seriesId: string | undefined,
  occurrence: Timestamp | undefined
): Promise<Tx[]> {
  if (seriesId === undefined || occurrence === undefined) return []
  const masters = await control.findAll(control.ctx, calendar.class.Event, {
    eventId: seriesId,
    access: AccessLevel.Owner
  })
  const result: Tx[] = []
  for (const master of masters) {
    const meeting = await meetingOfSeries(control, master)
    if (meeting === undefined) continue
    result.push(...(await finishLiveSessions(control, { meeting, occurrence })))
  }
  return result
}

/**
 * Meetings to remove with a deleted series: the link mixin comes first, since a meeting made
 * before `event` was kept has only the link; a participant's copy never matches and stays.
 */
async function removeMeetingOfSeries (
  control: TriggerControl,
  seriesId: Ref<Event>,
  linked: Ref<PermanentMeeting> | undefined
): Promise<Tx[]> {
  const byEvent = await control.findAll(control.ctx, love.class.PermanentMeeting, { event: seriesId }, { limit: 10 })
  const byLink =
    linked !== undefined && !byEvent.some((it) => it._id === linked)
      ? await control.findAll(control.ctx, love.class.PermanentMeeting, { _id: linked }, { limit: 1 })
      : []
  return [...byEvent, ...byLink]
    .filter((meeting) => !control.removedMap.has(meeting._id))
    .map((meeting) => control.txFactory.createTxRemoveDoc(love.class.PermanentMeeting, meeting.space, meeting._id))
}

/**
 * The person behind a social id: an identity's id is the social id itself, so the lookup is by
 * `_id` and not by a field.
 */
async function personOfSocialId (control: TriggerControl, socialId: PersonId): Promise<Ref<Person> | undefined> {
  const identity = (
    await control.findAll(
      control.ctx,
      contact.class.SocialIdentity,
      { _id: { $in: [socialId as SocialIdentityRef] } },
      { limit: 1 }
    )
  )[0]
  return identity?.attachedTo as Ref<Person> | undefined
}

/**
 * Without a departure the copy comes back on the next series update, which materialises one
 * per participant. Only the owner's own removal counts; an admin's or cascade's keeps it.
 */
async function leaveMeetingOfRemovedCopy (
  control: TriggerControl,
  removeTx: TxRemoveDoc<Event>,
  removed: Event | undefined
): Promise<Tx[]> {
  if (removed === undefined) return []
  // The master is the series itself: removing it deletes the meeting, it is not a departure.
  if (removed.access === AccessLevel.Owner) return []
  const meetingRef = meetingOfEvent(control, removed)
  if (meetingRef === undefined) return []

  const copyOwner = await personOfSocialId(control, (removed.user ?? removed.createdBy) as PersonId)
  const remover = await personOfSocialId(control, removeTx.modifiedBy as PersonId)
  if (copyOwner === undefined || copyOwner !== remover) return []

  const meeting = (
    await control.findAll(control.ctx, love.class.PermanentMeeting, { _id: meetingRef }, { limit: 1 })
  )[0]
  if (meeting === undefined) return []
  const person = (await control.findAll(control.ctx, contact.class.Person, { _id: copyOwner }, { limit: 1 }))[0]
  const account = person?.personUuid as AccountUuid | undefined
  if (account === undefined) return []
  if (meeting.owners?.includes(account) === true) return []

  // A member leaves through the member list: the meeting trigger writes the list to the series
  // too, so the participant goes with it and the copy is not materialised again.
  if (meeting.members?.includes(account) ?? false) {
    return [
      control.txFactory.createTxUpdateDoc(love.class.PermanentMeeting, meeting.space, meeting._id, {
        $pull: { members: account }
      })
    ]
  }

  // Not a member (the invitation only reached the series): the master's participant list is
  // all there is to drop, and the members derived from it follow.
  const result: Tx[] = []
  const masters = await control.findAll(control.ctx, calendar.class.Event, {
    eventId: removed.eventId,
    access: AccessLevel.Owner
  })
  for (const master of masters) {
    if (master.participants?.includes(copyOwner) ?? false) {
      result.push(
        control.txFactory.createTxUpdateDoc(master._class, master.space, master._id, {
          participants: master.participants.filter((it) => it !== copyOwner)
        })
      )
    }
  }
  return result
}

/**
 * Trigger to update MeetingMinutes when Event is updated
 * - Ends the sessions of a deleted series and of a cancelled occurrence
 * - Removes the meeting whose series was deleted
 * - Takes a participant out of the meeting when they delete their own card
 * - Updates members when Event participants change
 */
export async function OnEventUpdate (txes: Tx[], control: TriggerControl): Promise<Tx[]> {
  const result: Tx[] = []

  for (const tx of txes) {
    // Deleting the series must not leave a live session behind: nobody could end it any more.
    // Only the owner's copy is the master; deleting a participant's copy ends nothing.
    if (tx._class === core.class.TxRemoveDoc) {
      const removeTx = tx as TxRemoveDoc<Event>
      if (!control.hierarchy.isDerived(removeTx.objectClass, calendar.class.Event)) continue
      const gone =
        (control.removedMap.get(removeTx.objectId) as Event | undefined) ??
        (await control.findAll(control.ctx, calendar.class.Event, { _id: removeTx.objectId }, { limit: 1 }))[0]

      // The series is the meeting: without it there is no schedule and no way back, so it goes
      // for everyone. Only the master: a participant's copy must not take the meeting down.
      const master = gone?.access === AccessLevel.Owner ? gone : undefined
      result.push(...(await removeMeetingOfSeries(control, removeTx.objectId, meetingOfEvent(control, master))))
      // A participant deleting their own card leaves instead of deleting what belongs to everybody.
      result.push(...(await leaveMeetingOfRemovedCopy(control, removeTx, gone)))

      // Some pipelines hand the trigger an already removed document: the series cannot be resolved.
      if (gone === undefined) continue

      // A removed occurrence is one occurrence, even when the calendar truncates a series by removing
      // its materialised occurrences: only the master takes the whole series down with it.
      const isOccurrence = control.hierarchy.isDerived(gone._class, calendar.class.ReccuringInstance)
      const removedOccurrence = isOccurrence ? (gone as ReccuringInstance).originalStartTime : undefined
      const seriesId = (gone as Partial<ReccuringInstance>).recurringEventId ?? gone.eventId
      // A persisted occurrence keeps `access: Owner` but is not the master, and the migration strips
      // its mixin: the master is the document that tells whether the series is a meeting at all.
      const seriesMaster = isOccurrence
        ? seriesId === undefined
          ? undefined
          : (
              await control.findAll(
                control.ctx,
                calendar.class.ReccuringEvent,
                { eventId: seriesId, access: AccessLevel.Owner },
                { limit: 1 }
              )
            )[0]
        : gone.access === AccessLevel.Owner
          ? gone
          : undefined
      if (seriesMaster === undefined) continue
      // A persisted occurrence carries the master's eventId in whichever calendar it lives: only the
      // master's own calendar says the occurrence is off for everybody.
      if (gone !== seriesMaster && gone.space !== seriesMaster.space) continue
      if (!control.hierarchy.hasMixin(seriesMaster, love.mixin.MeetingEventLink)) continue

      result.push(
        ...(await finishLiveSessions(control, {
          eventId: seriesId,
          ...(removedOccurrence !== undefined ? { occurrence: removedOccurrence } : {})
        }))
      )
      result.push(...(await finishMeetingOccurrenceSessions(control, seriesId, removedOccurrence)))
      continue
    }

    // `deleteRecHandler` cancels an occurrence by creating a copy marked `isCancelled`; its
    // session is under way with the card gone: nobody could end it any more.
    if (tx._class === core.class.TxCreateDoc) {
      const createTx = tx as TxCreateDoc<Event>
      if (!control.hierarchy.isDerived(createTx.objectClass, calendar.class.Event)) continue
      const created = createTx.attributes as Partial<ReccuringInstance> | undefined
      const seriesId = created?.recurringEventId ?? created?.eventId
      if (created?.isCancelled !== true || seriesId === undefined) continue
      // Only the organiser's cancellation ends the occurrence: a participant's copy lives in their
      // own calendar, and cancelling it there says nothing about the meeting of the others.
      const master = (
        await control.findAll(
          control.ctx,
          calendar.class.ReccuringEvent,
          { eventId: seriesId, access: AccessLevel.Owner },
          { limit: 1 }
        )
      )[0]
      if (createTx.objectSpace !== master?.space) continue
      const occurrence = created.originalStartTime ?? created.date
      result.push(
        ...(await finishLiveSessions(control, {
          eventId: seriesId,
          ...(occurrence !== undefined ? { occurrence } : {})
        }))
      )
      result.push(...(await finishMeetingOccurrenceSessions(control, seriesId, occurrence)))
      continue
    }

    if (tx._class !== core.class.TxUpdateDoc) continue

    const cudTx = tx as TxCUD<Event>
    // A series is a ReccuringEvent, so the whole Event hierarchy has to pass - an exact class
    // check silently skipped every recurring meeting.
    if (!control.hierarchy.isDerived(cudTx.objectClass, calendar.class.Event)) continue

    // Get the event
    const event = (await control.findAll(control.ctx, calendar.class.Event, { _id: cudTx.objectId }, { limit: 1 }))[0]
    if (event === undefined) continue
    if (event.access !== AccessLevel.Owner) continue

    // Sessions are filed under the series, not a mixin reference: each occurrence has its own,
    // pinned by `originalStartTime`; a master's edit hits every live one, and two can overlap.
    const seriesId = (event as Partial<ReccuringInstance>).recurringEventId ?? event.eventId
    const ops = (tx as TxUpdateDoc<Event>).operations

    // The same cancellation written in place: a persisted occurrence loses its mixin in the
    // migration, so only the master can say the series is a meeting at all.
    const instance = event as ReccuringInstance
    if ((ops as Partial<ReccuringInstance>).isCancelled === true && instance.originalStartTime !== undefined) {
      // Only the organiser's cancellation ends the occurrence: a participant's copy lives in the
      // calendar of its holder, and cancelling there says nothing about the meeting of the others.
      const master = (
        await control.findAll(
          control.ctx,
          calendar.class.ReccuringEvent,
          { eventId: seriesId, access: AccessLevel.Owner },
          { limit: 1 }
        )
      )[0]
      if (master === undefined) continue
      if (event.space !== master.space) continue
      if (!control.hierarchy.hasMixin(master, love.mixin.MeetingEventLink)) continue
      result.push(
        ...(await finishLiveSessions(control, {
          eventId: seriesId,
          occurrence: instance.originalStartTime
        }))
      )
      // The session opened from the meeting list knows the meeting, not the series.
      result.push(...(await finishMeetingOccurrenceSessions(control, seriesId, instance.originalStartTime)))
      continue
    }

    // Check if event has MeetingEventLink mixin
    const hasMeetingMixin = control.hierarchy.hasMixin(event, love.mixin.MeetingEventLink)
    if (!hasMeetingMixin) continue

    // A meeting's people are its series' participants: without the membership it never appears
    // for them - the list is a space, and only members see it.
    const participantsOps = (tx as TxUpdateDoc<Event>).operations.participants
    if (participantsOps !== undefined) {
      result.push(...(await permanentMeetingMembersTxes(control, event, participantsOps)))
    }

    // Sessions are filed under the series, not a mixin reference: each occurrence has its own,
    // pinned by `originalStartTime`; a master's edit hits every live one, and two can overlap.
    const query: DocumentQuery<MeetingMinutes> = {
      eventId: seriesId,
      status: { $in: LIVE_MEETING_STATUSES }
    }
    if (control.hierarchy.isDerived(event._class, calendar.class.ReccuringInstance)) {
      query.occurrence = (event as ReccuringInstance).originalStartTime
    }

    const meetings = await control.findAll(control.ctx, love.class.MeetingMinutes, query)
    if (meetings.length === 0) continue

    if (ops.participants === undefined) continue

    // Resolved once, not per session: the participants of the event are the same for all of them.
    const added: AccountUuid[] = []
    for (const participantRef of ops.participants) {
      const person = (
        await control.findAll(control.ctx, contact.class.Person, { _id: participantRef }, { limit: 1 })
      )[0]
      if (person?.personUuid !== undefined) added.push(person.personUuid as AccountUuid)
    }

    for (const meetingDoc of meetings) {
      const newMembers = added.filter((it) => !meetingDoc.members.includes(it))
      if (newMembers.length === 0) continue
      result.push(
        control.txFactory.createTxUpdateDoc(love.class.MeetingMinutes, meetingDoc.space, meetingDoc._id, {
          $push: { members: { $each: newMembers, $position: 0 } }
        })
      )
    }
  }

  return result
}

/**
 * The accounts the update drops: an explicit list replaces them, a `$pull` removes them.
 * An owner outside `members` cannot open a session (403); a trigger cannot veto, so push back.
 */
function missingFrom (
  ops: {
    members?: AccountUuid[]
    owners?: AccountUuid[]
    $pull?: {
      members?: AccountUuid | AccountUuid[] | { $in: AccountUuid[] }
      owners?: AccountUuid | AccountUuid[] | { $in: AccountUuid[] }
    }
  },
  field: 'members' | 'owners',
  accounts: AccountUuid[]
): AccountUuid[] {
  const next = ops[field]
  const missing = next !== undefined ? accounts.filter((it) => !next.includes(it)) : []
  const pulled = ops.$pull?.[field]
  if (pulled !== undefined) {
    const pulledAccounts = Array.isArray(pulled) ? pulled : typeof pulled === 'object' ? pulled.$in : [pulled]
    for (const account of accounts) {
      if (pulledAccounts.includes(account) && !missing.includes(account)) missing.push(account)
    }
  }
  return missing
}

/**
 * A removal the collection it lives in knows about: an event sits inside its calendar
 * (`attachedTo`/`collection`), and a bare `TxRemoveDoc` for it is not applied.
 */
function removeEventTx (control: TriggerControl, event: Event): Tx {
  const inner = control.txFactory.createTxRemoveDoc(event._class, event.space, event._id)
  const collection = event.collection
  if (collection === undefined || event.attachedTo === undefined) return inner
  return control.txFactory.createTxCollectionCUD(
    event.attachedToClass,
    event.attachedTo,
    event.space,
    collection,
    inner
  )
}

/**
 * The series of a meeting. Mixin documents are tried first; the nested path is what this
 * storage answers.
 */
async function seriesEventsOf (control: TriggerControl, meetingId: Ref<PermanentMeeting>): Promise<Event[]> {
  const links = await control.findAll(
    control.ctx,
    love.mixin.MeetingEventLink,
    { permanentMeeting: meetingId },
    { limit: 50 }
  )
  if (links.length > 0) {
    const events = await control.findAll(control.ctx, calendar.class.Event, { _id: { $in: links.map((it) => it._id) } })
    if (events.length > 0) {
      return events
    }
  }
  return await control.findAll(
    control.ctx,
    calendar.class.Event,
    { [`${love.mixin.MeetingEventLink}.permanentMeeting`]: meetingId },
    { limit: 50 }
  )
}

/** The member list a transaction leaves behind: the new array, or the current one with its patch. */
function membersAfter (
  members: AccountUuid[],
  ops: {
    members?: AccountUuid[]
    $push?: { members?: AccountUuid | AccountUuid[] | { $each: AccountUuid[] } }
    $pull?: { members?: AccountUuid | AccountUuid[] | { $in: AccountUuid[] } }
  },
  keep: AccountUuid[]
): AccountUuid[] {
  let next = ops.members !== undefined ? [...ops.members] : [...members]
  const pushed = ops.$push?.members
  const pushedAccounts = pushed === undefined ? [] : Array.isArray(pushed) ? pushed : [pushed]
  const pushedList = pushedAccounts.flatMap((it) =>
    typeof it === 'object' && '$each' in it ? it.$each : [it as AccountUuid]
  )
  for (const account of pushedList) {
    if (!next.includes(account)) next.push(account)
  }
  const pulled = ops.$pull?.members
  const pulledAccounts = pulled === undefined ? [] : Array.isArray(pulled) ? pulled : [pulled]
  const pulledList = pulledAccounts.flatMap((it) => (typeof it === 'object' ? it.$in : [it]))
  if (pulledList.length > 0) next = next.filter((it) => !pulledList.includes(it))
  // Owners are put back by the rules above, so they stay participants of the series as well.
  for (const account of keep) {
    if (!next.includes(account)) next.push(account)
  }
  return next
}

/**
 * The calendar trigger prunes copies only when the event's participants change, so the series
 * must follow the meeting's members itself.
 */
async function seriesParticipantsTxes (
  control: TriggerControl,
  meeting: PermanentMeeting,
  members: AccountUuid[]
): Promise<Tx[]> {
  const series = await seriesEventsOf(control, meeting._id)
  if (series.length === 0) return []
  const persons: Array<Ref<Person>> =
    members.length === 0
      ? []
      : (await control.findAll(control.ctx, contact.class.Person, { personUuid: { $in: members } })).map((it) => it._id)
  const res: Tx[] = []
  for (const event of series) {
    const current = (event.participants ?? []) as Array<Ref<Person>>
    const same = current.length === persons.length && persons.every((person) => current.includes(person))
    if (same) continue
    res.push(control.txFactory.createTxUpdateDoc(event._class, event.space, event._id, { participants: persons }))
  }
  return res
}

/**
 * The other half of the invariant: a person added to the series becomes a member, and that is
 * what makes the meeting visible - the list is a space, seen by its members.
 */
async function permanentMeetingMembersTxes (
  control: TriggerControl,
  event: Event,
  participants: Array<Ref<Person>>
): Promise<Tx[]> {
  const meetingRef = control.hierarchy.asIf(event, love.mixin.MeetingEventLink)?.permanentMeeting
  if (meetingRef === undefined) return []
  const meeting = (
    await control.findAll(control.ctx, love.class.PermanentMeeting, { _id: meetingRef }, { limit: 1 })
  )[0]
  if (meeting === undefined) return []

  const persons =
    participants.length === 0
      ? []
      : await control.findAll(control.ctx, contact.class.Person, { _id: { $in: participants } })
  const accounts = persons
    .map((it) => it.personUuid as AccountUuid | undefined)
    .filter((it): it is AccountUuid => it !== undefined)
  const members = [...new Set([...(meeting.owners ?? []), ...accounts])]
  const current = meeting.members ?? []
  const removed = current.filter((it) => !members.includes(it))
  const added = members.filter((it) => !current.includes(it))
  const result: Tx[] = []
  if (removed.length > 0) {
    result.push(
      control.txFactory.createTxUpdateDoc(love.class.PermanentMeeting, meeting.space, meeting._id, {
        $pull: { members: { $in: removed } }
      })
    )
  }
  if (added.length > 0) {
    result.push(
      control.txFactory.createTxUpdateDoc(love.class.PermanentMeeting, meeting.space, meeting._id, {
        $push: { members: { $each: added, $position: 0 } }
      })
    )
  }
  return result
}

export async function OnPermanentMeetingUpdate (txes: Tx[], control: TriggerControl): Promise<Tx[]> {
  const result: Tx[] = []

  for (const tx of txes) {
    // Deleting a permanent meeting leaves its running session behind the same way a deleted series
    // does: the panel is the only place that could end it, and it goes away with the meeting.
    if (tx._class === core.class.TxRemoveDoc) {
      const removeTx = tx as TxRemoveDoc<PermanentMeeting>
      if (removeTx.objectClass !== love.class.PermanentMeeting) continue
      result.push(...(await finishLiveSessions(control, { meeting: removeTx.objectId })))
      // The series is part of the meeting: left behind, the planner keeps an event that still
      // looks like a meeting and refuses to open with "the meeting is not open".
      const series = await seriesEventsOf(control, removeTx.objectId)
      for (const event of series) {
        // Every copy of the series goes with it: the calendar's own cascade reads the removed document
        // from the trigger map, and a removal this trigger generates is not in it yet.
        const copies = await control.findAll(control.ctx, calendar.class.Event, { eventId: event.eventId })
        for (const copy of copies.length > 0 ? copies : [event]) {
          result.push(removeEventTx(control, copy))
        }
      }
      continue
    }

    if (tx._class !== core.class.TxUpdateDoc) continue

    const cudTx = tx as TxUpdateDoc<PermanentMeeting>
    if (cudTx.objectClass !== love.class.PermanentMeeting) continue

    const ops = cudTx.operations as {
      members?: AccountUuid[]
      owners?: AccountUuid[]
      group?: Ref<MeetingGroup> | null
      $unset?: { group?: number }
      $push?: {
        members?: AccountUuid | AccountUuid[] | { $each: AccountUuid[] }
        owners?: AccountUuid | AccountUuid[] | { $each: AccountUuid[] }
      }
      $pull?: {
        members?: AccountUuid | AccountUuid[] | { $in: AccountUuid[] }
        owners?: AccountUuid | AccountUuid[] | { $in: AccountUuid[] }
      }
    }

    // The meetings list groups events by the group of their meeting: the event carries a copy, so it
    // has to follow every change of the meeting's group.
    if (ops.group !== undefined || ops.$unset?.group !== undefined) {
      const meeting = (
        await control.findAll(control.ctx, love.class.PermanentMeeting, { _id: cudTx.objectId }, { limit: 1 })
      )[0]
      if (meeting !== undefined) {
        const group = ops.$unset?.group !== undefined ? undefined : (ops.group ?? meeting.group)
        const attributes: MixinUpdate<Event, MeetingEventLink> & UnsetOptions =
          group === undefined ? { $unset: { group: 1 } } : { group }
        for (const event of await seriesEventsOf(control, cudTx.objectId)) {
          result.push(
            control.txFactory.createTxMixin(
              event._id,
              event._class,
              event.space,
              love.mixin.MeetingEventLink,
              attributes
            )
          )
        }
      }
    }

    const touchesMembers =
      ops.members !== undefined || ops.$pull?.members !== undefined || ops.$push?.members !== undefined
    const touchesOwners = ops.owners !== undefined || ops.$pull?.owners !== undefined
    if (!touchesMembers && !touchesOwners) continue

    const meeting = (
      await control.findAll(control.ctx, love.class.PermanentMeeting, { _id: cudTx.objectId }, { limit: 1 })
    )[0]
    if (meeting === undefined) continue

    // Only the creator can delete the meeting, so losing it leaves one nobody can remove.
    // `createdBy` holds a social id; an old document without one keeps the plain owner rule.
    const creator = meeting.createdBy !== undefined ? await getAccountBySocialId(control, meeting.createdBy) : null

    const owners = meeting.owners ?? []
    const missingOwners = touchesOwners ? missingFrom(ops, 'owners', owners) : []
    if (touchesOwners && creator !== null && !owners.includes(creator)) missingOwners.push(creator)

    // The creator stays a member even on a document that predates the owner rule.
    const protectedMembers = creator !== null && !owners.includes(creator) ? [...owners, creator] : owners
    const missing = touchesMembers ? missingFrom(ops, 'members', protectedMembers) : []
    // The series follows the membership: walking out of the meeting has to take the meeting out of
    // that person's planner, and joining it has to put it there.
    if (touchesMembers) {
      const members = membersAfter(meeting.members ?? [], ops, protectedMembers)
      result.push(...(await seriesParticipantsTxes(control, meeting, members)))
      const sessions = await control.findAll(control.ctx, love.class.MeetingMinutes, {
        meeting: meeting._id,
        status: { $in: LIVE_MEETING_STATUSES }
      })
      const pulled = ops.$pull?.members
      const removed =
        pulled === undefined ? [] : Array.isArray(pulled) ? pulled : typeof pulled === 'object' ? pulled.$in : [pulled]
      for (const session of sessions) {
        const added = members.filter((it) => !session.members.includes(it))
        if (added.length > 0) {
          result.push(
            control.txFactory.createTxUpdateDoc(love.class.MeetingMinutes, session.space, session._id, {
              $push: { members: { $each: added, $position: 0 } }
            })
          )
        }
        const revoked = removed.filter((it) => !members.includes(it) && session.members.includes(it))
        if (revoked.length > 0) {
          result.push(
            control.txFactory.createTxUpdateDoc(love.class.MeetingMinutes, session.space, session._id, {
              $pull: { members: { $in: revoked } }
            })
          )
        }
      }
    }
    if (missing.length === 0 && missingOwners.length === 0) continue

    control.ctx.warn('[OnPermanentMeetingUpdate] Owner is not in the members, pushed back', {
      meeting: cudTx.objectId,
      missing,
      missingOwners
    })
    if (missingOwners.length > 0) {
      result.push(
        control.txFactory.createTxUpdateDoc(love.class.PermanentMeeting, meeting.space, meeting._id, {
          $push: { owners: { $each: missingOwners, $position: 0 } }
        })
      )
    }
    if (missing.length > 0) {
      result.push(
        control.txFactory.createTxUpdateDoc(love.class.PermanentMeeting, meeting.space, meeting._id, {
          $push: { members: { $each: missing, $position: 0 } }
        })
      )
    }
  }

  return result
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export default async () => ({
  function: {
    MeetingMinutesUrlPresenter: meetingMinutesUrlPresenter
  },
  trigger: {
    OnEmployee,
    OnUserStatus,
    OnParticipantInfo,
    OnRoomInfo,
    OnUserMeetingInvite,
    OnEventUpdate,
    OnPermanentMeetingUpdate
  }
})
