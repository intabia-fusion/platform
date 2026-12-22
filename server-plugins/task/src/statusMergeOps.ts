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

import core, {
  SortingOrder,
  type Class,
  type Doc,
  type DocumentQuery,
  type Ref,
  type Status,
  type TxOperations
} from '@hcengineering/core'
import task, {
  addStatusTarget,
  addTargetStatusEntries,
  calculateStatuses,
  checkStatusMerge,
  mapStatusId,
  mapStatusIds,
  mapStatusOrder,
  mergeProjectStatusEntries,
  placeStatusAfter,
  replaceStatusIdsInJson,
  rewriteRuleStatuses,
  rewriteStatusAttributeUpdates,
  statusIdsInAttributeUpdates,
  statusKey,
  type StatusRenameOperation,
  type StatusRenameRequest,
  type MergeStatusesParams,
  type MergeStatusesResult,
  type ProjectType,
  type StatusAttributeUpdates,
  type StatusUsageParams,
  type StatusUsageResult,
  type Task,
  type TaskType
} from '@hcengineering/task'
import workflow, { getTransitionConflict, hasSelfTransition, type WorkflowTransition } from '@hcengineering/workflow'

const docUpdateMessage = 'activity:class:DocUpdateMessage' as Ref<Class<Doc>>
const filteredView = 'view:class:FilteredView' as Ref<Class<Doc>>
const workflowClass = 'workflow:class:Workflow' as Ref<Class<Doc>>
const transitionClass = 'workflow:class:WorkflowTransition' as Ref<Class<Doc>>
const projectWorkflowMixin = 'workflow:mixin:ProjectWorkflow' as Ref<Class<Doc>>

// Every tx of the merge carries it: the notification service skips such txes.
const silent = { silent: true }

const historyPage = 1000

export interface MergeEnv {
  // Writes may be buffered by the caller; flush makes them visible to the reads that follow.
  client: TxOperations
  // Same writer with derived txes, used for tasks and projects: activity and webhook skip those.
  derived?: TxOperations
  skippedTransfers?: ReadonlySet<Ref<Doc>>
  flush: () => Promise<void>
  finalizeStatusRemoval?: (
    kinds: Array<Ref<TaskType>>,
    statuses: Array<Ref<Status>>,
    finalize: () => Promise<MergeStatusesResult>
  ) => Promise<MergeStatusesResult>
}

type Conflict = MergeStatusesResult['conflicts'][number]

const idsOf = (v: any): string[] => (Array.isArray(v) ? (v as string[]) : typeof v === 'string' ? [v] : [])

const isId = (v: unknown): v is string => typeof v === 'string' && v !== ''
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every(isId)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function refused (conflicts: Conflict[]): MergeStatusesResult {
  return { ok: false, merged: [], tasksMoved: 0, removed: [], kept: [], conflicts }
}

/**
 * Trust boundary check: an object in place of an id would reach the queries as an operator.
 * Returns the reason, or undefined for a good request.
 */
export function checkMergeParams (params: unknown): string | undefined {
  if (!isObject(params)) return 'params must be an object'
  if (
    Object.keys(params).some(
      (key) =>
        !['projectType', 'target', 'sources', 'transfer', 'forceTaskTransfer', 'rename', 'taskTypes'].includes(key)
    )
  ) {
    return 'Unexpected status merge parameters'
  }
  if (!isId(params.projectType) || !isId(params.target)) return 'projectType and target must be non-empty strings'
  if (!isIds(params.sources) || params.sources.length === 0) return 'sources must be a non-empty array of strings'
  if (params.transfer !== undefined && typeof params.transfer !== 'boolean') return 'transfer must be a boolean'
  if (params.forceTaskTransfer !== undefined && typeof params.forceTaskTransfer !== 'boolean') {
    return 'forceTaskTransfer must be a boolean'
  }
  if (params.rename !== undefined && typeof params.rename !== 'boolean') return 'rename must be a boolean'
  if (params.taskTypes !== undefined && (!isIds(params.taskTypes) || params.taskTypes.length === 0)) {
    return 'taskTypes must be a non-empty array of strings'
  }
  if (
    params.rename === true &&
    (params.sources.length !== 1 ||
      params.taskTypes === undefined ||
      params.transfer === true ||
      params.forceTaskTransfer === true)
  ) {
    return 'rename requires one source and an explicit task type scope'
  }
  if (
    params.forceTaskTransfer === true &&
    (params.sources.length !== 1 ||
      (params.transfer !== true && (!isIds(params.taskTypes) || params.taskTypes.length !== 1)))
  ) {
    return 'forceTaskTransfer requires a single status deletion'
  }
}

