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
//
// Creating a permanent meeting writes two documents: the series that puts the meeting into the
// schedule and the always-open room itself. Both live here rather than in `utils.ts` so the pair can
// be exercised without a browser: everything environment-shaped (who I am, which calendar, which
// time zone) arrives in `ScheduleContext`.
//

import calendar, {
  AccessLevel,
  generateEventId,
  getPrimaryCalendar,
  saveUTC,
  type Calendar,
  type Event,
  type ReccuringEvent,
  type RecurringRule
} from '@hcengineering/calendar'
import core, {
  generateId,
  getCurrentAccount,
  type AccountUuid,
  type Client,
  type DocumentUpdate,
  type MixinUpdate,
  type MarkupBlobRef,
  type PersonId,
  type Ref,
  type Space,
  type TxOperations,
  type UnsetOptions
} from '@hcengineering/core'
import {
  defaultMeetingAccess,
  descriptionMarkup,
  type MeetingEventLink,
  type PermanentMeeting,
  type Room,
  type RoomLanguage,
  RoomType
} from '@hcengineering/love'
import contact, { type Person } from '@hcengineering/contact'
import { movedRule, periodRules, retimedRules, ruleToPeriod } from './period'
import love from './plugin'

/** Everything the two writers below cannot know on their own: the caller's identity and defaults. */
export interface ScheduleContext {
  calendarId: Ref<Calendar>
  space: Ref<Space>
  timeZone: string
  me: AccountUuid
  primarySocialId: PersonId
  /** Language of the meeting itself: it has no room to inherit it from any more. */
  language: string
  /** Applied only when the input carries a password; a session-less meeting needs the service call. */
  setGuestPassword: (
    meeting: Ref<PermanentMeeting>,
    password: string | null,
    start?: 'link' | 'members'
  ) => Promise<void>
  /** Start policy of the link, patched by the service: a client snapshot would drop the hash. */
  setMeetingAccess: (meeting: Ref<PermanentMeeting>, patch: { start?: 'link' | 'members' }) => Promise<void>
}

export interface PermanentMeetingInput {
  name: string
  /** Absent on a save that did not move the schedule: the series keeps its date and length. */
  startDate?: number
  /** Absent on a save that did not move the schedule: the series keeps its date and length. */
  duration?: number
  /** Free text of the event; a permanent meeting keeps the rich description on its own document. */
  description?: string
  /** The fields pick whole days: the series covers the day, and the time of the fields is ignored. */
  allDay?: boolean
  /** Zone the user picked; absent falls back to the caller's own. */
  timeZone?: string
  /** Office room the session runs in. Only a one-off meeting has one. */
  room?: Ref<Room>
  /** Repeat period in msec; absent creates a one-off meeting. */
  period?: number
  /** Explicit recurrence from the editor, only when the user changed it. */
  rules?: RecurringRule[]
  members: AccountUuid[]
  /** Lead time of the single reminder; the smallest of `reminders` when the list is set. */
  reminderBefore: number
  /** Every lead time the user asked for. The calendar keeps a list, the meeting one value. */
  reminders?: number[]
  /** Plain-text guest password to set, '' to leave it as is, null to remove. */
  guestPassword?: string | null
  /** Who may start the session. Written over a fresh read so the password hash survives the save. */
  startAccess?: 'link' | 'members'
  /**
   * Put the meeting into the calendar and the planner as a series. Defaults to true; only the
   * "new meeting" dialog of the permanent meetings list can pass false.
   */
  calendar?: boolean
}

/** A meeting may be created without a schedule. */
export type NewPermanentMeetingInput = PermanentMeetingInput & {
  descriptionRef?: MarkupBlobRef | null
}

type ScheduledMeetingInput = NewPermanentMeetingInput & { startDate: number, duration: number }

export function isScheduleComplete (inCalendar: boolean, startDate?: number, dueDate?: number): boolean {
  return (
    !inCalendar ||
    (startDate !== undefined &&
      dueDate !== undefined &&
      Number.isFinite(startDate) &&
      Number.isFinite(dueDate) &&
      dueDate > startDate)
  )
}

