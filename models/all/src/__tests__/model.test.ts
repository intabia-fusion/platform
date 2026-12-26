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
  ClassifierKind,
  Hierarchy,
  MeasureMetricsContext,
  ModelDb,
  type Class,
  type Classifier,
  type Doc,
  type Mixin,
  type Ref,
  type Tx
} from '@hcengineering/core'
import testManagement from '@hcengineering/test-management'
import converter from '@hcengineering/converter'
import desktopPreferences from '@hcengineering/desktop-preferences'
import emoji from '@hcengineering/emoji'
import exportPlugin from '@hcengineering/export'
import rating from '@hcengineering/rating'
import guest from '@hcengineering/guest'
import survey from '@hcengineering/survey'
import inventory from '@hcengineering/inventory'
import attachment from '@hcengineering/attachment'
import gmail from '@hcengineering/gmail'
import telegram from '@hcengineering/telegram'
import templates from '@hcengineering/templates'
import aiBot from '@hcengineering/ai-bot'
import textEditor from '@hcengineering/text-editor'
import tags from '@hcengineering/tags'
import preference from '@hcengineering/preference'
import print from '@hcengineering/print'
import pulse from '@hcengineering/pulse'
import support from '@hcengineering/support'
import uploader from '@hcengineering/uploader'
import request from '@hcengineering/request'
import calendar from '@hcengineering/calendar'
import questions from '@hcengineering/questions'
import builder from '..'

const ctx = new MeasureMetricsContext('test', {})

let model: Tx[]
let hierarchy: Hierarchy
let modelDb: ModelDb

beforeAll(() => {
  model = builder().getTxes()
  hierarchy = new Hierarchy()
  for (const tx of model) {
    hierarchy.tx(tx)
  }
  modelDb = new ModelDb(hierarchy)
  modelDb.addTxes(ctx, model, true)
})

function classifiers (): Ref<Classifier>[] {
  return modelDb.findAllSync(core.class.Class, {}).map((it) => it._id as Ref<Classifier>)
}

