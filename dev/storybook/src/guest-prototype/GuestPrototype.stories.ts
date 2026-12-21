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
import type { Meta, StoryObj } from '@storybook/svelte'
import GuestPrototype from './GuestPrototype.svelte'

const meta = {
  title: 'Guest meeting prototype',
  component: GuestPrototype,
  parameters: { layout: 'fullscreen' }
} satisfies Meta<GuestPrototype>
export default meta
export const Wide: StoryObj<typeof meta> = { name: 'Широкая форма' }
export const WithoutPassword: StoryObj<typeof meta> = { name: 'Без пароля', args: { passwordRequired: false } }
export const Comparison: StoryObj<typeof meta> = { name: 'Сравнение', args: { comparison: true } }
