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
  type AnyAttribute,
  type ArrOf,
  type AttachedDoc,
  type Class,
  type Client,
  type Doc,
  type PersonId,
  type Ref,
  type RefTo,
  type WorkspaceUuid
} from '@hcengineering/core'
import contact, { type Person, type SocialIdentityRef } from '@hcengineering/contact'
import { type MarkupNode } from '@hcengineering/text-core'

function imageBlobId (src: unknown, filesUrl: string | undefined, workspace: WorkspaceUuid): string | undefined {
  if (typeof src !== 'string' || filesUrl === undefined) return
  try {
    const url = new URL(src)
    const template = new URL(filesUrl)
    const prefix = template.pathname.match(/^(.*\/blob\/):workspace\/:blobId(?:\/:filename)?$/)?.[1]
    // URL normalizes dot segments and backslashes. Match the original path before granting access.
    if (
      prefix === undefined ||
      (template.protocol !== 'http:' && template.protocol !== 'https:') ||
      filesUrl !== `${template.origin}${template.pathname}` ||
      url.origin !== template.origin ||
      src !== `${url.origin}${url.pathname}`
    ) {
      return
    }
    const workspacePath = `${prefix}${workspace}/`
    if (!url.pathname.startsWith(workspacePath)) return
    const segments = url.pathname.slice(workspacePath.length).split('/')
    if (segments.length > 2 || segments.some((segment) => segment === '')) return
    const [blobId, filename] = segments.map(decodeURIComponent)
    if (blobId.includes('/') || blobId.includes('\\') || blobId.includes('\u0000') || filename?.includes('\\')) {
      return
    }
    return blobId
  } catch {
    return undefined
  }
}

/**
 * Collects the file scope of an already-authorized publication target. The caller must
 * validate PublicLink and its current space before publishing this set to Datalake.
 * No permissions are written here. Snapshot/read failures propagate: never publish a partial set.
 */
export async function collectPublicFiles (
  client: Pick<Client, 'findAll' | 'getHierarchy'>,
  doc: Doc,
  loadMarkup: (snapshot: string) => Promise<string>,
  source?: { filesUrl: string | undefined, workspace: WorkspaceUuid }
): Promise<string[]> {
  const h = client.getHierarchy()
  const files = new Set<string>()
  const add = (value: unknown): void => {
    if (
      typeof value === 'string' &&
      value !== '' &&
      !value.includes('://') &&
      !value.startsWith('data:') &&
      !value.startsWith('blob:')
    ) {
      files.add(value)
    }
  }
  const valueOf = (object: Doc, name: string): unknown => (object as Doc & Record<string, unknown>)[name]
  const blobAttributes = (_class: Ref<Class<Doc>>): Array<[string, AnyAttribute]> =>
    [...h.getAllAttributes(_class)].filter(
      ([, attr]) =>
        attr.type._class === core.class.TypeBlob ||
        (attr.type._class === core.class.RefTo && (attr.type as RefTo<Doc>).to === core.class.Blob)
    )

  for (const [name] of blobAttributes(doc._class)) add(valueOf(doc, name))
  const owners = new Map<Ref<Class<AttachedDoc>>, Set<string>>()
  for (const _class of h.getDescendants(core.class.AttachedDoc)) {
    for (const [name, attr] of blobAttributes(_class as Ref<Class<Doc>>)) {
      const owner = attr.attributeOf as Ref<Class<AttachedDoc>>
      let names = owners.get(owner)
      if (names === undefined) owners.set(owner, (names = new Set()))
      names.add(name)
    }
  }
  for (const [owner, names] of owners) {
    const attached = await client.findAll(owner, {
      attachedTo: doc._id,
      attachedToClass: { $in: h.getAncestors(doc._class) }
    })
    for (const child of attached) {
      const embedding = 'attachment:class:Embedding' as Ref<Class<Doc>>
      const contentType = valueOf(child, 'type')
      if (
        typeof contentType === 'string' &&
        contentType.startsWith('image/') &&
        h.hasClass(embedding) &&
        h.isDerived(child._class, embedding)
      ) {
        continue
      }
      // Image embeddings are allowed only while referenced in the text. Non-image
      // embeddings remain direct files (e.g. an uploaded PDF block).
      for (const name of names) add(valueOf(child, name))
    }
  }

  for (const [name, attr] of h.getAllAttributes(doc._class)) {
    const value = valueOf(doc, name)
    if (typeof value !== 'string' || value === '') continue
    const markup =
      attr.type._class === core.class.TypeMarkup
        ? value
        : attr.type._class === core.class.TypeCollaborativeDoc
          ? await loadMarkup(value)
          : undefined
    if (markup === undefined || markup === '') continue
    // Legacy TypeMarkup can contain plain text or HTML; snapshots must be JSON.
    if (attr.type._class === core.class.TypeMarkup && !markup.trimStart().startsWith('{')) continue
    const nodes: unknown[] = [JSON.parse(markup)]
    while (nodes.length > 0) {
      const node = nodes.pop()
      if (node === null || typeof node !== 'object') continue
      const { type, attrs, content } = node as Partial<MarkupNode>
      if (type === 'image') {
        const fileId = attrs?.['file-id']
        add(fileId ?? (source !== undefined ? imageBlobId(attrs?.src, source.filesUrl, source.workspace) : undefined))
      }
      if (type === 'emoji' && attrs?.kind === 'image') add(attrs.image)
      if (Array.isArray(content)) nodes.push(...content)
    }
  }

  // Same person scope as SpaceSecurityMiddleware.getGuestScope: typed Person references
  // plus people owning the author's/editor's social identities, not all workspace contacts.
  if (h.hasClass(contact.class.Person)) {
    const people = new Set<Ref<Person>>()
    for (const [name, attr] of h.getAllAttributes(doc._class)) {
      const type = attr.type._class === core.class.ArrOf ? (attr.type as ArrOf<Doc>).of : attr.type
      if (type._class !== core.class.RefTo || !h.isDerived((type as RefTo<Doc>).to, contact.class.Person)) continue
      const value = valueOf(doc, name)
      for (const ref of Array.isArray(value) ? value : [value]) {
        if (typeof ref === 'string') people.add(ref as Ref<Person>)
      }
    }
    const authors = [doc.createdBy, doc.modifiedBy].filter((it): it is PersonId => it != null)
    if (authors.length > 0 && h.hasClass(contact.class.SocialIdentity)) {
      const identities = await client.findAll(contact.class.SocialIdentity, {
        _id: { $in: authors as SocialIdentityRef[] }
      })
      for (const identity of identities) people.add(identity.attachedTo)
    }
    if (people.size > 0) {
      const persons = await client.findAll(contact.class.Person, { _id: { $in: [...people] } })
      for (const person of persons) add(person.avatar)
    }
  }
  return [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}
