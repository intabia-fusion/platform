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
import core, { generateId, type Class, type Doc, type Ref } from '@hcengineering/core'
import calendar, { type Event, type ReccuringEvent } from '@hcengineering/calendar'
import contact, { formatName } from '@hcengineering/contact'
import { loadServerConfig } from '@hcengineering/api-client'
import love, {
  MeetingStatus,
  RecordingState,
  TranscriptionState,
  type MeetingMinutes,
  type Floor,
  type Office,
  type PermanentMeeting,
  type Room,
  RoomType
} from '@hcengineering/love'
import { expect, test, type Page } from '@playwright/test'
import { PlatformSetting, PlatformURI } from '../utils'
import {
  dropStaleMeetings,
  closeMeetingContexts,
  loveWindow,
  openLove,
  getMeetingsUser,
  getPlatformToken,
  getSystemRestClient,
  getSystemToken,
  loveEndpoint,
  MEETINGS_WS
} from './meeting-helpers'

const PERMANENT_NAMES = ['Design corner', 'Secret corner', 'Open corner']

async function createPermanentMeeting (name = 'Design corner'): Promise<{ _id: Ref<PermanentMeeting> }> {
  const { client, account } = await getMeetingsUser()
  const _id = generateId<PermanentMeeting>()
  await client.createDoc(
    love.class.PermanentMeeting,
    core.space.Space,
    {
      name,
      description: '',
      descriptionRef: null,
      type: RoomType.Video,
      language: 'en',
      startWithRecording: false,
      startWithTranscription: false,
      private: true,
      archived: false,
      members: [account],
      owners: [account]
    },
    _id
  )
  return { _id }
}

async function resolveSession (id: string): Promise<{ status: number, body: any }> {
  const res = await fetch(`${loveEndpoint()}/resolveSession`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getPlatformToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId: id, kind: 'meeting' })
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

async function schedulePermanentMeeting (page: Page, id: Ref<PermanentMeeting>, date: number): Promise<Event> {
  const { client } = await getMeetingsUser()
  await page.goto(new URL(`/workbench/${MEETINGS_WS}/love/meetings/${id}`, page.url()).toString())
  await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
  const fields = page.locator('[data-id="meeting-schedule-popup-fields"]')
  await fields.getByRole('radio', { name: 'Manual', exact: true }).click()
  await expect
    .poll(async () => (await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { _id: id }))?.event)
    .toBeDefined()
  const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { _id: id })
  if (meeting?.event === undefined) throw new Error('Meeting event was not created')
  const event = await client.findOne<Event>(calendar.class.Event, { _id: meeting.event })
  if (event === undefined) throw new Error('Meeting event was not found')
  await client.updateCollection(
    event._class,
    event.space,
    event._id,
    event.attachedTo,
    event.attachedToClass,
    event.collection,
    { date, dueDate: date + 60 * 60 * 1000 }
  )
  return event
}

async function setPassword (id: string, password: string | null): Promise<number> {
  const res = await fetch(`${loveEndpoint()}/meetingPassword`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getPlatformToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId: id, kind: 'meeting', password })
  })
  return res.status
}

