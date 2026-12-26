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
import contact from '@hcengineering/contact'
import { AccessLevel } from '@hcengineering/calendar'
import { DOMAIN_EVENT } from '@hcengineering/calendar/model'
import { DOMAIN_SPACE } from '@hcengineering/core'
import love, { MeetingStatus, RoomType, defaultMeetingAccess } from '@hcengineering/love'
import { DOMAIN_MIGRATION, type Domain } from '@hcengineering/core'
import type { MigrationClient } from '@hcengineering/model'
import { DOMAIN_LOVE } from '@hcengineering/love/model'
import {
  backfillMeetingLinks,
  eventMeetingsToPermanent,
  meetingSettingsToMixin,
  loveOperation,
  migratePermanentMeetingDescriptions,
  stripMixinFromNonMasters
} from '../migration'

// The status this migration converts away from: gone from the enum, still present in old data.
const OLD_STATUS_SCHEDULED = 7 as MeetingStatus

const MIXIN = love.mixin.MeetingEventLink as unknown as string

type Row = Record<string, any>

function matches (doc: Row, query: Row): boolean {
  for (const key of Object.keys(query)) {
    const cond: unknown = query[key]
    const value: unknown = doc[key]
    if (typeof cond === 'object' && cond !== null && !Array.isArray(cond)) {
      const op = cond as { $exists?: boolean, $in?: unknown[], $nin?: unknown[], $ne?: unknown }
      if (op.$exists !== undefined && (value !== undefined) !== op.$exists) return false
      if (op.$in !== undefined && !op.$in.includes(value)) return false
      if (op.$nin !== undefined && (op.$nin.includes(value) || (value == null && op.$nin.includes(null)))) return false
      if (op.$ne !== undefined && value === op.$ne) return false
      continue
    }
    if (value !== cond && !(value == null && cond === null)) return false
  }
  return true
}

// Enough of MigrationClient for these two functions: in-memory domains, the query subset they
// actually use, and an update that understands `$unset`.
function fakeClient (data: Record<string, Row[]>): MigrationClient & { rows: (d: Domain) => Row[] } {
  const rows = (d: Domain): Row[] => data[d] ?? (data[d] = [])
  const client: any = {
    logger: { log: () => {}, error: () => {} },
    hierarchy: { asIf: (doc: Row) => (doc[MIXIN] === undefined ? undefined : { ...doc, ...doc[MIXIN] }) },
    rows,
    find: async (domain: Domain, query: Row) => rows(domain).filter((it) => matches(it, query)),
    create: async (domain: Domain, doc: Row) => {
      rows(domain).push({ ...doc })
    },
    traverse: async (domain: Domain, query: Row) => {
      let sent = false
      return {
        next: async () => {
          if (sent) return null
          sent = true
          return rows(domain).filter((it) => matches(it, query))
        },
        close: async () => {}
      }
    },
    update: async (domain: Domain, query: Row, ops: Row) => {
      for (const doc of rows(domain).filter((it) => matches(it, query))) {
        for (const [key, value] of Object.entries(ops)) {
          if (key === '$unset') {
            for (const unset of Object.keys(value)) doc[unset] = undefined
          } else {
            doc[key] = value
          }
        }
      }
    },
    deleteMany: async (domain: Domain, query: Row) => {
      data[domain] = rows(domain).filter((it) => !matches(it, query))
    }
  }
  return client
}

function event (id: string, eventId: string, extra: Row = {}): Row {
  return { _id: id, _class: 'calendar:class:Event', eventId, access: AccessLevel.Owner, date: 1000, ...extra }
}

