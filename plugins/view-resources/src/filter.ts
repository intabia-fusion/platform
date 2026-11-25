import core, {
  type AnyAttribute,
  type AttachedDoc,
  type Class,
  type Collection,
  type Doc,
  type DocumentQuery,
  type FindResult,
  type Hierarchy,
  type ObjQueryType,
  type Ref,
  type RefTo,
  type TxOperations
} from '@hcengineering/core'
import { getResource } from '@hcengineering/platform'
import { createQuery, getClient, type LiveQuery } from '@hcengineering/presentation'
import { getCurrentResolvedLocation, locationToUrl, type AnyComponent } from '@hcengineering/ui'
import { type Filter, type FilterMode, type FilteredView, type KeyFilter } from '@hcengineering/view'
import { get, writable } from 'svelte/store'
import view from './plugin'

/**
 * @public
 */
export const filterStore = writable<Filter[]>([])

/**
 * @public
 */
export const selectedFilterStore = writable<FilteredView | undefined>()

export function setFilters (filters: Filter[]): void {
  const old = get(filterStore)
  old.forEach((p) => p.onRemove?.())
  filterStore.set(filters)
}

export function removeFilter (i: number): void {
  const old = get(filterStore)
  old[i]?.onRemove?.()
  old.splice(i, 1)
  filterStore.set(old)
}

export function updateFilter (filter: Filter): void {
  const old = get(filterStore)
  const index = old.findIndex((p) => p.index === filter.index)
  if (index === -1) {
    old.push(filter)
  } else {
    old[index] = filter
  }
  filterStore.set(old)
}

export async function arrayAllResult (filter: Filter): Promise<ObjQueryType<any>> {
  return { $all: filter.value.map((p) => p[1]).flat() }
}

export async function arrayAnyResult (filter: Filter): Promise<ObjQueryType<any>> {
  return { $in: filter.value.map((p) => p[1]).flat() }
}

export async function objectInResult (filter: Filter): Promise<ObjQueryType<any>> {
  return { $in: filter.value }
}

export async function objectNinResult (filter: Filter): Promise<ObjQueryType<any>> {
  return { $nin: filter.value }
}

export async function valueInResult (filter: Filter): Promise<ObjQueryType<any>> {
  const values = filter.value.map((p) => p[1]).flat()
  return values.length > 0 ? { $in: values } : {}
}

export async function valueNinResult (filter: Filter): Promise<ObjQueryType<any>> {
  const values = filter.value.map((p) => p[1]).flat()
  return values.length > 0 ? { $nin: values } : {}
}

export async function beforeResult (filter: Filter): Promise<ObjQueryType<any>> {
  const todayStart = new Date(filter.value[0]).setHours(0, 0, 0, 0)
  return { $lte: todayStart }
}

export async function afterResult (filter: Filter): Promise<ObjQueryType<any>> {
  const todayStart = new Date(filter.value[0]).setHours(0, 0, 0, 0)
  return { $gte: todayStart }
}

export async function containsResult (filter: Filter): Promise<ObjQueryType<any>> {
  const [value] = filter.value

  return typeof value === 'string' ? { $like: `%${value}%` } : {}
}

export async function nestedMatchResult (filter: Filter, onUpdate: () => void): Promise<ObjQueryType<any>> {
  if (filter.nested === undefined) return {}
  const result = await getRefs(filter.nested, onUpdate)
  return { $in: result }
}

export async function nestedDontMatchResult (filter: Filter, onUpdate: () => void): Promise<ObjQueryType<any>> {
  if (filter.nested === undefined) return {}
  const result = await getRefs(filter.nested, onUpdate)
  return { $nin: result }
}

export async function dateOutdated (filter: Filter): Promise<ObjQueryType<any>> {
  return { $lt: Date.now() }
}

export async function dateToday (filter: Filter): Promise<ObjQueryType<any>> {
  const todayStart = new Date().setHours(0, 0, 0, 0)
  const todayEnd = new Date().setHours(23, 59, 59, 999)
  return { $gte: todayStart, $lte: todayEnd }
}

export async function dateYesterday (filter: Filter): Promise<ObjQueryType<any>> {
  const yesterday = new Date(new Date().setDate(new Date().getDate() - 1))
  const yesterdayStart = new Date(yesterday).setHours(0, 0, 0, 0)
  const yesterdayEnd = new Date(yesterday).setHours(23, 59, 59, 999)
  return { $gte: yesterdayStart, $lte: yesterdayEnd }
}

