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
import { enterWorkspace, expect, test } from '../fixtures'
import { createRestTxOperations } from '@hcengineering/api-client'
import tracker, { IssuePriority } from '@hcengineering/tracker'
import { createIssue, deleteIssuesByTitlePrefix, getProjectContext } from '../API/TrackerApi'
import { DocumentsPage } from '../model/documents/documents-page'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { generateId } from '../utils'

test('report presets render data and insert parameters at the selection', async ({ page, sharedWorkspace }) => {
  test.setTimeout(120000)
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('No workspace token')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const title = `wizard-${generateId()} <b>literal</b> *text*`
  try {
    const context = await getProjectContext(client)
    const issueId = await createIssue(client, context, { title, status: 'Backlog', priority: IssuePriority.Urgent })
    const secondTitle = `${title} second`
    const secondId = await createIssue(client, context, {
      title: secondTitle,
      status: 'Backlog',
      priority: IssuePriority.High
    })
    const issue = await client.findOne(tracker.class.Issue, { _id: issueId })
    if (issue === undefined) throw new Error('Issue not found')
    const description = `time-${generateId()}`
    await client.addCollection(tracker.class.TimeSpendReport, issue.space, issue._id, issue._class, 'reports', {
      employee: null,
      date: Date.now(),
      value: 2,
      description
    })
    const secondIssue = await client.findOne(tracker.class.Issue, { _id: secondId })
    if (secondIssue === undefined) throw new Error('Second issue not found')
    const otherDescription = `other-${generateId()}`
    await client.addCollection(
      tracker.class.TimeSpendReport,
      secondIssue.space,
      secondIssue._id,
      secondIssue._class,
      'reports',
      {
        employee: null,
        date: Date.now(),
        value: 1,
        description: otherDescription
      }
    )
    await enterWorkspace(page, workspace, 'document')
    const documents = new DocumentsPage(page)
    const content = new DocumentContentPage(page)
    const space = `Report wizard-${generateId()}`
    const documentTitle = `Report wizard document-${generateId()}`
    await documents.createNewTeamspace({ title: space, autoJoin: true })
    await documents.clickOnButtonCreateDocument()
    await documents.createDocument({ title: documentTitle, space })
    await documents.openDocument(documentTitle)
    await content.inputContentParapraph().first().click()
    await page.keyboard.type('/')
    await content.menuPopupItemButton('Report').click()
    await page.getByRole('button', { name: 'From template', exact: true }).click()
    const wizard = page.locator('.wizard')
    const livePreview = wizard.locator('.report-preview')
    await expect(wizard.locator('.preset-picker button')).toHaveText('Issue count')
    await expect(livePreview.locator('.text-markup-view')).toBeVisible()
    await content.chooseReportPreset('Issues from last month')
    await expect(page.locator('[data-id="filterConditions"]')).toContainText('Created')
    await content.chooseReportPreset('Issue table')
    await expect(livePreview).toContainText(title)
    await wizard.locator('[data-id="reportQueryToggle"]').first().click()
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Priority', exact: true }).click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Urgent', exact: true }).click()
    await page.keyboard.press('Escape')
    const priorityFilter = wizard.locator('.query .filter-section').filter({ hasText: 'Priority' })
    await priorityFilter.locator('button').nth(2).click()
    const priorityPopup = page.locator('.selectPopup')
    await priorityPopup.getByRole('button', { name: 'High', exact: true }).click()
    await expect(livePreview).toContainText(secondTitle)
    await priorityPopup.getByRole('button', { name: 'Urgent', exact: true }).click()
    await expect(livePreview.getByText(title, { exact: true })).toHaveCount(0)
    await expect(livePreview).toContainText(secondTitle)
    await page.keyboard.press('Escape')
    await priorityFilter.locator('button').last().click()
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
    await page.locator('.selectPopup input').fill(`absent-${generateId()}`)
    await page.locator('.selectPopup input').press('Enter')
    await expect(livePreview.locator('table')).toBeVisible()
    await expect(livePreview.locator('tbody tr')).toHaveCount(0)
    await wizard.locator('.query .row').first().getByRole('button').click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Time entries', exact: true }).click()
    await expect(livePreview.locator('tbody')).toContainText(description)
    const chart = livePreview.locator('img[alt="Mermaid"]')
    await content.chooseReportPreset('Issues by priority (bar chart)')
    await expect(chart).toHaveAttribute('src', /Issues%20by%20priority/)
    await content.chooseReportPreset('Hours logged over time')
    await expect(chart).toHaveAttribute('src', /Hours%20logged%20over%20time/)
    await expect(wizard.getByRole('textbox', { name: 'Query name' })).toHaveValue('time')
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Description', exact: true }).click()
    await page.locator('.selectPopup input').fill(description)
    await page.locator('.selectPopup input').press('Enter')
    const today = await page.evaluate(() => {
      const date = new Date()
      return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')
      ].join('-')
    })
    await expect(chart).toHaveAttribute('src', new RegExp(today))
    await content.chooseReportPreset('Hours logged over time')
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Description', exact: true }).click()
    await page.locator('.selectPopup input').fill(`absent-${generateId()}`)
    await page.locator('.selectPopup input').press('Enter')
    await expect(livePreview).toContainText('No results')
    await expect(page.getByRole('button', { name: 'Insert', exact: true }).last()).toBeEnabled()
    await content.chooseReportPreset('Issues created over time')
    await expect(chart).toHaveAttribute('src', /Issues%20created%20over%20time/)
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
    await page.locator('.selectPopup input').fill(title)
    await page.locator('.selectPopup input').press('Enter')
    await expect(chart).toHaveAttribute('src', new RegExp(today))
    await wizard.getByRole('button', { name: 'Ready reports', exact: true }).click()
    await page
      .locator('.hulyPopup-container')
      .getByRole('button', { name: 'Issues by priority (bar chart)', exact: true })
      .click()
    await expect(chart).toHaveAttribute('src', /Issues%20by%20priority/)
    await expect(wizard.locator('[data-id="filterConditions"]')).toContainText(title)
    await content.chooseReportPreset('Issues created over time')
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
    await page.locator('.selectPopup input').fill(`absent-${generateId()}`)
    await page.locator('.selectPopup input').press('Enter')
    await expect(livePreview).toContainText('No results')
    await expect(page.getByRole('button', { name: 'Insert', exact: true }).last()).toBeEnabled()
    await content.chooseReportPreset('Issues by priority (bar chart)')
    await content.chooseReportPreset('Hours logged over time')
    await content.chooseReportPreset('Issues created over time')
    await expect(chart).toHaveAttribute('src', /Issues%20created%20over%20time/)
    await expect(wizard.locator('.preset-picker button')).toHaveText('Issues created over time')
    await content.chooseReportPreset('Issue list')
    await expect(wizard.locator('.preset-picker button')).toHaveText('Issue list')
    await expect(livePreview.locator('.text-markup-view')).toBeVisible()
    await page.getByRole('button', { name: 'Show data', exact: true }).click()
    const preview = page.locator('[data-id="reportDataPopup"]')
    await expect(preview).toContainText(title)
    await page.getByRole('dialog', { name: 'Show data' }).locator('#card-close').click()
    await expect(preview).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Insert', exact: true }).last()).toBeVisible()
    await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
    const report = page.locator('[data-node-view-wrapper][data-type="report"]')
    await expect(report.locator('.text-markup-view')).toContainText(title)
    await expect(report.locator('.text-markup-view b')).toHaveCount(0)
    await report.getByRole('button', { name: 'Configure', exact: true }).click()
    const template = report.locator('.template-editor textarea')
    await template.fill('prefix XX suffix')
    await template.evaluate((element: HTMLTextAreaElement) => {
      element.focus()
      element.setSelectionRange(7, 9)
    })
    await report.getByRole('button', { name: 'Insert', exact: true }).click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'issues - Insert count' }).click()
    await expect(template).toHaveValue('prefix {{issues.count}} suffix')
    await report.locator('[data-id="reportQueryToggle"]').first().click()
    await report.getByRole('button', { name: 'Add field', exact: true }).click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Priority', exact: true }).click()
    await report.locator('.format-row').getByRole('button').click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Issue table', exact: true }).click()
    const table = report.locator('table')
    await expect(table.locator('th')).toHaveText(['Title', 'Priority'])
    await expect(table.locator('tbody')).toContainText(title)
    await expect(table.locator('tbody tr').filter({ hasText: secondTitle })).toBeVisible()
    await expect(table.locator('tbody tr').filter({ hasText: title }).first().locator('td').nth(1)).not.toBeEmpty()
    await report.locator('.format-row').getByRole('button').click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Issue list', exact: true }).click()
    await expect(report.locator('.report-viewlet')).toContainText(title)
    await report.locator('.format-row').getByRole('button').click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Issue table', exact: true }).click()
    await report.getByRole('button', { name: 'Remove Priority', exact: true }).click()
    await expect(report.locator('table th')).toHaveText(['Title'])
    await report.getByRole('button', { name: 'Done', exact: true }).click()
    await page.reload()
    await expect(report).toBeVisible({ timeout: 45000 })
    await expect(report.locator('table th')).toHaveText(['Title'])
    await expect(report.locator('table tbody')).toContainText(title)
    await report.getByRole('button', { name: 'Configure', exact: true }).click()
    await report.locator('[data-id="reportQueryToggle"]').first().click()
    await report.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Title', exact: true }).click()
    await page.locator('.selectPopup input').fill(`absent-${generateId()}`)
    await page.locator('.selectPopup input').press('Enter')
    await expect(report.locator('.report-viewlet tbody tr')).toHaveCount(0)
    await report.locator('.query .row').first().getByRole('button').click()
    await page.locator('.hulyPopup-container').getByRole('button', { name: 'Time entries', exact: true }).click()
    await expect(report.locator('table tbody')).toContainText(description)
    await expect(report.locator('table tbody')).toContainText(otherDescription)
    await report.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Description', exact: true }).click()
    await page.locator('.selectPopup input').fill(description)
    await page.locator('.selectPopup input').press('Enter')
    await expect(report.locator('table tbody')).toContainText(description)
    await expect(report.locator('table tbody')).not.toContainText(otherDescription)
  } finally {
    await deleteIssuesByTitlePrefix(client, title)
    await client.close()
  }
})