export function scheduleEnd (startDate: number | undefined, duration?: number, allDay = false): number | undefined {
  if (startDate === undefined) return undefined
  if (duration !== undefined) return startDate + duration
  return allDay ? new Date(startDate).setHours(23, 59, 59, 999) : startDate + 60 * 60 * 1000
}

export function localScheduleDate (date: number, allDay: boolean): number {
  if (!allDay) return date
  const value = new Date(date)
  return new Date(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
    value.getUTCHours(),
    value.getUTCMinutes(),
    value.getUTCSeconds(),
    value.getUTCMilliseconds()
  ).getTime()
}

export function defaultMeetingStart (day: number, now: number): number {
  const selected = new Date(day)
  const current = new Date(now)
  const quarterHour = 15 * 60 * 1000
  const rounded = new Date(Math.ceil((now + quarterHour) / quarterHour) * quarterHour)
  const today = selected.toDateString() === current.toDateString()
  selected.setHours(rounded.getHours(), rounded.getMinutes(), 0, 0)
  if (today && rounded.toDateString() !== current.toDateString()) selected.setDate(selected.getDate() + 1)
  return selected.getTime()
}

export function upcomingMeetingSlots (now: number, count = 3): number[] {
  const next = new Date(now)
  next.setMinutes(60, 0, 0)
  const hour = 60 * 60 * 1000
  return Array.from({ length: count }, (_, index) => next.getTime() + index * hour)
}

/**
 * The calendar that keeps the events of meetings made in the section. It is the user's own
 * calendar, so the section's calendar view shows them, but the Planner leaves it out.
 */
export function meetingsCalendarId (me: AccountUuid): Ref<Calendar> {
  return `${me}_meetings_calendar` as Ref<Calendar>
}

async function findOrCreateMeetingsCalendar (client: TxOperations, ctx: ScheduleContext): Promise<Ref<Calendar>> {
  const id = meetingsCalendarId(ctx.me)
  const existing = await client.findOne(calendar.class.Calendar, { _id: id })
  if (existing !== undefined) return id
  await client.createDoc(
    calendar.class.Calendar,
    core.space.Space,
    {
      name: 'Meetings',
      hidden: false,
      // The Planner filters this calendar out by id, visibility plays no part in it.
      visibility: 'private',
      user: ctx.primarySocialId,
      access: AccessLevel.Owner
    },
    id
  )
  return id
}

export async function findPrimaryCalendarId (client: Client): Promise<Ref<Calendar> | undefined> {
  const acc = getCurrentAccount()
  const calendars = await client.findAll(calendar.class.Calendar, {
    user: acc.primarySocialId,
    hidden: false,
    access: { $in: [AccessLevel.Owner, AccessLevel.Writer] }
  })
  const preference = await client.findOne(calendar.class.PrimaryCalendar, {})
  return calendars.length > 0 ? getPrimaryCalendar(calendars, preference, acc.uuid) : undefined
}

// A permanent meeting is always open, created without a series: `repeatEvery` only records how
// often the team intends to hold it, so the panel can show the period.

/**
 * Participants with every owner kept in the list. The server pushes a missing owner back anyway
 * (`OnPermanentMeetingUpdate`), so a form that shows them gone would lie until the next refresh.
 */
export function withOwners (members: AccountUuid[], owners: AccountUuid[]): AccountUuid[] {
  const missing = owners.filter((it) => !members.includes(it))
  return missing.length > 0 ? [...missing, ...members] : members
}

/**
 * The people of the meeting as event participants: the calendar keeps a copy in each of
 * their calendars, so without the list a member misses the series and every rename.
 */
async function participantsOf (client: Client, members: AccountUuid[]): Promise<Array<Ref<Person>>> {
  if (members.length === 0) return []
  const persons = await client.findAll(contact.class.Person, { personUuid: { $in: members } })
  return persons.map((it) => it._id)
}

