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

import type { Builder } from '@hcengineering/model'
import core from '@hcengineering/core'
import drive from '@hcengineering/drive'

export function definePermissions (builder: Builder): void {
  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      scope: 'space',
      label: drive.string.CreateFilePermission,
      description: drive.string.CreateFilePermissionDescription,
      txClass: core.class.TxCreateDoc,
      objectClass: drive.class.File
    },
    drive.permission.CreateFile
  )

  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      scope: 'space',
      label: drive.string.UpdateFilePermission,
      description: drive.string.UpdateFilePermissionDescription,
      txClass: core.class.TxUpdateDoc,
      objectClass: drive.class.File
    },
    drive.permission.UpdateFile
  )

  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      scope: 'space',
      label: drive.string.RemoveFilePermission,
      description: drive.string.RemoveFilePermissionDescription,
      txClass: core.class.TxRemoveDoc,
      objectClass: drive.class.File
    },
    drive.permission.RemoveFile
  )

  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      scope: 'space',
      label: drive.string.CreateFolderPermission,
      description: drive.string.CreateFolderPermissionDescription,
      txClass: core.class.TxCreateDoc,
      objectClass: drive.class.Folder
    },
    drive.permission.CreateFolder
  )

  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      scope: 'space',
      label: drive.string.UpdateFolderPermission,
      description: drive.string.UpdateFolderPermissionDescription,
      txClass: core.class.TxUpdateDoc,
      objectClass: drive.class.Folder
    },
    drive.permission.UpdateFolder
  )

  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      scope: 'space',
      label: drive.string.RemoveFolderPermission,
      description: drive.string.RemoveFolderPermissionDescription,
      txClass: core.class.TxRemoveDoc,
      objectClass: drive.class.Folder
    },
    drive.permission.RemoveFolder
  )

  builder.createDoc(
    core.class.Permission,
    core.space.Model,
    {
      label: drive.string.ForbidCreateDrivePermission,
      scope: 'workspace',
      txClass: core.class.TxCreateDoc,
      objectClass: drive.class.Drive,
      forbid: true,
      description: drive.string.ForbidCreateDrivePermissionDescription
    },
    drive.permission.ForbidCreateDrive
  )
}