export function checkUsageParams (params: unknown): string | undefined {
  if (!isObject(params)) return 'params must be an object'
  if (!isId(params.projectType) || !isId(params.status)) return 'projectType and status must be non-empty strings'
}

export function checkRenameRequest (params: unknown): params is StatusRenameRequest {
  if (!isObject(params) || !isId(params.projectType)) return false
  if ('cancel' in params) {
    return isId(params.cancel) && Object.keys(params).every((key) => ['projectType', 'cancel'].includes(key))
  }
  return (
    Object.keys(params).every((key) =>
      ['projectType', 'source', 'name', 'taskTypes', 'color', 'icon', 'description'].includes(key)
    ) &&
    isId(params.source) &&
    typeof params.name === 'string' &&
    params.name.trim() !== '' &&
    isIds(params.taskTypes) &&
    params.taskTypes.length > 0 &&
    (params.color == null ||
      typeof params.color === 'number' ||
      (Array.isArray(params.color) && params.color.every((item) => typeof item === 'number'))) &&
    (params.icon == null || typeof params.icon === 'string') &&
    (params.description == null || typeof params.description === 'string')
  )
}

/** Prepare and record the replacement together, before the client can request execution. */
export async function prepareStatusRename (
  client: TxOperations,
  params: Exclude<StatusRenameRequest, { cancel: Ref<Status> }>
): Promise<StatusRenameOperation> {
  const loaded = await loadProjectType(client, params.projectType)
  if (loaded === undefined) throw new Error('Project type not found')
  const { projectType, taskTypes } = loaded
  const kinds = [...new Set(params.taskTypes)]
  const name = params.name.trim()
  const existing = (projectType.statusRenames ?? []).find(
    (op) => op.source === params.source && op.taskTypes.some((kind) => kinds.includes(kind))
  )
  if (existing !== undefined) {
    if (existing.name === name && sameTaskTypes(existing.taskTypes, kinds)) return existing
    throw new Error(`An unfinished rename to "${existing.name}" already exists. Continue it first.`)
  }
  if ((projectType.statusRenames ?? []).some((op) => op.target === params.source)) {
    throw new Error('Finish the existing status rename first')
  }
  const selected = taskTypes.filter((tt) => kinds.includes(tt._id))
  if (selected.length !== kinds.length || selected.some((tt) => !tt.statuses.includes(params.source))) {
    throw new Error('The selected task types no longer use this status')
  }
  const statuses = await client.findAll(core.class.Status, {
    _id: {
      $in: [...new Set([...projectType.statuses.map((entry) => entry._id), ...taskTypes.flatMap((tt) => tt.statuses)])]
    }
  })
  const source = statuses.find((status) => status._id === params.source)
  if (source === undefined) throw new Error('Source status not found')
  if (
    source.name === name ||
    statuses.some(
      (status) =>
        status._id !== source._id && statusKey(status.ofAttribute, status.name) === statusKey(source.ofAttribute, name)
    )
  ) {
    throw new Error('The new status name is already in use')
  }
  const tx = client.apply(`task-status:${projectType._id}`, 'prepare-status-rename')
  tx.match(task.class.ProjectType, { _id: projectType._id, modifiedOn: projectType.modifiedOn })
  const target = await tx.createDoc(source._class as Ref<Class<Status>>, core.space.Model, {
    name,
    ofAttribute: source.ofAttribute,
    category: source.category,
    color: params.color ?? undefined,
    description: params.description ?? undefined
  })
  const operation: StatusRenameOperation = { source: source._id, target, name, taskTypes: kinds }
  const overrides = selected.map((tt) => ({
    taskTypeId: tt._id,
    statuses: placeStatusAfter(tt.statuses, source._id, target)
  }))
  for (const [index, tt] of selected.entries()) {
    tx.match(task.class.TaskType, { _id: tt._id, modifiedOn: tt.modifiedOn })
    await tx.update(tt, { statuses: overrides[index].statuses })
  }
  const entries = [
    ...projectType.statuses,
    ...selected.map((tt) => ({
      _id: target,
      taskType: tt._id,
      color: params.color ?? undefined,
      icon: params.icon == null || params.icon === '' ? undefined : params.icon,
      description: params.description ?? undefined
    }))
  ]
  await tx.update(projectType, {
    statusRenames: [...(projectType.statusRenames ?? []), operation],
    statuses: calculateStatuses(
      { statuses: entries, tasks: projectType.tasks },
      new Map(taskTypes.map((tt) => [tt._id, tt])),
      overrides
    )
  })
  if (!(await tx.commit()).result) throw new Error('Statuses changed concurrently. Try saving again.')
  return operation
}

