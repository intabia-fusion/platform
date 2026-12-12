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
import core, { generateId, type Ref } from '@hcengineering/core'
import calendar, { type Event } from '@hcengineering/calendar'
import { loadServerConfig } from '@hcengineering/api-client'
import love, { type MeetingMinutes, type PermanentMeeting, RoomType } from '@hcengineering/love'
import { expect, test } from '@playwright/test'
import { PlatformSetting, PlatformURI } from '../utils'
import {
  dropStaleMeetings,
  closeMeetingContexts,
  loveWindow,
  getMeetingsUser,
  getPlatformToken,
  getSystemRestClient,
  getSystemToken,
  loveEndpoint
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
  test.describe('meeting minutes - permanent meetings', () => {
    test.use({ storageState: PlatformSetting })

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
}

export function registerPermanentMeetingUiTests (): void {
  test.describe('permanent meeting creation', () => {
    test('schedule edits update reminders and preserve personal reminders when unchanged', async ({ browser }) => {
      test.setTimeout(90000)
      const name = `Sanity reminders ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      const { client } = await getMeetingsUser()
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByPlaceholder('Name', { exact: true }).fill(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        await dialog.locator('.quick-slots button').first().click()
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        await dialog.getByRole('button', { name: 'Ok', exact: true }).click()

        const meeting = await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { name })
        expect(meeting?.event).toBeDefined()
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
        await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
        const fields = page.locator('[data-id="meeting-schedule-popup-fields"]')
        await expect(fields).toBeVisible()
        const reminder = fields.locator('.schedule-reminder input')
        await expect(reminder).toHaveValue('15')
        await fields.locator('.quick-slots button').last().click()
        await expect
          .poll(async () => (await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.date)
          .not.toBe(event.date)
        expect((await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.reminders).toEqual([
          60 * 60 * 1000
        ])
        await reminder.fill('30')
        await expect
          .poll(async () => (await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.reminders)
          .toEqual([30 * 60 * 1000])
        await reminder.fill('0')
        await expect
          .poll(async () => (await client.findOne<Event>(calendar.class.Event, { _id: event._id }))?.reminders)
          .toEqual([])
      } finally {
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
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
        await expect(dialog.getByRole('button', { name: 'Next', exact: true })).toBeDisabled()
        await expect(dialog.getByRole('button', { name: 'Create', exact: true })).toBeDisabled()
        await dialog.getByPlaceholder('Name', { exact: true }).fill(name)
        await dialog.getByRole('button', { name: '2. Schedule' }).click()
        const slot = dialog.locator('.quick-slots button').last()
        const time = (await slot.innerText()).trim()
        await slot.click()
        await dialog.getByRole('button', { name: '4. Access' }).click()
        await dialog.locator('input[name="meeting-guest-password"]').fill('sunny-otter-42')
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        const url = (await dialog.locator('.link-ready__field').innerText()).trim()
        expect(url).toMatch(/\/meetings/)
        await dialog.getByRole('button', { name: 'Ok', exact: true }).click()
        const meetings = page.getByRole('button', { name: 'Meetings', exact: true })
        const chevron = meetings.locator('.hulyNavItem-chevron')
        await expect(chevron).toBeVisible({ timeout: 15000 })
        if (!(await chevron.evaluate((el) => el.classList.contains('isOpen')))) await chevron.click()
        const entry = page.locator('.hulyNavItem-container').filter({ hasText: name })
        await expect(entry).toBeVisible({ timeout: 15000 })
        await entry.click()
        await expect(page.locator('.meeting-actions').getByText(time, { exact: false })).toBeVisible({ timeout: 15000 })

        await guest.goto(url)
        await guest.locator('input[name="first_name"]').fill('Guest')
        await guest.locator('input[name="last_name"]').fill('Tester')
        await guest.locator('[data-id="guest-password-row"] input').fill('sunny-otter-42')
        await guest.locator('[data-testid="checkbox-personal-data"]').check()
        await guest.locator('[data-testid="checkbox-rules"]').check()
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
        await expect(availability.getByRole('button', { name: /retry|повторить/i })).toBeVisible()
      } finally {
        await guestCtx.close()
        await closeMeetingContexts([{ ctx, pages: [page] }])
        await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name] })
      }
    })

    test('meeting without a schedule stays available in the navigator', async ({ browser }) => {
      const name = `Sanity unscheduled ${Date.now()}`
      const { ctx, page } = await loveWindow(browser, 'second')
      try {
        if (!(await page.locator('.antiNav-subheader').isVisible())) {
          await page.locator('.topmenu-container button').click()
        }
        await page.getByRole('button', { name: 'Create meeting', exact: true }).click()
        const dialog = page.getByRole('dialog', { name: 'New meeting' })
        await dialog.getByPlaceholder('Name', { exact: true }).fill(name)
        await dialog.getByRole('button', { name: 'Create', exact: true }).click()
        await expect(dialog.getByText('Guest link is ready')).toBeVisible({ timeout: 30000 })
        await dialog.getByRole('button', { name: 'Ok', exact: true }).click()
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