export async function dateWeek (filter: Filter): Promise<ObjQueryType<any>> {
  const day = new Date().getDay()
  const startDayDiff = day === 0 ? 6 : day - 1
  const endDayDiff = 7 - startDayDiff
  const weekStart = new Date(new Date().setDate(new Date().getDate() - startDayDiff)).setHours(0, 0, 0, 0)
  const weekEnd = new Date(new Date().setDate(new Date().getDate() + endDayDiff)).setHours(23, 59, 59, 999)
  return { $gte: weekStart, $lte: weekEnd }
}

export async function dateNextWeek (filter: Filter): Promise<ObjQueryType<any>> {
  const day = new Date().getDay()
  const startDayDiff = day === 0 ? 6 : day - 1
  const endDayDiff = 7 - startDayDiff
  const weekStart = new Date(new Date().setDate(new Date().getDate() - startDayDiff + 7)).setHours(0, 0, 0, 0)
  const weekEnd = new Date(new Date().setDate(new Date().getDate() + endDayDiff + 7)).setHours(23, 59, 59, 999)
  return { $gte: weekStart, $lte: weekEnd }
}

export async function dateMonth (filter: Filter): Promise<ObjQueryType<any>> {
  const today = new Date()
  const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0)
  const monthStart = new Date(new Date().setDate(1)).setHours(0, 0, 0, 0)
  const monthEnd = lastDayOfMonth.setHours(23, 59, 59, 999)
  return { $gte: monthStart, $lte: monthEnd }
}

export async function dateNextMonth (filter: Filter): Promise<ObjQueryType<any>> {
  const today = new Date()
  const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0)
  const monthStart = new Date(new Date().setMonth(new Date().getMonth() + 1, 1)).setHours(0, 0, 0, 0)
  const monthEnd = lastDayOfMonth.setHours(23, 59, 59, 999)
  return { $gte: monthStart, $lte: monthEnd }
}

export async function dateNotSpecified (filter: Filter): Promise<ObjQueryType<any>> {
  return { $exists: false }
}

export async function dateCustom (filter: Filter): Promise<ObjQueryType<any>> {
  if (filter.value.length === 1) {
    const todayStart = new Date(filter.value[0]).setHours(0, 0, 0, 0)
    const todayEnd = new Date(filter.value[0]).setHours(23, 59, 59, 999)
    return { $gte: todayStart, $lte: todayEnd }
  }
  if (filter.value.length === 2) {
    const todayStart = new Date(filter.value[0]).setHours(0, 0, 0, 0)
    const todayEnd = new Date(filter.value[1]).setHours(23, 59, 59, 999)
    return { $gte: todayStart, $lte: todayEnd }
  }
  return await dateNotSpecified(filter)
}

/**
 * @public
 */
export const FilterQuery = {
  queries: new Map<number, LiveQuery>(),
  results: new Map<number, Array<Ref<Doc>>>(),

  getLiveQuery (index: number): LiveQuery {
    const current = FilterQuery.queries.get(index)
    if (current !== undefined) return current
    const query = createQuery(true)
    this.queries.set(index, query)
    return query
  },
  remove (index: number): void {
    const lq = this.queries.get(index)
    lq?.unsubscribe()
    this.queries.delete(index)
    this.results.delete(index)
  }
}

export async function getRefs (filter: Filter, onUpdate: () => void): Promise<Array<Ref<Doc>>> {
  const lq = FilterQuery.getLiveQuery(filter.index)
  const client = getClient()
  const mode = await client.findOne(view.class.FilterMode, { _id: filter.mode })
  if (mode === undefined) return []
  const result = await getResource(mode.result)
  const newValue = await result(filter, () => {})
  if (FilterQuery.queries.get(filter.index) !== lq) return []
  const promise = new Promise<Array<Ref<Doc>>>((resolve, reject) => {
    const refresh = lq.query(
      filter.key._class,
      {
        [filter.key.key]: newValue
      },
      (refs: FindResult<Doc>) => {
        const result = Array.from(new Set(refs.map((p) => p._id)))
        FilterQuery.results.set(filter.index, result)
        resolve(result)
        onUpdate()
      }
    )
    if (!refresh) {
      resolve(FilterQuery.results.get(filter.index) ?? [])
    }
  })
  return await promise
}

