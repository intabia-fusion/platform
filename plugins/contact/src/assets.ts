//
// Copyright © 2020 Anticrm Platform Contributors.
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
import contact from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
// Icons the kit has: the ids stay, stored documents keep pointing at them.
loadAssets(contact.icon, {
  ContactApplication: { asset: ui.icon.PersonCircle },
  Phone: `${icons}#phone`,
  Huly: `${icons}#huly`,
  Email: { asset: ui.icon.EnvelopeFill },
  EmailLine: { asset: ui.icon.Envelope },
  Facebook: `${icons}#facebook`,
  LinkedIn: `${icons}#linkedin`,
  Telegram: `${icons}#telegram`,
  Google: `${icons}#google`,
  Twitter: `${icons}#twitter`,
  Viber: `${icons}#viber`,
  WhatsApp: `${icons}#whatsapp`,
  GitHub: `${icons}#github`,
  Edit: { asset: ui.icon.PencilFill },
  Person: { asset: ui.icon.PersonCircle },
  Persona: { asset: ui.icon.Person },
  Company: { asset: ui.icon.Building },
  SocialEdit: { asset: ui.icon.NotePencil },
  Homepage: { asset: ui.icon.Globe },
  Whatsapp: `${icons}#whatsapp`,
  Profile: { asset: ui.icon.PersonCircle },
  KickUser: { asset: ui.icon.PersonCross },
  ComponentMembers: `${icons}#person-squares`,
  Contacts: { asset: ui.icon.People },
  Clock: { asset: ui.icon.Clock },
  Chat: { asset: ui.icon.BubbleDots },
  User: { asset: ui.icon.Person },
  AddPerson: `${icons}#person-circle-plus`
})

const ProfileBackground = require('../assets/profile-background.png') as string // eslint-disable-line
const ProfileBackgroundLight = require('../assets/profile-background-light.png') as string // eslint-disable-line

loadMetadata(contact.image, {
  ProfileBackground,
  ProfileBackgroundLight
})
