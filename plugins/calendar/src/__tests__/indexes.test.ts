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
import core, { type DomainIndexConfiguration, type TxCreateDoc } from '@hcengineering/core'
import { Builder } from '@hcengineering/model'
import { DOMAIN_EVENT, createModel } from '../model'

const builder = new Builder()
createModel(builder)

function eventIndexes (): DomainIndexConfiguration['indexes'] | undefined {
  const tx = builder.getTxes().find((it) => {
    const create = it as TxCreateDoc<DomainIndexConfiguration>
    return create.objectClass === core.class.DomainIndexConfiguration && create.attributes.domain === DOMAIN_EVENT
  }) as TxCreateDoc<DomainIndexConfiguration> | undefined
  return tx?.attributes.indexes
}

describe('calendar model indexes', () => {
  // The love service reads the overrides of a series by this id on every join, and the calendar
  // trigger does the same on every event change.
  it('indexes the series of an occurrence', () => {
    expect(eventIndexes()).toContainEqual({ keys: { recurringEventId: 1 } })
  })
})
