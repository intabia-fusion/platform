//
// Copyright © 2025 Hardcore Engineering Inc.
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
import { loadAssets } from '@hcengineering/platform'
import ui from '@hcengineering/platform/ui'
import emojiPlugin from './index'

const icons = require('../assets/icons.svg') as string // eslint-disable-line
loadAssets(emojiPlugin.icon, {
  Emoji: { asset: ui.icon.Smiley },
  EmojiAdd: { asset: ui.icon.SmileyPlus },
  Activities: `${icons}#activities`,
  AnimalsAndNature: `${icons}#animals-and-nature`,
  Flags: `${icons}#flags`,
  FoodAndDrink: `${icons}#food-and-drink`,
  FrequentlyUsed: `${icons}#frequently-used`,
  GettingWorkDone: `${icons}#getting-work-done`,
  Objects: { asset: ui.icon.Key },
  Search: { asset: ui.icon.Search },
  SmileysAndPeople: `${icons}#smileys-and-people`,
  Symbols: `${icons}#symbols`,
  TravelAndPlaces: `${icons}#travel-and-places`,
  Custom: { asset: ui.icon.Gear }
})