function sameTaskTypes (left: Array<Ref<TaskType>>, right: Array<Ref<TaskType>>): boolean {
  return left.length === right.length && left.every((kind) => right.includes(kind))
}

export async function cancelPreparedRename (
  client: TxOperations,
  id: Ref<ProjectType>,
  target: Ref<Status>
): Promise<boolean> {
  const loaded = await loadProjectType(client, id)
  if (loaded === undefined) return false
  const { projectType, taskTypes } = loaded
  const operations = projectType.statusRenames ?? []
  const operation = operations.find((op) => op.target === target)
  if (operation === undefined || operation.started === true) return false
  if ((await client.findOne(task.class.Task, { status: target })) !== undefined) return false
  const projects = await client.findAll(task.class.Project, {})
  if (projects.some((project) => (project as any).defaultIssueStatus === target)) return false
  const allTaskTypes = await client.findAll(task.class.TaskType, {})
  if (allTaskTypes.some((tt) => tt.statuses.includes(target) && !operation.taskTypes.includes(tt._id))) return false
  const allProjectTypes = await client.findAll(task.class.ProjectType, {})
  if (allProjectTypes.some((type) => type._id !== id && type.statuses.some((status) => status._id === target))) {
    return false
  }
  const h = client.getHierarchy()
  if (
    h.hasClass(workflowClass) &&
    (await client.findAll(workflowClass, {})).some((wf) => idsOf((wf as any).initialStatuses).includes(target))
  ) {
    return false
  }
  if (
    h.hasClass(transitionClass) &&
    (await client.findAll(transitionClass, {})).some((doc) => {
      const transition = doc as unknown as WorkflowTransition
      return (
        transition.to === target ||
        transition.from?.includes(target) === true ||
        ruleStatusIds(transition).includes(target)
      )
    })
  ) {
    return false
  }
  const tx = client.apply(`task-status:${id}`, 'cancel-status-rename')
  tx.match(task.class.ProjectType, { _id: id, modifiedOn: projectType.modifiedOn })
  for (const tt of taskTypes.filter((tt) => operation.taskTypes.includes(tt._id))) {
    if (!tt.statuses.includes(target)) continue
    tx.match(task.class.TaskType, { _id: tt._id, modifiedOn: tt.modifiedOn })
    await tx.update(tt, { statuses: tt.statuses.filter((status) => status !== target) })
  }
  await tx.update(projectType, {
    statuses: projectType.statuses.filter((entry) => entry._id !== target),
    ...(projectType.statusOrder?.includes(target) === true
      ? { statusOrder: projectType.statusOrder.filter((status) => status !== target) }
      : {}),
    statusRenames: operations.filter((op) => op !== operation)
  })
  // The issue duration history reads the transaction log, including statuses no task uses now.
  const inHistory =
    (await client.findOne(core.class.TxCreateDoc, { 'attributes.status': target })) !== undefined ||
    (await client.findOne(core.class.TxUpdateDoc, { 'operations.status': target })) !== undefined
  if (!inHistory) {
    const status = (await client.findAll(core.class.Status, { _id: { $in: [target] } }))[0]
    if (status !== undefined) await tx.remove(status)
  }
  return (await tx.commit()).result
}

async function loadProjectType (
  client: TxOperations,
  id: Ref<ProjectType>
): Promise<{ projectType: ProjectType, taskTypes: TaskType[] } | undefined> {
  const found = (await client.findAll<ProjectType>(task.class.ProjectType, { _id: id }))[0]
  if (found === undefined) return undefined
  // The lookup middleware drops query fields (here _id) from the returned docs,
  // and a tx needs the id.
  const projectType: ProjectType = { ...found, _id: id }
  const taskTypes = await client.findAll<TaskType>(task.class.TaskType, { _id: { $in: projectType.tasks } })
  return { projectType, taskTypes }
}

/**
 * Merges statuses of one project type into the target. Everything is checked against the planned
 * state with the workflow rules first; when anything would be rejected nothing is written. Writes
 * carry meta.silent and keep modifiedOn of tasks; the model documents get a fresh modifiedOn on
 * purpose, concurrent status creation compares it. The sources leave the lists last: a failed run
 * is finished by running the merge again.
 */