async function guestCall (path: string, body: Record<string, any>): Promise<{ status: number, body: any }> {
  const res = await fetch(`${loveEndpoint()}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

async function pointerFor (id: Ref<PermanentMeeting>): Promise<{ token: string, shortId: string }> {
  const link = await fetch(`${loveEndpoint()}/meetingLink?eventId=${id}&kind=meeting`, {
    headers: { Authorization: `Bearer ${await getPlatformToken()}` }
  })
  expect(link.status).toBe(200)
  const { shortId } = await link.json()
  expect(typeof shortId).toBe('string')
  const config = await loadServerConfig(PlatformURI ?? 'http://localhost:8083')
  const resolved = await fetch(`${config.ACCOUNTS_URL}/api/v1/resolveShortLink/${encodeURIComponent(shortId)}`)
  expect(resolved.status).toBe(200)
  const { payload } = await resolved.json()
  expect(typeof payload).toBe('string')
  return { token: payload, shortId }
}

export function registerPermanentMeetingTests (): void {
  test('FUSIO-2015 shows a person with multiple offices once', async ({ browser }) => {
    const sys = await getSystemRestClient()
    const floors = await sys.findAll<Floor>(love.class.Floor, {})
    const offices = await sys.findAll<Office>(love.class.Office, {})
    const original = offices.find((office) => office.person !== null && office.floor === love.ids.MainFloor)
    if (original?.person == null) throw new Error('Assigned office missing')
    const person = await sys.findOne(contact.class.Person, { _id: original.person })
    if (person === undefined) throw new Error('Office person missing')
    const floorId = floors.find((floor) => floor._id !== love.ids.MainFloor)?._id ?? generateId<Floor>()
    const createdFloor = !floors.some((floor) => floor._id === floorId)
    const officeId = generateId<Office>()
    const {
      name,
      type,
      width,
      height,
      x,
      y,
      language,
      startWithTranscription,
      startWithRecording,
      startPrivate,
      description
    } = original
    if (createdFloor) {
      await sys.createDoc(love.class.Floor, core.space.Workspace, { name: 'Temporary test floor' }, floorId)
    }
    try {
      await sys.createDoc(
        love.class.Office,
        core.space.Workspace,
        {
          name,
          type,
          width,
          height,
          x,
          y,
          language,
          startWithTranscription,
          startWithRecording,
          startPrivate,
          description,
          person: original.person,
          floor: floorId
        },
        officeId
      )
      const ctx = await browser.newContext({ storageState: '.auth/storageSecond.json' })
      try {
        const page = await ctx.newPage()
        await openLove(page)
        const group = page.locator('.hulyNavGroup-container').filter({ hasText: 'DIRECT MEETINGS' })
        const personEntry = group
          .getByText(formatName(person.name, 'true'), { exact: true })
          .or(group.getByText(formatName(person.name, 'false'), { exact: true }))
        await expect(personEntry).toHaveCount(1)
      } finally {
        await ctx.close()
      }
    } finally {
      await sys.removeDoc(love.class.Office, core.space.Workspace, officeId)
      if (createdFloor) await sys.removeDoc(love.class.Floor, core.space.Workspace, floorId)
    }
  })

  test.describe('meeting minutes - permanent meetings', () => {
    test.use({ storageState: PlatformSetting })

    test('service room cannot be opened through room links', async ({ browser }) => {
      const { ctx, page } = await loveWindow(browser, 'second')
      try {
        const sys = await getSystemRestClient()
        const room = await sys.findOne<Room>(love.class.Room, { name: 'Meeting Room 1', floor: love.ids.MainFloor })
        if (room === undefined) throw new Error('Meeting Room 1 is missing')
        const workspace = new URL(page.url()).pathname.split('/')[2]
        const base = `/workbench/${workspace}/love`
        await page.goto(new URL(`${base}/rooms/${room._id}`, page.url()).toString())
        await expect(page.locator('[data-id="room-panel"]')).toBeVisible()

        await page.goto(new URL(`/workbench/${workspace}/love/rooms/${love.ids.ScheduledRoom}`, page.url()).toString())
        await expect(page.locator('div.floorGrid')).toBeVisible({ timeout: 15000 })
        await expect(page.locator('[data-id="room-panel"]')).toHaveCount(0)
        await expect(page.locator('[data-id="meeting-knock"]')).toHaveCount(0)

        await page.goto(
          new URL(`${base}#view:component:EditDoc|${room._id}|love:class:Room|content`, page.url()).toString()
        )
        await expect(page.locator('.popupPanel [data-id="room-panel"]')).toBeVisible()
        await page.goto(
          new URL(
            `${base}#view:component:EditDoc|${love.ids.ScheduledRoom}|love:class:Room|content`,
            page.url()
          ).toString()
        )
        await expect.poll(() => new URL(page.url()).hash).toBe('')
        await expect(page.locator('.popupPanel')).toHaveCount(0)
        await expect(page.locator('.popupPanel-body__aside').getByText('Scheduled', { exact: true })).toHaveCount(0)
        await expect(page.locator('[data-id="room-panel"]')).toHaveCount(0)
        await expect(page.locator('[data-id="meeting-knock"]')).toHaveCount(0)

        await page.goto(new URL(`${base}/${love.ids.MainFloor}`, page.url()).toString())
        await expect(page.locator('div.floorGrid')).toBeVisible({ timeout: 15000 })
        await page.goto(
          new URL(
            `${base}#view:component:EditDoc|${love.ids.ScheduledRoom}|love:class:Room|content`,
            page.url()
          ).toString()
        )
        await expect.poll(() => new URL(page.url()).hash).toBe('')
        await expect(page.locator('.popupPanel')).toHaveCount(0)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
      }
    })

    // Nothing in meetings-ws is cleaned up between runs; only this spec's own names are dropped.
    test.beforeAll(async () => {
      await dropStaleMeetings({ permanentMeetingNames: PERMANENT_NAMES })
    })

    test('a fresh permanent meeting has no session', async () => {
      const { _id } = await createPermanentMeeting()
      const sys = await getSystemRestClient()

      const sessions = await sys.findAll<MeetingMinutes>(love.class.MeetingMinutes, { meeting: _id })
      expect(sessions).toHaveLength(0)
    })

    test('opens at any hour, with no occurrence to wait for', async () => {
      const { _id } = await createPermanentMeeting()

      const { status, body } = await resolveSession(_id)

      expect(status).toBe(200)
      expect(typeof body.meetingId).toBe('string')
      // Unlike a series, nothing pins the session to a point in time.
      expect(body.occurrence).toBeUndefined()
    })

    test('a second join reuses the live session instead of opening another', async () => {
      const { _id } = await createPermanentMeeting()

      const first = await resolveSession(_id)
      const second = await resolveSession(_id)

      expect(second.body.meetingId).toBe(first.body.meetingId)

      const sys = await getSystemRestClient()
      const sessions = await sys.findAll<MeetingMinutes>(love.class.MeetingMinutes, { meeting: _id })
      expect(sessions).toHaveLength(1)
      // Neither kind of scheduled meeting occupies an ordinary room.
      expect(sessions[0].roomId).toBe(love.ids.ScheduledRoom)
    })

    test('concurrent joins create only one session', async () => {
      const { _id } = await createPermanentMeeting()
      const results = await Promise.all([resolveSession(_id), resolveSession(_id)])
      const successful = results.filter((result) => result.status === 200)
      expect(successful.length).toBeGreaterThan(0)
      for (const result of results) {
        expect([200, 409]).toContain(result.status)
        if (result.status === 409) expect(result.body).toEqual({ error: 'Meeting session is being created' })
      }

      const sys = await getSystemRestClient()
      const sessions = await sys.findAll<MeetingMinutes>(love.class.MeetingMinutes, { meeting: _id })
      expect(sessions).toHaveLength(1)
      for (const result of successful) expect(result.body.meetingId).toBe(sessions[0]._id)
    })

    test('an unknown id is not a meeting', async () => {
      const { status } = await resolveSession(generateId())
      expect(status).toBe(404)
    })

    test('the link is stable across calls', async () => {
      const { _id } = await createPermanentMeeting()

      const link = async (): Promise<any> => {
        const res = await fetch(`${loveEndpoint()}/meetingLink?eventId=${_id}&kind=meeting`, {
          headers: { Authorization: `Bearer ${await getSystemToken()}` }
        })
        return { status: res.status, body: await res.json().catch(() => ({})) }
      }

      const first = await link()
      expect(first.status).toBe(200)
      expect(typeof first.body.shortId).toBe('string')

      const second = await link()
      expect(second.body.shortId).toBe(first.body.shortId)
    })

    test('an empty guest password is refused', async () => {
      const { _id } = await createPermanentMeeting()
      // Hashing '' would open the link to anyone who sends ''.
      expect(await setPassword(_id, '')).toBe(400)
      expect(await setPassword(_id, '   ')).toBe(400)
    })

    test('a password hides everything the lobby would otherwise show', async () => {
      const { _id } = await createPermanentMeeting('Secret corner')
      expect(await setPassword(_id, 'sunny-otter-42')).toBe(200)

      const { status, body } = await guestCall('guestInfo', await pointerFor(_id))

      expect(status).toBe(200)
      expect(body.passwordRequired).toBe(true)
      expect(body.title).toBeUndefined()
      expect(body.meetingId).toBeUndefined()
      expect(body.nextOccurrence).toBeUndefined()
    })

    test('a guest with the wrong password is refused and opens no session', async () => {
      const { _id } = await createPermanentMeeting()
      expect(await setPassword(_id, 'sunny-otter-42')).toBe(200)

      const wrong = await guestCall('guestJoin', {
        ...(await pointerFor(_id)),
        firstName: 'Guest',
        lastName: 'One',
        password: 'nope'
      })
      expect(wrong.status).toBe(401)
      expect(wrong.body.error).toBe('Wrong password')

      const sys = await getSystemRestClient()
      const sessions = await sys.findAll<MeetingMinutes>(love.class.MeetingMinutes, { meeting: _id })
      expect(sessions).toHaveLength(0)
    })

    test('removing the password opens the lobby again', async () => {
      const { _id } = await createPermanentMeeting('Open corner')
      expect(await setPassword(_id, 'sunny-otter-42')).toBe(200)
      expect(await setPassword(_id, null)).toBe(200)

      const { status, body } = await guestCall('guestInfo', await pointerFor(_id))

      expect(status).toBe(200)
      expect(body.passwordRequired).toBeUndefined()
      expect(body.title).toBe('Open corner')
    })
  })

  test.describe('meeting table grouping and counts', () => {
    test.use({ storageState: PlatformSetting })

    test('hides unsupported grouping and updates counts after creation', async ({ browser }) => {
      const names = Array.from({ length: 4 }, (_, i) => `Sanity table ${Date.now()} ${i}`)
      const { ctx, page } = await loveWindow(browser, 'second')
      try {
        for (const name of names.slice(0, 3)) await createPermanentMeeting(name)
        await page.getByRole('button', { name: 'Meetings', exact: true }).click()
        for (const name of names.slice(0, 3)) await expect(page.locator('tr').filter({ hasText: name })).toBeVisible()
        await page.locator('[data-id="btn-viewOptions"]').click()
        await expect(page.locator('.antiCard-menu__item.ordering-primary')).toBeVisible()
        await expect.soft(page.locator('.antiCard-menu__item.grouping')).toHaveCount(0)
        await page.keyboard.press('Escape')
        const total = page.getByText(/^Total: \d+$/)
        const before = Number((await total.innerText()).replace('Total: ', ''))
        await createPermanentMeeting(names[3])
        await expect(page.locator('tr').filter({ hasText: names[3] })).toBeVisible()
        await expect(total).toHaveText(`Total: ${before + 1}`)
        await expect(page.getByText(/of filtered \d+ items/)).toHaveCount(0)
        const firstRow = await page.locator('tbody tr').first().innerText()
        const removedName = names.find((name) => !firstRow.includes(name))
        if (removedName === undefined) throw new Error('No meeting outside the total query window')
        const { client } = await getMeetingsUser()
        const removed = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name: removedName })
        if (removed === undefined) throw new Error('Meeting to remove is missing')
        await client.remove(removed)
        await expect(page.locator('tr').filter({ hasText: removedName })).toHaveCount(0)
        await expect(total).toHaveText(`Total: ${before}`)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ permanentMeetingNames: names })
      }
    })
  })

  test('restores saved meeting and minutes views from the office navigator', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: '.auth/storageSecond.json' })
    const page = await ctx.newPage()
    const { client, account } = await getMeetingsUser()
    const sys = await getSystemRestClient()
    const names = [`Saved meetings ${Date.now()}`, `Saved minutes ${Date.now()}`]
    const meetingNames = [`${names[0]} private`, `${names[0]} public`]
    const minuteNames = [`${names[1]} private`, `${names[1]} public`]
    const minuteIds = [generateId<MeetingMinutes>(), generateId<MeetingMinutes>()]
    const filteredViewClass = 'view:class:FilteredView' as Ref<Class<Doc>>
    try {
      await createPermanentMeeting(meetingNames[0])
      const publicMeeting = await createPermanentMeeting(meetingNames[1])
      const publicDoc = await sys.findOne<PermanentMeeting>(love.class.PermanentMeeting, { _id: publicMeeting._id })
      if (publicDoc === undefined) throw new Error('Public meeting not found')
      await sys.update(publicDoc, { private: false })
      const rooms = await sys.findAll<Room>(love.class.Room, {})
      const room = rooms.find((item) => item.floor === love.ids.MainFloor && item.type === RoomType.Video)
      if (room === undefined) throw new Error('No video room on the main floor')
      for (const [index, id] of minuteIds.entries()) {
        await sys.createDoc(
          love.class.MeetingMinutes,
          id,
          {
            name: minuteNames[index],
            description: '',
            private: index === 0,
            archived: false,
            members: [account],
            owners: [account],
            roomId: room._id,
            descriptionRef: null,
            summary: null,
            status: MeetingStatus.Finished,
            transcriptionState: TranscriptionState.NotStarted,
            recordingState: RecordingState.NotStarted,
            language: 'en',
            startWithRecording: false,
            startWithTranscription: false
          },
          id
        )
      }
      for (const [index, segment] of [
        [0, 'meetings'],
        [1, love.ids.MainFloor]
      ] as const) {
        await page.goto(`${PlatformURI}/workbench/${MEETINGS_WS}/love/${segment}`)
        if (index === 1) {
          await page.locator(`[data-id="tab-${love.viewlet.FloorMeetingMinutes}"]`).click()
        }
        await page.getByRole('button', { name: 'Filter', exact: true }).click()
        await page.locator('div.selectPopup [class*="menu"]', { hasText: 'Private' }).click()
        await page.locator('div.selectPopup button.menu-item', { hasText: 'Yes' }).click()
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: 'Save as', exact: true }).click()
        await page.locator('div.popup input[type="text"]').fill(names[index])
        if (index === 0) await page.locator('div.popup').getByText('Public', { exact: true }).click()
        await page.locator('div.popup').getByRole('button', { name: 'Create', exact: true }).click()
        await expect(page.locator('div.popup form')).toHaveCount(0)
      }
      await page.reload()
      const navigator = page.locator('.antiPanel-navigator')
      await expect(navigator.getByText('Filtered views', { exact: true })).toBeVisible()
      if (!(await navigator.getByText(names[1], { exact: true }).isVisible())) {
        await navigator.getByText('Filtered views', { exact: true }).click()
      }
      await navigator.getByText(names[1], { exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/love/${love.ids.MainFloor}(?:[?#]|$)`))
      await expect(page.locator('.meetings-table-wrapper')).toBeVisible()
      await expect(page.locator('.filterbar-container')).toContainText('Private')
      await expect(page.locator('tr').filter({ hasText: minuteNames[0] })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: minuteNames[1] })).toHaveCount(0)
      await navigator.getByText(names[0], { exact: true }).click()
      await expect(page).toHaveURL(/\/love\/meetings(?:[?#]|$)/)
      await expect(page.locator('.filterbar-container')).toContainText('Private')
      await expect(page.locator('tr').filter({ hasText: meetingNames[0] })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: meetingNames[1] })).toHaveCount(0)
    } finally {
      for (const name of names) {
        for (const saved of await client.findAll(filteredViewClass, { name })) await client.remove(saved)
      }
      for (const id of minuteIds) {
        const doc = await sys.findOne(love.class.MeetingMinutes, { _id: id })
        if (doc !== undefined) await sys.remove(doc)
      }
      await dropStaleMeetings({ permanentMeetingNames: meetingNames })
      await ctx.close()
    }
  })
}

