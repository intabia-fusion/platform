import { expect, type Locator } from '@playwright/test'
import path from 'path'
import { readIssueIdentifier, readStoredCommentCount } from '../../API/TrackerApi'
import { createIssue, toTime } from '../../tracker/tracker.utils'
import { attachScreenshot, iterateLocator, PlatformURI } from '../../utils'
import { retry, retryIntervals, waitStable } from '../../retry'
import { CommonTrackerPage } from './common-tracker-page'
import { NewIssue } from './types'

const retryOptions = { intervals: retryIntervals, timeout: 60000 }
export class IssuesPage extends CommonTrackerPage {
  modelSelectorAll = (): Locator => this.page.locator('label[data-id="tab-all"]')
  issues = (): Locator => this.page.locator('.antiPanel-navigator').locator('text="Issues"')
  subIssues = (): Locator => this.page.locator('button:has-text("Add sub-issue")')
  newIssue = (): Locator => this.page.locator('#tracker-string-NewIssue')
  draftIssue = (): Locator => this.page.locator('#tracker-string-ResumeDraft')
  modelSelectorActive = (): Locator => this.page.locator('label[data-id="tab-active"]')
  modelSelectorBacklog = (): Locator => this.page.locator('label[data-id="tab-backlog"]')
  buttonCreateNewIssue = (): Locator => this.page.locator('#tracker-string-NewIssue, #tracker-string-ResumeDraft')
  inputPopupCreateNewIssueTitle = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] input[type="text"]')

  inputPopupCreateNewIssueDescription = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div.tiptap')

  buttonPopupCreateNewIssueProject = (): Locator => this.page.locator('[id="space\\.selector"]')
  buttonPopupCreateNewIssueStatus = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div#status-editor button')

  buttonPopupCreateNewIssuePriority = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div#priority-editor button')

  buttonPopupCreateNewIssueAssignee = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div#assignee-editor button')

  buttonPopupCreateNewIssueLabels = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] button span', { hasText: 'Labels' })

  buttonPopupCreateNewIssueComponent = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] button span[title="No component"]')

  buttonPopupCreateNewIssueEstimation = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div#estimation-editor button')

  buttonPopupCreateNewIssueMilestone = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div#milestone-editor button')

  buttonPopupCreateNewIssueDuedate = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div#duedate-editor button')

  inputPopupCreateNewIssueFile = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] input[type="file"]#file')

  textPopupCreateNewIssueFile = (): Locator => this.page.locator('.antiCard-attachments div.tile')
  // Matches the plain button and the split create/create-and-open one alike.
  buttonCreateIssue = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] button', { hasText: 'Create issue' })

  inputSearch = (): Locator => this.page.locator('input[placeholder="Search"]')
  linkSidebarAll = (): Locator => this.page.locator('a[href$="all-issues"]')
  linkSidebarMyIssue = (): Locator => this.page.locator('a[href$="my-issues"]')
  buttonClearFilers = (): Locator => this.page.getByRole('button', { name: 'Clear filters' })
  // Not the "Show more" row: it is a listGrid too, with no issue in it, and appears once a category outgrows its limit.
  issuesList = (): Locator => this.page.locator('div.listGrid:not(.showMore)')
  buttonPopupCreateNewIssueParent = (): Locator => this.page.locator('div#parentissue-editor button')
  buttonPopupCreateNewIssueTemplate = (): Locator =>
    this.page.locator('form[id="tracker:string:NewIssue"] div[class*="title"] > div > button')

  inputPopupAddAttachmentsFile = (): Locator => this.page.locator('div.popup-tooltip input#file')
  textPopupAddAttachmentsFile = (): Locator => this.page.locator('div.popup-tooltip div.item div.tile')
  buttonCollapsedCategories = (): Locator => this.page.locator('div.categoryHeader.collapsed')
  pupupTagsPopup = (): Locator => this.page.locator('.popup#TagsPopup')
  issueNotExist = (issueName: string): Locator => this.page.locator('tr', { hasText: issueName })
  issueListGrid = (): Locator => this.page.locator('div.listGrid')
  issueList = (): Locator => this.page.locator('div[class*="square"] > div')
  issueByName = (issueName: string): Locator => this.page.locator('a', { hasText: issueName })
  parentIssueLocator = (issueName: string): Locator =>
    this.issueByName(issueName).locator('xpath=../..').locator('div.root span.parent-label:first-child')

  priorityContainer = (baseLocator: Locator): Locator => baseLocator.locator('div.priority-container use')
  issueIdLocator = (issueLabel: string): Locator => this.page.locator(`span[title="${issueLabel}"].overflow-label`)
  issueAnchorById = (issueId: string): Locator =>
    this.page.locator(`div.listGrid div.flex-no-shrink a[href$="${issueId}"]`)

  issueAnchorByName = (issueName: string): Locator => this.page.locator('div.listGrid a', { hasText: issueName })
  rowWithText = (issueName: string): Locator => this.page.locator('div.row span', { hasText: issueName })

  commonAncestorForOperations = (issueName: string): Locator => this.rowWithText(issueName).locator('xpath=..')

  attachmentContentButton = (issueName: string): Locator =>
    this.commonAncestorForOperations(issueName).locator('a > button > div[slot="content"]')

  addAttachmentButton = (issueName: string): Locator =>
    this.commonAncestorForOperations(issueName).locator('a > button')

  attachmentTile = (filePath: string): Locator =>
    this.page.locator(`div.popup-tooltip div.item div.tile[title="${filePath}"]`)

  // The remove button of a tile shows on hover only.
  deleteAttachmentLink = (filePath: string): Locator => this.attachmentTile(filePath).locator('.remove button')

  commentButton = (issueName: string): Locator => this.commonAncestorForOperations(issueName).locator('button').first()
  commentCountLocator = (issueName: string): Locator =>
    this.commonAncestorForOperations(issueName).locator('button > div[slot="content"]').first()

  inProgressHeader = (): Locator => this.page.locator('.categoryHeader :text-is("In Progress")').first()
  backlogHeader = (): Locator => this.page.locator('.categoryHeader :text-is("Backlog")').first()
  todoHeader = (): Locator => this.page.locator('.categoryHeader :text-is("Todo")').first()
  doneHeader = (): Locator => this.page.locator('.categoryHeader :text-is("Done")').first()
  canceledHeader = (): Locator => this.page.locator('.categoryHeader :text-is("Canceled")').first()

  inProgressHeaderKanban = (): Locator => this.page.locator('.header :text-is("In Progress")').first()
  backlogHeaderKanban = (): Locator => this.page.locator('.header :text-is("Backlog")').first()
  todoHeaderKanban = (): Locator => this.page.locator('.header :text-is("Todo")').first()
  doneHeaderKanban = (): Locator => this.page.locator('.header :text-is("Done")').first()
  canceledHeaderKanban = (): Locator => this.page.locator('.header :text-is("Canceled")').first()

  myIssuesButton = (): Locator => this.page.locator('.antiPanel-navigator').locator('text="My issues"')
  assignedTab = (): Locator => this.page.locator('[data-id="tab-assigned"]')
  createdTab = (): Locator => this.page.locator('[data-id="tab-created"]')
  subscribedTab = (): Locator => this.page.locator('[data-id="tab-subscribed"]')
  issueListPanel = (): Locator => this.page.locator('.hulyComponent')
  notTrackButton = (): Locator =>
    this.page
      .locator('span.labelOnPanel', { hasText: 'Collaborators' })
      .locator('xpath=following-sibling::div[1]')
      .locator('button')

  selectPopup = (): Locator => this.page.locator('.selectPopup >> button:has-text("Appleseed John")')

  closePopup = async (): Promise<void> => {
    await this.page.locator('.selectPopup').press('Escape')
  }

  notificationTimeoutSetting = (timeout: string): Promise<void> => {
    return this.page.evaluate((timeout) => {
      localStorage.setItem('#platform.notification.timeout', timeout)
    }, timeout)
  }

  viewIssueButton = (): Locator => this.page.locator('text="View issue"')
  reportedTimeEditor = (): Locator => this.page.locator('#ReportedTimeEditor')
  addReportButton = (): Locator => this.page.locator('#ReportsPopupAddButton')
  closeButton = (): Locator => this.page.locator('#card-close')

  totalFooter = (): Locator => this.page.locator('.antiCard-content >> .footer')
  reportsPopupButton = (): Locator => this.page.locator('#ReportsPopupAddButton')
  createButton = (): Locator =>
    this.page.locator('form[id="tracker\\:string\\:TimeSpendReportAdd"] button:has-text("Create")')

  spentTimeInput = (): Locator => this.page.locator('form[id="tracker\\:string\\:TimeSpendReportAdd"] input').first()

  timeSpentReports = (): Locator => this.page.locator('[id="tracker:string:TimeSpendReports"]')
  addTimeReport = (): Locator => this.page.locator('text="Add time report"')
  issueName = (name: string): Locator => this.page.locator(`text="${name}"`)
  issuesButton = (): Locator => this.page.locator('.antiPanel-navigator').locator('text="Issues"')
  viewButton = (): Locator => this.page.locator('button[data-id="btn-viewOptions"]')
  orderingButton = (): Locator => this.page.locator('.ordering-primary button')
  modifiedDateMenuItem = (): Locator => this.page.locator('button.menu-item', { hasText: 'Modified date' })
  addTimeReportButton = (): Locator => this.page.locator('button:has-text("Add time report")')
  timeReportCreationArea = (): Locator =>
    this.page.locator('[id="tracker\\:string\\:TimeSpendReportAdd"] >> text=Add time report')

  issueEstimationContainer = (issueName: string): Locator =>
    this.issuesList()
      .filter({ has: this.page.locator('a', { hasText: issueName }) })
      .locator('.estimation-container.combined')

  estimationSpan = (): Locator => this.page.locator('.estimation-container >> span').first()
  okButton = (): Locator => this.page.getByRole('button', { name: 'Ok', exact: true })
  newIssueButton = (): Locator => this.page.locator('#tracker-string-NewIssue')
  issueNameInput = (): Locator => this.page.locator('#issue-name >> input')
  issueDescriptionInput = (): Locator => this.page.locator('#issue-description >> [contenteditable]')
  statusEditor = (): Locator => this.page.locator('#status-editor')
  todoButton = (): Locator => this.page.locator('button:has-text("Todo")')
  priorityEditor = (): Locator => this.page.locator('#priority-editor')
  urgentButton = (): Locator => this.page.locator('button:has-text("Urgent")')
  assigneeEditor = (): Locator => this.page.locator('#assignee-editor')
  appleseedJohnButton = (): Locator => this.page.locator('button.menu-item:has-text("Appleseed John")')
  estimationEditor = (): Locator => this.page.locator('#estimation-editor')
  dueDateButton = (): Locator => this.page.locator('button:has-text("Due date")')
  specificDay = (day: string): Locator =>
    this.page.locator(`.date-popup-container div.day:not(.wrongMonth) >> text=${day}`).first()

  inputTextPlaceholder = (): Locator => this.page.getByPlaceholder('Type text...')
  confirmInput = (): Locator => this.page.locator('.selectPopup button')

  async navigateToIssues (): Promise<void> {
    await this.page.click('text="Issues"')
    await this.page.keyboard.press('Escape')
  }

  async checkReportedTime (issueName: string, count: number): Promise<void> {
    await expect(this.issueEstimationContainer(issueName).locator('.label > .flex-no-shrink').nth(1)).toHaveText(
      await toTime(count)
    )
  }

  async createAndOpenIssue (name: string, assignee: string, status: string, taskType?: string): Promise<void> {
    try {
      await this.notificationTimeoutSetting('5000')
      await createIssue(this.page, { name, assignee, status, taskType })
      // The "Issue created" toast sometimes never shows (4 in 10 under 5 parallel repeats, the issue is
      // stored; cause unknown): open the issue by its link then.
      const toast = await this.viewIssueButton()
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false
        )
      if (toast) {
        await this.viewIssueButton().click()
      } else {
        let identifier: string | undefined
        await expect.poll(async () => (identifier = await readIssueIdentifier(name))).toBeDefined()
        const workspace = new URL(this.page.url()).pathname.split('/')[2]
        await this.page.goto(`${PlatformURI}/workbench/${workspace}/tracker/${identifier as string}`)
      }
    } finally {
      await this.notificationTimeoutSetting('0')
    }
  }

  async reportTime (time: number): Promise<void> {
    const expected = await toTime(time)
    let submitted = false
    // The dialog can close without persisting (OK lands over an unsaved form), leaving 0h - verify
    // and redo if not. Skip only once submitted; the editor can still show the previous total.
    await expect(async () => {
      if (submitted && (await this.reportedTimeEditor().innerText()).includes(expected)) return

      await this.reportedTimeEditor().click()
      await this.page.waitForSelector('text="Time spent reports"')
      await this.addReportButton().click()
      await this.page.waitForSelector('text="Add time report"')
      await expect(this.createButton()).toBeDisabled()
      await this.spentTimeInput().fill(`${time}`)
      await expect(this.createButton()).toBeEnabled()
      await this.createButton().click()
      submitted = true
      await this.page.waitForSelector('text="Add time report"', { state: 'detached', timeout: 15000 })
      await this.okButton().click()
      await expect(this.reportedTimeEditor()).toContainText(expected, { timeout: 5000 })
    }).toPass({ intervals: retryIntervals, timeout: 45000 })
  }

  async verifyPlannedTime (label: string): Promise<void> {
    await expect(this.page.locator('#ReportedTimeEditor')).toContainText(`+${label}`, { timeout: 20000 })
  }

  async verifyReportedTime (time: number): Promise<void> {
    // Assuming toTime is defined elsewhere
    await expect(this.page.locator('#ReportedTimeEditor')).toContainText(await toTime(time))
  }

  // A report entered by hand is time already spent, so it must not show up on the planned side.
  async verifyNoPlannedTime (): Promise<void> {
    await expect(this.page.locator('#ReportedTimeEditor span.content-dark-color')).toHaveCount(0)
  }

  // ACTIONS

  async clickOnReportedTimeEditor (): Promise<void> {
    await this.reportedTimeEditor().click()
  }

  async clickButtonCreateNewIssue (): Promise<void> {
    await this.buttonCreateNewIssue().click()
  }

  async clickButtonCreateIssue (): Promise<void> {
    try {
      await expect(this.buttonCreateIssue()).toBeEnabled({ timeout: 30000 })
    } catch {
      // `canSave` wants a title, a status, a task type and a loaded currentProject; a click on the
      // disabled button burns 30s naming none of them. No task type selector = no currentProject.
      const form = this.page.locator('form[id="tracker:string:NewIssue"]')
      const title = await this.inputPopupCreateNewIssueTitle()
        .inputValue()
        .catch(() => '<no input>')
      const hasKind = (await form.locator('[data-id="btnSelectTaskType"]').count()) > 0
      throw new Error(
        `"Create issue" stayed disabled: title="${title}", task type selector ${hasKind ? 'present' : 'missing - the project has not loaded'}`
      )
    }
    await this.buttonCreateIssue().click()
  }

  async clickOnIssues (): Promise<void> {
    await this.issues().click()
  }

  async clickOnSubIssues (): Promise<void> {
    await this.subIssues().click()
  }

  async clickOnNewIssue (): Promise<void> {
    await this.newIssue().click()
  }

  async clickOnDraftIssue (): Promise<void> {
    await this.draftIssue().click()
  }

  async navigateToMyIssues (): Promise<void> {
    await this.myIssuesButton().click()
  }

  async clickReportedTimeEditor (): Promise<void> {
    await this.reportedTimeEditor().click()
  }

  async waitForTimeSpentReports (): Promise<void> {
    await this.timeSpentReports().waitFor()
  }

  async clickAddReportButton (): Promise<void> {
    await this.addReportButton().click()
  }

  async waitForAddTimeReport (): Promise<void> {
    await this.addTimeReport().waitFor()
  }

  async fillSpentTime (time: number | string): Promise<void> {
    await this.spentTimeInput().fill(`${time}`)
  }

  async checkCreateButtonEnabled (): Promise<void> {
    await expect(this.createButton()).toBeEnabled()
  }

  async clickCreateButton (): Promise<void> {
    await this.createButton().click()
  }

  async clickCloseButton (): Promise<void> {
    await this.closeButton().click()
  }

  async clickIssues (): Promise<void> {
    await this.issuesButton().click()
  }

  async clickView (): Promise<void> {
    await this.viewButton().click()
  }

  async clickOrdering (): Promise<void> {
    await this.orderingButton().click()
  }

  async selectModifiedDate (): Promise<void> {
    await this.modifiedDateMenuItem().click()
  }

  async clickEstimationContainer (issueName: string): Promise<void> {
    await this.issueEstimationContainer(issueName).click()
  }

  async waitForEstimation (): Promise<void> {
    await this.page.waitForSelector('text="Estimation:"')
  }

  async clickAddTimeReport (): Promise<void> {
    await this.addTimeReportButton().click()
  }

  async waitForTimeReportAdd (): Promise<void> {
    await this.timeReportCreationArea().waitFor()
  }

  async expectCreateEnabled (): Promise<void> {
    await expect(this.createButton()).toBeEnabled()
  }

  async clickCreate (): Promise<void> {
    await this.createButton().click()
  }

  async clickOkButton (): Promise<void> {
    await this.okButton().click()
  }

  async checkEstimation (count: number): Promise<void> {
    // Assuming toTime is defined elsewhere
    await expect(this.estimationSpan()).toContainText(await toTime(count))
  }

  async clickNewIssue (): Promise<void> {
    await this.newIssueButton().click()
  }

  async clickAndFillIssueName (issueName: string): Promise<void> {
    await this.issueNameInput().click()
    await this.issueNameInput().fill(issueName)
  }

  async clickAndFillIssueDescription (issueDescription: string): Promise<void> {
    await this.issueDescriptionInput().click()
    await this.issueDescriptionInput().fill(issueDescription)
  }

  async selectStatus (): Promise<void> {
    await this.statusEditor().click()
    await this.todoButton().click()
  }

  async selectPriority (): Promise<void> {
    await this.priorityEditor().click()
    await this.urgentButton().click()
  }

  async clickAssignee (): Promise<void> {
    await this.assigneeEditor().click()
    await this.appleseedJohnButton().click()
  }

  async inputTextPlaceholderFill (text: string): Promise<void> {
    await this.inputTextPlaceholder().fill(text)
    await this.confirmInput().click()
  }

  async setEstimation (): Promise<void> {
    await this.estimationEditor().click()
  }

  async setDueDate (day: string): Promise<void> {
    await this.dueDateButton().click()
    await this.specificDay(day).click()
  }

  async pressEscapeTwice (): Promise<void> {
    await this.page.keyboard.press('Escape')
    await this.page.keyboard.press('Escape')
  }

  async checkIssuePresenceInTabs (issueName: string, presence: boolean): Promise<void> {
    const tabs = [this.assignedTab(), this.createdTab(), this.subscribedTab()]
    const checks = [false, true, true]

    for (let i = 0; i < tabs.length; i++) {
      await tabs[i].click()
      // The panel still holds the previous tab's rows for a moment, and the negative branch below
      // would pass against those. Wait for the list to settle rather than for a fixed 3s.
      await waitStable(async () => await this.issueListPanel().innerText(), { stableFor: 500, interval: 100 })
      if (presence === checks[i]) {
        await expect(this.issueListPanel()).toContainText(issueName)
      } else {
        await expect(this.issueListPanel()).not.toContainText(issueName)
      }
    }
  }

  async stopTrackingIssue (issueName: string): Promise<void> {
    await this.notTrackButton().click()
    await this.selectPopup().click()
    await this.page.waitForTimeout(100)
    await this.page.keyboard.press('Escape')
    await this.page.keyboard.press('Escape')
    await expect(this.issueList()).not.toContainText(issueName)
  }

  // ACTIONS

  async clickLinkSidebarAll (): Promise<void> {
    await this.linkSidebarAll().click()
  }

  async clickModelSelectorAll (): Promise<void> {
    await this.modelSelectorAll().click()
  }

  async clickMdelSelectorBacklog (): Promise<void> {
    await this.modelSelectorBacklog().click()
  }

  async clickModalSelectorActive (): Promise<void> {
    await this.modelSelectorActive().click()
  }

  async clickLinkSidebarMyIssue (): Promise<void> {
    await this.linkSidebarMyIssue().click()
  }

  async createNewIssue (data: NewIssue, closeNotification: boolean = false): Promise<void> {
    await this.buttonCreateNewIssue().click()
    await this.fillNewIssueForm(data)
    await this.clickButtonCreateIssue()
    if (closeNotification) {
      await this.closeNotification()
    }
    await attachScreenshot(`createdNewIssue-${data.title}.png`, this.page)
  }

  async fillNewIssueForm (data: NewIssue): Promise<void> {
    await this.inputPopupCreateNewIssueTitle().fill(data.title)
    await this.inputPopupCreateNewIssueDescription().fill(data.description)
    if (data.projectName != null) {
      await this.buttonPopupCreateNewIssueProject().click()
      await this.selectMenuItem(this.page, data.projectName)
    }
    if (data.status != null) {
      await this.buttonPopupCreateNewIssueStatus().click()
      await this.selectFromDropdown(this.page, data.status)
    }
    if (data.priority != null) {
      await this.buttonPopupCreateNewIssuePriority().click()
      await this.selectMenuItem(this.page, data.priority)
    }
    if (data.assignee != null) {
      await this.buttonPopupCreateNewIssueAssignee().click()
      await this.selectAssignee(this.page, data.assignee)
    }
    if (data.labels != null && data.createLabel != null) {
      await this.buttonPopupCreateNewIssueLabels().click()
      if (data.createLabel) {
        await this.pressCreateButtonSelectPopup(this.page)
        await this.addNewTagPopup(this.page, data.labels, 'Tag from createNewIssue')
        await this.pupupTagsPopup().press('Escape')
      } else {
        await this.checkFromDropdown(this.page, data.labels)
      }
    }
    if (data.component != null) {
      await this.buttonPopupCreateNewIssueComponent().click()
      await this.selectMenuItem(this.page, data.component)
    }
    if (data.estimation != null) {
      await this.buttonPopupCreateNewIssueEstimation().click()
      await this.fillEstimationPopup(this.page, data.estimation)
    }
    if (data.milestone != null) {
      await this.buttonPopupCreateNewIssueMilestone().click()
      await this.selectAssignee(this.page, data.milestone)
    }
    if (data.duedate != null) {
      await this.buttonPopupCreateNewIssueDuedate().click()
      let date = new Date()
      switch (data.duedate) {
        case 'yesterday':
          date.setDate(date.getDate() - 1)
          break
        case 'nextWeek':
          date.setDate(date.getDate() + 8)
          break
        case 'nextMonth':
          if (date.getMonth() === 11) {
            date = new Date(date.getFullYear() + 1, 0, date.getDate())
          } else {
            date = new Date(date.getFullYear(), date.getMonth() + 1, date.getDate())
          }
          break
      }
      await this.fillDatePopup(
        date.getDate().toString(),
        (date.getMonth() + 1).toString(),
        date.getFullYear().toString()
      )
    }
    if (data.filePath != null) {
      await this.attachFileToNewIssueForm(data.filePath)
    }
    if (data.parentIssue != null) {
      await this.buttonPopupCreateNewIssueParent().click()
      await this.selectMenuItem(this.page, data.parentIssue, true)
    }
  }

  async searchIssueByName (issueName: string): Promise<void> {
    await expect(async () => {
      // Short per-action timeouts: without them a stuck fill hangs until the test timeout and the
      // surrounding retry never gets a turn.
      await this.inputSearchIcon().click({ timeout: 5000 })
      await this.inputSearch().fill(issueName, { timeout: 5000 })
      const v = await this.inputSearch().inputValue()
      // Returning here left the list unfiltered and the caller then hunted its row among every
      // issue other specs had created - a click that can never resolve.
      if (v !== issueName) throw new Error(`search box holds "${v}", not "${issueName}"`)
      await this.inputSearch().press('Enter')
    }).toPass(retryOptions)
  }

  // The list re-renders as other specs touch issues and detaches the row mid-click; a short timeout
  // sends us back to a freshly resolved one.
  async openIssueByName (issueName: string): Promise<void> {
    // Inside the retry: a live update from another spec re-renders the list and collapses the
    // categories again, hiding the row that a single expand up front had just revealed.
    await retry(async () => {
      await this.expandCollapsedCategories()
      // A category renders its first 50 rows only, so on a stand nobody restored the issue can be
      // behind "Show more" - expanding the category alone never brings it into the DOM.
      const showMore = this.page.locator('div.listGrid.showMore')
      while ((await this.issueByName(issueName).count()) === 0 && (await showMore.count()) > 0) {
        await showMore.first().click({ timeout: 3000 })
      }
      await this.issueByName(issueName).click({ timeout: 5000 })
    })
  }

  async checkIssueNotExist (issueName: string): Promise<void> {
    await expect(this.issueNotExist(issueName)).toHaveCount(0)
  }

  async checkFilteredIssueExist (issueName: string): Promise<void> {
    await expect(this.linesFromList(issueName)).toHaveCount(1)
  }

  async checkFilteredIssueNotExist (issueName: string): Promise<void> {
    await expect(this.linesFromList(issueName)).toHaveCount(0)
  }

  async checkAllIssuesInStatus (statusId?: string, statusName?: string): Promise<void> {
    if (statusId === undefined) throw new Error(`Unknown status id ${statusId}`)

    // A just-applied filter leaves the list empty for a moment, and `iterateLocator` waits for a
    // stable count, not a non-empty one - an empty list reads as a filter that matched nothing.
    // A status with 20+ issues folds with no row in the DOM: expand in the same wait.
    await retry(async () => {
      await this.expandCollapsedCategories()
      await expect(this.issuesList().first(), `no issue row under the "${statusName}" filter`).toBeVisible({
        timeout: 3000
      })
    }, 15000)

    let checked = 0
    for await (const locator of iterateLocator(this.issuesList())) {
      const square = locator.locator('div[class*="square"] > div')
      // Rows scrolled out of the virtual list are not in the DOM - skip them, not a status mismatch.
      if ((await square.count()) === 0) continue
      await expect(square).toHaveAttribute('id', `${statusId}:${statusName}`)
      checked++
    }
    expect(checked, `every row under the "${statusName}" filter was out of the virtual list`).toBeGreaterThan(0)
  }

  async checkParentIssue (issueName: string, parentName: string): Promise<void> {
    await expect(this.parentIssueLocator(issueName)).toHaveText(parentName)
  }

  async doActionOnIssue (issueName: string, action: string): Promise<void> {
    await this.issueByName(issueName).click({ button: 'right' })
    await this.selectFromDropdown(this.page, action)
  }

  // Retried whole: the submenu opens on hover alone, and a nudge landing before the menu listens
  // leaves the caller filling a popup that is not there. Attribute editors sit in the Change submenu.
  async openSubmenuOnIssue (issueName: string, action: string): Promise<void> {
    await expect(async () => {
      // Each Escape closes one level of a half-opened menu
      for (let i = 0; i < 3 && (await this.page.locator('div.popup').count()) > 0; i++) {
        await this.page.keyboard.press('Escape')
      }
      await this.issueByName(issueName).click({ button: 'right' })
      await this.openSubmenu('Change')
      await expect(this.popupSpanLabel(action)).toBeVisible({ timeout: 3000 })
      await this.openSubmenu(action)
      await expect(this.page.locator('div.selectPopup')).toBeVisible({ timeout: 3000 })
    }).toPass({ intervals: retryIntervals, timeout: 20000 })
  }

  async checkAllIssuesByPriority (priorityName: string): Promise<void> {
    await expect(async () => {
      // The list re-renders while the filter settles: re-read the rows every attempt and give up on
      // a row that lost its icon quickly, or one stale row eats the whole retry budget.
      for (const row of await this.issuesList().all()) {
        const href = await this.priorityContainer(row).getAttribute('href', { timeout: 2000 })
        expect(href, { message: `Should contain ${priorityName} but it is ${href}` }).toContain(priorityName)
      }
    }).toPass({
      timeout: 15000
    })
  }

  async getIssueId (issueLabel: string, position: number = 0): Promise<string> {
    const id = await this.issueIdLocator(issueLabel).nth(position).textContent()
    return id?.trim() ?? ''
  }

  async getIssueIds (issueLabel: string): Promise<string[]> {
    return (await this.issueIdLocator(issueLabel).allTextContents()).map((id) => id.trim())
  }

  async openIssueById (issueId: string): Promise<void> {
    await this.issueAnchorById(issueId).click()
  }

  async checkIssuesCount (issueName: string, count: number, timeout?: number): Promise<void> {
    await expect(async () => {
      await expect(this.issueAnchorByName(issueName)).toHaveCount(count)
    }).toPass(retryOptions)
  }

  async selectTemplate (templateName: string): Promise<void> {
    await this.buttonPopupCreateNewIssueTemplate().click()
    await this.selectMenuItem(this.page, templateName)
  }

  async attachFileToNewIssueForm (filePath: string): Promise<void> {
    await this.inputPopupCreateNewIssueFile().setInputFiles(path.join(__dirname, `../../files/${filePath}`))
    await expect(this.textPopupCreateNewIssueFile().filter({ hasText: filePath })).toBeVisible()
  }

  async checkAttachmentsCount (issueName: string, count: string): Promise<void> {
    await expect(async () => {
      await expect(this.attachmentContentButton(issueName)).toHaveText(count)
    }).toPass(retryOptions)
  }

  // use:tooltip opens the list on mousemove, so hovering a button the cursor already rests on
  // can leave a closed tooltip closed. Park the pointer elsewhere first.
  private async hoverAttachmentButton (issueName: string): Promise<void> {
    await this.page.mouse.move(0, 0)
    await this.addAttachmentButton(issueName).hover()
    // The hover can leave the tooltip closed. Callers then block on an element inside it with no
    // timeout of their own, so their retry loop never gets a turn - fail here instead.
    await expect(this.page.locator('div.popup-tooltip')).toBeVisible({ timeout: 5000 })
  }

  async addAttachmentToIssue (issueName: string, filePath: string): Promise<void> {
    const uploaded = this.textPopupAddAttachmentsFile().filter({ hasText: filePath }).first()
    // Sending the file is not idempotent: a retried send attaches it twice and the name then
    // resolves to two nodes.
    await retry(async () => {
      await this.hoverAttachmentButton(issueName)
      if (await uploaded.isVisible()) return
      await this.inputPopupAddAttachmentsFile().setInputFiles(path.join(__dirname, `../../files/${filePath}`), {
        timeout: 5000
      })
    })
    // The tooltip can close on its own, so only re-opening and reading are retried.
    await retry(async () => {
      await this.hoverAttachmentButton(issueName)
      await expect(uploaded).toBeVisible({ timeout: 2000 })
    })
  }

  async deleteAttachmentToIssue (issueName: string, filePath: string): Promise<void> {
    const item = this.textPopupAddAttachmentsFile().filter({ hasText: filePath }).first()
    let clicked = false
    // Same hover tooltip as the check below, and it can stay closed - one closed tooltip failed the
    // whole test. Removing an attachment that is already gone is a no-op, so retry the pair.
    await retry(async () => {
      await this.hoverAttachmentButton(issueName)
      // Absent before any click means the list has not rendered yet, not that it is deleted.
      if (clicked && !(await item.isVisible())) return
      await expect(item).toBeVisible({ timeout: 5000 })
      await this.attachmentTile(filePath).hover()
      await this.deleteAttachmentLink(filePath).click()
      // A stored file asks before it goes.
      await this.pressYesForPopup(this.page)
      clicked = true
      await expect(item).toBeVisible({ visible: false })
    })
  }

  async checkCannotDeleteAttachmentToIssue (issueName: string, filePath: string): Promise<void> {
    await retry(async () => {
      await this.hoverAttachmentButton(issueName)
      await this.attachmentTile(filePath).hover()
      await expect(this.deleteAttachmentLink(filePath)).not.toBeVisible()
    })
  }

  // The attachment list is a hover tooltip on a DocNavLink; clicking it runs closeTooltip(), racing
  // the popup these helpers read - under load it can close on its own too. Re-hover each attempt.
  async checkAddAttachmentPopupContainsFile (issueName: string, filePath: string): Promise<void> {
    await expect(async () => {
      await this.hoverAttachmentButton(issueName)
      await expect(this.textPopupAddAttachmentsFile().filter({ hasText: filePath }).first()).toBeVisible({
        timeout: 5000
      })
    }).toPass({ intervals: retryIntervals, timeout: 30000 })
  }

  async checkCommentsCount (issueName: string, count: string): Promise<void> {
    try {
      await expect(this.commentCountLocator(issueName)).toHaveText(count)
    } catch {
      // issue.comments has drifted from the database before. The popup queries the messages
      // themselves, so it says whether the server or the client copy is wrong.
      const shown = await this.commentCountLocator(issueName)
        .textContent({ timeout: 5000 })
        .catch(() => '<absent>')
      await this.openCommentPopupForIssueByName(issueName)
      const real = await this.page.locator('div[class*="commentPopup"] div.messages > div.item').count()
      // Says whether the stored counter drifted or only the browser copy did.
      const stored = await readStoredCommentCount(issueName).catch((err) => `unreadable (${err?.message ?? err})`)
      throw new Error(
        `comment counter is "${shown}", expected "${count}", popup lists ${real} messages, stored ${String(stored)}`
      )
    }
  }

  // The row re-renders when its comment counter arrives and takes the popup anchored to it with it,
  // so the popup can vanish mid-upload. Retried until it is on screen and stays.
  async openCommentPopupForIssueByName (issueName: string): Promise<void> {
    const popup = this.page.locator('div[class*="commentPopup"]')
    await retry(async () => {
      if ((await popup.count()) === 0) {
        await this.commentButton(issueName).click({ timeout: 5000 })
      }
      await expect(popup).toBeVisible({ timeout: 3000 })
      await this.page.waitForTimeout(300)
      await expect(popup).toBeVisible({ timeout: 2000 })
    })
  }

  async verifyCategoryHeadersVisibility (): Promise<void> {
    await expect(this.inProgressHeader()).toBeVisible()
    await expect(this.backlogHeader()).toBeVisible()
    await expect(this.todoHeader()).toBeVisible()
    await expect(this.doneHeader()).toBeVisible()
    await expect(this.canceledHeader()).toBeVisible()
  }

  async verifyCategoryHeadersVisibilityKanban (): Promise<void> {
    await expect(this.inProgressHeaderKanban()).toBeVisible()
    await expect(this.backlogHeaderKanban()).toBeVisible()
    await expect(this.todoHeaderKanban()).toBeVisible()
    await expect(this.doneHeaderKanban()).toBeVisible()
    await expect(this.canceledHeaderKanban()).toBeVisible()
  }

  async verifyCategoryHeadersHidden (): Promise<void> {
    await expect(this.inProgressHeader()).toHaveCount(0)
    await expect(this.backlogHeader()).toHaveCount(0)
    await expect(this.todoHeader()).toHaveCount(0)
    await expect(this.doneHeader()).toHaveCount(0)
    await expect(this.canceledHeader()).toHaveCount(0)
  }

  async verifyCategoryHeadersHiddenKanban (): Promise<void> {
    await expect(this.inProgressHeaderKanban()).toHaveCount(0)
    await expect(this.backlogHeaderKanban()).toHaveCount(0)
    await expect(this.todoHeaderKanban()).toHaveCount(0)
    await expect(this.doneHeaderKanban()).toHaveCount(0)
    await expect(this.canceledHeaderKanban()).toHaveCount(0)
  }

  async openAllCategories (): Promise<void> {
    for await (const category of iterateLocator(this.buttonCollapsedCategories())) {
      await category.click()
    }
  }

  async checkTotalFooter (expectedTotal: number): Promise<void> {
    await expect(this.totalFooter()).toContainText(`Total: ${expectedTotal}`)
  }

  async checkCreateButtonDisabled (): Promise<void> {
    await expect(this.createButton()).toBeDisabled()
  }
}