export async function mergeStatuses (env: MergeEnv, params: MergeStatusesParams): Promise<MergeStatusesResult> {
  const { client } = env
  const derived = env.derived ?? client
  const h = client.getHierarchy()

  const loaded = await loadProjectType(client, params.projectType)
  if (loaded === undefined) return refused([{ kind: 'conflict', message: 'project type not found' }])
  const { projectType, taskTypes } = loaded
  const scope = params.taskTypes === undefined ? undefined : new Set<string>(params.taskTypes)
  const operations = projectType.statusRenames ?? []
  const operation =
    params.rename === true
      ? operations.find(
          (op) =>
            op.target === params.target &&
            op.source === params.sources[0] &&
            sameTaskTypes(op.taskTypes, params.taskTypes ?? [])
        )
      : undefined
  if (params.rename === true && operation === undefined) {
    return refused([{ kind: 'conflict', message: 'No matching status rename is reserved' }])
  }
  if (
    operations.some(
      (op) =>
        op !== operation &&
        (params.target === op.target ||
          params.sources.includes(op.target) ||
          ((scope === undefined || op.taskTypes.some((kind) => scope.has(kind))) &&
            (params.target === op.source || params.sources.includes(op.source))))
    )
  ) {
    return refused([{ kind: 'conflict', message: 'Finish the existing status rename first' }])
  }
  const foreign = [...(scope ?? [])].filter((id) => !projectType.tasks.includes(id as Ref<TaskType>))
  if (foreign.length > 0) {
    return refused([{ kind: 'conflict', message: `not task types of the project type: ${foreign.join(', ')}` }])
  }
  const inScope = (kind: string | undefined): boolean => scope === undefined || scope.has(kind as string)
  const statusDocs = await client.findAll(core.class.Status, {})
  const statuses = new Map(statusDocs.map((s) => [s._id as string, s]))
  const inProjectType = new Set<string>([
    ...taskTypes.flatMap((tt) => tt.statuses),
    ...projectType.statuses.map((s) => s._id)
  ])

  const check = checkStatusMerge(
    { target: params.target, sources: params.sources, transfer: params.transfer },
    statuses,
    inProjectType
  )
  if (check.errors.length > 0) return refused(check.errors.map((message) => ({ kind: 'conflict', message })))
  const sources = check.sources
  if (sources.length === 0 && operation === undefined) {
    return { ok: true, merged: [], tasksMoved: 0, removed: [], kept: [], conflicts: [] }
  }

  const rename = params.rename === true
  if (rename) {
    const source = statuses.get(params.sources[0])
    const target = statuses.get(params.target) as Status
    const targetKey = statusKey(target.ofAttribute, target.name)
    const duplicateName = [...inProjectType].some((id) => {
      const other = statuses.get(id)
      return (
        id !== params.sources[0] &&
        id !== target._id &&
        other !== undefined &&
        statusKey(other.ofAttribute, other.name) === targetKey
      )
    })
    const affectedTypes = taskTypes.filter((tt) => inScope(tt._id))
    if (
      (source !== undefined && target._class !== source._class) ||
      target._id.includes(':') ||
      target.name !== operation?.name ||
      duplicateName ||
      affectedTypes.length !== scope?.size ||
      affectedTypes.some((tt) => !tt.statuses.includes(target._id) && !tt.statuses.includes(params.sources[0]))
    ) {
      return refused([
        { kind: 'conflict', message: 'rename target must be reserved for the source in the selected task types' }
      ])
    }
  }

  const map = new Map(sources.map((s) => [s, params.target as string]))
  const ids = new Set(sources)

  // Only the tasks of the covered task types that sit in a source status are read
  const kinds = taskTypes.map((tt) => tt._id).filter(inScope)
  const tasks =
    kinds.length === 0
      ? []
      : await client.findAll(task.class.Task, { kind: { $in: kinds }, status: { $in: sources as Array<Ref<Status>> } })
  const projects = await client.findAll(task.class.Project, { type: projectType._id })
  const workflows = h.hasClass(workflowClass)
    ? await client.findAll(workflowClass, { projectType: projectType._id } as any)
    : []
  const transitions: WorkflowTransition[] =
    h.hasClass(transitionClass) && workflows.length > 0
      ? ((await client.findAll(transitionClass, { attachedTo: { $in: workflows.map((w) => w._id) } } as any)) as any)
      : []
  const scoped = new Set(workflows.filter((w) => inScope((w as any).taskType)).map((w) => w._id as string))

  const planned = planTransitions(transitions, map, (workflowId) => scoped.has(workflowId))
  const missingTransitions = new Set<Ref<Doc>>()
  const moveConflicts = rename ? [] : checkTaskMoves(h, tasks, projects, planned.byWorkflow, map, missingTransitions)
  const conflicts = params.forceTaskTransfer === true ? planned.conflicts : [...planned.conflicts, ...moveConflicts]
  if (conflicts.length > 0) return refused(conflicts)
  const rules = planRules(transitions, map, scope)

  if (operation !== undefined && operation.started !== true) {
    await client.update(projectType, {
      statusRenames: operations.map((op) => (op === operation ? { ...op, started: true } : op))
    })
    await env.flush()
  }

  // 1. The target joins every list that has a source. Nothing leaves yet: until step 6 a failed
  // run still finds its sources in the project type, so running the merge again finishes it.
  for (const tt of taskTypes) {
    const next = inScope(tt._id) ? addStatusTarget(tt.statuses, map) : tt.statuses
    if (next !== tt.statuses) await client.update(tt, { statuses: next } as any, false, undefined, undefined, silent)
  }
  const entries = addTargetStatusEntries(projectType.statuses as any, map, scope)
  if (entries !== (projectType.statuses as any)) {
    await client.update(projectType, { statuses: entries } as any, false, undefined, undefined, silent)
  }
  await env.flush()

  // 2. Workflows. Rules that name statuses list the target next to the sources until step 6, so
  // a task that has not moved yet still passes the rule of a transition its neighbour has taken.
  for (const w of workflows) {
    const initial = idsOf((w as any).initialStatuses)
    if (scoped.has(w._id) && initial.some((id) => ids.has(id))) {
      await client.update(
        w,
        { initialStatuses: mapStatusIds(initial, map) } as any,
        false,
        w.modifiedOn,
        w.modifiedBy,
        silent
      )
    }
  }
  const transitionById = new Map(transitions.map((t) => [t._id as string, t]))
  const rewritten = new Set<string>()
  for (const t of planned.changed) {
    rewritten.add(t.original._id)
    const validators = rules.get(t.original._id)?.extended
    await client.update(
      t.original as any,
      { to: t.to, from: t.from, ...(validators !== undefined ? { validators } : {}) } as any,
      false,
      t.original.modifiedOn,
      t.original.modifiedBy,
      silent
    )
  }
  for (const [id, rule] of rules) {
    const t = transitionById.get(id) as WorkflowTransition
    if (rule.extended !== undefined && !rewritten.has(id)) {
      await client.update(t as any, { validators: rule.extended } as any, false, t.modifiedOn, t.modifiedBy, silent)
    }
  }
  await env.flush()

  // 3. Tasks, modifiedOn and modifiedBy stay. Derived txes: no "status changed" message per task.
  let done = 0
  const forced = params.forceTaskTransfer === true ? tasks.filter((t) => missingTransitions.has(t._id)) : []
  const ordinary = forced.length === 0 ? tasks : tasks.filter((t) => !missingTransitions.has(t._id))
  for (const t of [...ordinary, ...forced]) {
    // Let ordinary transition validators fail before sending any forced updates.
    const force = params.forceTaskTransfer === true && missingTransitions.has(t._id)
    if (force && done === ordinary.length) await env.flush()
    const meta = rename
      ? { ...silent, statusRename: true, statusTransferFrom: t.status, statusTransferKind: t.kind }
      : params.forceTaskTransfer === true
        ? { ...silent, forcedStatusTransfer: true, statusTransferFrom: t.status, statusTransferKind: t.kind }
        : silent
    await derived.update(
      t,
      { status: mapStatusId((t as any).status, map) } as any,
      false,
      t.modifiedOn,
      t.modifiedBy,
      meta
    )
    if (++done % 200 === 0) await env.flush()
  }
  await env.flush()

  // 4. Default status of the projects, unless a task type outside the scope still lists the source
  const listedOutside = (id: string): boolean =>
    taskTypes.some((tt) => !inScope(tt._id) && (tt.statuses as string[]).includes(id))
  for (const p of projects) {
    const current = (p as any).defaultIssueStatus
    if (typeof current === 'string' && ids.has(current) && !listedOutside(current)) {
      await derived.update(
        p,
        { defaultIssueStatus: mapStatusId(current, map) } as any,
        false,
        p.modifiedOn,
        p.modifiedBy,
        silent
      )
    }
  }

  // 5. History must also include tasks moved by an earlier attempt.
  const hasHistory = h.hasClass(docUpdateMessage)
  for await (const query of hasHistory
    ? historyQueries(client, kinds, scope === undefined ? projects : undefined)
    : []) {
    let last: string | undefined
    for (;;) {
      // Every status change of every task has a message: read them by pages of _id
      const page = await client.findAll(
        docUpdateMessage,
        { ...query, ...(last === undefined ? {} : { _id: { $gt: last } }) } as any,
        { limit: historyPage, sort: { _id: SortingOrder.Ascending } }
      )
      // The SQL adapter ignores operators on nested arrays, so ids are checked in memory.
      const stale = page.filter((m) =>
        statusIdsInAttributeUpdates((m as any).attributeUpdates ?? {}).some((id) => ids.has(id))
      )
      for (const m of stale) {
        const au = (m as any).attributeUpdates as StatusAttributeUpdates
        await client.update(
          m,
          { attributeUpdates: rewriteStatusAttributeUpdates(au, map) } as any,
          false,
          m.modifiedOn,
          m.modifiedBy,
          silent
        )
      }
      if (page.length < historyPage) break
      last = page[page.length - 1]._id
      await env.flush()
    }
  }
  await env.flush()

  const sourceStatuses = sources as Array<Ref<Status>>
  const finalize = async (): Promise<MergeStatusesResult> => {
    // 6. Only now the sources leave the lists and the order. Read again: the model may have been
    // edited while the tasks moved.
    const fresh = (await loadProjectType(client, params.projectType)) ?? loaded
    const covered = fresh.taskTypes.filter((tt) => inScope(tt._id))
    if (covered.some((tt) => !kinds.includes(tt._id) && tt.statuses.some((id) => ids.has(id)))) {
      throw new Error('The task types changed during the status transfer')
    }
    if (
      kinds.length > 0 &&
      (await client.findOne(task.class.Task, { kind: { $in: kinds }, status: { $in: sourceStatuses } })) !== undefined
    ) {
      throw new Error('Some tasks still use the source status. Retry to include them in the transfer')
    }
    for (const tt of covered) {
      if (tt.statuses.some((id) => ids.has(id))) {
        await client.update(
          tt,
          { statuses: mapStatusIds(tt.statuses, map) } as any,
          false,
          undefined,
          undefined,
          silent
        )
      }
    }
    for (const [id, rule] of rules) {
      const t = transitionById.get(id) as WorkflowTransition
      if (rule.replaced !== undefined) {
        await client.update(t as any, { validators: rule.replaced } as any, false, t.modifiedOn, t.modifiedBy, silent)
      }
    }
    const current = fresh.projectType
    const statusesNow = mergeProjectStatusEntries(current.statuses as any, map, scope)
    const stay = new Set(
      sources.filter((id) => fresh.taskTypes.some((tt) => !inScope(tt._id) && (tt.statuses as string[]).includes(id)))
    )
    const orderNow = current.statusOrder === undefined ? undefined : mapStatusOrder(current.statusOrder, map, stay)
    const patch = {
      ...(JSON.stringify(statusesNow) !== JSON.stringify(current.statuses) ? { statuses: statusesNow } : {}),
      ...(orderNow !== undefined && JSON.stringify(orderNow) !== JSON.stringify(current.statusOrder)
        ? { statusOrder: orderNow }
        : {})
    }
    if (Object.keys(patch).length > 0) {
      await client.update(current, patch as any, false, undefined, undefined, silent)
    }
    await env.flush()

    // 7. Sources go only when nothing refers to them any more
    const { removable, kept } = await splitReferenced(env, sources)

    // Saved filters carry global ids: rewritten only for statuses that disappear
    if (removable.length > 0 && h.hasClass(filteredView)) {
      const removeMap = new Map(removable.map((id) => [id, params.target as string]))
      for (const v of await client.findAll(filteredView, {})) {
        const filters = String((v as any).filters ?? '')
        const next = replaceStatusIdsInJson(filters, removeMap)
        if (next !== filters) {
          await client.update(v, { filters: next } as any, false, v.modifiedOn, v.modifiedBy, silent)
        }
      }
    }
    for (const id of removable) {
      const s = statuses.get(id)
      if (s !== undefined) await client.remove(s, undefined, undefined, silent)
    }
    await env.flush()
    if (operation !== undefined) {
      const latest = (await loadProjectType(client, params.projectType))?.projectType
      if (latest !== undefined) {
        await client.update(latest, {
          statusRenames: latest.statusRenames?.filter((op) => op.target !== operation.target)
        })
        await env.flush()
      }
    }

    return {
      ok: true,
      merged: sources as Array<Ref<Status>>,
      tasksMoved: tasks.length - (env.skippedTransfers?.size ?? 0),
      removed: removable as Array<Ref<Status>>,
      kept: kept as Array<Ref<Status>>,
      conflicts: []
    }
  }
  return await (env.finalizeStatusRemoval?.(kinds, sourceStatuses, finalize) ?? finalize())
}