export async function createPermanentMeeting (
  client: TxOperations,
  data: {
    name: string
    description?: string
    descriptionRef?: MarkupBlobRef | null
    type: RoomType.Video | RoomType.Audio
    language: string
    startWithRecording: boolean
    startWithTranscription: boolean
    members: AccountUuid[]
    owners: AccountUuid[]
    repeatEvery?: number
    reminderBefore?: number
    startDate?: number
    /** Length of a one-off meeting in ms: the series is what says it for a recurring one. */
    duration?: number
    /** Room of a one-off meeting: the session runs there, a permanent meeting owns no room. */
    room?: Ref<Room>
    timeZone?: string
    calendar?: boolean
    /** The series belongs to the Planner: its personal calendar, and the flag the re-add reads. */
    planner?: boolean
    /** Who may start a session. `members` while a requested password is not applied yet. */
    startAccess?: 'link' | 'members'
    /** `closed` while a requested password is not applied yet: the link lets nobody in until then. */
    guestAccess?: 'open' | 'closed'
    /** The event the meeting gets: stored before the event exists, so a retry finds it. */
    event?: Ref<Event>
  },
  id?: Ref<PermanentMeeting>
): Promise<Ref<PermanentMeeting>> {
  return await client.createDoc(
    love.class.PermanentMeeting,
    core.space.Space,
    {
      name: data.name,
      type: data.type,
      language: data.language as RoomLanguage,
      startWithRecording: data.startWithRecording,
      startWithTranscription: data.startWithTranscription,
      private: true,
      members: data.members,
      owners: data.owners,
      archived: false,
      description: data.description ?? '',
      descriptionRef: data.descriptionRef ?? null,
      repeatEvery: data.repeatEvery,
      reminderBefore: data.reminderBefore,
      // The schedule kept on the meeting itself: the "next meeting" column falls back to it when
      // there is no series to ask (a meeting that is only a link).
      startDate: data.startDate,
      duration: data.duration,
      ...(data.room !== undefined ? { room: data.room } : {}),
      timeZone: data.timeZone,
      // Only the explicit "no calendar" is stored: a missing flag means the meeting has its series.
      ...(data.calendar === false ? { calendar: false } : {}),
      // A permanent meeting is an always-open room: whoever holds the link may open a session,
      // outside any occurrence, so the default `start: 'members'` made a guest wait for one.
      meetingAccess: {
        ...defaultMeetingAccess,
        start: data.startAccess ?? 'link',
        ...(data.guestAccess !== undefined ? { guestAccess: data.guestAccess } : {})
      },
      ...(data.event !== undefined ? { event: data.event } : {}),
      ...(data.planner === true ? { planner: true } : {})
    },
    id
  )
}

/**
 * Creating a permanent meeting means two documents: the series in the schedule and the
 * meeting itself, which belongs to no office room, so its session runs in the service room.
 */

/**
 * The link fields of a series: where its session runs and how it starts, apart from the
 * back-reference to the meeting, which is what makes the link findable.
 */
function meetingLinkFields (
  input: PermanentMeetingInput,
  ctx: ScheduleContext,
  planner: boolean
): Partial<MeetingEventLink> {
  return {
    type: RoomType.Video,
    private: false,
    language: ctx.language as RoomLanguage,
    startWithRecording: false,
    startWithTranscription: false,
    reminderBefore: input.reminderBefore,
    // The room is part of the meeting, not of the document only: the love service starts the
    // session in the room of this link, so a link without one ran in the service room.
    ...(input.room !== undefined ? { room: input.room } : {}),
    ...(planner ? { planner: true } : {})
  }
}

/**
 * The calendar side of a meeting: the series in the meetings calendar (the caller's own if the
 * Planner asked) and the mixin linking it back. Shared by create and update.
 */
