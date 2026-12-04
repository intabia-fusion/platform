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

import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const base = process.env.SELFHOST_BASE_URL ?? 'http://localhost:8083'
const mail = process.env.SELFHOST_MAILPIT_URL ?? 'http://localhost:8025'
const email = process.env.SELFHOST_ADMIN_EMAIL ?? 'admin@selfhost'
const adminPassword = process.env.SELFHOST_ADMIN_PASSWORD ?? '1234'
const billingEmail = process.env.SELFHOST_BILLING_EMAIL ?? 'billing@selfhost.test'
const billingPassword = process.env.SELFHOST_BILLING_PASSWORD ?? 'billing-password'
const ownerEmail = process.env.SELFHOST_OWNER_EMAIL ?? 'owner@selfhost.test'
const password = process.env.SELFHOST_OWNER_PASSWORD ?? '1234'
const edition = process.env.SELFHOST_EDITION ?? 'Community'
const useOtp = process.env.SELFHOST_USE_OTP === 'true'
const maxUsers = Number(process.env.SELFHOST_MAX_USERS ?? '10')
const run = Date.now().toString()

type Message = { ID: string; To: Array<{ Address: string }> }

async function messages(request: APIRequestContext): Promise<Message[]> {
  const response = await request.get(`${mail}/api/v1/messages?limit=500`)
  expect(response.ok()).toBeTruthy()
  return (await response.json()).messages ?? []
}

async function codeAfter(
  request: APIRequestContext,
  before: Message[],
  recipient: string,
  admin = false
): Promise<string> {
  const seen = new Set(before.map((m) => m.ID))
  let code = ''
  await expect
    .poll(
      async () => {
        for (const message of await messages(request)) {
          if (seen.has(message.ID) || !message.To.some((to) => to.Address.toLowerCase() === recipient.toLowerCase()))
            continue
          const response = await request.get(`${mail}/api/v1/message/${message.ID}`)
          const body = await response.json()
          if (admin && body.Subject !== 'Confirmation code for an administrator action') continue
          code = `${body.Subject ?? ''}\n${body.Text ?? ''}`.match(/\b\d{6}\b/)?.[0] ?? ''
          if (code !== '') return code
        }
        return ''
      },
      { timeout: 30000 }
    )
    .not.toBe('')
  return code
}

async function confirmAdmin(page: Page, request: APIRequestContext, before: Message[]): Promise<void> {
  await page.getByPlaceholder('Code').fill(await codeAfter(request, before, email, true))
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
}

async function loginAdmin(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('lang', 'en'))
  await page.goto('/admin')
  await page.getByTestId('admin-login-email').locator('input').fill(email)
  await page.getByTestId('admin-login-password').locator('input').fill(adminPassword)
  await page.getByTestId('admin-login-submit').locator('button').click()
  await expect(page.locator('[data-id="tab-accounts"]')).toBeVisible()
}

async function createAccount(page: Page, request: APIRequestContext, address: string, blocked: boolean): Promise<void> {
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  const dialog = page.locator('form').filter({ has: page.getByTestId('create-account-fields') })
  await dialog.getByPlaceholder('Email', { exact: true }).fill(address)
  await dialog.getByPlaceholder('First name').fill('Selfhost')
  await dialog.getByPlaceholder('Last name').fill('Test')
  await dialog.getByPlaceholder('Password', { exact: true }).fill(password)
  if (blocked) {
    await dialog.getByText('Create inactive account').click()
    await dialog.getByTestId('create-account-add').locator('button').click()
    await expect(dialog.getByTestId('create-account-row')).toContainText(address)
  }
  const before = await messages(request)
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await confirmAdmin(page, request, before)
  await expect(dialog).toBeHidden()
}

async function loginReadonly(request: APIRequestContext, address: string): Promise<boolean> {
  const login = await request.post(`${base}/_account/`, {
    data: { method: 'login', params: { email: address, password } }
  })
  const token = (await login.json()).result?.token
  expect(token, `login token for ${address}`).toBeTruthy()
  const info = await request.post(`${base}/_account/`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { method: 'getLoginWithWorkspaceInfo', params: {} }
  })
  const result = (await info.json()).result
  expect(result, `getLoginWithWorkspaceInfo result for ${address}`).toBeTruthy()
  return result.readonly === true
}

