import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import { getWorkspaceToken, loadServerConfig } from '@hcengineering/api-client'
import { expect, test } from '../fixtures'
import { generateId, PlatformSetting, PlatformURI, PlatformUser, PlatformWs, setTestOptions } from '../utils'
import { IssuesDetailsPage } from '../model/tracker/issues-details-page'
import { NewIssue } from '../model/tracker/types'
import { prepareNewIssueWithOpenByApiStep } from './common-steps'
import { PublicLinkPopup } from '../model/tracker/public-link-popup'
import { uploadBlob } from '../API/Datalake'

test.describe('Tracker public link issues tests', () => {
  test('Public link serves an image with an absolute Datalake URL until revoked', async ({ browser }) => {
    const config = await loadServerConfig(PlatformURI)
    const workspaceToken = await getWorkspaceToken(
      PlatformURI,
      { email: PlatformUser, password: '1234', workspace: PlatformWs },
      config
    )
    const name = randomUUID()
    const url = new URL(
      config.FILES_URL.replaceAll(':workspace', workspaceToken.workspaceId)
        .replaceAll(':blobId', name)
        .replaceAll(':filename', 'small-square-32x32.png'),
      PlatformURI
    ).toString()
    const issue: NewIssue = {
      title: `Public image issue-${generateId()}`,
      description: `![Public image](${url})`,
      projectName: 'Default'
    }
    await uploadBlob(
      workspaceToken.workspaceId,
      name,
      readFileSync(path.join(__dirname, '../files/small-square-32x32.png')),
      'image/png'
    )

    const member = await browser.newContext({ storageState: PlatformSetting })
    const guest = await browser.newContext()
    const page = await member.newPage()
    const guestPage = await guest.newPage()
    try {
      await page.goto(`${PlatformURI}/workbench/sanity-ws`)
      await setTestOptions(page)
      await prepareNewIssueWithOpenByApiStep(page, issue)
      await page.reload()
      const memberImage = page.locator(`img[src*="${name}"]`)
      await expect(memberImage).toHaveAttribute('src', url)
      await expect(memberImage).not.toHaveAttribute('file-id')
      await new IssuesDetailsPage(page).moreActionOnIssue('Public link')
      const popup = new PublicLinkPopup(page)
      const link = await popup.getPublicLink()
      expect(new URL(link).origin).toBe(new URL(PlatformURI).origin)
      await guestPage.goto(link)
      const image = guestPage.locator(`img[src*="${name}"]`)
      await expect(image).toBeVisible()
      await expect(image).toHaveAttribute('src', url)
      await expect(image).not.toHaveAttribute('file-id')
      await expect(image).toHaveJSProperty('naturalWidth', 32)
      await popup.revokePublicLink()
      expect((await guest.request.get(url)).status()).toBe(404)
    } finally {
      await guest.close()
      await member.close()
    }
  })

  test('Public link generate', async ({ browser }) => {
    const publicLinkIssue: NewIssue = {
      title: `Public link generate issue-${generateId()}`,
      description: 'Public link generate issue',
      projectName: 'Default'
    }

    let link: string
    await test.step('Get public link from popup', async () => {
      const newContext = await browser.newContext({ storageState: PlatformSetting })
      const page = await newContext.newPage()

      try {
        await page.goto(`${PlatformURI}/workbench/sanity-ws`)
        await setTestOptions(page)

        await prepareNewIssueWithOpenByApiStep(page, publicLinkIssue)

        const issuesDetailsPage = new IssuesDetailsPage(page)
        await issuesDetailsPage.moreActionOnIssue('Public link')

        const publicLinkPopup = new PublicLinkPopup(page)
        link = await publicLinkPopup.getPublicLink()
      } finally {
        await page.close()
        await newContext.close()
      }
    })

    await test.step('Check guest access to the issue', async () => {
      const clearSession = await browser.newContext()
      await clearSession.clearCookies()
      await clearSession.clearPermissions()

      const clearPage = await clearSession.newPage()
      try {
        await clearPage.addInitScript(() => {
          localStorage.setItem('lang', 'en')
        })
        await clearPage.goto(link)

        const clearIssuesDetailsPage = new IssuesDetailsPage(clearPage)
        await clearIssuesDetailsPage.checkIssue({
          ...publicLinkIssue,
          status: 'Backlog'
        })
        expect(clearPage.url()).toContain('guest')
      } finally {
        await clearPage.close()
        await clearSession.close()
      }
    })
  })

  test('Public link Revoke', async ({ browser }) => {
    const publicLinkIssue: NewIssue = {
      title: `Public link Revoke issue-${generateId()}`,
      description: 'Public link Revoke issue',
      projectName: 'Default'
    }

    const newContext = await browser.newContext({ storageState: PlatformSetting })
    const page = await newContext.newPage()

    const clearSession = await browser.newContext()
    const clearPage = await clearSession.newPage()
    try {
      await clearPage.addInitScript(() => {
        localStorage.setItem('lang', 'en')
      })
      let link: string

      await test.step('Get public link from popup', async () => {
        await page.goto(`${PlatformURI}/workbench/sanity-ws`)
        await setTestOptions(page)

        await prepareNewIssueWithOpenByApiStep(page, publicLinkIssue)

        const issuesDetailsPage = new IssuesDetailsPage(page)
        await issuesDetailsPage.moreActionOnIssue('Public link')

        const publicLinkPopup = new PublicLinkPopup(page)
        link = await publicLinkPopup.getPublicLink()
      })

      await test.step('Check guest access to the issue', async () => {
        await clearPage.goto(link)
        await setTestOptions(clearPage)

        const clearIssuesDetailsPage = new IssuesDetailsPage(clearPage)
        await clearIssuesDetailsPage.checkIssue({
          ...publicLinkIssue,
          status: 'Backlog'
        })
        expect(clearPage.url()).toContain('guest')
      })

      await test.step('Revoke guest access to the issue', async () => {
        const publicLinkPopup = new PublicLinkPopup(page)
        await publicLinkPopup.revokePublicLink()
      })

      await test.step('Check guest access to the issue after the revoke', async () => {
        await clearPage.goto(link)
        await setTestOptions(clearPage)
        await expect(clearPage.locator('div.antiPopup > h1')).toHaveText('Public link was revoked')
      })
    } finally {
      await clearPage.close()
      await clearSession.close()
      await page.close()
      await newContext.close()
    }
  })
})
