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

import type {
  Class,
  Client,
  Doc,
  Mixin,
  Ref,
  SpaceType,
  SpaceTypeDescriptor,
  Type,
  Permission
} from '@hcengineering/core'
import type { Asset, IntlString, Plugin, Resource as PlatformResource } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent, Location, ResolvedLocation } from '@hcengineering/platform/ui'
import type { ObjectSearchCategory, ObjectSearchFactory } from '@hcengineering/view/presentation'
import type {
  Action,
  ActionCategory,
  ViewAction,
  ViewActionAvailabilityFunction,
  Viewlet,
  ViewletDescriptor
} from '@hcengineering/view'
import { Drive, File, FileVersion, Folder, Resource } from './types'

export * from './types'

/**
 * @public
 */
export const driveId = 'drive' as Plugin

export const drivePlugin = plugin(driveId, {
  actionImpl: {
    CreateChildFolder: '' as ViewAction,
    CreateRootFolder: '' as ViewAction,
    EditDrive: '' as ViewAction,
    DownloadFile: '' as ViewAction,
    RenameFile: '' as ViewAction,
    RenameFolder: '' as ViewAction,
    RestoreFileVersion: '' as ViewAction
  },
  action: {
    CreateChildFolder: '' as Ref<Action>,
    CreateRootFolder: '' as Ref<Action>,
    EditDrive: '' as Ref<Action>,
    DownloadFile: '' as Ref<Action>,
    DeleteFile: '' as Ref<Action>,
    DeleteFolder: '' as Ref<Action>,
    RenameFile: '' as Ref<Action>,
    RenameFolder: '' as Ref<Action>,
    DeleteFileVersion: '' as Ref<Action>,
    RestoreFileVersion: '' as Ref<Action>
  },
  category: {
    Drive: '' as Ref<ActionCategory>
  },
  viewlet: {
    Grid: '' as Ref<ViewletDescriptor>,
    DriveTable: '' as Ref<Viewlet>,
    FileTable: '' as Ref<Viewlet>,
    FileGrid: '' as Ref<Viewlet>
  },
  completion: {
    FileQuery: '' as PlatformResource<ObjectSearchFactory>,
    FileCategory: '' as Ref<ObjectSearchCategory>,
    FolderQuery: '' as PlatformResource<ObjectSearchFactory>,
    FolderCategory: '' as Ref<ObjectSearchCategory>
  },
  function: {
    DriveLinkProvider: '' as PlatformResource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    FolderLinkProvider: '' as PlatformResource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    FileLinkProvider: '' as PlatformResource<(doc: Doc, props: Record<string, any>) => Promise<Location>>,
    CanCreateFolder: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanUpdateFile: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanUpdateFolder: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanDeleteFile: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanDeleteFolder: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanRenameFile: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanRenameFolder: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanUpdateFileVersion: '' as PlatformResource<ViewActionAvailabilityFunction>,
    CanDeleteFileVersion: '' as PlatformResource<ViewActionAvailabilityFunction>,
    FileTitleProvider: '' as PlatformResource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>,
    FolderTitleProvider: '' as PlatformResource<(client: Client, ref: Ref<Doc>, doc?: Doc) => Promise<string>>
  },
  component: {
    GridView: '' as AnyComponent,
    CreateDrive: '' as AnyComponent,
    DriveSpaceHeader: '' as AnyComponent,
    DriveSpacePresenter: '' as AnyComponent,
    DrivePanel: '' as AnyComponent,
    DrivePresenter: '' as AnyComponent,
    EditFile: '' as AnyComponent,
    EditFolder: '' as AnyComponent,
    FilePanel: '' as AnyComponent,
    FolderPanel: '' as AnyComponent,
    FolderPresenter: '' as AnyComponent,
    FolderRefPresenter: '' as AnyComponent,
    FilePresenter: '' as AnyComponent,
    FileVersionPresenter: '' as AnyComponent,
    FileVersionVersionPresenter: '' as AnyComponent,
    MoveResource: '' as AnyComponent,
    ResourcePresenter: '' as AnyComponent,
    ResourceSizePresenter: '' as AnyComponent
  },
  class: {
    Drive: '' as Ref<Class<Drive>>,
    File: '' as Ref<Class<File>>,
    FileVersion: '' as Ref<Class<FileVersion>>,
    Folder: '' as Ref<Class<Folder>>,
    Resource: '' as Ref<Class<Resource>>,
    TypeFileVersion: '' as Ref<Class<Type<number>>>
  },
  mixin: {
    DefaultDriveTypeData: '' as Ref<Mixin<Drive>>
  },
  icon: {
    DriveApplication: '' as Asset,
    Drive: '' as Asset,
    Drives: '' as Asset,
    Grid: '' as Asset,
    File: '' as Asset,
    Folder: '' as Asset,
    Download: '' as Asset,
    Restore: '' as Asset
  },
  app: {
    Drive: '' as Ref<Doc>
  },
  ids: {
    Root: '' as Ref<Folder>
  },
  resolver: {
    Location: '' as PlatformResource<(loc: Location) => Promise<ResolvedLocation | undefined>>
  },
  string: {
    Drive: '' as IntlString,
    File: '' as IntlString,
    FileVersion: '' as IntlString,
    Folder: '' as IntlString,
    Resource: '' as IntlString,
    ForbidCreateDrivePermission: '' as IntlString,
    ForbidCreateDrivePermissionDescription: '' as IntlString,
    CreateFilePermission: '' as IntlString,
    CreateFilePermissionDescription: '' as IntlString,
    UpdateFilePermission: '' as IntlString,
    UpdateFilePermissionDescription: '' as IntlString,
    RemoveFilePermission: '' as IntlString,
    RemoveFilePermissionDescription: '' as IntlString,
    CreateFolderPermission: '' as IntlString,
    CreateFolderPermissionDescription: '' as IntlString,
    UpdateFolderPermission: '' as IntlString,
    UpdateFolderPermissionDescription: '' as IntlString,
    RemoveFolderPermission: '' as IntlString,
    RemoveFolderPermissionDescription: '' as IntlString,
    CreateDrive: '' as IntlString,
    CreateFolder: '' as IntlString,
    UploadFile: '' as IntlString,
    Download: '' as IntlString,
    Upload: '' as IntlString,
    EditDrive: '' as IntlString,
    Rename: '' as IntlString,
    Root: '' as IntlString,
    FileVersions: '' as IntlString,
    EmptyFolder: '' as IntlString,
    DropFilesHere: '' as IntlString,
    DropFilesHint: '' as IntlString,
    FoldersCount: '' as IntlString,
    FilesCount: '' as IntlString,
    FolderEmpty: '' as IntlString,
    Grid: '' as IntlString,
    Name: '' as IntlString,
    Description: '' as IntlString,
    Metadata: '' as IntlString,
    ContentType: '' as IntlString,
    Size: '' as IntlString,
    LastModified: '' as IntlString,
    Parent: '' as IntlString,
    Path: '' as IntlString,
    Drives: '' as IntlString,
    Files: '' as IntlString,
    Folders: '' as IntlString,
    Version: '' as IntlString,
    Restore: '' as IntlString
  },
  descriptor: {
    DriveType: '' as Ref<SpaceTypeDescriptor>
  },
  spaceType: {
    DefaultDrive: '' as Ref<SpaceType>
  },
  permission: {
    ForbidCreateDrive: '' as Ref<Permission>,
    CreateFile: '' as Ref<Permission>,
    UpdateFile: '' as Ref<Permission>,
    RemoveFile: '' as Ref<Permission>,
    CreateFolder: '' as Ref<Permission>,
    UpdateFolder: '' as Ref<Permission>,
    RemoveFolder: '' as Ref<Permission>
  }
})

export default drivePlugin