for (const [role, address, secret] of [
  ['admin', email, adminPassword],
  ['billing', billingEmail, billingPassword]
]) {
  for (const method of ['password', 'OTP']) {
    test(`${role} signs in to admin using ${method} without an account`, async ({ page, request }) => {
      await page.addInitScript(() => localStorage.setItem('lang', 'en'))
      await page.goto('/admin')
      await page.getByTestId('admin-login-email').locator('input').fill(address)
      if (method === 'password') {
        await page.getByTestId('admin-login-password').locator('input').fill(secret)
        await page.getByTestId('admin-login-submit').locator('button').click()
      } else {
        const before = await messages(request)
        await page.getByTestId('admin-login-send-code').locator('button').click()
        await page
          .getByTestId('admin-login-code')
          .locator('input')
          .fill(await codeAfter(request, before, address))
        await page.getByTestId('admin-login-confirm-code').locator('button').click()
      }
      await expect(page.getByTestId('admin-login-email')).toHaveCount(0)
      const ordinaryLogin = await request.post(`${base}/_account/`, {
        data: { method: 'login', params: { email: address, password: secret } }
      })
      expect((await ordinaryLogin.json()).result?.token).toBeUndefined()
      const adminInfo = await page.request.post(`${base}/_account/`, {
        data: { method: 'getAdminLoginInfo', params: {} }
      })
      const adminToken = (await adminInfo.json()).result?.token
      expect(adminToken).toBeTruthy()
      const adminWorkspaces = await page.request.post(`${base}/_account/`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { method: 'listWorkspacesPaged', params: {} }
      })
      expect((await adminWorkspaces.json()).result?.workspaces).toBeInstanceOf(Array)
      const workspaces = await page.request.post(`${base}/_account/`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { method: 'getUserWorkspaces', params: {} }
      })
      expect((await workspaces.json()).error?.code).toBe('platform:status:Forbidden')
      if (role === 'billing') {
        const create = await page.request.post(`${base}/_account/`, {
          headers: { Authorization: `Bearer ${adminToken}` },
          data: {
            method: 'adminCreateAccount',
            params: {
              accounts: [
                { email: `billing-create-${run}@selfhost.test`, password, firstName: 'Test', lastName: 'Test' }
              ],
              otpCode: ''
            }
          }
        })
        expect((await create.json()).error?.code).toBe('platform:status:Forbidden')
      }
    })
  }
}

test('closed registration and unknown email do not create accounts or send OTP', async ({ page, request }) => {
  const unknown = `unknown-${run}@selfhost.test`
  await page.goto('/login/signup')
  await expect(page).toHaveURL(/\/login\/login/)
  await expect(page.getByRole('link', { name: 'Sign Up' })).toHaveCount(0)
  const before = await messages(request)
  const otp = await request.post(`${base}/_account/`, {
    data: { method: 'requestEmailOtp', params: { email: unknown, consent: { personalData: true, rules: true } } }
  })
  if (useOtp) {
    expect(otp.status()).toBe(200)
    expect((await otp.json()).result).toMatchObject({ sent: true })
  } else {
    expect(otp.status()).toBe(400)
    expect((await otp.json()).error).toMatchObject({
      code: 'platform:status:UnknownMethod',
      params: { method: 'requestEmailOtp' }
    })
  }
  await page.waitForTimeout(3000)
  expect(
    (await messages(request)).filter(
      (m) => !before.some((old) => old.ID === m.ID) && m.To.some((to) => to.Address === unknown)
    )
  ).toHaveLength(0)
  const signup = await request.post(`${base}/_account/`, {
    data: { method: 'signUp', params: { email: unknown, password, firstName: 'Test', lastName: 'User' } }
  })
  expect(signup.status()).toBe(400)
  expect((await signup.json()).error).toMatchObject({
    code: 'platform:status:UnknownMethod',
    params: { method: 'signUp' }
  })
})

