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
import activity, { type DocUpdateMessage } from '@hcengineering/activity'
import core, { type Doc, type Ref, type Status } from '@hcengineering/core'
import { createQuery, getClient, type LiveQuery } from '@hcengineering/presentation'
import { reportFlow, type ReportFlowRow } from './reportFlow'

export function createReportFlowRuntime (
  timeZone: string,
  update: (rows: ReportFlowRow[], issues: Doc[]) => void,
  fail: (error: string) => void,
  calculateFlow = true,
  includeHistory = false
): { setIssues: (rows: Doc[]) => void, dispose: () => void } {
  const client = getClient()
  const statusQuery = createQuery(true)
  let histories: LiveQuery[] = []
  let issues: Doc[] = []
  let issuesReady = false
  let statuses: Status[] | undefined
  let messages: Array<DocUpdateMessage[] | undefined> = []
  let key = ''
  let generation = 0
  let disposed = false

  function publish (): void {
    if (disposed || !issuesReady || statuses === undefined || messages.some((rows) => rows === undefined)) return
    try {
      const allMessages = messages.flatMap((rows) => rows ?? [])
      if (!includeHistory) {
        update(calculateFlow ? reportFlow(issues, allMessages, statuses, timeZone) : [], issues)
        return
      }
      const categories = new Map(statuses.map((status) => [status._id as string, status.category]))
      const histories = new Map<string, Array<{ time: number, status: string, category: string | null }>>()
      for (const message of allMessages) {
        const status = message.attributeUpdates?.set?.[0]
        if (
          message.attributeUpdates?.attrClass !== 'tracker:class:IssueStatus' ||
          typeof status !== 'string' ||
          message.modifiedOn > Date.now()
        ) {
          continue
        }
        const history = histories.get(message.attachedTo) ?? []
        history.push({ time: message.modifiedOn, status, category: categories.get(status) ?? null })
        histories.set(message.attachedTo, history)
      }
      const enriched = issues.map((issue) => {
        const statusHistory = (histories.get(issue._id) ?? []).sort((a, b) => a.time - b.time)
        return {
          ...issue,
          statusCategory: categories.get((issue as Doc & { status: string }).status) ?? null,
          statusHistory
        }
      })
      update(calculateFlow ? reportFlow(issues, allMessages, statuses, timeZone) : [], enriched)
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err))
    }
  }

  void client
    .findAll(core.class.Status, {})
    .then(() => {
      if (!disposed) {
        statusQuery.query(core.class.Status, {}, (rows) => {
          statuses = rows
          publish()
        })
      }
    })
    .catch((err) => {
      if (!disposed) fail(err instanceof Error ? err.message : String(err))
    })

  function setIssues (rows: Doc[]): void {
    issues = rows
    issuesReady = true
    const ids = rows.map((row) => row._id).sort()
    const nextKey = JSON.stringify(ids)
    if (nextKey === key) {
      publish()
      return
    }
    key = nextKey
    generation++
    const current = generation
    for (const query of histories) query.unsubscribe()
    histories = []
    messages = []
    for (let offset = 0; offset < ids.length; offset += 200) {
      const index = messages.length
      const query = {
        attachedTo: { $in: ids.slice(offset, offset + 200) as Array<Ref<Doc>> },
        'attributeUpdates.attrKey': 'status'
      }
      const options = { projection: { attachedTo: 1 as const, attributeUpdates: 1 as const, modifiedOn: 1 as const } }
      const live = createQuery(true)
      histories.push(live)
      messages.push(undefined)
      void client
        .findAll(activity.class.DocUpdateMessage, query, options)
        .then(() => {
          if (disposed || generation !== current) return
          live.query(
            activity.class.DocUpdateMessage,
            query,
            (result) => {
              if (disposed || generation !== current) return
              messages[index] = result
              publish()
            },
            options
          )
        })
        .catch((err) => {
          if (!disposed && generation === current) fail(err instanceof Error ? err.message : String(err))
        })
    }
    publish()
  }

  const timer = setInterval(publish, 60000)
  return {
    setIssues,
    dispose: () => {
      disposed = true
      generation++
      clearInterval(timer)
      statusQuery.unsubscribe()
      for (const query of histories) query.unsubscribe()
    }
  }
}