describe('meetingSettingsToMixin', () => {
  const room = { _id: 'room1', _class: love.class.Room, type: RoomType.Audio }

  function scheduledSetup (sessionExtra: Row = {}, eventExtra: Row = {}): Record<string, Row[]> {
    return {
      [DOMAIN_LOVE]: [room],
      [DOMAIN_EVENT]: [event('ev1', 'E1', { [MIXIN]: { room: 'room1', meetingId: 'm1' }, ...eventExtra })],
      [DOMAIN_SPACE]: [
        {
          _id: 'm1',
          _class: love.class.MeetingMinutes,
          status: OLD_STATUS_SCHEDULED,
          roomId: 'room1',
          private: true,
          language: 'en',
          startWithRecording: true,
          ...sessionExtra
        }
      ]
    }
  }

  it('moves the settings of a scheduled session onto the master mixin', async () => {
    const data = scheduledSetup()
    const client = fakeClient(data)
    await meetingSettingsToMixin(client)

    expect(data[DOMAIN_EVENT][0][MIXIN]).toMatchObject({
      type: RoomType.Audio,
      linkVersion: 1,
      meetingAccess: defaultMeetingAccess,
      private: true,
      language: 'en',
      startWithRecording: true,
      startWithTranscription: false,
      // The old fields survive this step - the resolver still reads them (F1 §7).
      room: 'room1',
      meetingId: 'm1'
    })
  })

  it('keeps a scheduled session as a finished meeting', async () => {
    // Old code re-armed a Scheduled status on a held session, so status 7 may be a call that took
    // place: it is kept as history instead of being deleted.
    const data = scheduledSetup({ meetingEnd: 2000 })
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_SPACE]).toHaveLength(1)
    expect(data[DOMAIN_SPACE][0]).toMatchObject({ _id: 'm1', status: MeetingStatus.Finished, meetingEnd: 2000 })
  })

  it('pins a scheduled session to its series like a live one', async () => {
    // A status-7 session may be a call that took place; without the pin an old guest link naming it
    // lands on the finished document instead of the session of the series.
    const data = scheduledSetup({ occurrence: 555 })
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_SPACE][0]).toMatchObject({ eventId: 'E1', occurrence: 555 })
  })

  it('pins a scheduled session without a date to the series start', async () => {
    const data = scheduledSetup()
    await meetingSettingsToMixin(fakeClient(data))
    expect(data[DOMAIN_SPACE][0]).toMatchObject({ eventId: 'E1', occurrence: 1000 })
  })

  it('treats a non-audio room as video', async () => {
    const data = scheduledSetup()
    data[DOMAIN_LOVE][0].type = RoomType.Reception
    await meetingSettingsToMixin(fakeClient(data))
    expect(data[DOMAIN_EVENT][0][MIXIN].type).toEqual(RoomType.Video)
  })

  it('pins a live session to its series instead of deleting it', async () => {
    // `occurrence` is what the earlier meeting-minutes-to-space-v2 leaves behind.
    const data = scheduledSetup({ status: MeetingStatus.Active, occurrence: 555 })
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_SPACE]).toHaveLength(1)
    expect(data[DOMAIN_SPACE][0]).toMatchObject({ eventId: 'E1', occurrence: 555 })
    // A live session must not rewrite the series settings.
    expect(data[DOMAIN_EVENT][0][MIXIN].linkVersion).toBeUndefined()
  })

  it('falls back to the event start when the session has no scheduled date', async () => {
    const data = scheduledSetup({ status: MeetingStatus.Pending })
    await meetingSettingsToMixin(fakeClient(data))
    expect(data[DOMAIN_SPACE][0].occurrence).toEqual(1000)
  })

  it('keeps what a scheduled session owns when it turns out to be a held meeting', async () => {
    const data = scheduledSetup({ meetingEnd: 2000 })
    const meeting = 'm1'
    data.attachment = [{ _id: 'att1', attachedTo: meeting }]
    data.activity = [{ _id: 'msg1', attachedTo: meeting }]
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_SPACE]).toHaveLength(1)
    expect(data[DOMAIN_SPACE][0]).toMatchObject({ _id: meeting, status: MeetingStatus.Finished })
    expect(data.attachment).toEqual([{ _id: 'att1', attachedTo: meeting }])
    expect(data.activity).toEqual([{ _id: 'msg1', attachedTo: meeting }])
  })

  it('pins a finished session too', async () => {
    // A guest link minted before the session ended still names it: without the pin the series it
    // belongs to is lost, and the link can only answer "not found".
    const data = scheduledSetup({ status: MeetingStatus.Finished, occurrence: 555 })
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_SPACE][0]).toMatchObject({ eventId: 'E1', occurrence: 555 })
    // A finished session says nothing about the settings of the series.
    expect(data[DOMAIN_EVENT][0][MIXIN].linkVersion).toBeUndefined()
  })

  it('does not pin a session the master does not name', async () => {
    const data = scheduledSetup()
    data[DOMAIN_SPACE][0]._id = 'other'
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_SPACE][0].eventId).toBeUndefined()
  })

  it('ignores a materialized occurrence - it is not the master', async () => {
    // An override answers the master query too, and the next state strips its mixin.
    const data = scheduledSetup()
    // Appended: the map keeps the last row it sees for a meetingId.
    data[DOMAIN_EVENT].push(
      event('inst1', 'E1', {
        _class: 'calendar:class:ReccuringInstance',
        [MIXIN]: { room: 'room1', meetingId: 'm1' }
      })
    )
    await meetingSettingsToMixin(fakeClient(data))

    const instance = data[DOMAIN_EVENT].find((it) => it._id === 'inst1')
    const master = data[DOMAIN_EVENT].find((it) => it._id === 'ev1')
    expect((instance as any)[MIXIN].linkVersion).toBeUndefined()
    expect((master as any)[MIXIN].linkVersion).toEqual(1)
  })

  it('ignores a copy carrying the mixin - only the master is written', async () => {
    const data = scheduledSetup()
    data[DOMAIN_EVENT].push(
      event('ev2', 'E1', { [MIXIN]: { room: 'room1', meetingId: 'm1' }, access: AccessLevel.Reader })
    )
    await meetingSettingsToMixin(fakeClient(data))

    expect(data[DOMAIN_EVENT][0][MIXIN].linkVersion).toEqual(1)
    expect(data[DOMAIN_EVENT][1][MIXIN].linkVersion).toBeUndefined()
  })
})