function buildRefFilterKey (
  hierarchy: Hierarchy,
  _class: Ref<Class<Doc>>,
  key: string,
  attribute: AnyAttribute
): KeyFilter | undefined {
  const isRef = hierarchy.isDerived(attribute.type._class, core.class.RefTo)
  if (isRef) {
    const targetClass = (attribute.type as RefTo<Doc>).to
    const filter = hierarchy.classHierarchyMixin(targetClass, view.mixin.AttributeFilter)
    if (filter?.component !== undefined) {
      return {
        _class,
        key,
        attribute,
        label: attribute.label,
        component: filter.component,
        group: filter.group
      }
    }
  }
}

export function buildFilterKey (
  hierarchy: Hierarchy,
  _class: Ref<Class<Doc>>,
  key: string,
  attribute: AnyAttribute
): KeyFilter | undefined {
  const ref = buildRefFilterKey(hierarchy, _class, key, attribute)
  if (ref != null) return ref

  const isCollection = hierarchy.isDerived(attribute.type._class, core.class.Collection)
  const targetClass = isCollection ? (attribute.type as Collection<AttachedDoc>).of : attribute.type._class
  // Attributes made outside Fusion can name a type class absent from the model
  if (!hierarchy.hasClass(targetClass)) return undefined
  const clazz = hierarchy.getClass(targetClass)
  const filter = hierarchy.as(clazz, view.mixin.AttributeFilter)

  if (filter.component === undefined) return undefined
  return {
    _class,
    key: isCollection ? '_id' : key,
    attribute,
    label: attribute.label,
    component: filter.component,
    group: filter.group
  }
}

interface FilterModes {
  modes: Array<Ref<FilterMode>>
  mode: Ref<FilterMode>
}

export function getFilterModes (component: AnyComponent, attribute?: AnyAttribute): FilterModes | undefined {
  if (component === view.component.ObjectFilter) {
    return {
      modes: [view.filter.FilterObjectIn, view.filter.FilterObjectNin],
      mode: view.filter.FilterObjectIn
    }
  }
  if (component === view.component.ValueFilter) {
    return {
      modes: [view.filter.FilterValueIn, view.filter.FilterValueNin],
      mode: view.filter.FilterValueIn
    }
  }
  if (component === view.component.TimestampFilter) {
    return {
      modes: [view.filter.FilterBefore, view.filter.FilterAfter],
      mode: view.filter.FilterBefore
    }
  }
  if (component === view.component.StringFilter) {
    return {
      modes: [view.filter.FilterValueIn, view.filter.FilterValueNin, view.filter.FilterContains],
      mode: view.filter.FilterContains
    }
  }
  if (component === view.component.ArrayFilter) {
    return { modes: [view.filter.FilterArrayAll, view.filter.FilterArrayAny], mode: view.filter.FilterArrayAll }
  }
  if (component === view.component.PersonIdFilter) {
    return { modes: [view.filter.FilterObjectIn, view.filter.FilterObjectNin], mode: view.filter.FilterObjectIn }
  }
  if (component === view.component.DateFilter) {
    const modes = [
      view.filter.FilterDateToday,
      view.filter.FilterDateYesterday,
      view.filter.FilterDateWeek,
      view.filter.FilterDateM,
      view.filter.FilterDateCustom,
      view.filter.FilterBefore,
      view.filter.FilterAfter,
      view.filter.FilterDateBetween
    ]
    if (attribute?.type._class === core.class.TypeDate) {
      modes.push(
        view.filter.FilterDateOutdated,
        view.filter.FilterDateNextW,
        view.filter.FilterDateNextM,
        view.filter.FilterDateNotSpecified
      )
    }
    return { modes, mode: modes[0] }
  }
}

export function createFilter (_class: Ref<Class<Doc>>, key: string, value: any[]): Filter | undefined {
  const client = getClient()
  const hierarchy = client.getHierarchy()
  const attribute = hierarchy.getAttribute(_class, key)
  const filterKey = buildFilterKey(hierarchy, _class, key, attribute)
  if (filterKey === undefined) return

  const modes = getFilterModes(filterKey.component, attribute)
  if (modes === undefined) return
  return {
    key: filterKey,
    value,
    index: 1,
    modes: modes.modes,
    mode: modes.mode
  }
}

export function getFilterKey (_class: Ref<Class<Doc>> | undefined): string {
  const loc = getCurrentResolvedLocation()
  loc.path.length = 3
  loc.fragment = undefined
  loc.query = undefined
  let res = 'filter' + locationToUrl(loc)
  if (_class !== undefined) {
    res = res + _class
  }
  return res
}

/**
 * Returns a new array where the selected values have been moved to the beginning
 *
 * @export
 * @template T
 * @param {T[]} values
 * @param {(value: T) => boolean} checkIsSelected
 * @returns {readonly T[]}
 */
