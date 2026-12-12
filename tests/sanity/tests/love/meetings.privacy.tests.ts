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
import { PlatformSetting } from '../utils'
import { OfficePage } from '../model/love/office-page'
import { assignTestOffice, getMeetingsUser, loveWindow } from './meeting-helpers'
import { MeetingMinutesPage } from '../model/love/meeting-minutes-page'

const meetingsWs = 'meetings-ws'

export function registerPrivacyTests (): void {
  test.describe('meeting minutes privacy', () => {
    test.use({ storageState: PlatformSetting })
    let officePage: OfficePage

    test.beforeEach(async ({ page }) => {
      officePage = new OfficePage(page)
      await officePage.openMainFloor(meetingsWs)
      await expect(officePage.floorGrid()).toBeVisible({ timeout: 15000 })
    })

    test('non-owner does not see privacy toggle on someone else office', async ({ browser }) => {
      const office = await assignTestOffice()
      try {
        const { account } = await getMeetingsUser()
        expect(office.owner).not.toBe(account)
        const { ctx, page: page2 } = await loveWindow(browser, 'second')
        try {
          const office2 = new OfficePage(page2)
          const mm2 = new MeetingMinutesPage(page2)
          await expect(office2.floorGrid()).toBeVisible({ timeout: 15000 })
          await office2.roomHeader(office.name).click()
          await expect(page2).toHaveURL(new RegExp(`/love/people/${office.id}(?:[?#]|$)`))
          await expect(page2.locator('.person-office .chat')).toBeVisible()
          await page2.getByRole('button', { name: 'Past meetings' }).click()
          await expect(page2.locator('.person-office .history')).toBeVisible()
          await expect(mm2.togglePrivateButton()).toBeHidden()
        } finally {
          await page2.close()
          await ctx.close()
        }
      } finally {
        await office.restore()
      }
    })
  })
}