async function * historyQueries (
  client: TxOperations,
  kinds: Array<Ref<TaskType>>,
  projects: Doc[] | undefined
): AsyncGenerator<Record<string, unknown>> {
  const base = { action: 'update', 'attributeUpdates.attrKey': 'status' }
  if (projects !== undefined) {
    yield { ...base, space: { $in: projects.map((project) => project._id) } }
    return
  }
  if (kinds.length === 0) return

  const limit = 100
  let last: Ref<Task> | undefined
  for (;;) {
    const query = { kind: { $in: kinds }, ...(last === undefined ? {} : { _id: { $gt: last } }) }
    const page = await client.findAll(task.class.Task, query as DocumentQuery<Task>, {
      limit,
      sort: { _id: SortingOrder.Ascending },
      projection: { _id: 1 }
    })
    if (page.length > 0) yield { ...base, attachedTo: { $in: page.map((item) => item._id) } }
    if (page.length < limit) return
    last = page[page.length - 1]._id
  }
}

interface PlannedTransition {
  original: WorkflowTransition
  to: string
  from: string[] | null | undefined
}

// Replays the transition edits one by one on a copy, the way the workflow middleware checks them.
// Transitions of the workflows that `covered` rejects stay as they are.
function planTransitions (
  transitions: WorkflowTransition[],
  map: Map<string, string>,
  covered: (workflowId: string) => boolean
): {
    changed: PlannedTransition[]
    byWorkflow: Map<string, Array<{ from: string[] | null, to: string }>>
    conflicts: Conflict[]
  } {
  const conflicts: Conflict[] = []
  const changed: PlannedTransition[] = []
  const state = new Map<string, WorkflowTransition[]>()
  for (const t of transitions) state.set(t.attachedTo, [...(state.get(t.attachedTo) ?? []), { ...t }])

  const ordered = [...transitions].sort((a, b) => {
    const byRank = String(a.rank).localeCompare(String(b.rank))
    return byRank !== 0 ? byRank : a._id.localeCompare(b._id)
  })
  for (const original of ordered) {
    if (!covered(original.attachedTo)) continue
    const to = mapStatusId(original.to, map)
    const from = Array.isArray(original.from) ? mapStatusIds(original.from, map) : original.from
    const same =
      to === original.to &&
      (!Array.isArray(from) ||
        (from.length === original.from?.length && from.every((id, i) => id === original.from?.[i])))
    if (same) continue
    const updated: WorkflowTransition = { ...original, to: to as Ref<Status>, from: from as any }
    const list = state.get(original.attachedTo) ?? []
    if (hasSelfTransition(updated)) {
      conflicts.push({
        kind: 'self',
        workflow: original.attachedTo,
        transition: original._id,
        names: [original.name],
        message: `transition "${original.name}" would lead from a status to itself`
      })
    } else {
      const conflict = getTransitionConflict(updated, list)
      if (conflict != null) {
        conflicts.push({
          kind: 'conflict',
          workflow: original.attachedTo,
          transition: original._id,
          names: [original.name, conflict.transition.name],
          message: `transition "${original.name}" would clash with "${conflict.transition.name}"`
        })
      }
    }
    state.set(
      original.attachedTo,
      list.map((t) => (t._id === original._id ? updated : t))
    )
    changed.push({ original, to, from })
  }
  const byWorkflow = new Map<string, Array<{ from: string[] | null, to: string }>>()
  for (const [wf, list] of state) byWorkflow.set(wf, list as any)
  return { changed, byWorkflow, conflicts }
}

