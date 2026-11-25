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
import tracker, { IssuePriority } from '@hcengineering/tracker'
import { enterWorkspace, expect, test } from '../fixtures'
import { createIssue, getProjectContext } from '../API/TrackerApi'
import { DocumentsPage } from '../model/documents/documents-page'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { generateId } from '../utils'

test('quadrant diagram resizes, survives reload and becomes read only when locked', async ({
  page,
  sharedWorkspace
}) => {
  test.setTimeout(120000)
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const context = await getProjectContext(client)
  const issueTitle = `quadrant-${generateId()}`
  await createIssue(client, context, {
    title: issueTitle,
    status: 'Backlog',
    priority: IssuePriority.High,
    estimation: 4
  })
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Diagram space-${generateId()}`
  const title = `Diagram document-${generateId()}`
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
  await page.locator('.selectPopup input').fill(issueTitle)
  await page.locator('.selectPopup input').press('Enter')
  await page.getByRole('button', { name: 'Show data', exact: true }).click()
  await expect(page.locator('[data-id="reportDataPopup"]')).toContainText(issueTitle)
  await page.getByRole('dialog', { name: 'Show data' }).locator('#card-close').click()
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  const img = report.locator('.diagram img')
  await expect(img).toBeVisible()
  await expect
    .poll(async () => decodeURIComponent(((await img.getAttribute('src')) ?? '').split(',')[1] ?? ''))
    .toContain('>(1)</text>')
  const handle = report.getByRole('button', { name: 'Resize diagram' })
  const before = await report.locator('.diagram').boundingBox()
  const grip = await handle.boundingBox()
  if (before === null || grip === null) throw new Error('Diagram or resize handle missing')
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x + grip.width / 2 - 100, grip.y + grip.height / 2 + 80, { steps: 5 })
  await page.mouse.up()
  const resized = await report
    .locator('.diagram')
    .evaluate((element) => ({ width: parseFloat(element.style.width), height: parseFloat(element.style.height) }))
  expect(resized.height).toBeGreaterThan(before.height + 50)
  expect(resized.width).toBeLessThan(before.width - 50)
  await expect
    .poll(async () => Math.round((await report.locator('.diagram').boundingBox())?.height ?? 0))
    .toBe(resized.height)
  await page.reload()
  await expect(img).toBeVisible()
  await expect
    .poll(async () => Math.round((await report.locator('.diagram').boundingBox())?.height ?? 0))
    .toBe(Math.round(resized.height))
  await expect
    .poll(async () => Math.round((await report.locator('.diagram').boundingBox())?.width ?? 0))
    .toBe(Math.round(resized.width))
  const narrow = await report.evaluate((element) => {
    const parent = element.parentElement
    if (parent === null) throw new Error('Report parent missing')
    parent.style.width = '260px'
    const diagram = element.querySelector('.diagram')?.getBoundingClientRect()
    return { diagram: diagram?.width ?? 0, width: element.getBoundingClientRect().width }
  })
  expect(narrow.diagram).toBeLessThanOrEqual(narrow.width)
  await report.evaluate((element) => {
    if (element.parentElement !== null) element.parentElement.style.width = ''
  })
  await documents.selectMoreActionOfDocument(title, 'Lock')
  await content.checkDocumentLocked()
  await expect(handle).toHaveCount(0)
  await expect(img).toBeVisible()
})

test('priority bars show readable labels and update when an issue priority changes', async ({
  page,
  sharedWorkspace
}) => {
  test.setTimeout(120000)
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const context = await getProjectContext(client)
  const prefix = `priority-bars-${generateId()}`
  const issueId = await createIssue(client, context, {
    title: `${prefix}-urgent`,
    status: 'Backlog',
    priority: IssuePriority.Urgent
  })
  await createIssue(client, context, { title: `${prefix}-none`, status: 'Backlog', priority: IssuePriority.NoPriority })
  const issue = await client.findOne(tracker.class.Issue, { _id: issueId })
  if (issue === undefined) throw new Error('Issue missing')
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Priority charts-${generateId()}`
  const title = `Priority chart-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await content.inputContentParapraph().first().click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issues by priority (bar chart)')
  await page.locator('[data-id="reportQueryToggle"]').first().click()
  await page.locator('.query [data-id="filterConditionsAdd"]').click()
  await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
  await page.locator('.selectPopup input').fill(prefix)
  await page.locator('.selectPopup input').press('Enter')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  const diagram = report.locator('.diagram img')
  await expect(diagram).toBeVisible()
  const chart = async (): Promise<{ text: string, heights: number[] }> =>
    await diagram.evaluate((image: HTMLImageElement) => {
      const svg = new DOMParser().parseFromString(decodeURIComponent(image.src.split(',')[1]), 'image/svg+xml')
      return {
        text: Array.from(svg.querySelectorAll('text'), (element) => element.textContent ?? '').join(' '),
        heights: Array.from(svg.querySelectorAll('.bar-plot-0 rect'), (rect) => Number(rect.getAttribute('height')))
      }
    })
  await expect.poll(async () => (await chart()).heights.length).toBe(5)
  const before = await chart()
  for (const label of ['No priority', 'Urgent', 'High', 'Medium', 'Low']) expect(before.text).toContain(label)
  expect(before.text).not.toMatch(/#\d+;/)
  expect(before.heights[1]).toBeGreaterThan(before.heights[2])
  await client.update(issue, { priority: IssuePriority.High })
  await expect.poll(async () => (await chart()).heights[1]).toBeLessThan(before.heights[1])
  await expect.poll(async () => (await chart()).heights[2]).toBeGreaterThan(before.heights[2])
  const after = await chart()
  expect(after.heights[1]).toBe(before.heights[2])
  expect(after.heights[2]).toBe(before.heights[1])
  expect(after.heights[0]).toBe(before.heights[0])
  await client.close()
})
