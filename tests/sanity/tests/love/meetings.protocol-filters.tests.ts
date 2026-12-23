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
import core, { generateId } from '@hcengineering/core'
import love, {
  MeetingStatus,
  RecordingState,
  RoomType,
  TranscriptionState,
  type MeetingMinutes,
  type PermanentMeeting,
  type Room
} from '@hcengineering/love'
import { expect, test } from '@playwright/test'
import { PlatformURI } from '../utils'
import { dropStaleMeetings, getMeetingsUser, getSystemRestClient, MEETINGS_WS } from './meeting-helpers'

export function registerProtocolFilterTests (): void {
  test('meeting schedule column and repeat activity use readable values', async ({ browser }) => {
    const { client, account } = await getMeetingsUser()
    const name = `Schedule column ${Date.now()}`
    const emptyName = `${name} empty`
    const id = generateId<PermanentMeeting>()
    const emptyId = generateId<PermanentMeeting>()
    const ctx = await browser.newContext({ storageState: '.auth/storageSecond.json' })
    const page = await ctx.newPage()
    let enabledScheduleColumn = false
    try {
      for (const [meetingId, meetingName] of [
        [id, name],
        [emptyId, emptyName]
      ] as const) {
        await client.createDoc(
          love.class.PermanentMeeting,
          core.space.Space,
          {
            name: meetingName,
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
          meetingId
        )
      }
      await page.goto(`${PlatformURI}/workbench/${MEETINGS_WS}/love/meetings/${id}`)
      await page.locator('.meeting-actions .meeting-action').first().locator('button').first().click()
      await page
        .locator('[data-id="meeting-schedule-popup-fields"]')
        .getByRole('radio', { name: 'Manual', exact: true })
        .click()
      await expect
        .poll(async () => (await client.findOne<PermanentMeeting>(love.class.PermanentMeeting, { _id: id }))?.event)
        .toBeDefined()
      await page.keyboard.press('Escape')
      await client.updateDoc(love.class.PermanentMeeting, core.space.Space, id, { repeatEvery: 1814400000 })
      await expect(page.locator('[data-id="repeat-every-presenter"]').filter({ hasText: /3\s+Weeks/ })).toBeVisible()
      await expect(page.getByText('1814400000', { exact: true })).toHaveCount(0)
      await page.goto(`${PlatformURI}/workbench/${MEETINGS_WS}/love/meetings`)
      await page.locator('[data-id="btn-viewSetting"]').click()
      const schedule = page.locator('.selectPopup .menu-item').filter({ hasText: 'Schedule' })
      const scheduleToggle = schedule.locator('input[type="checkbox"]')
      if (!(await scheduleToggle.isChecked())) {
        enabledScheduleColumn = true
        await schedule.locator('label.toggle').click()
        await expect(scheduleToggle).toBeChecked()
      }
      await page.keyboard.press('Escape')
      const row = page.locator('tr').filter({ hasText: name }).filter({ hasNotText: emptyName })
      const emptyRow = page.locator('tr').filter({ hasText: emptyName })
      await expect(row).toBeVisible()
      await expect(emptyRow).toBeVisible()
      await expect(row.getByText(name, { exact: true })).toHaveCount(1)
      const index = await page
        .locator('thead th')
        .evaluateAll((headers) => headers.findIndex((header) => header.textContent?.trim() === 'Schedule'))
      expect(index).toBeGreaterThanOrEqual(0)
      await expect(row.locator('td').nth(index).locator('[data-id="meeting-schedule-presenter"]')).toContainText(' - ')
      await expect(emptyRow.locator('td').nth(index)).toHaveText('')
    } finally {
      if (enabledScheduleColumn) {
        await page.keyboard.press('Escape')
        await page.locator('[data-id="btn-viewSetting"]').click()
        const schedule = page.locator('.selectPopup .menu-item').filter({ hasText: 'Schedule' })
        const scheduleToggle = schedule.locator('input[type="checkbox"]')
        if (await scheduleToggle.isChecked()) {
          await schedule.locator('label.toggle').click()
          await expect(scheduleToggle).not.toBeChecked()
        }
      }
      await ctx.close()
      await dropStaleMeetings({ eventTitlePrefixes: [name], permanentMeetingNames: [name, emptyName] })
    }
  })

  test('meeting filters do not offer rooms', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: '.auth/storageSecond.json' })
    const page = await ctx.newPage()
    try {
      await page.goto(`${PlatformURI}/workbench/${MEETINGS_WS}/love/meetings`)
      await page.getByRole('button', { name: 'Filter', exact: true }).click()
      await expect(page.locator('div.selectPopup').getByText('Members', { exact: true })).toBeVisible()
      await expect(page.locator('div.selectPopup').getByText('Room', { exact: true })).toHaveCount(0)
    } finally {
      await ctx.close()
    }
  })

  test('protocol filters select privacy, archive and real rooms', async ({ browser }) => {
    const sys = await getSystemRestClient()
    const { account } = await getMeetingsUser()
    const rooms = await sys.findAll<Room>(love.class.Room, {})
    const room = rooms.find(
      (item) => item.floor === love.ids.MainFloor && item.type === RoomType.Video && item.name !== ''
    )
    if (room === undefined) throw new Error('No video room on the main floor')
    const name = `Protocol filters ${Date.now()}`
    const ids = Array.from({ length: 5 }, () => generateId<MeetingMinutes>())
    const ctx = await browser.newContext({ storageState: '.auth/storageSecond.json' })
    const page = await ctx.newPage()
    try {
      for (const [index, id] of ids.entries()) {
        await sys.createDoc(
          love.class.MeetingMinutes,
          id,
          {
            name: `${name} ${index}`,
            description: '',
            descriptionRef: null,
            summary: null,
            private: index === 1,
            archived: index === 2,
            members: [account],
            owners: [account],
            roomId: index === 3 ? love.ids.Reception : index === 4 ? love.ids.ScheduledRoom : room._id,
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
      await page.goto(`${PlatformURI}/workbench/${MEETINGS_WS}/love/${love.ids.MainFloor}`)
      await page.locator(`[data-id="tab-${love.viewlet.FloorMeetingMinutes}"]`).click()
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toBeVisible()
      await page.getByRole('button', { name: 'Filter', exact: true }).click()
      await page.locator('div.selectPopup [class*="menu"]', { hasText: 'Private' }).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'Yes' }).click()
      await expect(page.locator('tr').filter({ hasText: `${name} 1` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toHaveCount(0)
      await page.locator('div.selectPopup button.menu-item', { hasText: 'No' }).click()
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 1` })).toBeVisible()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'Yes' }).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'No' }).click()
      await expect(page.locator('.filter-section')).toContainText('0 states')
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 1` })).toBeVisible()
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Clear filters' }).click()
      await page.getByRole('button', { name: 'Filter', exact: true }).click()
      await page.locator('div.selectPopup [class*="menu"]', { hasText: 'Archived' }).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'Yes' }).click()
      await page.keyboard.press('Escape')
      await expect(page.locator('tr').filter({ hasText: `${name} 2` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toHaveCount(0)
      await page.locator('.filter-section > button.hoverable').nth(1).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'No' }).click()
      await page.keyboard.press('Escape')
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 2` })).toBeVisible()
      await page.locator('.filter-section > button.hoverable').nth(1).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'Yes' }).click()
      await expect(page.locator('.filter-section')).toContainText('1 state')
      await page.keyboard.press('Escape')
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 2` })).toHaveCount(0)
      await page.getByRole('button', { name: 'Clear filters' }).click()
      await expect(page.locator('tr').filter({ hasText: `${name} 0` })).toBeVisible()
      await expect(page.locator('tr').filter({ hasText: `${name} 2` })).toHaveCount(0)
      await page.getByRole('button', { name: 'Filter', exact: true }).click()
      await page.locator('div.selectPopup .antiPopup-submenu', { hasText: 'Room' }).hover()
      await page.locator('div.selectPopup .antiPopup-submenu', { hasText: 'Room' }).dispatchEvent('mousemove')
      await page.locator('div.selectPopup button.menu-item').getByText('Room', { exact: true }).click()
      await expect(page.locator('div.selectPopup').getByText(room.name, { exact: true })).toBeVisible()
      await expect(page.locator('div.selectPopup').getByText('Reception', { exact: true })).toHaveCount(0)
      await expect(page.locator('div.selectPopup').getByText('Scheduled', { exact: true })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await page.locator(`[data-id="tab-${love.viewlet.FloorMeetingMinutesListViewlet}"]`).click()
      await page.getByRole('button', { name: 'Filter', exact: true }).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'Archived' }).click()
      await page.locator('div.selectPopup button.menu-item', { hasText: 'Yes' }).click()
      await page.keyboard.press('Escape')
      await expect(page.locator('.meetings-list-wrapper').getByText(`${name} 2`, { exact: true })).toBeVisible()
      await expect(page.locator('.meetings-list-wrapper').getByText(`${name} 0`, { exact: true })).toHaveCount(0)
      await page.getByRole('button', { name: 'Clear filters' }).click()
    } finally {
      await ctx.close()
      for (const id of ids) {
        const doc = await sys.findOne(love.class.MeetingMinutes, { _id: id })
        if (doc !== undefined) await sys.remove(doc)
      }
    }
  })
}
