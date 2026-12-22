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

import task, {
  createStatusAtomic,
  statusMergeDomain,
  statusRenameDomain,
  type MergeStatusesResult,
  type StatusRenameOperation
} from '@hcengineering/task'
import tracker from '@hcengineering/tracker'
import { expect, test } from '../fixtures'
import { connectTracker, createIssue, findProjectByName, getProjectContext } from '../API/TrackerApi'
import { SettingsPage } from '../model/settings-page'
import { IssuesPage } from '../model/tracker/issues-page'
import { NewProjectPage } from '../model/tracker/new-project-page'
import { TrackerNavigationMenuPage } from '../model/tracker/tracker-navigation-menu-page'
import { ProjectWorkflowsPage, WorkflowPage } from '../model/workflow-page'
import { enableJsonProtocol } from '../rage-click/tx-frames'
import { createAccountAndWorkspace, generateId, generateTestData, setTestOptions } from '../utils'
import { generateProjectId } from './tracker.utils'

test('renaming built-in Backlog preserves the assigned workflow and the other project type', async ({ page }) => {
  const data = generateTestData()
  const { ws } = await createAccountAndWorkspace(page, page.request, data)
  await setTestOptions(page)
  await page.reload()

  const settings = new SettingsPage(page)
  const workflowPage = new WorkflowPage(page)
  const typeName = `Rename workflow ${generateId(4)}`
  const otherTypeName = `Keep Backlog ${generateId(4)}`
  const projectName = `Rename project ${generateId(4)}`
  const workflowName = 'Issue workflow'
  const transitionName = 'Backlog to Todo'
  const renamed = 'Backlog renamed'

  await settings.openProfileMenu()
  await settings.openSettings()
  await settings.createSpaceType(otherTypeName, 'Tracker')
  await settings.checkOpened(otherTypeName)
  await settings.createSpaceType(typeName, 'Tracker')
  await settings.checkOpened(typeName)
  await workflowPage.createWorkflow(workflowName)
  await workflowPage.openWorkflow(workflowName)
  await workflowPage.addTransition(transitionName, ['Backlog'], 'Todo')
  await expect(workflowPage.transitionRow(transitionName)).toBeVisible()

  await new IssuesPage(page).clickOnApplicationButton()
  const navigation = new TrackerNavigationMenuPage(page)
  await navigation.pressCreateProjectButton()
  const newProject = new NewProjectPage(page)
  await newProject.selectType(typeName)
  await newProject.inputTitle().fill(projectName)
  await newProject.inputIdentifier().fill(generateProjectId())
  await newProject.goToStep('workflow')
  await new ProjectWorkflowsPage(page).setWorkflow('Classic Issue', workflowName)
  await newProject.buttonCreateProject().click()
  await navigation.checkProjectExist(projectName)

  const { client } = await connectTracker(ws.workspaceUrl, data.userName)
  try {
    const project = await findProjectByName(client, projectName)
    if (project === undefined) throw new Error('Project not found')
    const context = await getProjectContext(client, project._id)
    expect(context.statuses.get('Backlog')).toBe(tracker.status.Backlog)
    const issue = await createIssue(client, context, { title: 'Issue in Backlog', status: tracker.status.Backlog })

    const prepared = (
      await client.domainRequest<{ operation?: StatusRenameOperation }>(statusRenameDomain, {
        projectType: project.type,
        source: tracker.status.Backlog,
        name: renamed,
        taskTypes: [context.taskType]
      })
    ).value?.operation
    expect(prepared).toBeDefined()
    await page.reload()
    await settings.openProfileMenu()
    await settings.openSettings()
    await settings.selectSpaceType(typeName, 'Tracker')
    await settings.openTaskType('Classic Issue')
    const replacement = settings.stateButton(renamed)
    await replacement.dragTo(settings.stateButton('Todo'))
    await expect(replacement.locator('xpath=../..').getByText('Backlog', { exact: true }).first()).toBeVisible()
    await settings.selectSpaceType(typeName, 'Tracker')
    await settings.projectStatusRow(renamed).click({ button: 'right' })
    const menuOpen = page.locator('button.ap-menuItem').getByText('Open', { exact: true })
    await expect(menuOpen).toBeVisible()
    await expect(page.locator('button.ap-menuItem').getByText('Delete', { exact: true })).toHaveCount(0)
    await menuOpen.click()
    await expect(settings.statusNameInput()).toHaveValue(renamed)
    await expect(settings.statusNameInput()).toBeDisabled()
    await expect(settings.statusEditorAside().getByPlaceholder('Description', { exact: true })).toBeDisabled()
    await settings.asideFooterButton('Retry').click()
    await expect(settings.statusEditorAside()).toBeHidden()
    await expect(settings.projectStatusRow(renamed)).toBeVisible()
    await expect(settings.projectStatusRow('Backlog')).toHaveCount(0)

    const renamedStatus = await client.findOne(tracker.class.IssueStatus, { name: renamed })
    if (renamedStatus === undefined) throw new Error('Renamed status not found')
    expect(renamedStatus._id).toBe(prepared?.target)
    expect((await client.findOne(tracker.class.Issue, { _id: issue }))?.status).toBe(renamedStatus._id)
    await workflowPage.openWorkflow(workflowName)
    const transition = workflowPage.transitionRow(transitionName)
    await expect(transition.getByText(renamed, { exact: true })).toBeVisible()
    await expect(transition.getByText('Todo', { exact: true })).toBeVisible()

    await settings.selectSpaceType(otherTypeName, 'Tracker')
    await expect(settings.projectStatusRow('Backlog')).toBeVisible()
    await expect(settings.projectStatusRow(renamed)).toHaveCount(0)
  } finally {
    await client.close()
  }
})

