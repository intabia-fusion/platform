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
import tracker from '@hcengineering/tracker'
import { enterWorkspace, expect, test, type Page } from '../fixtures'
import { createIssue, deleteIssuesByTitlePrefix, findProjectByName, getProjectContext } from '../API/TrackerApi'
import { getSecondPageByApi } from '../API/ChatApi'
import { DocumentsPage } from '../model/documents/documents-page'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { NewProjectPage } from '../model/tracker/new-project-page'
import { TrackerNavigationMenuPage } from '../model/tracker/tracker-navigation-menu-page'
import { generateId, generateUser } from '../utils'
import { generateProjectId } from '../tracker/tracker.utils'

async function insertReport (page: Page, title: string): Promise<void> {
  const content = new DocumentContentPage(page)
  await content.inputContentParapraph().first().click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issue count')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  await report.getByRole('button', { name: 'Configure' }).click()
  await report.locator('[data-id="reportQueryToggle"]').first().click()
  await report.locator('.query [data-id="filterConditionsAdd"]').click()
  await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
  await page.locator('.selectPopup input').fill(title)
  await page.locator('.selectPopup input').press('Enter')
  await report.getByRole('button', { name: 'Done' }).click()
}

test('report updates and survives reopening', async ({ page, sharedWorkspace }) => {
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const context = await getProjectContext(client)
  const issueTitle = `report-issue-${generateId()}`
  const id = await createIssue(client, context, { title: issueTitle, status: 'Backlog' })
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const space = `Report space-${generateId()}`
  const title = `Report document-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await insertReport(page, issueTitle)
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  await expect(report.locator('.text-markup-view')).toContainText('1')
  const issue = await client.findOne(tracker.class.Issue, { _id: id })
  if (issue === undefined) throw new Error('Issue missing')
  await client.update(issue, { title: `changed-${generateId()}` })
  await expect(report.locator('.text-markup-view')).toContainText('0')
  await page.reload()
  await expect(report.locator('.text-markup-view')).toContainText('0')
  await report.getByRole('button', { name: 'Configure' }).click()
  await report.locator('[data-id="reportQueryToggle"]').first().click()
  await expect(report.locator('.query [data-id="filterConditions"]')).toContainText(issueTitle)
})

test('report uses each reader access', { tag: '@invite' }, async ({ page, sharedWorkspace, browser }) => {
  const workspace = await sharedWorkspace(1)
  await enterWorkspace(page, workspace, 'tracker')
  const projectName = `Private report project-${generateId()}`
  await new TrackerNavigationMenuPage(page).pressCreateProjectButton()
  await new NewProjectPage(page).createNewProject({
    title: projectName,
    identifier: generateProjectId(),
    private: true
  })
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const project = await findProjectByName(client, projectName)
  if (project === undefined) throw new Error('Private project missing')
  const context = await getProjectContext(client, project._id)
  const issueTitle = `private-report-${generateId()}`
  await createIssue(client, context, { title: issueTitle, status: 'Backlog' })
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const space = `Public report-${generateId()}`
  const title = `Shared report-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await page.getByRole('button', { name: 'Create document' }).first().click()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await insertReport(page, issueTitle)
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  await expect(report.locator('.text-markup-view')).toContainText('1')
  const second = await getSecondPageByApi(browser, workspace.ws, generateUser(), 'document')
  try {
    await second.page.goto(page.url())
    await expect(second.page.locator('[data-node-view-wrapper][data-type="report"] .text-markup-view')).toContainText(
      '0'
    )
    await expect(report.locator('.text-markup-view')).toContainText('1')
  } finally {
    await second.context.close()
  }
})

