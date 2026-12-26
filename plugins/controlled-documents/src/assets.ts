//
// Copyright © 2024 Hardcore Engineering Inc.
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
import documents from './index'
import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'

// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(documents.icon, {
  Approvals: { asset: ui.icon.ListCheck },
  DocumentApplication: { asset: ui.icon.Clipboard },
  NewDocument: { asset: ui.icon.PencilSquare },
  Folder: { asset: ui.icon.Folder },
  Document: { asset: ui.icon.Files },
  Library: { asset: ui.icon.Books },
  StateEffective: { asset: ui.icon.CheckCircleFill },
  StateRejected: { asset: ui.icon.CrossCircleFill },
  StateObsolete: { asset: ui.icon.CrossCircleFill },
  ArrowUp: { asset: ui.icon.ArrowUp },
  ArrowDown: { asset: ui.icon.ArrowDown },
  Configure: { asset: ui.icon.Sliders }
})
