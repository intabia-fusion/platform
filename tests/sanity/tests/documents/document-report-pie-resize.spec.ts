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
import { createRestTxOperations } from '@hcengineering/api-client'
import { IssuePriority } from '@hcengineering/tracker'
import { enterWorkspace, expect, test } from '../fixtures'
import { createIssue, getProjectContext } from '../API/TrackerApi'
import { DocumentsPage } from '../model/documents/documents-page'
import { DocumentContentPage } from '../model/documents/document-content-page'
import { generateId } from '../utils'

test('resizing a pie enlarges its painted chart and legend', async ({ page, sharedWorkspace }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 1600 })
  const workspace = await sharedWorkspace()
  if (workspace.ws.token === undefined) throw new Error('Workspace token missing')
  const client = await createRestTxOperations(workspace.ws.endpoint, workspace.ws.workspace, workspace.ws.token)
  const context = await getProjectContext(client)
  const prefix = `pie-size-${generateId()}`
  await createIssue(client, context, { title: `${prefix} one`, status: 'Backlog', priority: IssuePriority.High })
  await createIssue(client, context, { title: `${prefix} two`, status: 'Backlog', priority: IssuePriority.Low })
  await enterWorkspace(page, workspace, 'document')
  const documents = new DocumentsPage(page)
  const content = new DocumentContentPage(page)
  const space = `Pie space-${generateId()}`
  const title = `Pie report-${generateId()}`
  await documents.createNewTeamspace({ title: space, autoJoin: true })
  await documents.clickOnButtonCreateDocument()
  await documents.createDocument({ title, space })
  await documents.openDocument(title)
  await content.inputContentParapraph().first().click()
  await page.keyboard.type('/')
  await content.menuPopupItemButton('Report').click()
  await page.getByRole('button', { name: 'From template', exact: true }).click()
  await content.chooseReportPreset('Issues by priority')
  await page.getByRole('button', { name: 'Insert', exact: true }).last().click()
  const report = page.locator('[data-node-view-wrapper][data-type="report"]')
  const image = report.locator('.diagram img')
  await expect(image).toBeVisible()
  const root = await image.evaluate((img: HTMLImageElement) => {
    const svg = new DOMParser().parseFromString(
      decodeURIComponent(img.src.split(',')[1]),
      'image/svg+xml'
    ).documentElement
    return {
      width: svg.getAttribute('width'),
      height: svg.getAttribute('height'),
      viewBox: svg.getAttribute('viewBox'),
      style: svg.getAttribute('style')
    }
  })
  console.log('pie SVG root:', root)
  const resize = async (width: number, height: number): Promise<void> => {
    const grip = report.getByRole('button', { name: 'Resize diagram' })
    await grip.scrollIntoViewIfNeeded()
    await grip.evaluate((element) => {
      element.scrollIntoView({ block: 'center', inline: 'nearest' })
    })
    const box = await report.locator('.diagram').boundingBox()
    const handle = await grip.boundingBox()
    if (box === null || handle === null) throw new Error('Diagram or handle missing')
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
    await page.mouse.down()
    await page.mouse.move(
      handle.x + handle.width / 2 + width - box.width,
      handle.y + handle.height / 2 + height - box.height,
      { steps: 6 }
    )
    await page.mouse.up()
    await expect
      .poll(async () => Math.abs(((await report.locator('.diagram').boundingBox())?.width ?? 0) - width))
      .toBeLessThan(2)
    await expect
      .poll(async () => Math.abs(((await report.locator('.diagram').boundingBox())?.height ?? 0) - height))
      .toBeLessThan(2)
  }
  const painted = async (): Promise<{ width: number, height: number, coverage: number }> =>
    await image.evaluate((img: HTMLImageElement) => {
      const parsed = new DOMParser().parseFromString(decodeURIComponent(img.src.split(',')[1]), 'image/svg+xml')
      const svg = document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement
      const viewBox = svg
        .getAttribute('viewBox')
        ?.split(/[\s,]+/)
        .map(Number)
      if (viewBox === undefined || viewBox.length !== 4) throw new Error('SVG viewBox missing')
      svg.style.position = 'fixed'
      svg.style.left = '-100000px'
      svg.style.width = viewBox[2] + 'px'
      svg.style.height = viewBox[3] + 'px'
      document.body.append(svg)
      const bounds = svg.getBBox()
      svg.remove()
      const rect = img.getBoundingClientRect()
      return {
        width: (rect.width * bounds.width) / viewBox[2],
        height: (rect.height * bounds.height) / viewBox[3],
        coverage: bounds.width / viewBox[2]
      }
    })
  await resize(300, 260)
  const small = await painted()
  await resize(560, 480)
  const large = await painted()
  console.log('pie painted bounds:', { small, large })
  expect(small.coverage).toBeGreaterThan(0.7)
  expect(large.width).toBeGreaterThan(small.width * 1.6)
  expect(large.height).toBeGreaterThan(small.height * 1.6)
  const imageBefore = await image.boundingBox()
  if (imageBefore === null) throw new Error('Diagram image missing')
  await resize(500, 160)
  const bounds = await report.locator('.diagram').evaluate((element) => {
    const box = element.getBoundingClientRect()
    const img = element.querySelector('img')?.getBoundingClientRect()
    if (img === undefined) throw new Error('Diagram image missing')
    return { boxWidth: box.width, boxHeight: box.height, width: img.width, height: img.height }
  })
  expect(bounds.width).toBeLessThanOrEqual(bounds.boxWidth + 1)
  expect(bounds.height).toBeLessThanOrEqual(bounds.boxHeight + 1)
  expect(bounds.width / bounds.height).toBeCloseTo(imageBefore.width / imageBefore.height, 1)
  await client.close()
})
