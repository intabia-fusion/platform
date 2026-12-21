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

import task, { createStatusAtomic, statusMergeDomain, type MergeStatusesResult } from '@hcengineering/task'
import tracker from '@hcengineering/tracker'
import { expect, test } from '../fixtures'
import { connectTracker, createIssue, findProjectByName, getProjectContext } from '../API/TrackerApi'
import { SettingsPage } from '../model/settings-page'
import { IssuesPage } from '../model/tracker/issues-page'
import { NewProjectPage } from '../model/tracker/new-project-page'
import { TrackerNavigationMenuPage } from '../model/tracker/tracker-navigation-menu-page'
import { enableJsonProtocol } from '../rage-click/tx-frames'
import { createAccountAndWorkspace, generateId, generateTestData, setTestOptions } from '../utils'
import { generateProjectId } from './tracker.utils'

test('status rename validates the saved order instead of the temporary placement', async ({ page }) => {
  await enableJsonProtocol(page)
  const merge: { release?: (refuse?: boolean) => void } = {}
  const rollback = {
    hold: false,
    ids: new Set<string>(),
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
      if (typeof message === 'string' && message.includes('core:class:Tx')) {
        const request = JSON.parse(message)
        if (request.method === 'tx') {
          const tx = request.params[0]
          if (rollback.hold) {
            rollback.ids.add(tx._id)
            if (tx._class === 'core:class:TxRemoveDoc') rollback.removeRequest = request.id
          }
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
        } else if (rollback.hold && [...rollback.ids].some((id) => body.includes(id))) {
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

    await settings.asideFooterButton('Save').click()
    await confirmRename.click()
    await expect.poll(() => merge.release !== undefined).toBe(true)
    merge.release?.()
    await expect(aside).toHaveCount(0)
    await expect(confirmRename).toHaveCount(0)
    await expect(original).toHaveCount(0)
    const renamedStatus = await client.findOne(tracker.class.IssueStatus, { name: 'Backlogg' })
    if (renamedStatus === undefined) throw new Error('Renamed status not found')
    expect((await client.findOne(tracker.class.Issue, { _id: issueId }))?.status).toBe(renamedStatus._id)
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