async function createMeetingEvent (
  client: TxOperations,
  meeting: Ref<PermanentMeeting>,
  input: ScheduledMeetingInput,
  ctx: ScheduleContext,
  planner: boolean,
  eventRef: Ref<Event> = generateId<Event>(),
  previous?: Event
): Promise<Ref<Event>> {
  const timeZone = input.timeZone ?? ctx.timeZone
  const allDay = input.allDay === true
  const eventCalendar = planner ? ctx.calendarId : await findOrCreateMeetingsCalendar(client, ctx)

  const rules =
    input.rules?.map((rule) => ({ ...rule })) ??
    (input.period !== undefined ? periodRules(input.startDate, input.period) : [])

  const members = input.members.includes(ctx.me) ? input.members : [ctx.me, ...input.members]
  const participants = await participantsOf(client, members)
  const eventId = generateEventId()
  const date = allDay ? saveUTC(input.startDate) : input.startDate
  const end = input.startDate + input.duration
  const dueDate = allDay ? saveUTC(end) : end

  const common = {
    calendar: eventCalendar,
    eventId,
    date,
    dueDate,
    title: input.name,
    description:
      input.description !== undefined
        ? descriptionMarkup(input.description)
        : (previous?.description ?? descriptionMarkup('')),
    participants,
    externalParticipants: previous?.externalParticipants ?? [],
    reminders: input.reminders ?? previous?.reminders ?? (input.reminderBefore > 0 ? [input.reminderBefore] : []),
    visibility: 'private' as const,
    blockTime: true,
    allDay,
    timeZone,
    access: AccessLevel.Owner,
    user: ctx.primarySocialId
  }

  if (rules.length > 0) {
    await client.addCollection(
      calendar.class.ReccuringEvent,
      ctx.space,
      calendar.ids.NoAttached,
      calendar.class.Event,
      'events',
      {
        ...common,
        rules,
        rdate: [],
        exdate: [],
        originalStartTime: date
      },
      eventRef as Ref<ReccuringEvent>
    )
  } else {
    await client.addCollection(
      calendar.class.Event,
      ctx.space,
      calendar.ids.NoAttached,
      calendar.class.Event,
      'events',
      common,
      eventRef
    )
  }

  try {
    await client.createMixin<Event, MeetingEventLink>(
      eventRef,
      calendar.class.Event,
      ctx.space,
      love.mixin.MeetingEventLink,
      {
        ...meetingLinkFields(input, ctx, planner),
        permanentMeeting: meeting
      }
    )
  } catch (error) {
    if (previous === undefined) throw error
    const event = await client.findOne(calendar.class.Event, { _id: eventRef })
    if (event !== undefined) {
      if (client.getHierarchy().hasMixin(event, love.mixin.MeetingEventLink)) {
        await removeMeetingEvent(client, event)
      } else {
        await client.removeDoc(event._class, event.space, event._id)
      }
    }
    throw error
  }

  return eventRef
}

/** A password this save has to apply: '' leaves the current one alone. */
function requestedPassword (input: PermanentMeetingInput): boolean {
  return typeof input.guestPassword === 'string' && input.guestPassword !== ''
}

/**
 * The password a form save carries: an empty field asks for nothing, because the removal is what
 * the Clear button is for.
 */
export function savedGuestPassword (password: string): string | undefined {
  return password === '' ? undefined : password
}

/**
 * The password handling of a save: the normal path and the early kind-change return both go
 * through it, or switching the kind silently drops the password the user typed.
 */
async function applySavePassword (
  object: PermanentMeeting,
  input: PermanentMeetingInput,
  ctx: ScheduleContext
): Promise<void> {
  if (typeof input.guestPassword === 'string' && input.guestPassword !== '') {
    // The service shuts the link, lands the hash and applies the start policy in one write.
    await ctx.setGuestPassword(object._id, input.guestPassword, input.startAccess)
    return
  }
  // Only an explicit `null` removes the password: a save that carries no field leaves the policy
  // alone, and a rename is not a request to remove one.
  if (input.guestPassword === null) {
    await ctx.setGuestPassword(object._id, null)
  }
}