test('status rename validates the saved order instead of the temporary placement', async ({ page }) => {
  await enableJsonProtocol(page)
  const merge: { release?: (refuse?: boolean) => void } = {}
  const rollback = {
    hold: false,
    frames: [] as Array<() => void>,
    removeRequest: undefined as number | undefined,
    acknowledged: false
  }
  const align: { taskType?: string, release?: () => void, requestId?: number, acknowledged?: boolean } = {}
  await page.routeWebSocket(/.*/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      if (typeof message === 'string' && message.includes('"method":"hello"')) {
        const hello = JSON.parse(message)
        server.send(JSON.stringify({ ...hello, compression: false }))
        return
      }
      if (typeof message === 'string' && message.includes(statusMergeDomain)) {
        const request = JSON.parse(message)
        if (request.method === 'domainRequest' && request.params?.[0] === statusMergeDomain) {
          merge.release = (refuse) => {
            merge.release = undefined
            if (refuse === true) {
              request.params[1].target = 'status-rename-test-missing-target'
            }
            server.send(JSON.stringify(request))
          }
          return
        }
      }
      if (typeof message === 'string' && message.includes(statusRenameDomain)) {
        const request = JSON.parse(message)
        if (request.method === 'domainRequest' && request.params?.[1]?.cancel !== undefined) {
          rollback.removeRequest = request.id
        }
      }
      if (typeof message === 'string' && message.includes('core:class:Tx')) {
        const request = JSON.parse(message)
        if (request.method === 'tx') {
          const tx = request.params[0]
          if (
            align.requestId === undefined &&
            align.taskType !== undefined &&
            [tx, ...(tx.txes ?? [])].some(
              (item) => item.objectId === align.taskType && item.operations?.statuses !== undefined
            )
          ) {
            align.requestId = request.id
            align.release = () => {
              align.release = undefined
              server.send(message)
            }
            return
          }
        }
      }
      server.send(message)
    })
    server.onMessage((message) => {
      const body = message.toString()
      if (body.startsWith('{')) {
        const response = JSON.parse(body)
        if (response.id !== undefined) {
          if (response.id === rollback.removeRequest) rollback.acknowledged = true
          if (response.id === align.requestId) align.acknowledged = true
        } else if (rollback.hold && rollback.removeRequest !== undefined) {
          rollback.frames.push(() => {
            socket.send(message)
          })
          return
        }
      }
      socket.send(message)
    })
  })

  const data = generateTestData()
  const { ws } = await createAccountAndWorkspace(page, page.request, data)
  await setTestOptions(page)
  await page.reload()

  const settings = new SettingsPage(page)
  const typeName = `Rename validation ${generateId(4)}`
  await settings.openProfileMenu()
  await settings.openSettings()
  await settings.createSpaceType(typeName, 'Tracker')
  await settings.checkOpened(typeName)

  const { client } = await connectTracker(ws.workspaceUrl, data.userName)
  try {
    const type = await client.findOne(task.class.ProjectType, { name: typeName })
    if (type === undefined) throw new Error('Project type not found')
    const issueType = await client.findOne(task.class.TaskType, { parent: type._id, name: 'Classic Issue' })
    if (issueType === undefined) throw new Error('Task type not found')
    const backlog = await client.findOne(tracker.class.IssueStatus, {
      _id: { $in: issueType.statuses },
      name: 'Backlog'
    })
    if (backlog === undefined) throw new Error('Backlog status not found')
    const { id: queue } = await createStatusAtomic(
      client,
      type._id,
      tracker.class.IssueStatus,
      { name: 'Queued', category: backlog.category, ofAttribute: backlog.ofAttribute },
      [{ taskType: issueType._id, place: (statuses, id) => [...statuses, id] }]
    )
    await client.update(type, { statusOrder: [...issueType.statuses, queue] })

    const projectName = `Rename in use ${generateId(4)}`
    await new IssuesPage(page).clickOnApplicationButton()
    const navigation = new TrackerNavigationMenuPage(page)
    await navigation.pressCreateProjectButton()
    await new NewProjectPage(page).createNewProject({
      title: projectName,
      identifier: generateProjectId(),
      type: typeName
    })
    const project = await findProjectByName(client, projectName)
    if (project === undefined) throw new Error('Project not found')
    const context = await getProjectContext(client, project._id)
    const issueId = await createIssue(client, context, { title: 'Issue in Backlog', status: backlog._id })

    await settings.openProfileMenu()
    await settings.openSettings()
    await settings.selectSpaceType(typeName, 'Tracker')
    await settings.openTaskType('Classic Issue')
    await settings.checkState('Queued')

    const orderWarning = page.getByText('The status order differs from the project type', { exact: false })
    const duplicate = page.getByText('A status with this name already exists in this task type', { exact: false })
    const aside = settings.statusEditorAside()
    const refused = aside.getByRole('alert').filter({ hasText: 'The change was not applied' })
    const original = settings.stateButton('Backlog').filter({ has: page.getByText('Backlog', { exact: true }) })

    await settings.stateButton('Backlog').click()
    await settings.statusNameInput().fill('Queued')
    await expect(duplicate).toBeVisible()
    await expect(settings.asideFooterButton('Save')).toBeDisabled()
    await settings.statusNameInput().fill('Backlogg')
    await settings.asideFooterButton('Save').click()
    const confirmRename = page.getByRole('button', { name: 'Yes', exact: true })
    await confirmRename.click()
    await expect.poll(() => merge.release !== undefined).toBe(true)
    await expect(settings.stateButton('Backlogg')).toBeVisible()
    await expect(original).toBeVisible()
    const validationMessages = await Promise.all([
      aside.locator('.name-error').count(),
      orderWarning.count(),
      refused.count()
    ])
    expect(validationMessages).toEqual([0, 0, 0])
    await expect(settings.asideFooterButton('Saving...')).toBeDisabled()

    const temporary = await client.findOne(tracker.class.IssueStatus, { name: 'Backlogg' })
    const issue = await client.findOne(tracker.class.Issue, { _id: issueId })
    if (temporary === undefined || issue === undefined) throw new Error('Pending status or issue not found')
    await client.update(issue, { status: temporary._id })
    await client.update(issue, { status: backlog._id })

    // Let the server acknowledge rollback before its broadcasts reach the editor.
    rollback.hold = true
    merge.release?.(true)
    await expect.poll(() => rollback.acknowledged).toBe(true)
    expect(rollback.frames.length).toBeGreaterThan(0)
    await expect(settings.stateButton('Backlogg')).toBeVisible()
    await expect(settings.asideFooterButton('Saving...')).toBeDisabled()
    await expect(orderWarning).toHaveCount(0)
    await expect(refused).toBeHidden()
    rollback.hold = false
    rollback.frames.splice(0).forEach((deliver) => {
      deliver()
    })
    await expect(refused).toBeVisible()
    await expect(settings.stateButton('Backlogg')).toHaveCount(0)
    await expect(orderWarning).toHaveCount(0)
    expect(await client.findOne(tracker.class.IssueStatus, { _id: temporary._id })).toBeDefined()

    await settings.asideFooterButton('Save').click()
    await confirmRename.click()
    await expect.poll(() => merge.release !== undefined).toBe(true)
    merge.release?.()
    await expect(aside).toHaveCount(0)
    await expect(confirmRename).toHaveCount(0)
    await expect(original).toHaveCount(0)
    const currentIssue = await client.findOne(tracker.class.Issue, { _id: issueId })
    if (currentIssue === undefined) throw new Error('Issue not found after renaming')
    const renamedStatus = await client.findOne(tracker.class.IssueStatus, {
      name: 'Backlogg',
      _id: currentIssue.status
    })
    if (renamedStatus === undefined) throw new Error('Renamed status not found')
    expect(renamedStatus._id).not.toBe(temporary._id)
    await expect(orderWarning).toHaveCount(0)

    await settings.changeState('Backlogg', 'Backlog')

    // A real mismatch must still warn once there is no rename in progress.
    const updatedType = await client.findOne(task.class.ProjectType, { _id: type._id })
    const order = updatedType?.statusOrder
    if (updatedType === undefined || order === undefined) throw new Error('Project order not found')
    await client.update(updatedType, { statusOrder: [queue, ...order.filter((id) => id !== queue)] })
    await expect(orderWarning).toBeVisible()

    // The project-wide entry point uses the same panel and status-name validation.
    await settings.selectSpaceType(typeName, 'Tracker')
    await settings.projectStatusRow('Todo').click()
    await settings.statusNameInput().fill('Todo updated')
    await settings.asideFooterButton('Save').click()
    await expect.poll(() => merge.release !== undefined).toBe(true)
    await expect(settings.projectStatusRow('Todo updated')).toBeVisible()
    await expect(aside.locator('.name-error')).toHaveCount(0)
    await expect(refused).toBeHidden()
    merge.release?.(true)
    await expect(refused).toBeVisible()
    await expect(settings.statusNameInput()).toHaveValue('Todo updated')
    await expect(settings.projectStatusRow('Todo updated')).toHaveCount(0)
    await expect(settings.asideFooterButton('Save')).toBeEnabled()

    await settings.asideFooterButton('Save').click()
    await expect.poll(() => merge.release !== undefined).toBe(true)
    merge.release?.()
    await expect(aside).toHaveCount(0)
    await expect(settings.projectStatusRow('Todo')).toHaveCount(0)
    await expect(settings.projectStatusRow('Todo updated')).toBeVisible()

    // A concurrent merge can finish after the editor has submitted a status order based on the old list.
    await settings.openTaskType('Classic Issue')
    await expect(orderWarning).toBeVisible()
    const fixOrder = page.locator('.status-order-warning').getByRole('button', { name: 'Fix' })
    await fixOrder.click()
    await expect(orderWarning).toHaveCount(0)

    const currentProjectType = await client.findOne(task.class.ProjectType, { _id: type._id })
    if (currentProjectType?.statusOrder === undefined) throw new Error('Project order not found')
    await client.update(currentProjectType, {
      statusOrder: [renamedStatus._id, ...currentProjectType.statusOrder.filter((id) => id !== renamedStatus._id)]
    })
    await expect(orderWarning).toBeVisible()
    align.taskType = issueType._id
    await fixOrder.click()
    await expect.poll(() => align.release !== undefined).toBe(true)
    const result = await client.domainRequest<MergeStatusesResult>(statusMergeDomain, {
      projectType: type._id,
      target: queue,
      sources: [renamedStatus._id],
      taskTypes: [issueType._id]
    })
    expect(result.value?.ok).toBe(true)
    await expect(original).toHaveCount(0)
    align.release?.()
    await expect.poll(() => align.acknowledged).toBe(true)
    const finalTaskType = await client.findOne(task.class.TaskType, { _id: issueType._id })
    expect(finalTaskType?.statuses).toContain(queue)
    expect(finalTaskType?.statuses).not.toContain(renamedStatus._id)
  } finally {
    rollback.frames.splice(0).forEach((deliver) => {
      deliver()
    })
    align.release?.()
    merge.release?.()
    await client.close()
  }
})
