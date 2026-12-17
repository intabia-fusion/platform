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

import type { Locator } from '@playwright/test'
import { expect, test } from '../fixtures'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { DocumentsPage } from '../model/documents/documents-page'
import { LeftSideMenuPage } from '../model/left-side-menu-page'
import { IssuesDetailsPage } from '../model/tracker/issues-details-page'
import { IssuesPage } from '../model/tracker/issues-page'
import { TrackerNavigationMenuPage } from '../model/tracker/tracker-navigation-menu-page'
import { generateId, PlatformSetting, PlatformURI } from '../utils'
import { prepareNewIssueByApiStep } from './common-steps'

test.use({ storageState: PlatformSetting })

async function pasteLink (editor: Locator, url: string): Promise<void> {
  await editor.click()
  await editor.evaluate((element, href) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', href)
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, url)
}

for (const source of ['description', 'comment'] as const) {
  test(`FUSIO-1759 closing a document opened from an issue ${source} returns to that issue`, async ({
    page,
    context
  }) => {
    const documentSuffix = generateId()
    const documentTitle = `Linked document ${documentSuffix}`
    const issueTitle = `Issue with linked document ${generateId()}`
    const sideMenu = new LeftSideMenuPage(page)
    const documents = new DocumentsPage(page)
    const document = new DocumentContentPage(page)
    const issues = new IssuesPage(page)
    const issue = new IssuesDetailsPage(page)
    const close = page.locator('#btnPClose')

    await page.goto(`${PlatformURI}/workbench/sanity-ws`)
    await sideMenu.clickDocuments()
    const nextDocumentTitle = `Next document ${documentSuffix}`
    let nextDocumentUrl: string | undefined
    if (source === 'description') {
      await documents.clickOnButtonCreateDocument()
      await documents.createDocument({ title: nextDocumentTitle, space: 'Default' })
      await documents.openDocument(nextDocumentTitle)
      await document.checkDocumentTitle(nextDocumentTitle)
      nextDocumentUrl = page.url()
      await close.click()
    }

    await documents.clickOnButtonCreateDocument()
    await documents.createDocument({ title: documentTitle, space: 'Default' })
    await documents.openDocument(documentTitle)
    await document.checkDocumentTitle(documentTitle)
    if (nextDocumentUrl !== undefined) {
      await pasteLink(document.inputContent(), nextDocumentUrl)
      await expect(document.inputContent().getByText(nextDocumentTitle, { exact: true })).toBeVisible()
    }

    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.evaluate(async () => {
      await navigator.clipboard.writeText('')
    })
    await page.getByTestId('btnCopyDocumentUrl').click()
    let documentUrl = ''
    await expect
      .poll(async () => {
        documentUrl = await page.evaluate(async () => await navigator.clipboard.readText())
        return documentUrl
      })
      .toContain(`/workbench/sanity-ws/document/linked-document-${documentSuffix}-`)

    await close.click()
    await sideMenu.clickTracker()
    await new TrackerNavigationMenuPage(page).openIssuesForProject('Default')
    await prepareNewIssueByApiStep(page, { title: issueTitle, description: '', projectName: 'Default' })
    const listUrl = page.url()
    await issues.openIssueByName(issueTitle)
    await expect(issue.inputTitle()).toHaveValue(issueTitle)

    const editor = source === 'description' ? issue.inputDescription() : issue.inputComment()
    await pasteLink(editor, documentUrl)
    const reference = editor.getByText(documentTitle, { exact: true })
    await expect(reference).toBeVisible()
    if (source === 'comment') {
      await issue.buttonSendComment().click()
      await issue.textComment().getByText(documentTitle, { exact: true }).click()
    } else {
      await reference.click()
    }

    await document.checkDocumentTitle(documentTitle)
    if (source === 'description') {
      await document.inputContent().getByText(nextDocumentTitle, { exact: true }).click()
      await document.checkDocumentTitle(nextDocumentTitle)
      await close.click()
      await document.checkDocumentTitle(documentTitle)
    } else {
      const documentTab = page.locator('.container.main').filter({ hasText: documentTitle })
      await expect(documentTab).toHaveClass(/\bactive\b/)
      await documentTab.locator('xpath=../..').locator(':scope > button').click()
      await expect(page).toHaveURL(/\/notification(?:\/|$)/)
      await documentTab.click()
      await document.checkDocumentTitle(documentTitle)
    }
    await close.click()
    await expect(issue.inputTitle()).toHaveValue(issueTitle)
    await close.click()
    await expect(page).toHaveURL(listUrl)
    await expect(page.getByRole('button', { name: 'Customize view', exact: true })).toBeVisible()

    if (source === 'description') {
      await issues.openIssueByName(issueTitle)
      await reference.click()
      await document.checkDocumentTitle(documentTitle)
      await page.goBack()
      await expect(issue.inputTitle()).toHaveValue(issueTitle)
      await page.goForward()
      await document.checkDocumentTitle(documentTitle)
      await document.inputContent().getByText(nextDocumentTitle, { exact: true }).click()
      await document.checkDocumentTitle(nextDocumentTitle)
      await page.goBack()
      await document.checkDocumentTitle(documentTitle)
      await page.keyboard.press('Escape')
      await document.checkDocumentTitle(documentTitle)
      await close.click()
      await expect(issue.inputTitle()).toHaveValue(issueTitle)
    }
  })
}