type Validators = NonNullable<WorkflowTransition['validators']>

const isStatusRule = (rule: unknown): boolean =>
  rule === workflow.validator.SubtaskStatus || rule === workflow.validator.ParentStatus

function ruleStatusIds (t: WorkflowTransition): string[] {
  return (t.validators ?? []).flatMap((v) => {
    const statuses = v.props?.statuses
    return isStatusRule(v.rule) && isObject(statuses) ? Object.values(statuses).flatMap(idsOf) : []
  })
}

// `undefined` when no subtask or parent status rule of `validators` changes
function rewriteValidators (
  validators: Validators,
  rewrite: (ids: string[]) => string[],
  scope?: Set<string>
): Validators | undefined {
  let changed = false
  const next = validators.map((v) => {
    const statuses = v.props?.statuses
    if (!isStatusRule(v.rule) || !isObject(statuses)) return v
    const props = rewriteRuleStatuses(statuses as Record<string, string[] | null>, rewrite, scope)
    if (JSON.stringify(props) === JSON.stringify(statuses)) return v
    changed = true
    return { ...v, props: { ...v.props, statuses: props } } as any
  })
  return changed ? next : undefined
}

interface RulePlan {
  // Target next to the sources, written before the tasks move
  extended?: Validators
  // Sources replaced, written once they are gone from the lists
  replaced?: Validators
}