describe('stripMixinFromNonMasters', () => {
  it('keeps the mixin on the master and removes it everywhere else', async () => {
    const data: Record<string, Row[]> = {
      [DOMAIN_EVENT]: [
        event('master', 'E1', { [MIXIN]: { meetingId: 'm1' } }),
        event('copy', 'E1', { [MIXIN]: { meetingId: 'm1' }, access: AccessLevel.Reader }),
        event('override', 'E2', {
          [MIXIN]: { meetingId: 'm1' },
          _class: 'calendar:class:ReccuringInstance',
          recurringEventId: 'E1'
        })
      ]
    }
    await stripMixinFromNonMasters(fakeClient(data))

    expect(data[DOMAIN_EVENT][0][MIXIN]).toBeDefined()
    expect(data[DOMAIN_EVENT][1][MIXIN]).toBeUndefined()
    // An owner-access override would otherwise keep a permanent link of its own.
    expect(data[DOMAIN_EVENT][2][MIXIN]).toBeUndefined()
  })
})

describe('eventMeetingsToPermanent', () => {
  // `createdBy` is a social id; a meeting is a space, and a space is owned by accounts.
  function setup (): Record<string, Row[]> {
    return {
      [DOMAIN_EVENT]: [
        event('ev1', 'E1', {
          title: 'Weekly sync',
          description: 'Meeting agenda',
          dueDate: 2000,
          // The creator is a participant too: the meeting must not list them twice.
          participants: ['person:member', 'person:creator'],
          createdBy: 'social:creator',
          [MIXIN]: { type: RoomType.Video, language: 'en' }
        })
      ],
      // A real store keeps the employee mixin on the Person row: `_class` is Person, not the
      // mixin's own id; a social identity lives in its own domain with the social id as `_id`.
      channel: [{ _id: 'social:creator', _class: contact.class.SocialIdentity, attachedTo: 'person:creator' }],
      contact: [
        { _id: 'person:creator', _class: contact.class.Person, personUuid: 'account:creator' },
        { _id: 'person:member', _class: contact.class.Person, personUuid: 'account:member' }
      ]
    }
  }

  it('creates meetings only for owner masters and batches lookups', async () => {
    const data = setup()
    data[DOMAIN_EVENT].push(
      event('ev2', 'E2', { title: 'Second', createdBy: 'social:creator', [MIXIN]: {} }),
      event('copy', 'E1', { access: AccessLevel.Reader, [MIXIN]: {} }),
      event('instance', 'E1', { _class: 'calendar:class:ReccuringInstance', [MIXIN]: {} })
    )
    const client = fakeClient(data)
    const find = jest.spyOn(client, 'find')

    await eventMeetingsToPermanent(client)

    expect(data[DOMAIN_SPACE].filter((it) => it._class === love.class.PermanentMeeting)).toHaveLength(2)
    expect(data[DOMAIN_EVENT][2][MIXIN].permanentMeeting).toBeUndefined()
    expect(data[DOMAIN_EVENT][3][MIXIN].permanentMeeting).toBeUndefined()
    expect(find.mock.calls.filter(([domain]) => domain === DOMAIN_SPACE)).toHaveLength(1)
    expect(find.mock.calls.filter(([domain]) => domain === 'channel')).toHaveLength(1)
    expect(find.mock.calls.filter(([domain]) => domain === 'contact')).toHaveLength(1)
  })

  it('writes accounts, not social ids, into the meeting', async () => {
    const data = setup()
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE]).toHaveLength(1)
    expect(data[DOMAIN_SPACE][0].owners).toEqual(['account:creator'])
    expect(data[DOMAIN_SPACE][0].members).toEqual(['account:creator', 'account:member'])
    expect(data[DOMAIN_SPACE][0].description).toBe('Meeting agenda')
  })

  it('skips a creator that has no account', async () => {
    const data = setup()
    data.contact = data.contact.filter((it) => it._id !== 'person:creator')
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE][0].owners).toEqual([])
    expect(data[DOMAIN_SPACE][0].members).toEqual(['account:member'])
  })

  it('finds the participants without their employee mixin', async () => {
    const data = setup()
    data[DOMAIN_EVENT][0].participants = ['person:member']
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE][0].members).toEqual(['account:creator', 'account:member'])
  })

  it('files the sessions of the series under the created meeting', async () => {
    const data = setup()
    data[DOMAIN_SPACE] = [
      { _id: 'session-1', _class: love.class.MeetingMinutes, eventId: 'E1', status: MeetingStatus.Finished }
    ]
    await eventMeetingsToPermanent(fakeClient(data))

    const meeting = data[DOMAIN_SPACE].find((it) => it._class === love.class.PermanentMeeting)
    expect(meeting).toBeDefined()
    expect(data[DOMAIN_SPACE].find((it) => it._id === 'session-1')).toMatchObject({ meeting: meeting?._id })
  })

  it('keeps the period and the room of a repeating series', async () => {
    const data = setup()
    data[DOMAIN_EVENT][0].rules = [{ freq: 'WEEKLY', interval: 1 }]
    data[DOMAIN_EVENT][0][MIXIN].room = 'room-1'
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE][0]).toMatchObject({
      event: 'ev1',
      room: 'room-1',
      repeatEvery: 7 * 24 * 60 * 60 * 1000
    })
  })

  it('creates one meeting when the step runs twice, linking the sessions both times', async () => {
    const data = setup()
    data[DOMAIN_SPACE] = [{ _id: 'session-1', _class: love.class.MeetingMinutes, eventId: 'E1' }]
    await eventMeetingsToPermanent(fakeClient(data))
    // The fixture drops the link to model a run that ended before the sessions were linked.
    data[DOMAIN_SPACE][0].meeting = undefined
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE].filter((it) => it._class === love.class.PermanentMeeting)).toHaveLength(1)
    expect(data[DOMAIN_SPACE].find((it) => it._id === 'session-1')).toMatchObject({
      meeting: data[DOMAIN_SPACE].find((it) => it._class === love.class.PermanentMeeting)?._id
    })
  })

  it('links the sessions when the mixin already names a meeting', async () => {
    const data = setup()
    data[DOMAIN_EVENT][0][MIXIN] = { type: RoomType.Video, language: 'en', permanentMeeting: 'existing' }
    data[DOMAIN_SPACE] = [{ _id: 'session-1', _class: love.class.MeetingMinutes, eventId: 'E1' }]

    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE].find((it) => it._id === 'session-1')).toMatchObject({ meeting: 'existing' })
    expect(data[DOMAIN_SPACE].filter((it) => it._class === love.class.PermanentMeeting)).toHaveLength(0)
  })

  it('keeps the Planner flag of a series in the personal calendar', async () => {
    const data = setup()
    data[DOMAIN_EVENT][0][MIXIN].planner = true
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE][0]).toMatchObject({ planner: true })
  })

  it('leaves the Planner flag off a meeting that has none', async () => {
    const data = setup()
    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE][0].planner).toBeUndefined()
  })

  it('reuses a meeting a previous run created before it could point the series at it', async () => {
    const data = setup()
    data[DOMAIN_SPACE] = [{ _id: 'orphan', _class: love.class.PermanentMeeting, event: 'ev1' }]

    await eventMeetingsToPermanent(fakeClient(data))

    expect(data[DOMAIN_SPACE].filter((it) => it._class === love.class.PermanentMeeting)).toHaveLength(1)
    expect(data[DOMAIN_EVENT][0][MIXIN]).toMatchObject({ permanentMeeting: 'orphan' })
  })
})