export function sortFilterValues<T> (values: T[], checkIsSelected: (value: T) => boolean): T[] {
  const selectedValues: T[] = []
  const notSelectedValues: T[] = []

  for (const value of values) {
    if (checkIsSelected(value)) {
      selectedValues.push(value)
    } else {
      notSelectedValues.push(value)
    }
  }

  return [...selectedValues, ...notSelectedValues]
}

/**
 * The number of milliseconds of delay before changing the filter value
 *
 * @type {200}
 */
export const FILTER_DEBOUNCE_MS: 200 = 200

/**
 * Adds the conditions of `filters` to a copy of `query`: the query the filter bar sends to the list.
 * @public
 */
export async function filtersToQuery (
  client: TxOperations,
  query: DocumentQuery<Doc>,
  filters: Filter[],
  onUpdate: () => void,
  isActive: () => boolean = () => true,
  strict: boolean = false
): Promise<DocumentQuery<Doc>> {
  const hierarchy = client.getHierarchy()
  const newQuery = hierarchy.clone(query)
  for (const filter of filters) {
    if (!isActive()) throw new Error('Filter query cancelled')
    const mode = await client.findOne(view.class.FilterMode, { _id: filter.mode })
    if (!isActive()) throw new Error('Filter query cancelled')
    if (mode === undefined) {
      if (strict) throw new Error('Unknown filter mode')
      continue
    }
    const result = await getResource(mode.result)
    if (!isActive()) throw new Error('Filter query cancelled')
    const newValue = await result(filter, onUpdate)

    if (Object.keys(newValue).length === 0) continue

    let filterKey = filter.key.key

    const attr = hierarchy.getAttribute(filter.key._class, filter.key.key)
    if (hierarchy.isMixin(attr.attributeOf)) {
      filterKey = attr.attributeOf + '.' + filter.key.key
    }

    if (newQuery[filterKey] === null || newQuery[filterKey] === undefined) {
      newQuery[filterKey] = newValue
      continue
    }
    let merged = false
    for (const key in newValue) {
      if (newQuery[filterKey][key] === undefined) {
        if (key === '$in' && typeof newQuery[filterKey] === 'string') {
          newQuery[filterKey] = { $in: newValue[key].filter((p: any) => p === newQuery[filterKey]) }
        } else {
          newQuery[filterKey][key] = newValue[key]
        }
        merged = true
        continue
      }
      if (key === '$in') {
        newQuery[filterKey][key] = newQuery[filterKey][key].filter((p: any) => newValue[key].includes(p))
        merged = true
        continue
      }
      if (key === '$nin') {
        newQuery[filterKey][key] = [...newQuery[filterKey][key], ...newValue[key]]
        merged = true
        continue
      }
      if (key === '$lt') {
        newQuery[filterKey][key] = newQuery[filterKey][key] < newValue[key] ? newQuery[filterKey][key] : newValue[key]
        merged = true
        continue
      }
      if (key === '$gt') {
        newQuery[filterKey][key] = newQuery[filterKey][key] > newValue[key] ? newQuery[filterKey][key] : newValue[key]
        merged = true
        continue
      }
    }
    if (!merged) {
      Object.assign(newQuery[filterKey], newValue)
    }
  }
  return newQuery
}

// Conditions are saved as JSON of `Filter[]`, as a saved view keeps them.
function isRecord (value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Stored conditions are user data; the filter components crash on any other shape
function isFilter (value: unknown): value is Filter {
  if (!isRecord(value) || !isRecord(value.key)) return false
  const key = value.key
  return (
    typeof key._class === 'string' &&
    typeof key.key === 'string' &&
    typeof key.label === 'string' &&
    typeof key.component === 'string' &&
    isRecord(key.attribute) &&
    isRecord(key.attribute.type) &&
    typeof value.mode === 'string' &&
    Array.isArray(value.value) &&
    (value.nested === undefined || isFilter(value.nested))
  )
}

// Malformed conditions are dropped; a missing or repeated index (it keys live queries) is renewed
export function parseFilters (value: string): Filter[] {
  if (value === '') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const indexes = new Set<number>()
  return parsed.filter(isFilter).map((filter) => {
    let index = filter.index
    while (typeof index !== 'number' || indexes.has(index)) index = Math.floor(Math.random() * 1_000_000_000) + 1
    indexes.add(index)
    return index === filter.index ? filter : { ...filter, index }
  })
}

export function serializeFilters (filters: Filter[]): string {
  return filters.length === 0 ? '' : JSON.stringify(filters)
}