test('report project filter keeps consecutive changes and neighboring conditions', async ({
  page,
  sharedWorkspace
}) => {
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('No workspace token')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const title = `report-filters-${generateId()}`
  try {
    const context = await getProjectContext(client)
    await createIssue(client, context, { title, status: 'Backlog', priority: IssuePriority.Urgent })
    await enterWorkspace(page, workspace, 'document')
    const documents = new DocumentsPage(page)
    const content = new DocumentContentPage(page)
    const space = `Report filters-${generateId()}`
    await documents.createNewTeamspace({ title: space, autoJoin: true })
    await documents.clickOnButtonCreateDocument()
    await documents.createDocument({ title, space })
    await documents.openDocument(title)
    await content.inputContentParapraph().first().click()
    await page.keyboard.type('/')
    await content.menuPopupItemButton('Report').click()
    await page.getByRole('button', { name: 'From template', exact: true }).click()
    await content.chooseReportPreset('Issue table')
    const wizard = page.locator('.wizard')
    const preview = wizard.locator('.report-preview')
    await expect(preview).toContainText(title)
    await wizard.locator('[data-id="reportQueryToggle"]').first().click()
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Priority', exact: true }).click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Urgent', exact: true }).click()
    await page.keyboard.press('Escape')
    await wizard.locator('.query [data-id="filterConditionsAdd"]').click()
    await page.locator('.selectPopup').getByRole('button', { name: 'Project', exact: true }).click()
    const project = page.locator('.selectPopup').getByRole('button', { name: context.project.name, exact: true })
    await project.click()
    await expect(preview).toContainText(title)
    await page.keyboard.press('Escape')
    const projectFilter = wizard.locator('.query .filter-section').filter({ hasText: 'Project' })
    await projectFilter.locator('button').nth(2).click()
    await project.click()
    await expect(projectFilter).not.toContainText(context.project.name)
    await project.click()
    await expect(projectFilter).toContainText(context.project.name)
    await expect(preview).toContainText(title)
    await expect(wizard.locator('.query .filter-section').filter({ hasText: 'Priority' })).toBeVisible()
    await expect(project.locator('.check svg')).toBeVisible()
  } finally {
    await deleteIssuesByTitlePrefix(client, title)
    await client.close()
  }
})

test('previous month preset and static Mermaid render', async ({ page, sharedWorkspace }) => {
  await enterWorkspace(page, await sharedWorkspace(), 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Report examples-${generateId()}`
  const title = `Report examples-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await content.inputContentParapraph().first().click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issues from last month')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const reports = page.locator('[data-node-view-wrapper][data-type="report"]')
  const previous = reports.first()
  await expect(previous.locator('.report-viewlet')).toBeVisible()
  await previous.getByRole('button', { name: 'Configure', exact: true }).click()
  await expect(previous.locator('[data-id="filterConditions"]')).toContainText('Created')
  await previous.getByRole('button', { name: 'Done', exact: true }).click()
  await previous.click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'Empty', exact: true }).click()
  const diagram = reports.nth(1)
  await diagram.getByRole('button', { name: 'Configure', exact: true }).click()
  await diagram.locator('.format-row').getByRole('button').click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'Mermaid', exact: true }).click()
  await diagram.locator('.template-editor textarea').fill('mindmap\n  Root')
  await expect(diagram.locator('img[alt="Mermaid"]')).toBeVisible()
})