// Rules of every workflow of the project type: they name statuses of the task types they check.
function planRules (
  transitions: WorkflowTransition[],
  map: Map<string, string>,
  scope?: Set<string>
): Map<string, RulePlan> {
  const plan = new Map<string, RulePlan>()
  for (const t of transitions) {
    const validators = t.validators ?? []
    const extended = rewriteValidators(validators, (ids) => addStatusTarget(ids, map), scope)
    const replaced = rewriteValidators(validators, (ids) => mapStatusIds(ids, map), scope)
    if (extended !== undefined || replaced !== undefined) plan.set(t._id, { extended, replaced })
  }
  return plan
}

// The rule of WorkflowMiddleware.validateTaskUpdate for a status change, on the planned transitions.
function checkTaskMoves (
  h: ReturnType<TxOperations['getHierarchy']>,
  tasks: Doc[],
  projects: Doc[],
  byWorkflow: Map<string, Array<{ from: string[] | null, to: string }>>,
  map: Map<string, string>,
  missingTransitions: Set<Ref<Doc>>
): Conflict[] {
  const conflicts: Conflict[] = []
  if (!h.hasClass(projectWorkflowMixin)) return conflicts
  const projectById = new Map(projects.map((p) => [p._id as string, p]))
  const seen = new Set<string>()
  for (const t of tasks) {
    const project = projectById.get(t.space)
    if (project === undefined || !h.hasMixin(project, projectWorkflowMixin as any)) continue
    const workflows = (h.as(project, projectWorkflowMixin as any) as any).workflows as
      | Record<string, string>
      | undefined
    const wfId = workflows?.[(t as any).kind]
    if (wfId === undefined) continue
    const from = (t as any).status as string
    const to = mapStatusId(from, map)
    if (from === to) continue
    const allowed = (byWorkflow.get(wfId) ?? []).filter(
      (tr) => (tr.from == null || tr.from.length === 0 || tr.from.includes(from)) && tr.to === to
    )
    const ok =
      allowed.some((tr) => tr.from?.includes(from) === true) ||
      allowed.some((tr) => tr.from == null || tr.from.length === 0)
    if (!ok) missingTransitions.add(t._id)
    const key = `${wfId}:${from}`
    if (!ok && !seen.has(key)) {
      seen.add(key)
      conflicts.push({
        kind: 'forbiddenTask',
        workflow: wfId as Ref<Doc>,
        task: t._id,
        statuses: [from, to],
        message: `tasks in status ${from} could not move to ${to}: the workflow has no such transition`
      })
    }
  }
  return conflicts
}

