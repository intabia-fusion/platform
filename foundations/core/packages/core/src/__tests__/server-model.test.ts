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

import serverCore, { serverCoreId } from '../server-model'
import serverCollaboration, { serverCollaborationId } from '../collaboration-server'

it('preserves server-core identifiers', () => {
  expect(serverCoreId).toBe('server-core')
  expect(serverCore.class.Trigger).toBe('server-core:class:Trigger')
  expect(serverCore.mixin.ObjectDDParticipant).toBe('server-core:mixin:ObjectDDParticipant')
  expect(serverCore.mixin.SearchPresenter).toBe('server-core:mixin:SearchPresenter')
  expect(serverCore.metadata.FrontUrl).toBe('server-core:metadata:FrontUrl')
  expect(serverCore.metadata.FilesUrl).toBe('server-core:metadata:FilesUrl')
  expect(serverCore.metadata.ElasticIndexName).toBe('server-core:metadata:ElasticIndexName')
  expect(serverCore.metadata.ElasticIndexVersion).toBe('server-core:metadata:ElasticIndexVersion')
})

it('preserves server-collaboration identifiers', () => {
  expect(serverCollaborationId).toBe('server-collaboration')
  expect(serverCollaboration.trigger.OnDelete).toBe('server-collaboration:trigger:OnDelete')
})
