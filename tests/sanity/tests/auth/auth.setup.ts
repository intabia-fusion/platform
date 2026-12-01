import { type Page } from '@playwright/test'
import path from 'path'

import { test as setup } from '../fixtures'

import { PlatformUser, PlatformUserSecond, PlatformUserThird, PlatformWs, PlatformURI, setTestOptions } from '../utils'
import { LoginPage } from '../model/login-page'
import { SelectWorkspacePage } from '../model/select-workspace-page'
import { existsSync } from 'fs'

// The three tests write separate storage files: run them on separate workers.
setup.describe.configure({ mode: 'parallel' })

const authFile = path.join(__dirname, '../../.auth/storage.json')
const authFileSecond = path.join(__dirname, '../../.auth/storageSecond.json')
const authFileThird = path.join(__dirname, '../../.auth/storageThird.json')

async function authenticate (page: Page, user: string, password: string): Promise<void> {
  // The stand may default to Russian; login and the suite use English selectors.
  await page.addInitScript(() => {
    localStorage.setItem('lang', 'en')
  })
  const loginPage = new LoginPage(page)
  await (await page.goto(`${PlatformURI}`))?.finished()
  await loginPage.login(user, password)
  const swp = new SelectWorkspacePage(page)
  await swp.selectWorkspace(PlatformWs)
  await page.waitForURL((url) => {
    return url.pathname === `/workbench/${PlatformWs}` || url.pathname.startsWith(`/workbench/${PlatformWs}/`)
  })
  await page.locator('div.antiPanel-navigator').waitFor({ state: 'visible' })
}

if (!existsSync(authFile)) {
  setup('auth user1', async ({ page }) => {
    await authenticate(page, PlatformUser, '1234')
    await setTestOptions(page)

    await page.context().storageState({ path: authFile })
  })
}

if (!existsSync(authFileSecond)) {
  setup('auth user2', async ({ page }) => {
    await authenticate(page, PlatformUserSecond, '1234')
    await setTestOptions(page)

    await page.context().storageState({ path: authFileSecond })
  })
}

if (!existsSync(authFileThird)) {
  setup('auth user3', async ({ page }) => {
    await authenticate(page, PlatformUserThird, '1234')
    await setTestOptions(page)

    await page.context().storageState({ path: authFileThird })
  })
}