// Runs after the lists were rewritten, so whatever still lists or names a source keeps it:
// another project type, a task type outside the scope, a rule.
async function splitReferenced (env: MergeEnv, sources: string[]): Promise<{ removable: string[], kept: string[] }> {
  const { client } = env
  const h = client.getHierarchy()
  const taskTypes = await client.findAll<TaskType>(task.class.TaskType, {})
  const projectTypes = await client.findAll<ProjectType>(task.class.ProjectType, {})
  const transitionRefs = new Set<string>()
  if (h.hasClass(transitionClass)) {
    for (const t of (await client.findAll(transitionClass, {} as any)) as unknown as WorkflowTransition[]) {
      for (const id of [...idsOf(t.to), ...idsOf(t.from), ...ruleStatusIds(t)]) transitionRefs.add(id)
    }
  }
  const removable: string[] = []
  const kept: string[] = []
  for (const src of sources) {
    // Statuses defined by the model have ids like 'tracker:status:Done' and model code may still refer to them.
    const used =
      src.includes(':') ||
      taskTypes.some((tt) => (tt.statuses as string[]).includes(src)) ||
      projectTypes.some((pt) => pt.statuses.some((s) => s._id === src)) ||
      transitionRefs.has(src) ||
      (await client.findOne(task.class.Task, { status: src as Ref<Status> })) !== undefined
    if (used) kept.push(src)
    else removable.push(src)
  }
  return { removable, kept }
}

/**
 * Usage counts; `count` returns the total of a query run as the system account.
 */
export async function countStatusUsage (
  count: (_class: Ref<Class<Doc>>, query: Record<string, unknown>) => Promise<number>,
  projectType: ProjectType,
  { status }: Pick<StatusUsageParams, 'status'>
): Promise<StatusUsageResult> {
  const byKind: Record<string, number> = {}
  for (const kind of projectType.tasks) byKind[kind] = await count(task.class.Task, { status, kind })
  return {
    tasks: await count(task.class.Task, { status }),
    byKind,
    projects: await count(task.class.Project, { type: projectType._id, defaultIssueStatus: status })
  }
}