describe('built model resolves', () => {
  it('preserves request, calendar and questions schemas', () => {
    expect(hierarchy.getClass(request.class.Request).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.findDomain(request.class.Request)).toBe('request')
    for (const name of ['requested', 'approved', 'status', 'rejected', 'comments']) {
      expect(hierarchy.getAttribute(request.class.Request, name)).toBeDefined()
    }
    expect(hierarchy.isMixin(request.mixin.RequestDecisionComment)).toBe(true)
    expect(hierarchy.getClass(calendar.class.Event).extends).toBe(core.class.AttachedDoc)
    for (const name of ['calendar', 'title', 'date', 'dueDate']) {
      expect(hierarchy.getAttribute(calendar.class.Event, name)).toBeDefined()
    }
    expect(hierarchy.getClass(questions.class.Question).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.findDomain(questions.class.Question)).toBe('questions')
    expect(hierarchy.getClass(questions.class.Assessment).extends).toBe(questions.class.Question)
    for (const name of ['rank', 'title', 'owner', 'releasedOn', 'releasedBy']) {
      expect(hierarchy.getAttribute(questions.class.Question, name)).toBeDefined()
    }
  })

  it('preserves the export result model', () => {
    expect(hierarchy.getClass(exportPlugin.class.ExportResultRecord).extends).toBe(core.class.Doc)
    expect(hierarchy.findDomain(exportPlugin.class.ExportResultRecord)).toBe('export')
    expect(hierarchy.getAttribute(exportPlugin.class.ExportResultRecord, 'exportedCount')).toBeDefined()
  })

  it('preserves rating class parents', () => {
    expect(hierarchy.getClass(rating.class.DocReaction).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(rating.class.PersonRating).extends).toBe(core.class.Doc)
  })

  it('preserves guest, survey and inventory model schemas', () => {
    expect(hierarchy.getClass(guest.class.PublicLink).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(survey.class.Survey).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(survey.class.Poll).extends).toBe(core.class.Doc)
    expect(hierarchy.getAttribute(survey.class.Survey, 'name')).toBeDefined()
    expect(hierarchy.getAttribute(survey.class.Poll, 'survey')).toBeDefined()
    for (const id of [inventory.class.Category, inventory.class.Product, inventory.class.Variant]) {
      expect(hierarchy.getClass(id).extends).toBe(core.class.AttachedDoc)
      expect(hierarchy.getAttribute(id, 'name')).toBeDefined()
    }
    expect(hierarchy.getAttribute(inventory.class.Variant, 'sku')).toBeDefined()
  })

  it('preserves tags, preferences and print registrations', () => {
    expect(hierarchy.getClass(tags.class.TagElement).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(tags.class.TagReference).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.getClass(tags.class.TagCategory).extends).toBe(core.class.Doc)
    expect(hierarchy.findDomain(tags.class.TagElement)).toBe('tags')
    expect(hierarchy.getAttribute(tags.class.TagReference, 'tag').type).toMatchObject({ to: tags.class.TagElement })
    expect(hierarchy.getAttribute(tags.class.TagElement, 'color').type._class).toBe(core.class.TypeString)
    expect(hierarchy.getAttribute(tags.class.TagCategory, 'tags')).toBeDefined()
    expect(hierarchy.getClass(preference.class.Preference).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(preference.class.SpacePreference).extends).toBe(preference.class.Preference)
    expect(hierarchy.getAttribute(preference.class.Preference, 'attachedTo')).toBeDefined()
    expect(hierarchy.getAttribute(preference.class.SpacePreference, 'attachedTo').type).toMatchObject({
      to: core.class.Space
    })
    expect(modelDb.findObject(print.action.Print)).toMatchObject({ action: print.actionImpl.Print })
    expect(modelDb.findObject(print.previewExtension.DOCX)).toMatchObject({ component: print.component.DOCXViewer })
  })

  it('preserves attachment, Gmail and Telegram schemas', () => {
    expect(hierarchy.getClass(attachment.class.Attachment).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.getClass(attachment.class.Embedding).extends).toBe(attachment.class.Attachment)
    expect(hierarchy.getAttribute(attachment.class.Attachment, 'file')).toBeDefined()
    expect(hierarchy.getClass(gmail.class.Message).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.getClass(gmail.class.NewMessage).extends).toBe(core.class.Doc)
    expect(hierarchy.getAttribute(gmail.class.Message, 'subject')).toBeDefined()
    expect(hierarchy.getAttribute(gmail.class.SharedMessages, 'messages')).toBeDefined()
    expect(hierarchy.getClass(telegram.class.Message).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.getClass(telegram.class.NewMessage).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.getAttribute(telegram.class.Message, 'content')).toBeDefined()
    expect(hierarchy.getAttribute(telegram.class.SharedMessages, 'messages')).toBeDefined()
    expect(modelDb.findObject(gmail.providers.EmailNotificationProvider)).toMatchObject({ holdMs: 60 * 60 * 1000 })
  })

  it('preserves templates, AI bot and text editor schemas', () => {
    expect(hierarchy.getClass(templates.class.MessageTemplate).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(templates.class.TemplateCategory).extends).toBe(core.class.Space)
    expect(hierarchy.getAttribute(templates.class.MessageTemplate, 'title')).toBeDefined()
    expect(hierarchy.getAttribute(templates.class.MessageTemplate, 'message')).toBeDefined()
    expect(hierarchy.getClass(aiBot.class.AIRequest).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(aiBot.class.AudioTranscribe).extends).toBe(attachment.class.Attachment)
    expect(hierarchy.getAttribute(aiBot.class.AIRequest, 'status')).toBeDefined()
    expect(hierarchy.getAttribute(aiBot.class.AudioTranscribe, 'state')).toBeDefined()
    expect(hierarchy.getClass(textEditor.class.RefInputActionItem).extends).toBe(core.class.Doc)
    expect(hierarchy.getClass(textEditor.class.TextEditorAction).extends).toBe(core.class.Doc)
    expect(modelDb.findObject(templates.ids.TemplatePopupAction)).toMatchObject({
      action: templates.action.ShowTemplates
    })
  })

  it('has a non-trivial model', () => {
    expect(model.length).toBeGreaterThan(1000)
    expect(classifiers().length).toBeGreaterThan(100)
  })

  it('preserves test-management class IDs and test case metadata', () => {
    expect(testManagement.class.TestCase).toBe('testManagement:class:TestCase')
    expect(testManagement.class.TestSuite).toBe('testManagement:class:TestSuite')
    expect(hierarchy.getClass(testManagement.class.TestCase).extends).toBe(core.class.AttachedDoc)
    expect(hierarchy.findDomain(testManagement.class.TestCase)).toBe('test-management')
    expect(hierarchy.getAttribute(testManagement.class.TestCase, 'status')).toMatchObject({
      readonly: true,
      type: { _class: testManagement.class.TypeTestCaseStatus }
    })
    expect(hierarchy.getAttribute(testManagement.class.TestSuite, 'testCases').type).toMatchObject({
      of: testManagement.class.TestCase
    })
  })

  it('preserves the classes and mixins of the integrated models', () => {
    expect(hierarchy.getClass(desktopPreferences.class.DesktopNotificationPreference).extends).toBe(
      'preference:class:Preference'
    )
    expect(hierarchy.getClass(support.class.SupportConversation).extends).toBe('preference:class:Preference')
    expect(hierarchy.findDomain(support.class.SupportSystem)).toBe('model')
    expect(hierarchy.isMixin(converter.mixin.MarkdownValueFormatter)).toBe(true)
    expect(hierarchy.getClass(converter.mixin.MarkdownValueFormatter).extends).toBe(core.class.Class)
    expect(hierarchy.findDomain(emoji.class.CustomEmoji)).toBe('emoji')
    expect(hierarchy.getAttribute(emoji.class.CustomEmoji, 'shortcode')).toMatchObject({
      readonly: true,
      type: { _class: core.class.TypeString }
    })
    expect(hierarchy.getAttribute(emoji.class.CustomEmoji, 'image')).toMatchObject({
      readonly: true,
      type: { to: core.class.Blob }
    })
    expect(hierarchy.findDomain(uploader.class.UploadHandlerDefinition)).toBe('model')
    expect(pulse.class.DocumentPresence).toBe('pulse:class:DocumentPresence')
    expect(hierarchy.findDomain(pulse.class.DocumentPresence)).toBe('transient')
    expect(hierarchy.classHierarchyMixin(pulse.class.DocumentPresence, core.mixin.TransientTTL)?.ttl).toBe(10)
    expect(hierarchy.classHierarchyMixin(pulse.class.TypingIndicator, core.mixin.TransientTTL)?.ttl).toBe(3)
    expect(hierarchy.classHierarchyMixin(pulse.class.WorkspacesNotification, core.mixin.TransientTTL)?.ttl).toBe(300)
  })

  it('resolves every class up to core:class:Obj', () => {
    const broken: string[] = []
    for (const _id of classifiers()) {
      const cl = hierarchy.getClass(_id)
      if (cl.kind === ClassifierKind.INTERFACE) continue
      if (!hierarchy.getAncestors(_id).includes(core.class.Obj)) {
        broken.push(_id)
      }
    }
    expect(broken).toEqual([])
  })

  // A domain declared on any ancestor must stay reachable from the class itself.
  it('inherits a domain from ancestors', () => {
    const notInherited: string[] = []
    for (const _id of classifiers()) {
      const cl = hierarchy.getClass(_id)
      if (cl.kind !== ClassifierKind.CLASS) continue
      const fromAncestor = hierarchy.getAncestors(_id).some((a) => hierarchy.findClass(a)?.domain !== undefined)
      if (fromAncestor && hierarchy.findDomain(_id) === undefined) {
        notInherited.push(_id)
      }
    }
    expect(notInherited).toEqual([])
  })

  it('lists every class as a descendant of core:class:Obj', () => {
    const descendants = new Set(hierarchy.getDescendants(core.class.Obj))
    const missing = classifiers().filter((it) => !descendants.has(it))
    expect(missing).toEqual([])
  })

  it('resolves parents of every class', () => {
    const unresolved: string[] = []
    for (const _id of classifiers()) {
      const cl = hierarchy.getClass(_id)
      if (cl.extends !== undefined && hierarchy.findClass(cl.extends) === undefined) {
        unresolved.push(`${_id} extends ${cl.extends}`)
      }
      for (const int of cl.implements ?? []) {
        if (hierarchy.findClass(int as unknown as Ref<Class<Doc>>) === undefined) {
          unresolved.push(`${_id} implements ${int}`)
        }
      }
    }
    expect(unresolved).toEqual([])
  })

  it('attaches every attribute to a known class', () => {
    const orphans: string[] = []
    for (const attr of modelDb.findAllSync(core.class.Attribute, {})) {
      if (hierarchy.findClass(attr.attributeOf) === undefined) {
        orphans.push(`${attr._id} of ${attr.attributeOf}`)
      }
    }
    expect(orphans).toEqual([])
  })

  it('shares one instance between ModelDb and Hierarchy', () => {
    for (const _id of classifiers().slice(0, 50)) {
      expect(modelDb.findObject(_id)).toBe(hierarchy.getClass(_id as Ref<Class<Doc>>))
    }
  })

  it('indexes every model document under its base classes', () => {
    const docs = modelDb.findAllSync(core.class.Doc, {})
    expect(docs.length).toBeGreaterThan(1000)
    const ids = new Set(docs.map((d) => d._id))
    for (const cls of [core.class.Class, core.class.Attribute]) {
      for (const doc of modelDb.findAllSync(cls, {})) {
        expect(ids.has(doc._id)).toBe(true)
      }
    }
  })
})