export function registerPermanentMeetingUiTests (): void {
  test.describe('permanent meeting creation', () => {
    test('finished protocol context menu hides the guest link', async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: '.auth/storageSecond.json' })
      const page = await ctx.newPage()
      const sys = await getSystemRestClient()
      const { account } = await getMeetingsUser()
      const rooms = await sys.findAll<Room>(love.class.Room, {})
      const room = rooms.find((item) => item.floor === love.ids.MainFloor && item.type === RoomType.Video)
      if (room === undefined) throw new Error('No video room on the main floor')
      const ids = [generateId<MeetingMinutes>(), generateId<MeetingMinutes>()]
      const names = [`Sanity finished ${Date.now()}`, `Sanity active ${Date.now()}`]
      try {
        for (const [index, id] of ids.entries()) {
          await sys.createDoc(
            love.class.MeetingMinutes,
            id,
            {
              name: names[index],
              description: '',
              private: false,
              archived: false,
              members: [account],
              owners: [account],
              roomId: room._id,
              descriptionRef: null,
              summary: null,
              status: index === 0 ? MeetingStatus.Finished : MeetingStatus.Pending,
              transcriptionState: TranscriptionState.NotStarted,
              recordingState: RecordingState.NotStarted,
              language: 'en',
              startWithRecording: false,
              startWithTranscription: false
            },
            id
          )
        }
        await page.goto(`${PlatformURI}/workbench/${MEETINGS_WS}/love/${love.ids.MainFloor}`)
        await page.locator(`[data-id="tab-${love.viewlet.FloorMeetingMinutes}"]`).click()
        await page.locator('tr').filter({ hasText: names[1] }).click({ button: 'right' })
        await expect(page.getByText('Copy guest link', { exact: true })).toBeVisible()
        await page.keyboard.press('Escape')
        await page.locator('tr').filter({ hasText: names[0] }).click({ button: 'right' })
        await expect(page.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Copy guest link', exact: true })).toHaveCount(0)
      } finally {
        await ctx.close()
        for (const id of ids) {
          const doc = await sys.findOne(love.class.MeetingMinutes, { _id: id })
          if (doc !== undefined) await sys.remove(doc)
        }
      }
    })

    test('joining a moved one-off meeting resolves its new session', async ({ browser }) => {
      const name = `Sanity moved session ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const { client } = await getMeetingsUser()
      const sys = await getSystemRestClient()
      try {
        const { _id } = await createPermanentMeeting(name)
        const oldDate = Date.now() + 24 * 60 * 60 * 1000
        const event = await schedulePermanentMeeting(page, _id, oldDate)
        const first = await resolveSession(_id)
        expect(first.status).toBe(200)
        const oldSession = await sys.findOne<MeetingMinutes>(love.class.MeetingMinutes, { meeting: _id })
        if (oldSession === undefined) throw new Error('First session was not created')
        await sys.update(oldSession, { status: MeetingStatus.Active })
        const newDate = oldDate + 2 * 60 * 60 * 1000
        await client.updateCollection(
          event._class,
          event.space,
          event._id,
          event.attachedTo,
          event.attachedToClass,
          event.collection,
          { date: newDate, dueDate: newDate + 60 * 60 * 1000 }
        )
        await page.keyboard.press('Escape')
        const join = page.locator('[data-id="permanent-meeting-join"]')
        await expect(join).toHaveText('Join meeting')
        const [resolved] = await Promise.all([page.waitForResponse('**/resolveSession'), join.click()])
        expect(resolved.ok()).toBe(true)
        const { meetingId } = await resolved.json()
        expect(meetingId).not.toBe(oldSession._id)
        await expect
          .poll(
            async () => (await sys.findOne<MeetingMinutes>(love.class.MeetingMinutes, { _id: meetingId }))?.occurrence
          )
          .toBe(newDate)
        await expect.poll(() => decodeURIComponent(page.url()), { timeout: 30000 }).toContain(meetingId)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('organizer starts a scheduled meeting early and its button changes', async ({ browser }) => {
      const name = `Sanity early start ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      let observer: typeof page | undefined
      try {
        const { _id } = await createPermanentMeeting(name)
        const url = new URL(`/workbench/${MEETINGS_WS}/love/meetings/${_id}`, page.url()).toString()
        const date = Date.now() + 24 * 60 * 60 * 1000
        await schedulePermanentMeeting(page, _id, date)
        await page.keyboard.press('Escape')
        const start = page.locator('[data-id="permanent-meeting-join"]')
        await expect(start).toHaveText('Start meeting')
        observer = await ctx.newPage()
        await observer.goto(url)
        let releaseResolveSession = (): void => {}
        const resolveSessionHeld = new Promise<void>((resolve) => {
          releaseResolveSession = resolve
        })
        await page.route(
          '**/resolveSession',
          async (route) => {
            await resolveSessionHeld
            await route.continue()
          },
          { times: 1 }
        )
        try {
          const request = page.waitForRequest('**/resolveSession')
          await start.click()
          await request
          await expect(start).toBeDisabled()
        } finally {
          releaseResolveSession()
        }
        await expect(observer.locator('[data-id="permanent-meeting-join"]')).toHaveText('Join meeting', {
          timeout: 30000
        })
        await expect(observer.getByRole('button', { name: 'Join as participant' })).toHaveCount(0)
        const roomButton = page.locator('.hulyStatusBarButton').filter({ hasText: name }).first()
        await expect(roomButton).toBeVisible({ timeout: 30000 })
        await roomButton.click()
        const roomPopup = page.locator('.room-popup')
        await expect(roomPopup).toContainText(name)
        await expect(roomPopup.getByText('Scheduled', { exact: true })).toHaveCount(0)
        await page.keyboard.press('Escape')
        await observer.getByRole('button', { name: 'More actions' }).click()
        await expect(observer.locator('.popup button').first()).toBeVisible()
        await expect(observer.getByText('Meeting settings', { exact: true })).toHaveCount(0)
        await observer.keyboard.press('Escape')
        const sys = await getSystemRestClient()
        await expect
          .poll(
            async () => (await sys.findAll<MeetingMinutes>(love.class.MeetingMinutes, { meeting: _id }))[0]?.occurrence
          )
          .toBe(date)
        await observer.locator('[data-id="permanent-meeting-join"]').click()
        await expect(observer.locator('[data-id="permanent-meeting-leave"]')).toBeVisible({ timeout: 30000 })
      } finally {
        await closeMeetingContexts([{ ctx, pages: observer === undefined ? [page] : [page, observer] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('edits recurrence inline and preserves it between wizard steps', async ({ browser }) => {
      const name = `Sanity recurrence ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const viewport = page.viewportSize()
      const { client } = await getMeetingsUser()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        await page.setViewportSize({ width: 390, height: 844 })
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        await dialog.locator('.quick-slots button').nth(1).click()
        await dialog.getByRole('radio', { name: 'Manual' }).click()
        const startTime = dialog.locator('[data-id="schedule-start"] .dateEditor-container > .hulyButton')
        const endTime = dialog.locator('[data-id="schedule-end"] .dateEditor-container > .hulyButton')
        await expect
          .poll(
            async () =>
              await dialog.evaluate((element) => {
                const start = element.querySelector('[data-id="schedule-start"]')
                const end = element.querySelector('[data-id="schedule-end"]')
                const startDate = start?.querySelector('[data-id="btnDateEditorDate"]')
                const endDate = end?.querySelector('[data-id="btnDateEditorDate"]')
                const startTime = start?.querySelector('.dateEditor-container > .hulyButton')
                const endTime = end?.querySelector('.dateEditor-container > .hulyButton')
                if (
                  start == null ||
                  end == null ||
                  startDate == null ||
                  endDate == null ||
                  startTime == null ||
                  endTime == null
                ) {
                  return false
                }
                return (
                  end.getBoundingClientRect().y > start.getBoundingClientRect().y &&
                  Math.abs(startDate.getBoundingClientRect().y - startTime.getBoundingClientRect().y) < 10 &&
                  Math.abs(endDate.getBoundingClientRect().y - endTime.getBoundingClientRect().y) < 10
                )
              })
          )
          .toBe(true)
        const originalTimes = [await startTime.innerText(), await endTime.innerText()]
        const allDaySwitch = dialog.getByRole('switch', { name: 'All day' })
        await allDaySwitch.click()
        await expect(startTime).toBeHidden()
        await expect(endTime).toBeHidden()
        await allDaySwitch.click()
        await expect(startTime).toHaveText(originalTimes[0])
        await expect(endTime).toHaveText(originalTimes[1])
        const repeat = dialog.getByRole('switch', { name: 'Repeat', exact: true })
        await expect(repeat).not.toBeChecked()
        await repeat.click()
        const editor = dialog.locator('.repeatPopup-container')
        await expect(editor).toBeVisible()
        await expect(dialog.locator('.repeat-control')).toContainText('Every 1 Week')
        const weekdays = editor.locator('.weekday-grid button')
        await expect(weekdays).toHaveCount(7)
        const weekdayBoxes = await Promise.all((await weekdays.all()).map(async (day) => await day.boundingBox()))
        if (weekdayBoxes.some((box) => box === null)) throw new Error('Weekday buttons are not visible')
        const firstWeekday = weekdayBoxes[0]
        if (firstWeekday === null) throw new Error('Weekday button is not visible')
        for (const box of weekdayBoxes) {
          if (box !== null) expect(Math.abs(box.y - firstWeekday.y)).toBeLessThan(2)
        }
        const secondDayIndex = await weekdays.evaluateAll((days) =>
          days.findIndex((day) => day.getAttribute('aria-pressed') === 'false')
        )
        const secondDay = weekdays.nth(secondDayIndex)
        await secondDay.click()
        await expect(editor.locator('.weekday-grid button[aria-pressed="true"]')).toHaveCount(2)
        await secondDay.click()
        await expect(editor.locator('.weekday-grid button[aria-pressed="true"]')).toHaveCount(1)
        await test.step('weekday summary follows calendar order regardless of selection order', async () => {
          const initiallySelected = editor.locator('.weekday-grid button[aria-pressed="true"]')
          const initialName = (await initiallySelected.innerText()).trim()
          await initiallySelected.click()
          const first = weekdays.first()
          const last = weekdays.last()
          const firstName = (await first.innerText()).trim()
          const lastName = (await last.innerText()).trim()
          await last.click()
          await first.click()
          await expect(dialog.locator('.repeat-control [data-id="recurrence-summary"]')).toContainText(
            `${firstName}, ${lastName}`
          )
          await first.click()
          await last.click()
          await editor.locator('.weekday-grid').getByRole('button', { name: initialName, exact: true }).click()
        })
        await editor.getByRole('button', { name: 'Week', exact: true }).click()
        await page.locator('.selectPopup').getByRole('button', { name: 'Month', exact: true }).click()
        const monthDays = editor.locator('.month-days .days-of-month .cell')
        await expect(monthDays).toHaveCount(31)
        const monthGrid = await editor.locator('.month-days .days-of-month').boundingBox()
        if (monthGrid === null) throw new Error('Month grid is not visible')
        expect(monthGrid.width).toBeLessThanOrEqual(220)
        const additionalIndex = await monthDays.evaluateAll((days) =>
          days.findIndex((day) => !day.classList.contains('selected'))
        )
        const additionalDay = monthDays.nth(additionalIndex)
        await additionalDay.getByRole('button').click()
        await expect(additionalDay).toHaveClass(/selected/)
        await additionalDay.getByRole('button').click()
        await expect(additionalDay).not.toHaveClass(/selected/)
        await editor.getByRole('button', { name: 'Month', exact: true }).click()
        await page.locator('.selectPopup').getByRole('button', { name: 'Week', exact: true }).click()
        await expect(weekdays).toHaveCount(7)
        await expect(editor.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
        await expect(editor.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0)
        await expect(dialog.getByRole('switch', { name: 'All day' })).toBeVisible()
        await expect(dialog.getByRole('switch', { name: 'Remind before' })).toBeVisible()
        const interval = editor.locator('input').first()
        await interval.fill('2')
        await interval.blur()
        await expect(editor.getByRole('button', { name: 'Weeks', exact: true })).toBeVisible()
        await dialog.getByRole('button', { name: '1. General' }).click()
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await expect(repeat).toBeChecked()
        await expect(interval).toHaveValue('2')
        await repeat.click()
        await expect(editor).toBeHidden()
        await repeat.click()
        await expect(editor).toBeVisible()
        await interval.fill('2')
        await interval.blur()
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name })
        expect(meeting?.repeatEvery).toBe(14 * 24 * 60 * 60 * 1000)
        if (meeting?.event === undefined) throw new Error('Meeting event was not created')
        const event = await client.findOne<ReccuringEvent>(calendar.class.Event, {
          _id: meeting.event as Ref<ReccuringEvent>
        })
        if (event === undefined) throw new Error('Meeting event was not found')
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
        const workspace = new URL(page.url()).pathname.split('/')[2]
        await page.goto(new URL(`/workbench/${workspace}/love/meetings/${meeting._id}`, page.url()).toString())
        await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
        const fields = page.locator('[data-id="meeting-schedule-popup-fields"]')
        await expect(fields).toBeVisible()
        await expect(fields.locator('.quick-slots')).toHaveCount(0)
        await expect(fields.getByRole('switch', { name: 'Repeat', exact: true })).toBeChecked()
        const savedInterval = fields.locator('.repeatPopup-container input').first()
        await expect(savedInterval).toHaveValue('2')
        await page.keyboard.press('Escape')
        expect((await client.findOne<ReccuringEvent>(calendar.class.Event, { _id: event._id }))?.rules).toEqual(
          event.rules
        )
        await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
        const recurrenceEditor = fields.locator('.repeatPopup-container')
        await recurrenceEditor.getByText('After', { exact: true }).click()
        const count = recurrenceEditor.locator('.ends-options input').last()
        await count.fill('3')
        await count.blur()
        await expect
          .poll(
            async () =>
              (await client.findOne<ReccuringEvent>(calendar.class.Event, { _id: event._id }))?.rules?.[0]?.count
          )
          .toBe(3)
        await count.fill('')
        await page.waitForTimeout(1500)
        expect(
          (await client.findOne<ReccuringEvent>(calendar.class.Event, { _id: event._id }))?.rules?.[0]?.count
        ).toBe(3)
        await count.fill('3')
        await count.blur()
        await savedInterval.fill('')
        await page.waitForTimeout(1500)
        expect(
          (await client.findOne<ReccuringEvent>(calendar.class.Event, { _id: event._id }))?.rules?.[0]?.interval
        ).toBe(2)
        await savedInterval.fill('3')
        await savedInterval.blur()
        await expect
          .poll(
            async () =>
              (await client.findOne<ReccuringEvent>(calendar.class.Event, { _id: event._id }))?.rules?.[0]?.interval
          )
          .toBe(3)
      } finally {
        if (viewport !== null) await page.setViewportSize(viewport)
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })
    test('recurrence weekdays follow a changed start date and allow another day', async ({ browser }) => {
      const { ctx, page } = await loveWindow(browser, 'second')
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(`Sanity weekdays ${Date.now()}`)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        await dialog.locator('.quick-slots button').nth(1).click()
        await dialog.getByRole('radio', { name: 'Manual' }).click()
        await dialog.getByRole('switch', { name: 'Repeat', exact: true }).click()
        const weekdays = dialog.locator('.weekday-grid')
        const names = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
        const selected = (await dialog.locator('.weekday-grid button[aria-pressed="true"]').innerText()).trim()
        const oldIndex = names.indexOf(selected)
        expect(oldIndex).toBeGreaterThanOrEqual(0)
        await dialog.locator('[data-id="schedule-start"] [data-id="btnDateEditorDate"]').click()
        const calendar = page.locator('.antiPopup .month-container:visible')
        const currentDay = Number(await calendar.locator('button.day.selected').innerText())
        const forward = currentDay < 28
        const firstDay = forward ? currentDay + 1 : currentDay - 1
        await calendar.locator(`button.day:text-is("${firstDay}")`).click()
        const newName = names[(oldIndex + (forward ? 1 : 6)) % 7]
        await expect(weekdays.getByRole('button', { name: newName, exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        )
        await expect(weekdays.getByRole('button', { name: selected, exact: true })).toHaveAttribute(
          'aria-pressed',
          'false'
        )
        const extraName = names[(names.indexOf(newName) + 1) % 7]
        await weekdays.getByRole('button', { name: extraName, exact: true }).click()
        await expect(dialog.locator('.weekday-grid button[aria-pressed="true"]')).toHaveCount(2)
        await expect(weekdays.getByRole('button', { name: extraName, exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        )
        await dialog.locator('[data-id="schedule-start"] [data-id="btnDateEditorDate"]').click()
        const nextDay = firstDay <= 25 ? firstDay + 3 : firstDay - 3
        await calendar.locator(`button.day:text-is("${nextDay}")`).click()
        await expect(weekdays.getByRole('button', { name: newName, exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        )
        await expect(weekdays.getByRole('button', { name: extraName, exact: true })).toHaveAttribute(
          'aria-pressed',
          'true'
        )
        await expect(dialog.locator('.weekday-grid button[aria-pressed="true"]')).toHaveCount(2)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
      }
    })

    test('moving the start preserves duration after an all-day multi-day selection', async ({ browser }) => {
      const { ctx, page } = await loveWindow(browser, 'second')
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(`Sanity duration ${Date.now()}`)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        await dialog.locator('.quick-slots button').nth(1).click()
        await dialog.getByRole('radio', { name: 'Manual' }).click()
        await dialog.getByRole('switch', { name: 'All day' }).click()
        const startDate = dialog.locator('[data-id="schedule-start"] [data-id="btnDateEditorDate"]')
        const endDate = dialog.locator('[data-id="schedule-end"] [data-id="btnDateEditorDate"]')
        const calendar = page.locator('.antiPopup .month-container:visible')
        await startDate.click()
        const startDay = 10
        await calendar.locator(`button.day:text-is("${startDay}")`).click()
        await endDate.click()
        await calendar.locator(`button.day:text-is("${startDay + 1}")`).click()
        await dialog.getByRole('switch', { name: 'All day' }).click()
        const duration = dialog.locator('[data-id="schedule-duration"]')
        await expect(duration).toBeVisible()
        const before = await duration.innerText()
        await startDate.click()
        await calendar.locator(`button.day:text-is("${startDay + 2}")`).click()
        await expect(duration).toHaveText(before)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
      }
    })

    test('FUSIO-2008 wrong password stays visible without a camera', async ({ browser }) => {
      test.setTimeout(90000)
      const { ctx, page } = await loveWindow(browser, 'second')
      const name = 'Sanity password layout ' + Date.now()
      const guestCtx = await browser.newContext({ storageState: undefined, viewport: { width: 1440, height: 700 } })
      const guest = await guestCtx.newPage()
      try {
        await guest.addInitScript(() => {
          localStorage.setItem('lang', 'ru')
          Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
            value: async () => {
              throw new DOMException('No camera', 'NotFoundError')
            }
          })
        })
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: '4. Access' }).click()
        await dialog.locator('input[name="meeting-guest-password"]').fill('sunny-otter-42')
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        await guest.goto((await dialog.locator('.link-ready__field input').inputValue()).trim())
        await expect(guest.locator('input[name="first_name"]')).toBeVisible()
        await expect(guest.getByText(/требуется заполнить.*имя/i)).toHaveCount(0)
        const previewToggle = guest.locator('[data-id="guest-preview-toggle"]')
        await previewToggle.focus()
        await guest.keyboard.press('Enter')
        const previewError = guest.locator('[data-id="guest-preview-error"]')
        await expect(previewError).toBeVisible()
        await guest.locator('input[name="first_name"]').fill('Guest')
        await guest.locator('input[name="last_name"]').fill('Tester')
        await guest.locator('[data-testid="checkbox-guest-consent"]').check()
        const password = guest.locator('[data-id="guest-password-row"] input')
        const passwordRow = guest.locator('[data-id="guest-password-row"]')
        const joinButton = guest.getByRole('button', { name: /join meeting|присоединиться к встрече/i }).first()
        await expect(passwordRow).toBeVisible()
        const passwordBox = await passwordRow.boundingBox()
        const joinBox = await joinButton.boundingBox()
        if (passwordBox == null || joinBox == null) throw new Error('Password or join button is not visible')
        expect(joinBox.y - (passwordBox.y + passwordBox.height)).toBeGreaterThanOrEqual(0)
        expect(joinBox.y - (passwordBox.y + passwordBox.height)).toBeLessThan(32)
        await password.fill('')
        await expect(joinButton).toBeDisabled()
        await password.fill('wrong')
        const recording = guest.locator('[data-id="guest-recording"] input')
        await recording.uncheck()
        await expect(joinButton).toBeDisabled()
        await recording.check()
        await expect(joinButton).toBeEnabled()
        const before = await password.evaluate((el) => el.getBoundingClientRect().width)
        await joinButton.click()
        const error = guest.locator('[data-id="guest-join-error"]')
        await expect(error).toContainText('Неверный пароль')
        await expect(previewError).toBeVisible()
        const after = await password.evaluate((el) => el.getBoundingClientRect().width)
        expect(Math.abs(after - before)).toBeLessThan(2)
        await expect(error).toBeInViewport({ ratio: 1 })
      } finally {
        await guestCtx.close()
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ permanentMeetingNames: [name] })
      }
    })

    test('FUSIO-2010 floor room menu excludes floor', async ({ browser }) => {
      const { ctx, page } = await loveWindow(browser, 'first')
      try {
        const floor = page.locator('.floor').first()
        await floor.hover()
        await floor.locator('.hulyNavGroup-header > .flex').last().locator('button').click()
        const menu = page.locator('.room-popup')
        await expect(menu.getByRole('button', { name: 'Meeting room', exact: true })).toBeVisible()
        await expect(menu.getByRole('button', { name: 'Floor', exact: true })).toHaveCount(0)
        await page.keyboard.press('Escape')
        await page.locator('.antiNav-subheader button').last().click()
        await expect(page.getByText('Add a floor', { exact: true })).toBeVisible()
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
      }
    })

    test('a member opens an unscheduled meeting from its copied guest link in a new tab', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity long meeting ${Date.now()} ${'long title '.repeat(20).trimEnd()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      let linkedPage: typeof page | undefined
      try {
        await ctx.grantPermissions(['clipboard-read', 'clipboard-write'])
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        const link = dialog.locator('.link-ready__field input')
        await expect(link).toHaveAttribute('readonly', '')
        await link.selectText()
        expect(await link.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd])).toEqual([
          0,
          (await link.inputValue()).length
        ])
        await dialog.getByRole('button', { name: 'Copy guest link', exact: true }).click()
        const url = await page.evaluate(async () => await navigator.clipboard.readText())
        expect(url).toMatch(/\/meetings\//)
        await expect(link).toHaveValue(url)
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()

        const meetings = page.getByRole('button', { name: 'Meetings', exact: true })
        const chevron = meetings.locator('.hulyNavItem-chevron')
        await expect(chevron).toBeVisible({ timeout: 15000 })
        if (!(await chevron.evaluate((el) => el.classList.contains('isOpen')))) await chevron.click()
        const entry = page.locator('.hulyNavItem-container').filter({ hasText: name })
        await expect(entry).toBeVisible({ timeout: 15000 })
        const navLabel = entry.locator('.hulyNavItem-label')
        expect(await navLabel.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
        expect(await entry.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        await meetings.click()
        const row = page.locator('tr').filter({ hasText: name })
        const tableName = row.locator('.meeting-name')
        await expect(tableName).toBeVisible()
        expect(await tableName.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
        await expect(row.locator('td').nth(2)).toBeInViewport()

        linkedPage = await ctx.newPage()
        await linkedPage.goto(url)
        await expect(linkedPage.locator('.meeting-actions')).toBeVisible({ timeout: 30000 })
        await expect(linkedPage.locator('input[name="first_name"]')).toHaveCount(0)
        await expect(linkedPage.locator('.title input').first()).toHaveValue(name)
        expect(await linkedPage.locator('.meeting-actions').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
          true
        )
      } finally {
        await closeMeetingContexts([{ ctx, pages: linkedPage === undefined ? [page] : [page, linkedPage] }])
        await dropStaleMeetings({ permanentMeetingNames: [name] })
      }
    })

    test('a current multi-day meeting stays in the navigator without a recurring mark', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity multi-day ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const { client } = await getMeetingsUser()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        await dialog.locator('.quick-slots button').first().click()
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()

        const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name })
        if (meeting?.event === undefined) throw new Error('Meeting event was not created')
        const event = await client.findOne<Event>(calendar.class.Event, { _id: meeting.event })
        if (event === undefined) throw new Error('Meeting event was not found')
        const day = 24 * 60 * 60 * 1000
        await client.updateCollection(
          event._class,
          event.space,
          event._id,
          event.attachedTo,
          event.attachedToClass,
          event.collection,
          { date: Date.now() - day, dueDate: Date.now() + day }
        )

        const meetings = page.getByRole('button', { name: 'Meetings', exact: true })
        const chevron = meetings.locator('.hulyNavItem-chevron')
        await expect(chevron).toBeVisible({ timeout: 15000 })
        if (!(await chevron.evaluate((el) => el.classList.contains('isOpen')))) await chevron.click()
        const entry = page.locator('.hulyNavItem-container').filter({ hasText: name })
        await expect(entry).toBeVisible({ timeout: 15000 })
        await meetings.click()
        const row = page.locator('tr').filter({ hasText: name })
        await expect(row).toBeVisible({ timeout: 15000 })
        await expect(row.locator('[data-id="permanent-meeting-mark"]')).toHaveCount(0)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('unscheduled meeting settings are available from the list and schedule button', async ({ browser }) => {
      const name = `Sanity unscheduled settings ${Date.now()}`
      const { _id } = await createPermanentMeeting(name)
      const { ctx, page } = await loveWindow(browser, 'second')
      const { client } = await getMeetingsUser()
      try {
        const workspace = new URL(page.url()).pathname.split('/')[2]
        await page.goto(`${PlatformURI}/workbench/${workspace}/love/meetings/${_id}`)
        const schedule = page.locator('.meeting-actions button[aria-label="Schedule"]')
        await schedule.click()
        const popup = page.locator('.schedule-popup')
        await expect(popup).toBeVisible()
        await expect(popup.getByRole('radio', { name: 'No schedule' })).toBeChecked()
        await expect(popup.getByRole('radio', { name: 'Quick' })).toHaveCount(0)
        await popup.getByRole('radio', { name: 'Manual' }).click()
        await expect(popup.locator('.time-editor')).toBeVisible()
        await expect
          .poll(async () => (await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { _id }))?.event)
          .toBeDefined()
        await popup.getByRole('radio', { name: 'No schedule' }).click()
        await expect(popup.locator('.time-editor')).toHaveCount(0)
        await expect
          .poll(async () => (await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { _id }))?.event)
          .toBeUndefined()
        const activity = await page.getByText('Activity', { exact: true }).last().boundingBox()
        if (activity === null) throw new Error('Activity is not visible')
        await page.mouse.click(activity.x + activity.width / 2, activity.y + activity.height / 2)
        await expect(popup).toBeHidden()
        await page.getByRole('button', { name: 'More actions' }).click()
        await expect(page.locator('.popup button').first()).toBeVisible()
        await expect(page.getByText('Meeting settings', { exact: true })).toHaveCount(0)
        await page.keyboard.press('Escape')
        await page.goto(`${PlatformURI}/workbench/${workspace}/love/meetings`)
        await page.locator('tr').filter({ hasText: name }).click({ button: 'right' })
        await page.getByText('Meeting settings', { exact: true }).click()
        await expect(popup).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(popup).toBeHidden()
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ permanentMeetingNames: [name] })
      }
    })

    test('schedule edits update reminders and preserve personal reminders when unchanged', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity reminders ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const viewport = page.viewportSize()
      const { client } = await getMeetingsUser()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        await page.setViewportSize({ width: 1440, height: 900 })
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.getByRole('radio', { name: 'Manual' }).click()
        await expect(dialog.locator('.time-editor')).toBeVisible()
        await expect(dialog.getByRole('switch', { name: 'All day' })).toBeVisible()
        const startRow = dialog.locator('[data-id="schedule-start"]')
        const endRow = dialog.locator('[data-id="schedule-end"]')
        const startBox = await startRow.boundingBox()
        const endBox = await endRow.boundingBox()
        const startDate = await startRow.locator('[data-id="btnDateEditorDate"]').boundingBox()
        const endDate = await endRow.locator('[data-id="btnDateEditorDate"]').boundingBox()
        const startTime = await dialog
          .locator('[data-id="schedule-start"] .dateEditor-container > .hulyButton')
          .boundingBox()
        const endTime = await dialog
          .locator('[data-id="schedule-end"] .dateEditor-container > .hulyButton')
          .boundingBox()
        const duration = await dialog.locator('[data-id="schedule-duration"]').boundingBox()
        if (
          startBox === null ||
          endBox === null ||
          startDate === null ||
          endDate === null ||
          startTime === null ||
          endTime === null ||
          duration === null
        ) {
          throw new Error('Schedule fields are not visible')
        }
        expect(endBox.y).toBeGreaterThan(startBox.y)
        expect(Math.abs(startDate.y - startTime.y)).toBeLessThan(10)
        expect(Math.abs(endDate.y - endTime.y)).toBeLessThan(10)
        expect(Math.abs(endTime.y - duration.y)).toBeLessThan(10)
        await expect(dialog.locator('[data-id="schedule-time-zone"]')).toBeVisible()
        await expect(dialog.locator('.quick-slots')).toBeHidden()
        const repeat = dialog.getByRole('switch', { name: 'Repeat', exact: true })
        await repeat.click()
        await expect(dialog.locator('.repeatPopup-container')).toBeVisible()
        const body = dialog.locator('.wizard__body')
        await expect(body.getByRole('heading', { name: 'Schedule', exact: true })).toHaveCount(0)
        const bodyBox = await body.boundingBox()
        const firstControl = await dialog.getByRole('radio', { name: 'No schedule' }).boundingBox()
        const reminderBox = await dialog.getByRole('switch', { name: 'Remind before' }).boundingBox()
        if (bodyBox === null || firstControl === null || reminderBox === null) {
          throw new Error('Wizard fields are not visible')
        }
        expect(firstControl.y).toBeGreaterThanOrEqual(bodyBox.y)
        expect(reminderBox.y + reminderBox.height).toBeLessThanOrEqual(bodyBox.y + bodyBox.height)
        expect(await body.locator('.wizard__content').evaluate((element) => element.parentElement?.scrollTop)).toBe(0)
        await repeat.click()
        await expect(dialog.locator('.repeatPopup-container')).toBeHidden()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        await dialog.locator('.quick-slots button').nth(1).click()
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()

        const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name })
        expect(meeting?.event).toBeDefined()
        expect(meeting?.repeatEvery).toBeUndefined()
        if (meeting?.event === undefined) throw new Error('Meeting event was not created')
        const event = await client.findOne<Event>(calendar.class.Event, { _id: meeting.event })
        if (event === undefined) throw new Error('Meeting event was not found')
        await client.updateCollection(
          event._class,
          event.space,
          event._id,
          event.attachedTo,
          event.attachedToClass,
          event.collection,
          { reminders: [60 * 60 * 1000] }
        )

        const meetings = page.getByRole('button', { name: 'Meetings', exact: true })
        const chevron = meetings.locator('.hulyNavItem-chevron')
        await expect(chevron).toBeVisible({ timeout: 15000 })
        if (!(await chevron.evaluate((el) => el.classList.contains('isOpen')))) await chevron.click()
        await page.locator('.hulyNavItem-container').filter({ hasText: name }).click()
        await client.update(meeting, { duration: 24 * 60 * 60 * 1000 - 1 })
        await expect(page.getByText('1 day', { exact: true })).toBeVisible()
        const popupViewport = page.viewportSize()
        await page.setViewportSize({ width: 1200, height: 900 })
        await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
        const fields = page.locator('[data-id="meeting-schedule-popup-fields"]')
        await expect(fields).toBeVisible()
        const reminder = fields.locator('.schedule-reminder input[type="number"]')
        await expect(reminder).toHaveValue('15')
        await page.setViewportSize({ width: 600, height: 900 })
        await expect
          .poll(async () => {
            const box = await page.locator('.schedule-popup').boundingBox()
            return box !== null && box.x >= 0 && box.x + box.width <= 600
          })
          .toBe(true)
        if (popupViewport !== null) await page.setViewportSize(popupViewport)
        await expect(fields.locator('.quick-slots')).toHaveCount(0)
        const startHour = fields.locator('[data-id="schedule-start"] .datetime-input .digit').first()
        await startHour.focus()
        await startHour.press('ArrowUp')
        await expect
          .poll(async () => (await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.date)
          .not.toBe(event.date)
        expect((await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.reminders).toEqual([
          60 * 60 * 1000
        ])
        await reminder.fill('')
        await expect(reminder).toBeEnabled()
        await expect(fields.getByRole('switch', { name: 'Remind before', exact: true })).toBeChecked()
        await reminder.fill('30')
        await expect
          .poll(async () => (await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.reminders)
          .toEqual([30 * 60 * 1000])
        await fields.getByRole('switch', { name: 'Remind before', exact: true }).click()
        await expect
          .poll(async () => (await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.reminders)
          .toEqual([])
        await page.keyboard.press('Escape')
        await expect(fields).toBeHidden()
        await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
        await expect(fields).toBeVisible()
        const schedulePopup = page.locator('.schedule-popup')
        await expect(schedulePopup).toBeVisible()
        const activity = await page.getByText('Activity', { exact: true }).last().boundingBox()
        if (activity === null) throw new Error('Activity is not visible')
        await page.mouse.click(activity.x + activity.width / 2, activity.y + activity.height / 2)
        await expect(fields).toBeHidden()
        await page.getByRole('button', { name: 'More actions' }).click()
        await expect(page.locator('.popup button').first()).toBeVisible()
        await expect(page.getByText('Meeting settings', { exact: true })).toHaveCount(0)
        await page.keyboard.press('Escape')
      } finally {
        if (viewport !== null) await page.setViewportSize(viewport)
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('scheduled session hides its technical room in protocol navigation', async ({ browser }) => {
      const { ctx, page } = await loveWindow(browser, 'second')
      const sys = await getSystemRestClient()
      const roomId = generateId<MeetingMinutes>()
      const scheduledId = generateId<MeetingMinutes>()
      const name = `Sanity protocol ${Date.now()}`
      const scheduledName = `${name} scheduled`
      try {
        const rooms = await sys.findAll<Room>(love.class.Room, {})
        const room = rooms.find(
          (item) => item._id !== love.ids.ScheduledRoom && item.name !== '' && item.name !== 'Scheduled'
        )
        if (room === undefined) throw new Error('No real room available')
        const data = {
          name,
          description: '',
          private: false,
          archived: false,
          members: [],
          owners: [],
          descriptionRef: null,
          summary: null,
          status: MeetingStatus.Finished,
          transcriptionState: TranscriptionState.NotStarted,
          recordingState: RecordingState.NotStarted,
          language: 'en' as const,
          startWithRecording: false,
          startWithTranscription: false
        }
        await sys.createDoc(love.class.MeetingMinutes, roomId, { ...data, roomId: room._id }, roomId)
        await sys.createDoc(
          love.class.MeetingMinutes,
          scheduledId,
          {
            ...data,
            name: scheduledName,
            roomId: love.ids.ScheduledRoom
          },
          scheduledId
        )
        const workspace = new URL(page.url()).pathname.split('/')[2]
        const panel = page.locator('.popupPanel').last()
        const header = panel.locator('.hulyHeader-titleGroup').first()
        const properties = panel.locator('.popupPanel-body__aside')
        await page.goto(
          new URL(
            `/workbench/${workspace}/love#view:component:EditDoc|${roomId}|love:class:MeetingMinutes|content`,
            page.url()
          ).toString()
        )
        await expect(header.getByText(room.name, { exact: true })).toBeVisible()
        await expect(properties.getByText('Finished', { exact: true })).toBeVisible()
        await page.goto(
          new URL(
            `/workbench/${workspace}/love#view:component:EditDoc|${scheduledId}|love:class:MeetingMinutes|content`,
            page.url()
          ).toString()
        )
        await expect(header.getByText(scheduledName, { exact: true })).toBeVisible()
        await expect(panel.locator('[data-id="meeting-name-input"]')).toBeVisible()
        await expect(properties.getByText('Finished', { exact: true })).toBeVisible()
        await expect(header.getByText('Scheduled', { exact: true })).toHaveCount(0)
        await expect(properties.getByText('Scheduled', { exact: true })).toHaveCount(0)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        for (const id of [roomId, scheduledId]) {
          const doc = await sys.findOne(love.class.MeetingMinutes, { _id: id })
          if (doc !== undefined) await sys.remove(doc)
        }
      }
    })

    test('assigning a schedule shows activity without presenter errors', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity activity ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const errors: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      const { client } = await getMeetingsUser()
      try {
        const { _id } = await createPermanentMeeting(name)
        const workspace = new URL(page.url()).pathname.split('/')[2]
        await page.goto(new URL(`/workbench/${workspace}/love/meetings/${_id}`, page.url()).toString())
        await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
        const fields = page.locator('[data-id="meeting-schedule-popup-fields"]')
        await expect(fields).toBeVisible()
        await expect(fields.locator('.quick-slots')).toHaveCount(0)
        await fields.getByRole('radio', { name: 'Manual', exact: true }).click()
        await expect
          .poll(async () => (await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name }))?.event)
          .toBeDefined()
        await page.keyboard.press('Escape')
        await expect(page.getByText('Meeting start set to', { exact: true })).toBeVisible()
        await expect(page.getByText('Duration set to', { exact: true })).toBeVisible()
        await expect(page.getByText('Remind before set to', { exact: true })).toBeVisible()
        await expect(page.getByText('Schedule set to', { exact: true })).toHaveCount(0)
        expect(errors.filter((error) => error.includes('attribute presenter not found'))).toEqual([])
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('general step stays unchecked until the meeting name is filled', async ({ browser }) => {
      const { ctx, page } = await loveWindow(browser, 'second')
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        const general = dialog.locator('.steps__item').first()
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await expect(general).not.toHaveClass(/steps__item--done/)
        await expect(general.locator('.steps__passed')).toHaveCount(0)
        await dialog.getByRole('button', { name: '1. General' }).click()
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('Test name')
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await expect(general).toHaveClass(/steps__item--done/)
        await dialog.getByRole('button', { name: '1. General' }).click()
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('   ')
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await expect(general).not.toHaveClass(/steps__item--done/)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
      }
    })

    test('meeting calendar marks events and creates a meeting from an empty day', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity calendar ${Date.now()} ${'long meeting name '.repeat(8).trimEnd()}`
      const createdName = `${name} created`
      const { ctx, page } = await loveWindow(browser, 'second')
      const { client } = await getMeetingsUser()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        const now = new Date()
        const date = new Date(now.getFullYear(), now.getMonth(), 15, 12).getTime()
        for (let index = 0; index <= 4; index++) {
          const meetingName = index === 0 ? name : `${name} extra ${index}`
          await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
          const dialog = page.getByRole('dialog', { name: 'New meeting' })
          await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(meetingName)
          await dialog.getByRole('button', { name: '2. Schedule' }).click()
          await dialog.getByRole('radio', { name: 'Quick' }).click()
          await dialog.locator('.quick-slots button').first().click()
          await dialog.getByRole('button', { name: 'Create', exact: true }).click()
          await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
          await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
          const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name: meetingName })
          if (meeting?.event === undefined) throw new Error('Meeting event was not created')
          const event = await client.findOne<Event>(calendar.class.Event, { _id: meeting.event })
          if (event === undefined) throw new Error('Meeting event was not found')
          await client.updateCollection(
            event._class,
            event.space,
            event._id,
            event.attachedTo,
            event.attachedToClass,
            event.collection,
            { date: date + index * 60 * 60 * 1000, dueDate: date + (index + 1) * 60 * 60 * 1000 }
          )
        }
        await page.getByRole('button', { name: 'Meetings', exact: true }).click()
        await page.locator(`[data-id="tab-${love.viewlet.CalendarScheduledMeetings}"]`).click()
        await page.getByRole('button', { name: '3 days' }).click()
        await page.getByText('Year', { exact: true }).click()
        const month = page.locator('.year-erp-calendar > .antiComponentBox').nth(now.getMonth())
        const eventDay = month
          .locator('.days-of-month > .cell:not(.wrongMonth)')
          .filter({ has: page.getByText('15', { exact: true }) })
        await expect(eventDay.locator('.event-dot')).toBeVisible()
        await page.getByRole('button', { name: 'Year' }).click()
        await page.getByText('Month', { exact: true }).click()
        const eventTile = page.locator('.event').filter({ hasText: name }).first()
        await expect(eventTile).toBeVisible()
        expect(await eventTile.locator('.event-title').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
        await expect(eventTile.locator('.flex-no-shrink')).toBeVisible()
        const overflowDay = eventTile.locator('xpath=ancestor::div[contains(@class, "meeting-cell")]')
        const more = overflowDay.locator('.desktop-more')
        const popup = page.locator('[data-id="meeting-events-popup"]')
        await expect(more).toBeVisible()
        await test.step('overflow count uses the theme text color in light and dark themes', async () => {
          const originalTheme = await page.evaluate(() => localStorage.getItem('theme') ?? 'theme-system')
          const expectedColors: string[] = []
          try {
            for (const theme of ['Light', 'Dark']) {
              await page.locator('.antiStatusBar .flex-row-reverse > button').first().click()
              await page.locator('.statusPopup-option').filter({ hasText: theme }).click()
              await page.keyboard.press('Escape')
              const expected = await more.evaluate((button) => {
                const probe = document.createElement('span')
                probe.style.color = 'var(--global-secondary-TextColor)'
                button.appendChild(probe)
                const color = getComputedStyle(probe).color
                probe.remove()
                return color
              })
              await expect(more).toHaveCSS('color', expected)
              expectedColors.push(expected)
            }
            expect(expectedColors[0]).not.toBe(expectedColors[1])
          } finally {
            await page.locator('.antiStatusBar .flex-row-reverse > button').first().click()
            const label = originalTheme === 'theme-light' ? 'Light' : originalTheme === 'theme-dark' ? 'Dark' : 'System'
            await page.locator('.statusPopup-option').filter({ hasText: label }).first().click()
            await page.keyboard.press('Escape')
          }
        })
        await more.click()
        await expect(popup).toBeVisible()
        await expect(page.getByRole('dialog', { name: 'New meeting' })).toHaveCount(0)
        await expect(page.getByText(`${name} extra 3`, { exact: true })).toBeVisible()
        await page.keyboard.press('Escape')
        const viewport = page.viewportSize()
        await page.setViewportSize({ width: 390, height: 844 })
        const mobileMore = overflowDay.locator('.mobile-more')
        await expect(mobileMore).toBeVisible()
        await mobileMore.click()
        await expect(popup).toBeVisible()
        const titles = popup.locator('.event-title').filter({ hasText: name })
        await expect(titles).toHaveCount(5)
        const geometry = await popup.evaluate((element) => {
          const bounds = Array.from(element.querySelectorAll('.event-title'), (title) => title.getBoundingClientRect())
          return {
            noHorizontalOverflow: element.scrollWidth <= element.clientWidth,
            separated: bounds.every((rect, index) => index === 0 || bounds[index - 1].bottom <= rect.top)
          }
        })
        expect(geometry.noHorizontalOverflow).toBe(true)
        expect(geometry.separated).toBe(true)
        await titles.last().scrollIntoViewIfNeeded()
        await expect(titles.last()).toBeInViewport()
        await expect(page.getByRole('dialog', { name: 'New meeting' })).toHaveCount(0)
        await page.keyboard.press('Escape')
        if (viewport !== null) await page.setViewportSize(viewport)
        const emptyDay = page
          .locator('.days-of-month > .cell:not(.wrongMonth)')
          .filter({ hasText: 'No events' })
          .first()
        await expect(emptyDay).toBeVisible()
        const selectedDay = Number(await emptyDay.locator('.date').innerText())
        await emptyDay.getByRole('button', { name: 'Create event' }).click()
        const newMeeting = page.getByRole('dialog', { name: 'New meeting' })
        await expect(newMeeting).toBeVisible()
        await newMeeting.getByRole('textbox', { name: 'Name', exact: true }).fill(createdName)
        await newMeeting.getByRole('button', { name: '2. Schedule' }).click()
        await expect(newMeeting.getByRole('radio', { name: 'Manual' })).toBeChecked()
        await expect(newMeeting.locator('.time-editor')).toBeVisible()
        await newMeeting.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(newMeeting.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        const created = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name: createdName })
        if (created?.event === undefined) throw new Error('Meeting event was not created from the calendar')
        const createdEvent = await client.findOne<Event>(calendar.class.Event, { _id: created.event })
        expect(new Date(createdEvent?.date ?? 0).getDate()).toBe(selectedDay)
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({
          eventTitlePrefixes: [name],
          permanentMeetingNames: [name, createdName, ...[1, 2, 3, 4].map((index) => `${name} extra ${index}`)]
        })
      }
    })

    test('scheduled protected meeting appears immediately and tells a guest when it starts', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity scheduled ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const guestCtx = await browser.newContext({ storageState: undefined, timezoneId: 'America/New_York' })
      const guest = await guestCtx.newPage()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await expect(dialog.getByRole('button', { name: 'Create', exact: true })).toBeDisabled()
        await dialog.getByRole('button', { name: '4. Access' }).click()
        await expect(dialog.getByRole('button', { name: 'Create', exact: true })).toBeDisabled()
        await dialog.getByRole('button', { name: '1. General' }).click()
        await expect(dialog.getByRole('button', { name: 'Create', exact: true })).toBeDisabled()
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        const slot = dialog.locator('.quick-slots button').last()
        const time = (await slot.innerText()).trim()
        await slot.click()
        await dialog.getByRole('button', { name: '4. Access' }).click()
        await dialog.locator('input[name="meeting-guest-password"]').fill('sunny-otter-42')
        await dialog.getByRole('button', { name: '1. General' }).click()
        await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await expect(dialog.getByRole('radio', { name: 'Quick' })).toBeChecked()
        await expect(dialog.locator('.quick-slots button').last()).toHaveText(time)
        await dialog.getByRole('button', { name: '4. Access' }).click()
        await expect(dialog.locator('input[name="meeting-guest-password"]')).toHaveValue('sunny-otter-42')
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        const url = (await dialog.locator('.link-ready__field input').inputValue()).trim()
        expect(url).toMatch(/\/meetings/)
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
        const meetings = page.getByRole('button', { name: 'Meetings', exact: true })
        const chevron = meetings.locator('.hulyNavItem-chevron')
        await expect(chevron).toBeVisible({ timeout: 15000 })
        if (!(await chevron.evaluate((el) => el.classList.contains('isOpen')))) await chevron.click()
        const entry = page.locator('.hulyNavItem-container').filter({ hasText: name })
        await expect(entry).toBeVisible({ timeout: 15000 })
        await entry.click()
        await expect(page.locator('.meeting-actions').getByText(time, { exact: false })).toBeVisible({ timeout: 15000 })

        await guest.clock.install()
        await guest.goto(url)
        await guest.locator('input[name="first_name"]').fill('Guest')
        await guest.locator('input[name="last_name"]').fill('Tester')
        await guest.locator('[data-id="guest-password-row"] input').fill('sunny-otter-42')
        await guest.locator('[data-testid="checkbox-guest-consent"]').check()
        const join = guest.getByRole('button', { name: /join meeting|присоединиться к встрече/i }).first()
        const language = /join meeting/i.test(await join.innerText()) ? 'en' : 'ru'
        await join.click()
        const availability = guest.locator('[data-id="guest-meeting-before"]')
        await expect(availability).toBeVisible({ timeout: 30000 })
        const date = availability.locator('time')
        const timestamp = await date.getAttribute('datetime')
        expect(timestamp).not.toBeNull()
        const meeting = await (
          await getSystemRestClient()
        ).findOne<PermanentMeeting>(love.class.PermanentMeeting, { name })
        expect(new Date(timestamp as string).getTime()).toBe(meeting?.startDate)
        const expected = await guest.evaluate(
          ([value, language]) =>
            new Intl.DateTimeFormat(language, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            }).format(new Date(value as string)),
          [timestamp as string, language] as [string, string]
        )
        await expect(date).toHaveText(expected)
        let joinRequests = 0
        guest.on('request', (request) => {
          if (request.url().endsWith('/guestJoin')) joinRequests++
        })
        await availability.getByRole('button', { name: /retry|повторить/i }).click()
        await expect(guest.locator('input[name="first_name"]')).toBeVisible()
        await guest.locator('input[name="first_name"]').fill('Guest again')
        await guest.clock.runFor(16000)
        await expect(guest.locator('input[name="first_name"]')).toHaveValue('Guest again')
        expect(joinRequests).toBe(0)
        await guest.locator('[data-id="guest-password-row"] input').fill('sunny-otter-42')
        await guest.locator('[data-testid="checkbox-guest-consent"]').check()
        await join.click()
        await expect(availability).toBeVisible()
      } finally {
        await guestCtx.close()
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('meeting without a schedule stays available in the navigator', async ({ browser }) => {
      const name = `Sanity unscheduled ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const { client } = await getMeetingsUser()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await expect(dialog.getByRole('radio', { name: 'No schedule' })).toBeChecked()
        await expect(dialog.locator('.quick-slots')).toBeHidden()
        await expect(dialog.locator('.time-editor')).toBeHidden()
        await expect(dialog.getByRole('switch', { name: 'Remind before' })).toBeHidden()
        await dialog.getByRole('radio', { name: 'Quick' }).click()
        await expect(dialog.getByRole('button', { name: 'Now', exact: true })).toBeVisible()
        await expect(dialog.getByRole('switch', { name: 'Remind before' })).toBeVisible()
        await dialog.locator('.quick-slots button').last().click()
        await dialog.getByRole('radio', { name: 'No schedule' }).click()
        await expect(dialog.locator('.quick-slots')).toBeHidden()
        await expect(dialog.locator('.time-editor')).toBeHidden()
        await expect(dialog.getByRole('switch', { name: 'Remind before' })).toBeHidden()
        await dialog.getByRole('button', { name: '1. General' }).click()
        await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name })
        expect(meeting).toBeDefined()
        expect(meeting?.event).toBeUndefined()
        await dialog.getByRole('button', { name: 'Close', exact: true }).last().click()
        const meetings = page.getByRole('button', { name: 'Meetings', exact: true })
        const chevron = meetings.locator('.hulyNavItem-chevron')
        await expect(chevron).toBeVisible({ timeout: 15000 })
        if (!(await chevron.evaluate((el) => el.classList.contains('isOpen')))) await chevron.click()
        const entry = page.locator('.hulyNavItem-container').filter({ hasText: name })
        await expect(entry).toBeVisible({ timeout: 15000 })
        await entry.click()
        await expect(page.locator('.meeting-actions')).toBeVisible()
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ permanentMeetingNames: [name] })
      }
    })
  })
}
