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
import { generateId } from '@hcengineering/core'
import love, {
  MeetingStatus,
  RecordingState,
  RoomType,
  TranscriptionState,
  type MeetingMinutes,
  type Room
} from '@hcengineering/love'
import { expect, test } from '@playwright/test'
import { PlatformURI } from '../utils'
import { getMeetingsUser, getSystemRestClient, MEETINGS_WS } from './meeting-helpers'

export function registerProtocolFilterTests (): void {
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
