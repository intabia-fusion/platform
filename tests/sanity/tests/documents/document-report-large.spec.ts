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
import { createRestTxOperations } from '@hcengineering/api-client'
import { IssuePriority } from '@hcengineering/tracker'
import { enterWorkspace, expect, test } from '../fixtures'
import { createIssue, getProjectContext } from '../API/TrackerApi'
import { DocumentsPage } from '../model/documents/documents-page'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { generateId } from '../utils'

test('large generated quadrant counts all matching issues', async ({ page, sharedWorkspace }) => {
  test.setTimeout(300000)
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const prefix = `report-large-${generateId()}`
  const titles = Array.from(
    { length: 180 },
    (_, index) => `${prefix}-${String(index).padStart(3, '0')}-${'ExampleLongIssueTitle'.repeat(3)}`
  )
  const encodedLength = titles.reduce(
    (sum, title) =>
      sum + Array.from(title).reduce((length, char) => length + `#${char.codePointAt(0) as number};`.length, 0),
    0
  )
  expect(encodedLength).toBeGreaterThan(50000)
  try {
    const context = await getProjectContext(client)
    for (let start = 0; start < titles.length; start += 10) {
      await Promise.all(
        titles.slice(start, start + 10).map(
          async (title) =>
            await createIssue(client, context, {
              title,
              status: 'Backlog',
              priority: IssuePriority.High,
              estimation: 4
            })
        )
      )
    }
    await enterWorkspace(page, workspace, 'document')
    const documents = new DocumentsPage(page)
    const content = new DocumentContentPage(page)
    const space = `Large diagram-${generateId()}`
    const title = `Large diagram-${generateId()}`
    await documents.createNewTeamspace({ title: space, autoJoin: true })
    await documents.clickOnButtonCreateDocument()
    await documents.createDocument({ title, space })
    await documents.openDocument(title)
    await content.inputContentParapraph().first().click()
    await page.keyboard.type('/')
    await content.menuPopupItemButton('Report').click()
    await page.getByRole('button', { name: 'From template', exact: true }).click()
    await content.chooseReportPreset('Issues by priority and estimate')
    await page.locator('[data-id="reportQueryToggle"]').first().click()
    await page.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
    await page.locator('.selectPopup input').fill(prefix)
    await page.locator('.selectPopup input').press('Enter')
    const image = page.locator('.report-preview .diagram img')
    await expect(image).toBeVisible({ timeout: 60000 })
    await expect
      .poll(
        async () =>
          await image.evaluate((element: HTMLImageElement) => {
            const svg = decodeURIComponent(element.src.split(',')[1] ?? '')
            const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
            return Array.from(parsed.querySelectorAll('.data-point text')).reduce(
              (sum, item) => sum + Number(item.textContent?.replace(/\D/g, '')),
              0
            )
          }),
        { timeout: 60000 }
      )
      .toBe(titles.length)
    await page.getByRole('button', { name: 'Show data', exact: true }).click()
    const data = page.locator('[data-id="reportDataPopup"]')
    let visibleRows = ''
    for (let pageIndex = 0; pageIndex < 4; pageIndex++) {
      await expect(data).toContainText(`${pageIndex + 1} / 4`)
      visibleRows += await data.innerText()
      if (pageIndex < 3) await data.getByRole('button', { name: 'Next', exact: true }).click()
    }
    for (const issueTitle of titles) expect(visibleRows).toContain(issueTitle)
    await page.getByRole('dialog', { name: 'Show data' }).locator('#card-close').click()
    await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
    const report = page.locator('[data-node-view-wrapper][data-type="report"]')
    await report.getByRole('button', { name: 'Configure', exact: true }).click()
    await report.locator('.template-editor textarea').fill('pie\n{{issues.groups}}')
    await report.locator('[data-id="reportQueryToggle"]').first().click()
    await report.locator('.query .row').filter({ hasText: 'Group by' }).getByRole('button').click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Title', exact: true }).click()
    const largeImage = report.locator('.diagram img')
    await expect
      .poll(async () => decodeURIComponent(((await largeImage.getAttribute('src')) ?? '').split(',')[1] ?? '').length, {
        timeout: 60000
      })
      .toBeGreaterThan(50000)
    await expect
      .poll(async () => decodeURIComponent(((await largeImage.getAttribute('src')) ?? '').split(',')[1] ?? ''), {
        timeout: 60000
      })
      .toContain(titles[titles.length - 1])
  } finally {
    await client.close()
  }
})
