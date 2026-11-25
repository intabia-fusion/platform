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
import core, { type AnyAttribute, type Class, type Doc, type Ref, type RefTo } from '@hcengineering/core'
import { getClient } from '@hcengineering/presentation'
import type { AnyComponent } from '@hcengineering/ui'
import type { Filter, FilterMode, KeyFilter, ReportFilterSession } from '@hcengineering/view'
import { buildFilterKey, FilterQuery, filtersToQuery, getFilterModes } from './filter'
import view from './plugin'

let nextIndex = -1

export function createReportFilterSession (): ReportFilterSession {
  const client = getClient()
  const hierarchy = client.getHierarchy()
  const indexes = new Map<string, number>()
  let disposed = false
  let generation = 0
  let activeKey = ''

  function clear (): void {
    generation++
    activeKey = ''
    for (const index of indexes.values()) FilterQuery.remove(index)
    indexes.clear()
  }

  function getKey (cls: Ref<Class<Doc>>, key: string, attributeId?: string): KeyFilter {
    const collection =
      key === '_id' && attributeId !== undefined
        ? Array.from(hierarchy.getAllAttributes(cls)).find(
            ([, attribute]) =>
              attribute._id === attributeId && hierarchy.isDerived(attribute.type._class, core.class.Collection)
          )
        : undefined
    const name = collection?.[0] ?? key
    const attribute = collection?.[1] ?? hierarchy.findAttribute(cls, key)
    const config = hierarchy.classHierarchyMixin(cls, view.mixin.ClassFilters)
    const preset = config?.filters?.find((item) => typeof item !== 'string' && item.key === name && item._class === cls)
    const configured =
      config?.filters?.some((item) =>
        typeof item === 'string' ? item === name : item.key === name && item._class === cls
      ) ?? false
    const issueReference = cls === 'tracker:class:TimeSpendReport' && name === 'attachedTo'
    if (
      attribute === undefined ||
      (attribute.hidden === true && !issueReference) ||
      (config?.ignoreKeys ?? []).includes(name) ||
      (config?.strict === true && !configured)
    ) { throw new Error('Unknown report filter field') }
    const built = buildFilterKey(hierarchy, cls, name, attribute)
    if (preset !== undefined && typeof preset !== 'string') { return { ...preset, attribute, label: preset.label ?? attribute.label } }
    if (built?.key !== key) throw new Error('Unsupported report filter field')
    return built
  }

  function allowedModes (component: AnyComponent, isRef: boolean, attribute: AnyAttribute): Array<Ref<FilterMode>> {
    const standard = getFilterModes(component, attribute)
    if (standard !== undefined) return [...standard.modes]
    const object = [view.filter.FilterObjectIn, view.filter.FilterObjectNin]
    if (isRef) return object
    throw new Error('Unsupported report filter component')
  }

  function normalizeFilters (_class: Ref<Class<Doc>>, filters: Filter[], remap: boolean): Filter[] {
    if (disposed) throw new Error('Filter session is closed')
    if (!['tracker:class:Issue', 'tracker:class:TimeSpendReport'].includes(_class)) { throw new Error('Invalid report class') }
    if (new Set(filters.map((filter) => filter?.index)).size !== filters.length) { throw new Error('Duplicate report filter index') }
    const used = new Set<number>()
    function one (filter: Filter, cls: Ref<Class<Doc>>, path: string): Filter {
      if (
        filter === null ||
        typeof filter !== 'object' ||
        filter.key === null ||
        typeof filter.key !== 'object' ||
        !Array.isArray(filter.value) ||
        !Number.isSafeInteger(filter.index)
      ) { throw new Error('Invalid report filter') }
      const key = filter.key.key
      if (
        typeof key !== 'string' ||
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key)
      ) { throw new Error('Invalid report filter field') }
      if (filter.key._class !== cls && !hierarchy.isDerived(cls, filter.key._class)) { throw new Error('Invalid report filter class') }
      const filterKey = getKey(cls, key, filter.key.attribute?._id)
      const attribute = filterKey.attribute
      const isRef = hierarchy.isDerived(attribute.type._class, core.class.RefTo)
      const modes = allowedModes(filterKey.component, isRef, attribute)
      if (isRef && filterKey.showNested !== false) {
        const target = hierarchy.findClass((attribute.type as RefTo<Doc>).to)
        if (target !== undefined && hierarchy.hasMixin(target, view.mixin.ClassFilters)) { modes.push(view.filter.FilterNestedMatch, view.filter.FilterNestedDontMatch) }
      }
      if (!modes.includes(filter.mode)) throw new Error('Unsupported report filter mode')
      const nested = filter.mode === view.filter.FilterNestedMatch || filter.mode === view.filter.FilterNestedDontMatch
      if (nested && (!isRef || filter.nested === undefined)) throw new Error('Invalid nested report filter')
      if (!nested && filter.nested !== undefined) throw new Error('Invalid nested report filter')
      const scalar = (value: unknown): boolean =>
        value === null || ['string', 'number', 'boolean'].includes(typeof value)
      if (
        !filter.value.every(
          (value) =>
            scalar(value) ||
            (Array.isArray(value) &&
              value.length === 2 &&
              scalar(value[0]) &&
              Array.isArray(value[1]) &&
              value[1].every(scalar))
        )
      ) { throw new Error('Invalid report filter value') }
      const id = `${path}/${filter.index}`
      if (!remap) {
        const result: Filter = {
          key: filterKey,
          mode: filter.mode,
          modes: nested
            ? [view.filter.FilterNestedMatch, view.filter.FilterNestedDontMatch]
            : modes.filter(
                (mode) => mode !== view.filter.FilterNestedMatch && mode !== view.filter.FilterNestedDontMatch
              ),
          value: filter.value,
          index: filter.index
        }
        if (nested && filter.nested !== undefined) { result.nested = one(filter.nested, (attribute.type as RefTo<Doc>).to, id) }
        return result
      }
      let index = indexes.get(id)
      if (index === undefined && Array.from(indexes.values()).includes(filter.index)) index = filter.index
      if (index === undefined) {
        index = nextIndex--
        indexes.set(id, index)
      }
      if (used.has(index)) throw new Error('Duplicate report filter index')
      indexes.set(id, index)
      used.add(index)
      const result: Filter = {
        key: filterKey,
        mode: filter.mode,
        modes: nested
          ? [view.filter.FilterNestedMatch, view.filter.FilterNestedDontMatch]
          : modes.filter(
              (mode) => mode !== view.filter.FilterNestedMatch && mode !== view.filter.FilterNestedDontMatch
            ),
        value: filter.value,
        index
      }
      if (nested && filter.nested !== undefined) { result.nested = one(filter.nested, (attribute.type as RefTo<Doc>).to, id) }
      return result
    }
    const result = filters.map((filter) => one(filter, _class, ''))
    if (remap) {
      for (const [key, index] of indexes) {
        if (!used.has(index)) {
          FilterQuery.remove(index)
          indexes.delete(key)
        }
      }
    }
    return result
  }

  return {
    normalize: (_class, filters) => normalizeFilters(_class, filters, false),
    async query (_class, filters, onUpdate) {
      const key = JSON.stringify([_class, filters])
      if (key !== activeKey) {
        activeKey = key
        generation++
        for (const index of indexes.values()) FilterQuery.remove(index)
        indexes.clear()
      }
      const current = generation
      return await filtersToQuery(
        client,
        {},
        normalizeFilters(_class, filters, true),
        () => {
          if (!disposed && current === generation) onUpdate()
        },
        () => !disposed && current === generation,
        true
      )
    },
    fromEquality (_class, query) {
      const filters: Filter[] = []
      for (const [key, value] of Object.entries(query)) {
        if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) { throw new Error('Cannot edit equality filter') }
        const filterKey = getKey(_class, key)
        const attribute = filterKey.attribute
        if (filterKey.component === view.component.DateFilter || filterKey.component === view.component.TimestampFilter) { throw new Error('Cannot edit equality filter') }
        const isRef = hierarchy.isDerived(attribute.type._class, core.class.RefTo)
        const modes = allowedModes(filterKey.component, isRef, attribute)
        const isObject = modes.includes(view.filter.FilterObjectIn)
        if (!isObject && !modes.includes(view.filter.FilterValueIn)) throw new Error('Cannot edit equality filter')
        const mode = isObject ? view.filter.FilterObjectIn : view.filter.FilterValueIn
        const displayValue = isRef && typeof value === 'string' ? value.toUpperCase() : value
        filters.push({
          key: filterKey,
          mode,
          modes,
          value: isObject ? [value] : [[displayValue, [value]]],
          index: filters.length + 1
        })
      }
      return normalizeFilters(_class, filters, false)
    },
    dispose () {
      disposed = true
      clear()
    },
    clear
  }
}