describe('meeting link backfill', () => {
  it('mirrors the master link to reader copies without touching instances or other events', async () => {
    const link = { permanentMeeting: 'meeting-1', planner: true }
    const data = {
      [DOMAIN_EVENT]: [
        event('master', 'E1', { [MIXIN]: link }),
        event('reader', 'E1', { access: AccessLevel.Reader }),
        event('instance', 'I1', { recurringEventId: 'E1', _class: 'calendar:class:ReccuringInstance' }),
        event('other', 'E2', { access: AccessLevel.Reader })
      ]
    }
    await backfillMeetingLinks(fakeClient(data))
    await backfillMeetingLinks(fakeClient(data))
    expect(data[DOMAIN_EVENT][1][MIXIN]).toEqual(link)
    expect(data[DOMAIN_EVENT][2][MIXIN]).toBeUndefined()
    expect(data[DOMAIN_EVENT][3][MIXIN]).toBeUndefined()
  })
})

describe('meeting migration state', () => {
  it('retries conversion before backfill after an interrupted run', async () => {
    const data: Record<string, Row[]> = {
      [DOMAIN_EVENT]: [
        event('master', 'E1', { title: 'Meeting', description: 'Agenda', [MIXIN]: {} }),
        event('copy', 'E1', { access: AccessLevel.Reader })
      ]
    }
    const client = fakeClient(data)
    Object.assign(client, {
      storageAdapter: {
        stat: async () => undefined,
        put: async () => {}
      }
    })
    client.migrateState = new Map([
      [
        'love',
        new Set([
          'removeDeprecatedSpace',
          'setup-defaults-settings-v3',
          'setup-defaults-start-private',
          'move-meeting-minutes',
          'default-meeting-minutes-status',
          'meeting-minutes-reindex-v1',
          'office-rooms-to-video-v1',
          'meeting-minutes-to-space-v2',
          'permanent-meeting-description-snapshots'
        ])
      ]
    ])
    const update = client.update
    let failed = false
    client.update = async (domain, query, operations) => {
      if (!failed && domain === DOMAIN_EVENT && query._id === 'master') {
        failed = true
        throw new Error('interrupted')
      }
      await update(domain, query, operations)
    }

    await loveOperation.migrate(client, 'upgrade')
    expect(data[DOMAIN_EVENT][1][MIXIN]).toBeUndefined()
    expect((data[DOMAIN_MIGRATION] ?? []).some((it) => it.state === 'meeting-event-migration-v2')).toBe(false)

    await loveOperation.migrate(client, 'upgrade')
    expect(data[DOMAIN_EVENT][1][MIXIN].permanentMeeting).toBe(data[DOMAIN_EVENT][0][MIXIN].permanentMeeting)
    expect(data[DOMAIN_SPACE].filter((it) => it._class === love.class.PermanentMeeting)).toHaveLength(1)
    expect(data[DOMAIN_SPACE].find((it) => it._class === love.class.PermanentMeeting)?.descriptionRef).toBeTruthy()
    expect(data[DOMAIN_MIGRATION].some((it) => it.state === 'meeting-event-migration-v2')).toBe(true)
  })
})

