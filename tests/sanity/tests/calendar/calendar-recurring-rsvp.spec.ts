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
import { expect, test, type Page } from '../fixtures'
import { generateId, getSecondPage, PlatformSetting, PlatformURI } from '../utils'
import { CalendarPage } from '../model/calendar-page'
import { SidebarPage } from '../model/sidebar-page'
import { deleteEventsByTitle, dropStaleCalendarEvents } from '../API/CalendarApi'

test.use({ storageState: PlatformSetting })

async function openCalendar (page: Page): Promise<CalendarPage> {
  await (await page.goto(`${PlatformURI}/workbench/sanity-ws`))?.finished()
  const sidebar = new SidebarPage(page)
  await sidebar.clickSidebarPageButton('calendar')
  await sidebar.checkIfPlanerSidebarTabIsOpen(true)
  return new CalendarPage(page)
}

test.describe('Recurring event RSVP', () => {
  test.beforeAll(async () => {
    await dropStaleCalendarEvents(['Recurring RSVP '])
  })

  test('an answer on a saved occurrence applies to the series', async ({ page, browser }) => {
    const title = `Recurring RSVP ${generateId()}`
    const changedTitle = `${title} changed`
    const owner = await openCalendar(page)
    using second = await getSecondPage(browser)
    const participant = await openCalendar(second.page)

    try {
      await owner.clickFreeCellInWidget()
      await owner.inputEventTitle().fill(title)
      await owner.addEventParticipant('Dirak')
      await owner.setRecurringDaily()
      await owner.buttonCreateEventSubmit().click()
      await expect(owner.eventInCalendarWidget(title)).toBeVisible()

      await owner.eventInCalendarWidget(title).first().click()
      const editor = page.locator('div.eventPopup-container')
      await editor.locator('input[placeholder="Event title"]').fill(changedTitle)
      await editor.getByRole('button', { name: 'Save', exact: true }).click()
      const scope = page.locator('div.popup div.msgbox-container')
      await expect(scope).toBeVisible()
      await scope.getByRole('button', { name: 'Ok', exact: true }).click()
      await expect(owner.eventInCalendarWidget(changedTitle)).toBeVisible()

      await expect(participant.eventInCalendarWidget(changedTitle)).toBeVisible({ timeout: 15000 })
      await participant.eventInCalendarWidget(changedTitle).first().click()
      const going = second.page.getByRole('button', { name: 'Going', exact: true })
      await expect(going).toBeEnabled()
      await going.click()
      await expect(going).toHaveClass(/\bprimary\b/)
      await participant.closeEventPopup()

      await participant.navigateWidgetForward()
      await expect(participant.eventInCalendarWidget(title)).toBeVisible({ timeout: 15000 })
      await participant.eventInCalendarWidget(title).first().click()
      await expect(going).toBeEnabled()
      await expect(going).toHaveClass(/\bprimary\b/)
    } finally {
      await deleteEventsByTitle(title)
      await deleteEventsByTitle(changedTitle)
    }
  })
})