/** What the create writers hand back: the meeting is written even when a later step failed. */
export interface CreatedMeeting {
  meeting: Ref<PermanentMeeting>
  passwordFailed?: boolean
  /** The meeting exists, a write after it failed: the caller retries as an update of this one. */
  setupFailed?: boolean
}

export async function createPermanentMeetingWithSchedule (
  client: TxOperations,
  input: NewPermanentMeetingInput,
  ctx: ScheduleContext,
  meetingId?: Ref<PermanentMeeting>
): Promise<CreatedMeeting> {
  const type = RoomType.Video
  const language = ctx.language as RoomLanguage
  const startWithRecording = false
  const startWithTranscription = false
  // The zone belongs to the meeting, not to its creator: a series made for a colleague
  // in another city keeps the zone the dialog showed.
  const timeZone = input.timeZone ?? ctx.timeZone
  const inCalendar = input.calendar !== false
  if (
    inCalendar &&
    (input.startDate === undefined ||
      input.duration === undefined ||
      !Number.isFinite(input.startDate) ||
      !Number.isFinite(input.duration) ||
      input.duration <= 0)
  ) {
    throw new Error('A meeting in the calendar requires a valid schedule')
  }
  const members = input.members.includes(ctx.me) ? input.members : [ctx.me, ...input.members]
  // The ref is minted before any write: a create that dies on the event leaves a meeting that
  // already names it, so the retry fills that event in rather than building a second one.
  const eventRef = inCalendar ? generateId<Event>() : undefined

  const meeting = await createPermanentMeeting(
    client,
    {
      name: input.name,
      description: input.description,
      descriptionRef: input.descriptionRef,
      type,
      language,
      startWithRecording,
      startWithTranscription,
      members,
      owners: [ctx.me],
      repeatEvery: input.period,
      reminderBefore: input.reminderBefore,
      startDate: inCalendar ? input.startDate : undefined,
      duration: inCalendar ? input.duration : undefined,
      // The room matters for a one-off meeting: its session runs there. A permanent meeting owns no
      // room, so the field stays empty and the session uses the workspace service room.
      room: input.room,
      timeZone,
      calendar: input.calendar,
      event: eventRef,
      // Until the requested password is confirmed, only a participant may start the session and the
      // link itself is shut: a guest would otherwise join a call a member already opened.
      startAccess: requestedPassword(input) ? 'members' : input.startAccess,
      guestAccess: requestedPassword(input) ? 'closed' : undefined
    },
    meetingId
  )

  if (eventRef !== undefined && input.startDate !== undefined && input.duration !== undefined) {
    try {
      await createMeetingEvent(
        client,
        meeting,
        { ...input, members, startDate: input.startDate, duration: input.duration },
        ctx,
        false,
        eventRef
      )
    } catch {
      // The meeting is written already: handing its ref back keeps the next Save beside it.
      return { meeting, setupFailed: true }
    }
  }

  let passwordFailed = false
  if (input.guestPassword !== undefined && input.guestPassword !== null) {
    try {
      // The policy travels with the password: one service write, so no client write can read the
      // document before the hash landed and put the old access back.
      await ctx.setGuestPassword(
        meeting,
        input.guestPassword,
        requestedPassword(input) ? (input.startAccess ?? 'link') : undefined
      )
    } catch {
      passwordFailed = true
    }
  }

  return { meeting, passwordFailed }
}

/**
 * The meeting mixin on the master event: where the session runs, who may start it and how the
 * media starts. Shared by the calendar form and the one-off writer, so both build alike.
 */
