//
// Copyright © 2023 Hardcore Engineering Inc.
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

import { loadAssets, loadMetadata } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import love from './index'

// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(love.icon, {
  Love: { asset: ui.icon.Building },
  SharingEnabled: { asset: ui.icon.ScreenShareStop },
  SharingDisabled: { asset: ui.icon.ScreenShare },
  CamEnabled: { asset: ui.icon.Camera },
  CamDisabled: { asset: ui.icon.CameraOff },
  Cam: { asset: ui.icon.Camera },
  Mic: { asset: ui.icon.Mic },
  MicEnabled: { asset: ui.icon.Mic },
  MicDisabled: { asset: ui.icon.MicOff },
  LeaveRoom: { asset: ui.icon.ArrowOut },
  EnterRoom: { asset: ui.icon.ArrowIn },
  Open: { asset: ui.icon.DoorOpen },
  Knock: { asset: ui.icon.DoorKnock },
  DND: { asset: ui.icon.DoorSlash },
  Record: { asset: ui.icon.CircleDot },
  StopRecord: { asset: ui.icon.SquareFill },
  FullScreen: { asset: ui.icon.ArrowsOut },
  ExitFullScreen: { asset: ui.icon.ArrowsInCorners },
  Invite: { asset: ui.icon.PhonePlus },
  Kick: { asset: ui.icon.PersonCross },
  MeetingMinutes: { asset: ui.icon.NotepadPencil }
})
loadMetadata(love.sound, {
  Knock: require('../assets/knock.wav'),
  MeetingEndNotification: require('../assets/meeting-end-notification.wav')
})
