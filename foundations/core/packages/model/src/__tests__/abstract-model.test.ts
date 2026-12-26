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
  type Class,
  type Obj,
  type Ref,
  type TxCreateDoc,
  type Attribute,
  type PropertyType
} from '@hcengineering/core'
import { Builder, Type, Prop, TypeString, UX } from '..'

const abstractId = 'test:class:Abstract' as Ref<Class<AbstractModel>>

@Type(abstractId, core.class.Obj)
@UX(core.string.String)
abstract class AbstractModel implements Obj {
  declare _class: Ref<Class<this>>

  @Prop(TypeString(), core.string.String)
  declare value: string
}

describe('abstract model declarations', () => {
  it('creates a classifier and its declared attribute', () => {
    const builder = new Builder()
    builder.createModel(AbstractModel)

    const [classifier, attribute] = builder.getTxes() as [
      TxCreateDoc<Class<AbstractModel>>,
      TxCreateDoc<Attribute<PropertyType>>
    ]
    expect(classifier.objectId).toBe(abstractId)
    expect(classifier.attributes.extends).toBe(core.class.Obj)
    expect(classifier.attributes.label).toBe(core.string.String)
    expect(attribute.objectId).toBe(`${abstractId}_value`)
    expect(attribute.attributes.attributeOf).toBe(abstractId)
    expect(attribute.attributes.name).toBe('value')
    expect(attribute.attributes.type).toEqual(TypeString())
  })
})