export async function attachMeetingLink (
  client: TxOperations,
  master: Event,
  options: { room?: Ref<Room>, language: string, reminderBefore: number }
): Promise<void> {
  // The room, when picked, decides the type, the language and the media of the session, as a
  // meeting held in a room always has. No room means the workspace service room.
  const room = options.room !== undefined ? await client.findOne(love.class.Room, { _id: options.room }) : undefined
  await client.createMixin<Event, MeetingEventLink>(
    master._id,
    master._class,
    master.space,
    love.mixin.MeetingEventLink,
    {
      type: room?.type === RoomType.Audio ? RoomType.Audio : RoomType.Video,
      room: room?._id,
      private: room?.startPrivate ?? false,
      language: (room?.language ?? options.language) as RoomLanguage,
      startWithRecording: room?.startWithRecording ?? false,
      startWithTranscription: room?.startWithTranscription ?? false,
      reminderBefore: options.reminderBefore
    }
  )
}

/**
 * Removes a series without taking its meeting with it: the server trigger deletes a meeting that
 * still names the removed series, so the link goes first, then the event.
 */
async function removeMeetingEvent (client: TxOperations, event: Event): Promise<void> {
  const update: MixinUpdate<Event, MeetingEventLink> & UnsetOptions = {
    $unset: { permanentMeeting: 1 }
  }
  await client.updateMixin(event._id, event._class, event.space, love.mixin.MeetingEventLink, update)
  await client.removeDoc(event._class, event.space, event._id)
}

/**
 * The series of a meeting is rebuilt when it appears or changes its kind. A save may leave
 * the schedule out, so it comes from the meeting; no schedule means nothing to build.
 */
function rebuiltInput (
  input: PermanentMeetingInput,
  meeting: PermanentMeeting,
  members: AccountUuid[]
): ScheduledMeetingInput {
  const startDate = input.startDate ?? meeting.startDate
  const duration = input.duration ?? meeting.duration
  if (startDate === undefined || duration === undefined) {
    throw new Error('A meeting without a schedule cannot be put into the calendar')
  }
  return { ...input, members, startDate, duration }
}

/**
 * Saving the settings window of an existing meeting: the meeting, its series and the guest
 * password. The series comes from the mixin's back-reference, so older ones just update.
 */
