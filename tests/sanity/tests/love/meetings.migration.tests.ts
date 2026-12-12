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

import { expect, test } from '@playwright/test'
import love, { type Office } from '@hcengineering/love'
import { type Ref } from '@hcengineering/core'
import { PlatformSetting } from '../utils'
import { OfficePage } from '../model/love/office-page'
import { assignTestOffice, getMeetingsUser } from './meeting-helpers'

const meetingsWs = 'meetings-ws'

export function registerMigrationTests (): void {
  test.describe('meeting minutes migration', () => {
    test.use({ storageState: PlatformSetting })
    let officePage: OfficePage

    test.beforeEach(async ({ page }) => {
      officePage = new OfficePage(page)
      await officePage.openMainFloor(meetingsWs)
    })

    test('floor and rooms restored from backup', async ({ page }) => {
      await expect(officePage.floorGrid()).toBeVisible({ timeout: 15000 })
      const rooms = page.locator('div.floorGrid-room')
      await expect(rooms.first()).toBeVisible()
      expect(await rooms.count()).toBeGreaterThan(0)
      const { client } = await getMeetingsUser()
      const restoredRoom = await client.findOne(love.class.Room, { name: 'Meeting Room 1' })
      expect(restoredRoom).toMatchObject({ _id: '69d3648fc0f8f63d32dbdee7', floor: love.ids.MainFloor })
      await expect(officePage.roomCellByDataId('Meeting Room 1')).toBeVisible()
    })

    test('past meetings render for restored office', async ({ page }) => {
      await expect(officePage.floorGrid()).toBeVisible({ timeout: 15000 })

      // The office was restored from the backup; the test assigns its owner.
      const restoredIds = [
        '69d3648fc0f8f63d32dbdedc',
        '69d3648fc0f8f63d32dbdedd',
        '69d3648fc0f8f63d32dbdede',
        '69d3648fc0f8f63d32dbdedf',
        '69d3648fc0f8f63d32dbdee0',
        '69d3648fc0f8f63d32dbdee1',
        '69d3648fc0f8f63d32dbdee2',
        '69d3648fc0f8f63d32dbdee3',
        '69d3648fc0f8f63d32dbdee4',
        '69d3648fc0f8f63d32dbdee5'
      ] as Array<Ref<Office>>
      const office = await assignTestOffice(restoredIds)
      try {
        await officePage.roomHeader(office.name).click()
        await expect(page).toHaveURL(new RegExp(`/love/people/${office.id}(?:[?#]|$)`))
        await page.getByRole('button', { name: 'Past meetings' }).click()
        await expect(page.locator('.person-office .history')).toBeVisible()
      } finally {
        await office.restore()
      }
    })

    test('legacy meeting-minutes domain does not break workspace load', async ({ page }) => {
      // If the legacy table was missing, the page would fail to load with a 500 from restore.
      // Reaching the office floor confirms restore succeeded end-to-end.
      await expect(officePage.floorGrid()).toBeVisible({ timeout: 15000 })
    })
  })
}