test('two report blocks keep independent multi-value filters after reload', async ({ page, sharedWorkspace }) => {
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const context = await getProjectContext(client)
  const prefix = `report-multi-${generateId()}`
  const titles = [`${prefix}-one`, `${prefix}-two`]
  for (const title of titles) await createIssue(client, context, { title, status: 'Backlog' })
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Multi reports-${generateId()}`
  const title = `Multi reports-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await content.inputContentParapraph().first().click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issue count')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const blocks = page.locator('[data-node-view-wrapper][data-type="report"]')
  const first = blocks.nth(0)
  await first.getByRole('button', { name: 'Configure' }).click()
  await first.locator('[data-id="reportQueryToggle"]').first().click()
  await first.locator('.query [data-id="filterConditionsAdd"]').click()
  await page.locator('.selectPopup').getByRole('button', { name: 'Status', exact: true }).click()
  await expect(page.locator('.selectPopup').getByText('Backlog', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await first.locator('.query [data-id="filterConditionsAdd"]').click()
  await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
  let popup = page.locator('.selectPopup')
  await popup.locator('input').fill(prefix)
  await popup.locator('button.menu-item', { hasText: titles[0] }).click()
  await popup.locator('input').fill(prefix)
  await popup.locator('button.menu-item', { hasText: titles[1] }).click()
  await page.keyboard.press('Escape')
  await first.getByRole('button', { name: 'Done' }).click()
  await expect(first.locator('.text-markup-view')).toContainText('2')
  await first.click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issue count')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const second = blocks.nth(1)
  await second.getByRole('button', { name: 'Configure' }).click()
  await second.locator('[data-id="reportQueryToggle"]').first().click()
  await second.locator('.query [data-id="filterConditionsAdd"]').click()
  await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
  popup = page.locator('.selectPopup')
  await popup.locator('input').fill(titles[0])
  await popup.locator('input').press('Enter')
  await second.getByRole('button', { name: 'Done' }).click()
  await expect(second.locator('.text-markup-view')).toContainText('1')
  await expect(first.locator('.text-markup-view')).toContainText('2')
  await page.reload()
  await expect(first).toBeVisible({ timeout: 45000 })
  await expect(second).toBeVisible({ timeout: 45000 })
  await expect(first.locator('.text-markup-view')).toContainText('2')
  await expect(second.locator('.text-markup-view')).toContainText('1')
})

test('one report combines named queries and switches the displayed dataset', async ({ page, sharedWorkspace }) => {
  test.setTimeout(120000)
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const context = await getProjectContext(client)
  const prefix = `named-report-${generateId()}`
  const firstId = await createIssue(client, context, { title: `${prefix}-one`, status: 'Backlog' })
  await createIssue(client, context, { title: `${prefix}-two`, status: 'Backlog' })
  const issue = await client.findOne(tracker.class.Issue, { _id: firstId })
  if (issue === undefined) throw new Error('Issue missing')
  const description = `time-${generateId()}`
  const timeId = await client.addCollection(
    tracker.class.TimeSpendReport,
    issue.space,
    issue._id,
    issue._class,
    'reports',
    {
      employee: null,
      date: Date.now(),
      value: 2,
      description
    }
  )
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const space = `Named report-${generateId()}`
  const title = `Named report-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await insertReport(page, prefix)
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  await report.getByRole('button', { name: 'Configure' }).click()
  await report.locator('[data-id="reportQueryToggle"]').first().click()
  await report.getByRole('button', { name: 'Add field', exact: true }).click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'Title', exact: true }).click()
  await report.getByRole('button', { name: 'Add field', exact: true }).click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'Priority', exact: true }).click()
  await report.getByRole('button', { name: 'Query', exact: true }).click()
  await report.locator('.query .row').first().getByRole('button').click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'Time entries', exact: true }).click()
  await report.getByRole('button', { name: 'Add field', exact: true }).click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'Description', exact: true }).click()
  await report.locator('.query [data-id="filterConditionsAdd"]').click()
  await page.locator('.selectPopup').getByRole('button', { name: 'Description', exact: true }).click()
  await page.locator('.selectPopup input').fill(description)
  await page.locator('.selectPopup input').press('Enter')
  const template = report.locator('.template-editor textarea')
  await template.fill('{{invalid')
  await expect(report.locator('[role="alert"]')).toBeVisible()
  await report.getByRole('button', { name: 'Show data' }).click()
  const invalidPreview = page.locator('[data-id="reportDataPopup"]')
  await expect(invalidPreview.locator('table')).toContainText(prefix)
  await page.keyboard.press('Escape')
  await expect(invalidPreview).toHaveCount(0)
  await template.fill(
    'Issues: {{issues.count}}; time: {{query2.count}}\n{% for item in issues limit:1 %}{{item.title}}{% endfor %}'
  )
  await expect(report.locator('.text-markup-view')).toContainText('Issues: 2; time: 1')
  await expect(report.locator('.text-markup-view')).toContainText(prefix)
  await expect
    .poll(
      async () => ((await report.locator('.text-markup-view').innerText()).match(new RegExp(prefix, 'g')) ?? []).length
    )
    .toBe(1)
  await client.update(issue, { title: `changed-${generateId()}` })
  await expect(report.locator('.text-markup-view')).toContainText('Issues: 1; time: 1')
  await client.update(issue, { title: `${prefix}-one` })
  await expect(report.locator('.text-markup-view')).toContainText('Issues: 2; time: 1')
  await report.locator('[data-id="reportQueryToggle"]').first().click()
  await report.evaluate((element) => {
    element.style.width = '375px'
    element.style.maxWidth = '375px'
  })
  const configOverflow = await report
    .locator('.report-config')
    .evaluate((element) => element.scrollWidth > element.clientWidth)
  expect(configOverflow).toBe(false)
  const filterScroll = report.locator('.filter-scroll')
  await filterScroll.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
  })
  const visibleRemove = await filterScroll.evaluate((element) => {
    const button = element.querySelector('button.square')?.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    return button !== undefined && button.left >= box.left && button.right <= box.right
  })
  expect(visibleRemove).toBe(true)
  await report.evaluate((element) => {
    element.style.width = ''
    element.style.maxWidth = ''
  })
  await report.locator('.format-row').getByRole('button').click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'Issue table', exact: true }).click()
  await report.getByRole('button', { name: 'Query', exact: true }).last().click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'query2', exact: true }).click()
  await expect(report.locator('.report-viewlet')).toContainText(description)
  await report.getByRole('button', { name: 'Query', exact: true }).last().click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'issues', exact: true }).click()
  await expect(report.locator('.report-viewlet')).toContainText(`${prefix}-one`)
  await report.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await expect(report.locator('.report-viewlet')).toContainText(`${prefix}-one`, { timeout: 45000 })
  await report.getByRole('button', { name: 'Configure' }).click()
  await expect(report.locator('[data-id="reportQueryToggle"]')).toHaveCount(2)
  await report.getByRole('button', { name: 'Show data' }).click()
  const preview = page.locator('[data-id="reportDataPopup"]')
  await expect(preview.locator('table')).toContainText(`${prefix}-two`)
  await preview.getByRole('button', { name: 'Query', exact: true }).click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'query2', exact: true }).click()
  await expect(preview.locator('table')).toContainText(description)
  const time = await client.findOne(tracker.class.TimeSpendReport, { _id: timeId })
  if (time === undefined) throw new Error('Time entry missing')
  await client.update(time, { description: `${description}-updated` })
  await expect(preview.locator('table')).toContainText(`${description}-updated`)
  await expect(report.locator('.report-viewlet')).toContainText(`${prefix}-one`)
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
  await report.getByRole('button', { name: 'Show data' }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  const popup = page.getByRole('dialog', { name: 'Show data' })
  await expect(popup).toBeVisible()
  await expect.poll(async () => (await popup.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0)
  await expect
    .poll(async () => {
      const box = await popup.boundingBox()
      return box === null ? Infinity : box.x + box.width
    })
    .toBeLessThanOrEqual(375)
  await client.close()
})

test('snapshot creates a child document with frozen data', async ({ page, sharedWorkspace }) => {
  const workspace = await sharedWorkspace(1)
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  try {
    const project = await getProjectContext(client)
    const issueTitle = `snapshot-issue-${generateId()}`
    await createIssue(client, project, { title: issueTitle, status: 'Backlog' })
    await enterWorkspace(page, workspace, 'document')
    const documents = new DocumentsPage(page)
    const space = `Snapshot public-${generateId()}`
    const title = `Snapshot report-${generateId()}`
    await documents.createNewTeamspace({ title: space, autoJoin: true })
    await documents.clickOnButtonCreateDocument()
    await documents.createDocument({ title, space })
    await documents.openDocument(title)
    await insertReport(page, issueTitle)
    const originalUrl = page.url()
    const report = page.locator('[data-node-view-wrapper][data-type="report"]')
    await expect(report.locator('.text-markup-view')).toContainText('1')
    await report.getByRole('button', { name: 'Create snapshot' }).click()
    await expect.poll(() => page.url()).not.toBe(originalUrl)
    const frozenUrl = page.url()
    await expect(report.locator('.text-markup-view')).toContainText('1')
    await deleteIssuesByTitlePrefix(client, issueTitle)
    await page.reload()
    await expect(report.locator('.text-markup-view')).toContainText('1')
    await report.getByRole('button', { name: 'Configure' }).click()
    await report.getByRole('button', { name: 'Show data' }).click()
    await expect(page.getByRole('dialog', { name: 'Show data' }).locator('tbody tr')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await report.locator('.template-editor textarea').first().fill('Заморожено: {{issues.count}}')
    await expect(report.locator('.text-markup-view')).toContainText('Заморожено: 1')
    await page.reload()
    await expect(report.locator('.text-markup-view')).toContainText('Заморожено: 1')
    await page.goto(originalUrl)
    await expect(report.locator('.text-markup-view')).toContainText('0')
    await page.goto(frozenUrl)
    await expect(report.locator('.text-markup-view')).toContainText('Заморожено: 1')
  } finally {
    await client.close()
  }
})