describe('permanent meeting description snapshots', () => {
  it('migrates only unchanged plain descriptions and leaves existing collaboration intact', async () => {
    const data: Record<string, Row[]> = {
      [DOMAIN_SPACE]: [
        { _id: 'legacy-null', _class: love.class.PermanentMeeting, description: 'First agenda', descriptionRef: null },
        { _id: 'legacy-missing', _class: love.class.PermanentMeeting, description: 'Second agenda' },
        {
          _id: 'legacy-ydoc',
          _class: love.class.PermanentMeeting,
          description: 'Existing document',
          descriptionRef: null
        },
        {
          _id: 'legacy-ref',
          _class: love.class.PermanentMeeting,
          description: 'Existing snapshot',
          descriptionRef: 'existing-ref'
        },
        { _id: 'legacy-empty', _class: love.class.PermanentMeeting, description: ' ', descriptionRef: null },
        {
          _id: 'legacy-race',
          _class: love.class.PermanentMeeting,
          description: 'Concurrent edit',
          descriptionRef: null
        }
      ]
    }
    const snapshots = new Map<string, string>()
    const client = fakeClient(data)
    Object.assign(client, {
      ctx: {},
      wsIds: {},
      storageAdapter: {
        stat: async (_ctx: unknown, _ws: unknown, id: string) =>
          id === 'legacy-ydoc%descriptionRef' || snapshots.has(id) ? {} : undefined,
        put: async (_ctx: unknown, _ws: unknown, id: string, value: Buffer) => {
          const markup = value.toString()
          snapshots.set(id, markup)
          if (markup.includes('Concurrent edit')) data[DOMAIN_SPACE][5].descriptionRef = 'concurrent-ref'
        }
      }
    })

    await migratePermanentMeetingDescriptions(client)
    await migratePermanentMeetingDescriptions(client)

    const [first, second, ydoc, existing, empty, race] = data[DOMAIN_SPACE]
    expect(first.description).toBe('First agenda')
    expect(second.description).toBe('Second agenda')
    expect(JSON.parse(snapshots.get(first.descriptionRef) ?? '').content[0].content[0].text).toBe('First agenda')
    expect(JSON.parse(snapshots.get(second.descriptionRef) ?? '').content[0].content[0].text).toBe('Second agenda')
    expect(ydoc.descriptionRef).toBeNull()
    expect(existing.descriptionRef).toBe('existing-ref')
    expect(empty.descriptionRef).toBeNull()
    expect(race.descriptionRef).toBe('concurrent-ref')
    expect(snapshots.size).toBe(3)
  })
})
