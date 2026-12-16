import { expect, Page, Locator } from '@playwright/test'
import { getOtpCode } from '../../API/AccountDb'
import { retryIntervals } from '../../retry'

export class UserProfilePage {
  private readonly page: Page

  // Locators using lambda functions
  profileButton = (): Locator => this.page.locator('#profile-button')
  locationInput = (): Locator => this.page.locator('[placeholder="Location"]')
  phoneContactInput = (): Locator => this.page.locator('.search')
  phonePopupButton = (): Locator => this.page.locator('.popup button:has-text("Phone")')
  applyChangesButton = (): Locator => this.page.locator('.editor-container button:nth-child(3)')
  addSocialLinksButton = (): Locator => this.page.locator('[id="presentation:string:AddSocialLinks"]')
  selectProfile = (name: string): Locator => this.page.locator(`text=${name}`)
  leaveWorkspaceButton = (): Locator => this.page.getByRole('button', { name: 'Leave workspace' })
  leaveWorkspaceCancelButton = (): Locator => this.page.getByRole('button', { name: 'Cancel' })
  leaveWorkspaceConfirmButton = (): Locator => this.page.getByRole('button', { name: 'Ok', exact: true })
  accountDissabledMessage = (): Locator => this.page.getByRole('heading')
  changeAccount = (): Locator => this.page.getByRole('link', { name: 'Change account' })
  // exact: the project settings gear of the tracker is also a "... settings" button
  settings = (): Locator => this.page.getByRole('button', { name: 'Settings', exact: true })
  configure = (): Locator => this.page.getByRole('button', { name: 'Configure' })
  accountSettings = (): Locator => this.page.getByRole('button', { name: 'Account settings' })
  userAvatarMenu = (): Locator => this.page.locator('.mr-8 > .cursor-pointer')
  savaAvatarButton = (): Locator => this.page.getByRole('button', { name: 'Save' }).nth(1)
  selectWorkspace = (): Locator => this.page.getByRole('button', { name: 'Select workspace' })
  signOutButton = (): Locator => this.page.getByRole('button', { name: 'Sign out' })
  notificationsButton = (): Locator => this.page.getByRole('button', { name: 'Notifications' })

  recruitingCardLocator = (): Locator => this.page.locator('.cardBox', { hasText: 'Recruiting' })
  emailCardLocator = (): Locator => this.page.locator('.cardBox', { hasText: 'Email' })

  constructor (page: Page) {
    this.page = page
  }

  async gotoProfile (workspaceUrl: string): Promise<void> {
    const response = await this.page.goto(workspaceUrl)
    if (response === null || response === undefined) {
      throw new Error(`Failed to navigate to ${workspaceUrl}`)
    }
    await response.finished()
  }

  async openProfileMenu (): Promise<void> {
    await expect(this.profileButton()).toBeVisible()
    await this.profileButton().click()
  }

  async clickSelectWorkspace (): Promise<void> {
    await this.selectWorkspace().click()
  }

  async clickSettings (): Promise<void> {
    // The profile menu re-renders while it loads and can drop the item mid-click, or close outright.
    await expect(async () => {
      if ((await this.settings().count()) === 0) await this.openProfileMenu()
      await this.settings().click({ timeout: 5000 })
    }).toPass({ intervals: retryIntervals, timeout: 30000 })
  }

  async clickConfigure (): Promise<void> {
    await this.configure().click()
  }

  async enableRecruiting (): Promise<void> {
    await this.recruitingCardLocator().getByRole('button', { name: 'Enable' }).click()
  }

  async enableEmail (): Promise<void> {
    await this.emailCardLocator().getByRole('button', { name: 'Enable' }).click()
  }

  async clickAccountSettings (): Promise<void> {
    await this.accountSettings().click()
  }

  async openUserAvatarMenu (): Promise<void> {
    await this.userAvatarMenu().click()
  }

  async clickSavaAvatarButton (): Promise<void> {
    await this.savaAvatarButton().click()
  }

  async clickChangeAccount (): Promise<void> {
    await this.changeAccount().click()
  }

  async clickLeaveWorkspaceButton (): Promise<void> {
    await this.leaveWorkspaceButton().click()
  }

  async clickLeaveWorkspaceConfirmButton (): Promise<void> {
    await this.leaveWorkspaceConfirmButton().click()
  }

  async clickLeaveWorkspaceCancelButton (): Promise<void> {
    await this.leaveWorkspaceCancelButton().click()
  }

  async selectProfileByName (name: string): Promise<void> {
    await this.selectProfile(name).click()
    await this.page.waitForTimeout(1000)
  }

  async verifyProfilePageUrl (expectedUrl: string): Promise<void> {
    await expect(this.page).toHaveURL(expectedUrl)
  }

  async updateLocation (newLocation: string): Promise<void> {
    await this.locationInput().click()
    await this.locationInput().fill(newLocation)
  }

  async clickOnNotificationsButton (): Promise<void> {
    await this.notificationsButton().click()
  }

  async resetPassword (email: string, newPassword: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Password', exact: true }).click()
    await this.setPassword(email, newPassword, 'Reset password')
  }

  async setPassword (email: string, newPassword: string, action: 'Create password' | 'Reset password'): Promise<void> {
    await this.page.getByRole('button', { name: action, exact: true }).click()
    const dialog = this.page.getByRole('dialog', { name: action, exact: true })
    await expect(dialog).toContainText(email)
    await dialog.getByRole('button', { name: 'Send code', exact: true }).click()
    const group = dialog.getByRole('group', { name: 'Enter code' })
    const digits = group.getByRole('textbox')
    await expect(digits).toHaveCount(6)
    const confirm = dialog.getByRole('button', { name: 'Confirm', exact: true })
    const width = await group.evaluate((el) => el.getBoundingClientRect().width)
    const span = await digits.evaluateAll(
      (cells) => cells[5].getBoundingClientRect().right - cells[0].getBoundingClientRect().left
    )
    expect(span).toBeCloseTo(width, 0)
    expect(await confirm.evaluate((el) => el.getBoundingClientRect().width)).toBeCloseTo(width, 0)
    await expect(dialog.getByRole('status')).toContainText(email)
    await digits.first().fill(await getOtpCode(email, 10000, 'password'))
    await confirm.click()
    const save = dialog.getByRole('button', { name: 'Save', exact: true })
    await dialog.locator('input[name="password"]').fill(newPassword)
    await expect(save).toBeDisabled()
    await dialog.locator('input[name="password2"]').fill(newPassword)
    await save.click()
    await expect(dialog).toBeHidden()
    if (action === 'Create password') {
      await expect(this.page.getByRole('button', { name: 'Reset password', exact: true })).toBeVisible()
      await expect(this.page.getByText('Password created', { exact: true })).toHaveCount(0)
    } else {
      await expect(this.page.getByRole('status').filter({ hasText: 'Password updated' })).toBeVisible()
    }
  }

  async clickOnSignOutButton (): Promise<void> {
    await this.signOutButton().click()
  }

  async addOrEditPhone (): Promise<void> {
    if ((await this.phoneContactInput().count()) === 0) {
      await this.addSocialLinksButton().click()
      await this.phonePopupButton().click()
    } else {
      await this.phoneContactInput().click()
    }
    await this.phoneContactInput().fill('+1 555 333 7777')
  }

  async applyChanges (): Promise<void> {
    await this.applyChangesButton().click()
  }

  async checkIfAccountIsDisabled (): Promise<void> {
    await expect(this.accountDissabledMessage()).toContainText('Account is disabled')
  }
}