export async function updatePermanentMeetingWithSchedule (
  client: TxOperations,
  object: PermanentMeeting,
  input: PermanentMeetingInput,
  ctx: ScheduleContext
): Promise<void> {
  const members = input.members.includes(ctx.me) ? input.members : [ctx.me, ...input.members]
  const removed = (object.members ?? []).filter((it) => !members.includes(it))
  const added = members.filter((it) => !(object.members ?? []).includes(it))
  const timeZone = input.timeZone ?? ctx.timeZone
  const allDay = input.allDay === true
  // The reference on the meeting comes first: a query by the link mixin's nested field found
  // nothing on some adapters, and every save built another event beside the unseen ones.
  const fresh = await client.findOne(love.class.PermanentMeeting, { _id: object._id })
  const eventRef = fresh === undefined ? object.event : fresh.event
  const known = eventRef !== undefined ? await client.findOne(calendar.class.Event, { _id: eventRef }) : undefined
  let series =
    known !== undefined
      ? [known]
      : await client.findAll(calendar.class.Event, {
        [`${love.mixin.MeetingEventLink as string}.permanentMeeting`]: object._id
      })
  const changingKind =
    input.calendar !== false &&
    series.length > 0 &&
    (series[0]._class === calendar.class.ReccuringEvent) !== (input.period !== undefined)

  await client.update(object, {
    name: input.name,
    reminderBefore: input.reminderBefore,
    // A one-off has no period, and a repeating meeting holds no room: the two fields are exclusive,
    // so one of them is cleared by the same write that sets the other.
    $unset: {
      ...(input.calendar === false
        ? { startDate: 1, duration: 1, repeatEvery: 1 }
        : changingKind
          ? {}
          : input.period === undefined
            ? { repeatEvery: 1 }
            : { room: 1 })
    },
    ...(input.calendar !== false && !changingKind && input.period !== undefined ? { repeatEvery: input.period } : {}),
    // Kept in step with the series: a meeting without one reads its schedule from here. A save that
    // did not move the schedule leaves both fields alone.
    ...(input.calendar !== false && input.startDate !== undefined ? { startDate: input.startDate } : {}),
    ...(input.calendar !== false && input.duration !== undefined ? { duration: input.duration } : {}),
    // `description` is a plain space attribute, shown as it is; the markup goes to the event,
    // the only place that renders it.
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.room !== undefined && input.period === undefined ? { room: input.room } : {}),
    timeZone
  })
  if (removed.length > 0) await client.update(object, { $pull: { members: { $in: removed } } })
  if (added.length > 0) await client.update(object, { $push: { members: { $each: added, $position: 0 } } })
  // The flag is stored only when the meeting is hidden: a missing field means "shown", so turning
  // the switch back on has to remove it rather than write `true`.
  if (input.calendar === false) {
    await client.update(object, { calendar: false })
  } else if (input.calendar === true && object.calendar === false) {
    await client.update(object, { $unset: { calendar: 1 } })
  }
  if (
    input.startAccess !== undefined &&
    input.startAccess !== (object.meetingAccess?.start ?? defaultMeetingAccess.start) &&
    !requestedPassword(input)
  ) {
    await ctx.setMeetingAccess(object._id, { start: input.startAccess })
  }

  const participants = await participantsOf(client, members)
  // A create that died before the event write left the ref on the meeting only: the retry builds
  // that event, so one meeting never ends up with two series.
  let createdSeries = false
  // Whether the event carries the link mixin: the event is found by id, the mixin may be gone.
  if (eventRef !== undefined && known === undefined && input.calendar !== false) {
    await createMeetingEvent(
      client,
      object._id,
      rebuiltInput(input, object, members),
      ctx,
      object.planner === true,
      eventRef
    )
    createdSeries = true
    series = []
  } else if (
    known !== undefined &&
    !client.getHierarchy().hasMixin(known, love.mixin.MeetingEventLink) &&
    input.calendar !== false
  ) {
    // A create that died on the link write left an event nobody points at: the retry links it
    // instead of building another event beside it.
    await client.createMixin<Event, MeetingEventLink>(
      known._id,
      known._class,
      known.space,
      love.mixin.MeetingEventLink,
      {
        ...meetingLinkFields(input, ctx, object.planner === true),
        permanentMeeting: object._id
      }
    )
  }
  // Older meetings only had the link on the event: remember it on the meeting, so the row shows the
  // calendar icon right away and the next save finds the series without asking the mixin.
  if (eventRef === undefined && series.length > 0) {
    await client.update(object, { event: series[0]._id })
  }

  if (input.calendar === false) {
    // "Not in the calendar" has to mean it: both pointers are severed before the event goes,
    // or the server trigger would delete a meeting that still names the removed series.
    if (eventRef !== undefined || series.length > 0) await client.update(object, { $unset: { event: 1 } })
    for (const event of series) await removeMeetingEvent(client, event)
  } else {
    // The switch was off and is now on: the meeting gets the event it never had, built the same way
    // creating it would have built one.
    if (series.length === 0 && input.calendar === true && !createdSeries) {
      const eventRef = generateId<Event>()
      await client.update(object, { event: eventRef })
      await createMeetingEvent(
        client,
        object._id,
        rebuiltInput(input, object, members),
        ctx,
        object.planner === true,
        eventRef
      )
    }
    if (changingKind) {
      // The meeting changed its kind (one-off ↔ repeating): the old rule and new period would
      // disagree, so the calendar side is rebuilt and the old events go without the meeting.
      const created = await createMeetingEvent(
        client,
        object._id,
        rebuiltInput(input, object, members),
        ctx,
        object.planner === true,
        generateId<Event>(),
        series[0]
      )
      try {
        await client.update(object, {
          event: created,
          ...(input.period !== undefined
            ? { repeatEvery: input.period, $unset: { room: 1 } }
            : { $unset: { repeatEvery: 1 } })
        })
      } catch (error) {
        const current = await client.findOne(love.class.PermanentMeeting, { _id: object._id })
        if (current?.event !== created) {
          if (current?.event === series[0]._id) {
            const replacement = await client.findOne(calendar.class.Event, { _id: created })
            if (replacement !== undefined) await removeMeetingEvent(client, replacement)
          }
          throw error
        }
      }
      for (const event of series) await removeMeetingEvent(client, event)
      await applySavePassword(object, input, ctx)
      return
    }
    for (const event of series) {
      const update: DocumentUpdate<Event> & Pick<DocumentUpdate<ReccuringEvent>, 'rules'> = {
        title: input.name,
        allDay,
        timeZone,
        participants
      }
      // The schedule is rewritten only when the caller moved it: a rename leaves the date alone.
      if (input.startDate !== undefined || input.duration !== undefined) {
        const start = input.startDate ?? localScheduleDate(event.date, event.allDay)
        const length =
          input.duration ?? localScheduleDate(event.dueDate, event.allDay) - localScheduleDate(event.date, event.allDay)
        update.date = allDay ? saveUTC(start) : start
        update.dueDate = allDay ? saveUTC(start + length) : start + length
      }
      if (input.rules !== undefined) {
        update.rules = input.rules
      } else if (input.period !== undefined) {
        // A save that only renames passes the period the meeting already has: rebuilding
        // the rule from it collapsed Monday+Wednesday to Monday, so write only if it changed.
        const rule = (event as ReccuringEvent).rules?.[0]
        const unchanged =
          input.period === object.repeatEvery || (rule !== undefined && input.period === ruleToPeriod(rule))
        // `retimedRules` keeps the end condition of the old rule, so a series that ended stays ended.
        if (!unchanged) {
          update.rules = retimedRules(
            input.startDate ?? localScheduleDate(event.date, event.allDay),
            input.period,
            rule
          )
        } else if (
          rule !== undefined &&
          input.startDate !== undefined &&
          input.startDate !== localScheduleDate(event.date, event.allDay)
        ) {
          // Same period, another day: the weekday or day-of-month anchor follows the move.
          const rules = (event as ReccuringEvent).rules
          const moved = rules.map((item) =>
            movedRule(item, localScheduleDate(event.date, event.allDay), input.startDate ?? event.date)
          )
          if (moved.some((item) => item !== undefined)) {
            update.rules = rules.map((item, index) => moved[index] ?? item)
          }
        }
      }
      if (input.description !== undefined) update.description = descriptionMarkup(input.description)
      if (input.reminders !== undefined) update.reminders = input.reminders
      await client.update(event, update)
      await client.updateMixin(event._id, event._class, event.space, love.mixin.MeetingEventLink, {
        reminderBefore: input.reminderBefore,
        // The room follows the meeting: the series is what the love service and the event card read,
        // so changing the room in the settings window has to reach the link as well as the document.
        ...(input.room !== undefined ? { room: input.room } : {})
      })
    }
  }

  await applySavePassword(object, input, ctx)
}

/**
 * The save that follows a create whose later step failed. The meeting is read again: an update
 * of a shell holding nothing but the id would write `undefined` over `space` and `_class`.
 */
export async function retryMeetingSave (
  client: TxOperations,
  meeting: Ref<PermanentMeeting>,
  input: PermanentMeetingInput,
  ctx: ScheduleContext
): Promise<'missing' | 'locked' | 'created'> {
  const fresh = await client.findOne(love.class.PermanentMeeting, { _id: meeting })
  if (fresh === undefined) return 'missing'
  await updatePermanentMeetingWithSchedule(client, fresh, { ...input, startAccess: input.startAccess ?? 'link' }, ctx)
  const saved = await client.findOne(love.class.PermanentMeeting, { _id: meeting })
  if (saved === undefined) return 'missing'
  return saved.meetingAccess?.guestAccess === 'closed' ? 'locked' : 'created'
}