// The overlay is only useful if it answers exactly what a standalone model answers.
describe('shared overlay answers like a standalone model', () => {
  let alone: { h: Hierarchy, db: ModelDb }
  let overlay: { h: Hierarchy, db: ModelDb }
  let classes: Ref<Class<Doc>>[]

  beforeAll(() => {
    const aloneH = new Hierarchy()
    const aloneDb = new ModelDb(aloneH)
    aloneDb.addTxes(ctx, model, true)
    alone = { h: aloneH, db: aloneDb }

    const sharedH = new Hierarchy()
    const sharedDb = new ModelDb(sharedH)
    sharedDb.addTxes(ctx, model, true)
    sharedDb.freeze()
    const oh = new Hierarchy(sharedH)
    overlay = { h: oh, db: new ModelDb(oh, sharedDb) }

    classes = aloneDb.findAllSync(core.class.Class, {}).map((it) => it._id)
  })

  /** Compares per class and reports offenders - a bare boolean doesn't say which class broke. */
  function sameForEveryClass (
    name: string,
    fn: (m: { h: Hierarchy, db: ModelDb }, c: Ref<Class<Doc>>) => unknown
  ): void {
    const diff: string[] = []
    for (const c of classes) {
      const a = JSON.stringify(fn(alone, c) ?? null)
      const b = JSON.stringify(fn(overlay, c) ?? null)
      if (a !== b) diff.push(`${name} ${c}: ${a} != ${b}`)
    }
    expect(diff).toEqual([])
  }

  it('getAncestors', () => {
    sameForEveryClass('getAncestors', (m, c) => m.h.getAncestors(c))
  })

  it('getDescendants', () => {
    sameForEveryClass('getDescendants', (m, c) => [...m.h.getDescendants(c)].sort())
  })

  it('isDerived to Doc and Obj', () => {
    sameForEveryClass('isDerived', (m, c) => [m.h.isDerived(c, core.class.Doc), m.h.isDerived(c, core.class.Obj)])
  })

  it('findDomain', () => {
    sameForEveryClass('findDomain', (m, c) => m.h.findDomain(c))
  })

  it('getClass / isMixin / getBaseClass', () => {
    sameForEveryClass('getClass', (m, c) => m.h.getClass(c))
    sameForEveryClass('isMixin', (m, c) => m.h.isMixin(c))
    sameForEveryClass('getBaseClass', (m, c) => m.h.getBaseClass(c))
  })

  it('getAllAttributes / getOwnAttributes', () => {
    sameForEveryClass('getAllAttributes', (m, c) => [...m.h.getAllAttributes(c).keys()].sort())
    sameForEveryClass('getOwnAttributes', (m, c) => [...m.h.getOwnAttributes(c).keys()].sort())
  })

  it('findAttribute for every own attribute name', () => {
    const diff: string[] = []
    for (const c of classes) {
      for (const name of alone.h.getAllAttributes(c).keys()) {
        const a = alone.h.findAttribute(c, name)?._id
        const b = overlay.h.findAttribute(c, name)?._id
        if (a !== b) diff.push(`${c}.${name}: ${a} != ${b}`)
      }
    }
    expect(diff).toEqual([])
  })

  it('domains', () => {
    expect([...overlay.h.domains()].sort()).toEqual([...alone.h.domains()].sort())
  })

  it('getMixinClasses', () => {
    const mixins = classes.filter((it) => alone.h.isMixin(it)).slice(0, 25) as unknown as Ref<Mixin<Doc>>[]
    for (const mixin of mixins) {
      expect([...overlay.h.getMixinClasses(mixin)].sort()).toEqual([...alone.h.getMixinClasses(mixin)].sort())
    }
  })

  it('findAllSync by class, by _id and by $in', () => {
    const ids = alone.db.findAllSync(core.class.Doc, {}).map((it) => it._id)
    expect(overlay.db.findAllSync(core.class.Doc, {}).length).toBe(ids.length)
    for (const cls of [core.class.Class, core.class.Attribute, core.class.Mixin]) {
      expect(overlay.db.findAllSync(cls, {}).length).toBe(alone.db.findAllSync(cls, {}).length)
    }
    const sample = ids.slice(0, 200)
    for (const _id of sample) {
      expect(overlay.db.findObject(_id)).toEqual(alone.db.findObject(_id))
    }
    expect(overlay.db.findAllSync(core.class.Doc, { _id: { $in: sample } }).length).toBe(sample.length)
  })

  it('keeps every shared document frozen', () => {
    expect(overlay.db.findAllSync(core.class.Doc, {}).every((it) => Object.isFrozen(it))).toBe(true)
  })

  it('reads a mixin off a frozen shared document', () => {
    const diff: string[] = []
    for (const doc of overlay.db.findAllSync(core.class.Doc, {})) {
      for (const key of Object.keys(doc)) {
        const mixin = key as Ref<Mixin<Doc>>
        if (alone.h.findClass(key as Ref<Class<Doc>>)?.kind !== ClassifierKind.MIXIN) continue
        const a = JSON.stringify(Hierarchy.toDoc(alone.h.as(alone.db.getObject(doc._id), mixin)))
        const b = JSON.stringify(Hierarchy.toDoc(overlay.h.as(doc, mixin)))
        if (a !== b) diff.push(`${doc._id} as ${mixin}`)
      }
    }
    expect(diff).toEqual([])
  })
})
