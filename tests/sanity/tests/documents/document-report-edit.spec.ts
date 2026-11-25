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
import { DocumentsPage } from '../model/documents/documents-page'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { generateId } from '../utils'

test('report source accepts typing without changing surrounding text or overflowing', async ({
  page,
  sharedWorkspace
}) => {
  await enterWorkspace(page, await sharedWorkspace(), 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Report editing-${generateId()}`
  const title = `Report editing-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  const paragraph = content.inputContentParapraph().first()
  await paragraph.click()
  await page.keyboard.type('Before')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('After')
  await content.inputContentParapraph().nth(1).click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issue count')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  await report.getByRole('button', { name: 'Configure' }).click()
  const source = report.locator('textarea')
  const initial = await source.inputValue()
  await source.click()
  await expect(source).toBeFocused({ timeout: 2000 })
  await source.evaluate((element) => {
    ;(element as HTMLTextAreaElement).setSelectionRange(10, 10)
  })
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('XYZ')
  await expect(source).toBeFocused()
  await expect(source).toHaveValue(initial.slice(0, 9) + 'XYZ' + initial.slice(9))
  await expect(source).toHaveJSProperty('selectionStart', 12)
  await expect(report.locator('[role="alert"]')).toBeVisible()
  await report.locator('[data-id="reportQueryToggle"]').first().click()
  await expect(report.locator('.query [data-id="filterConditionsAdd"]')).toBeVisible()
  await source.press('ControlOrMeta+A')
  await source.press('Backspace')
  await report.getByRole('button', { name: 'Insert', exact: true }).click()
  await page.locator('.hulyPopup-container').getByRole('button', { name: 'issues - Insert count' }).click()
  await expect(source).toHaveValue('{{issues.count}}')
  await expect(report.locator('.highlight .hljs-template-variable')).toBeVisible()
  await source.press('ControlOrMeta+Z')
  await expect(source).toHaveValue('')
  await source.press('ControlOrMeta+Shift+Z')
  await expect(source).toHaveValue('{{issues.count}}')
  await report.getByRole('button', { name: 'JavaScript transform' }).click()
  const transform = report.getByRole('textbox', { name: 'JavaScript transform' })
  await transform.fill('function transform() { return { value: 1 } }')
  await expect(transform.locator('..').locator('.highlight .hljs-keyword').first()).toBeVisible()
  await transform.fill('')
  await report.getByRole('button', { name: 'JavaScript transform' }).click()
  await expect(report.locator('[role="alert"]')).toHaveCount(0)
  await expect(report.locator('.text-markup-view')).toBeVisible()
  const queryName = report.getByRole('textbox', { name: 'Query name' })
  await queryName.fill('open')
  await queryName.press('Enter')
  await expect(source).toHaveValue('{{open.count}}')
  await expect(report.locator('[data-id="reportQueryToggle"]')).toContainText('open')
  await expect(content.inputContent()).toContainText('Before')
  await expect(content.inputContent()).toContainText('After')
  const dimensions = await source.evaluate((element) => {
    element.style.width = '2000px'
    element.style.height = '2000px'
    const style = getComputedStyle(element)
    const textarea = element.getBoundingClientRect()
    const parent = element.parentElement?.getBoundingClientRect()
    return {
      resize: style.resize,
      width: textarea.width,
      height: textarea.height,
      parentWidth: parent?.width ?? 0,
      maxHeight: style.maxHeight
    }
  })
  expect(dimensions.resize).not.toBe('both')
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.parentWidth + 1)
  expect(dimensions.maxHeight).not.toBe('none')
  expect(dimensions.height).toBeLessThanOrEqual(384)
})

test('typing after a report in an otherwise empty document', async ({ page, sharedWorkspace }) => {
  await enterWorkspace(page, await sharedWorkspace(), 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Report exit-${generateId()}`
  const title = `Report exit-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await content.inputContentParapraph().first().click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issue count')
  await page.keyboard.press('Escape')
  await expect(content.inputContent().locator('.node-report')).toHaveCount(0)
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'Empty', exact: true }).click()
  const editor = content.inputContent()
  const report = editor.locator('.node-report')
  await expect(report).toBeVisible()
  await expect(report).toContainText('There is nothing here yet.')
  await report.getByRole('button', { name: 'Configure' }).click()
  await expect(report.locator('.query [data-id="filterConditionsAdd"]')).toHaveCount(0)
  await report.getByRole('button', { name: 'Done' }).click()
  await expect(editor.locator(':scope > p')).toHaveCount(0)
  await report.click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('After report')
  await expect(report).toBeVisible()
  await expect(editor.locator(':scope > p')).toHaveText('After report')
})
