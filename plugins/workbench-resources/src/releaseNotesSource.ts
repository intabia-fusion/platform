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

import type { ReleaseNoteMedia, ReleaseNotes } from '@hcengineering/workbench'

const sectionNames = ['added', 'improved', 'fixed'] as const

function record (value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function docsAsset (value: unknown, docs: URL): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') return
  try {
    const url = new URL(value, docs)
    if (url.origin === docs.origin && url.pathname.startsWith(docs.pathname)) return url.href
  } catch {
    // Invalid asset URLs are omitted without removing the text of the change.
  }
}

function readMedia (value: unknown, docs: URL, changeTitle: string): ReleaseNoteMedia[] {
  if (!Array.isArray(value)) return []
  const media: ReleaseNoteMedia[] = []
  for (const raw of value) {
    const item = record(raw)
    const src = docsAsset(item?.src, docs)
    if (item === undefined || src === undefined) continue
    if (item.type === 'image' && typeof item.alt === 'string') {
      const alt = item.alt.trim() === '' ? changeTitle : item.alt
      media.push({ type: 'image', src, alt, thumbnail: docsAsset(item.thumbnail, docs) })
    } else if (item.type === 'video') {
      const title = typeof item.title === 'string' ? item.title : undefined
      media.push({ type: 'video', src, title, poster: docsAsset(item.poster, docs) })
    }
  }
  return media
}

export function parseReleaseNotes (data: unknown, version: string, docs: URL): ReleaseNotes | undefined {
  const value = record(data)
  if (value?.version !== version) return
  const source = record(value.sections)
  if (source === undefined) return
  const sections: ReleaseNotes['sections'] = {}
  for (const key of sectionNames) {
    const items = source[key]
    if (!Array.isArray(items)) continue
    sections[key] = items.flatMap((raw) => {
      const item = record(raw)
      if (typeof item?.title !== 'string' || item.title.trim() === '') return []
      const description = typeof item.description === 'string' ? item.description : undefined
      return [{ title: item.title, description, media: readMedia(item.media, docs, item.title) }]
    })
  }
  return {
    version,
    date: typeof value.date === 'string' ? value.date : undefined,
    featured: value.featured === true,
    sections
  }
}

export async function loadPublishedReleaseNotes (frontUrl: string, version: string): Promise<ReleaseNotes | undefined> {
  const docs = new URL('/docs/', frontUrl)
  if (docs.protocol !== 'https:' && docs.protocol !== 'http:') return
  const response = await fetch(new URL(`release-notes/v${version}.json`, docs), { cache: 'no-cache' })
  if (!response.ok) return
  return parseReleaseNotes(await response.json(), version, docs)
}