test('admin controls active seats and self-host hides payment controls', async ({ page, request, browser }) => {
  expect(['Community', 'Corporate']).toContain(edition)
  expect(Number.isInteger(maxUsers) && maxUsers > 0).toBeTruthy()
  await loginAdmin(page)
  await expect(page.locator('[data-id="tab-payments"]')).toHaveCount(0)
  await expect(page.locator('[data-id="tab-billing"]')).toHaveCount(0)
  const direct = await page.context().newPage()
  await direct.goto('/admin/payments')
  await expect(direct.locator('[data-id="tab-general"]')).toBeVisible()
  await expect(direct.locator('[data-id="tab-payments"]')).toHaveCount(0)
  await expect(direct.getByText('Journal', { exact: true })).toHaveCount(0)
  await direct.goto('/admin/billing')
  await expect(direct.locator('[data-id="tab-general"]')).toBeVisible()
  await expect(direct.locator('[data-id="tab-billing"]')).toHaveCount(0)
  await direct.close()
  await page.locator('[data-id="tab-accounts"]').click()
  const counter = page.getByText(/Active accounts \/ editing seats:/)
  await expect(counter).toContainText(`/ ${maxUsers}`)
  const initial = Number((await counter.innerText()).match(/:\s*(\d+)/)?.[1])
  expect(initial, 'fresh self-host stand starts with the owner seat').toBe(1)
  for (let i = initial; i < maxUsers; i++) {
    await createAccount(page, request, `seat-${run}-${i}@selfhost.test`, false)
    await expect(counter).toContainText(`${i + 1} / ${maxUsers}`)
    expect(
      await loginReadonly(request, `seat-${run}-${i}@selfhost.test`),
      `seat ${i} below the limit must be writable`
    ).toBe(false)
  }
  const inactive = `inactive-${run}@selfhost.test`
  await createAccount(page, request, inactive, true)
  await expect(counter).toContainText(`${maxUsers} / ${maxUsers}`)
  const overflow = `over-limit-${run}@selfhost.test`
  await createAccount(page, request, overflow, false)
  await expect(counter).toContainText(`${maxUsers + 1} / ${maxUsers}`)
  expect(await loginReadonly(request, overflow), 'account over the limit must be read-only').toBe(true)
  const search = page.locator('[data-testid="account-search-container"] input')
  await search.fill(overflow)
  await page.keyboard.press('Enter')
  const overflowRow = page.locator('tr', { hasText: overflow })
  await expect(overflowRow.getByText('Read-only', { exact: true })).toBeVisible()
  const firstSeat = `seat-${run}-${initial}@selfhost.test`
  await search.fill(firstSeat)
  await page.keyboard.press('Enter')
  const firstSeatRow = page.locator('tr', { hasText: firstSeat })
  await expect(firstSeatRow.getByText('Can edit', { exact: true })).toBeVisible()
  await firstSeatRow.getByRole('button', { name: 'Details' }).click()
  const beforeBlock = await messages(request)
  await page.getByRole('button', { name: 'Block', exact: true }).click()
  await confirmAdmin(page, request, beforeBlock)
  await expect(page.getByRole('button', { name: 'Unblock', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await search.fill(overflow)
  await page.keyboard.press('Enter')
  await expect(overflowRow.getByText('Can edit', { exact: true })).toBeVisible()
  await expect(counter).toContainText(`${maxUsers} / ${maxUsers}`)
  await search.fill(inactive)
  await page.keyboard.press('Enter')
  await page.locator('tr', { hasText: inactive }).getByRole('button', { name: 'Details' }).click()
  const beforeUnblock = await messages(request)
  await page.getByRole('button', { name: 'Unblock', exact: true }).click()
  await confirmAdmin(page, request, beforeUnblock)
  await expect(page.getByRole('button', { name: 'Block', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  const inactiveRow = page.locator('tr', { hasText: inactive })
  await expect(inactiveRow.getByText('Can edit', { exact: true })).toBeVisible()
  await expect(counter).toContainText(`${maxUsers + 1} / ${maxUsers}`)
  await search.fill(overflow)
  await page.keyboard.press('Enter')
  await expect(overflowRow.getByText('Read-only', { exact: true })).toBeVisible()
  const login = await request.post(`${base}/_account/`, {
    data: { method: 'login', params: { email: inactive, password } }
  })
  const userToken = (await login.json()).result?.token
  expect(userToken).toBeTruthy()
  const userLicense = await request.post(`${base}/_account/`, {
    headers: { Authorization: `Bearer ${userToken}` },
    data: { method: 'getLicenseInfo', params: { includeActiveUsers: true } }
  })
  expect((await userLicense.json()).result?.activeUsers).toBeUndefined()
  await page.locator('[data-id="tab-workspaces"]').click()
  await expect(page.getByText('Trialing only')).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: 'Plan', exact: true })).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: 'selfhost-ws' })
  await row.locator('td').first().locator('button').last().click()
  const details = page.locator('form.antiDialog')
  await expect(details).toBeVisible()
  await expect(details.getByText('Create subscription')).toHaveCount(0)
  await expect(details.getByText('No subscriptions found')).toHaveCount(0)
  const userContext = await browser.newContext({ baseURL: base })
  const userPage = await userContext.newPage()
  await userPage.addInitScript(() => localStorage.setItem('lang', 'en'))
  await userPage.goto('/login/login-password')
  await userPage.locator('input[name=email]').fill(ownerEmail)
  await userPage.locator('input[name=current-password]').fill(password)
  await userPage.getByRole('button', { name: 'Log In' }).click()
  const workspace = userPage
    .locator('div[class*="workspace"]')
    .filter({ has: userPage.getByText('selfhost-ws', { exact: true }) })
    .first()
  await expect(workspace).toBeVisible()
  await expect(userPage.getByText('Trial edition', { exact: true })).toHaveCount(0)
  await expect(userPage.getByText('Community edition', { exact: true })).toHaveCount(0)
  await workspace.click()
  await userPage.waitForURL(/\/workbench\/selfhost-ws(?:\/|$)/)
  await userPage.goto('/workbench/selfhost-ws/setting/setting/billing/subscriptions')
  await expect(userPage.locator('[data-id="installationEdition"]')).toHaveText(
    edition === 'Community' ? 'Community edition' : edition
  )
  await expect(userPage.locator('[data-id="billingLimitsIndicator"]')).toHaveCount(0)
  await expect(userPage.locator('[data-id="currentTierName"]')).toHaveCount(0)
  await expect(userPage.getByText('Subscriptions', { exact: true })).toHaveCount(0)
  await expect(userPage.getByText('Upgrade Plan', { exact: true })).toHaveCount(0)
  await expect(userPage.locator('[data-id^="planCard-"]')).toHaveCount(0)
  await expect(userPage.getByText('Purchase history')).toHaveCount(0)
  await expect(userPage.getByText('Active accounts / editing seats')).toHaveCount(0)
  await userContext.close()
})
