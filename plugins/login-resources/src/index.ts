//
// Copyright © 2020, 2021 Anticrm Platform Contributors.
// Copyright © 2021 Hardcore Engineering Inc.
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

import { type IntlString } from '@hcengineering/platform'
import InviteLink from './components/InviteLink.svelte'
import LoginApp from './components/LoginApp.svelte'
import LoginOtpForm from './components/LoginOtpForm.svelte'
import { ensurePasswordValidations } from './password'
import PasswordOtp from './components/PasswordOtp.svelte'
import { getPasswordValidationError } from './validations'
import {
  fetchWorkspace,
  getInviteLink,
  getPerson,
  selectWorkspace,
  exchangeGuestToken,
  getWorkspaces,
  getWorkspacePermissions,
  sendInvite,
  leaveWorkspace,
  resendInvite
} from './utils'

import { type Pages, pages } from '@hcengineering/login'
export { pages, type Pages }
export { default as loginRes } from './plugin'
export { default as LoginAppBase } from './components/LoginAppBase.svelte'
export { default as Form } from './components/Form.svelte'
export { default as AuthLikeForm } from './components/AuthLikeForm.svelte'
export { default as Label } from './components/internal/Label.svelte'
export { default as FormButton } from './components/internal/FormButton.svelte'
export { default as StylishEdit } from './components/internal/StylishEdit.svelte'
export { default as EditBox } from './components/internal/EditBox.svelte'

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export default async () => ({
  component: {
    LoginApp,
    PasswordOtp,
    LoginOtpForm,
    InviteLink
  },
  function: {
    LeaveWorkspace: leaveWorkspace,
    SelectWorkspace: selectWorkspace,
    ExchangeGuestToken: exchangeGuestToken,
    FetchWorkspace: fetchWorkspace,
    GetPerson: getPerson,
    GetWorkspaces: getWorkspaces,
    GetWorkspacePermissions: getWorkspacePermissions,
    SendInvite: sendInvite,
    ResendInvite: resendInvite,
    GetInviteLink: getInviteLink,
    ValidatePassword: async (password: string) => {
      await ensurePasswordValidations()
      return getPasswordValidationError(password)
    }
  }
})

export enum OtpLoginSteps {
  Email = 'email',
  Otp = 'otp'
}

export enum LoginMethods {
  Password = 'password',
  Otp = 'otp'
}

export interface BottomAction {
  i18n: IntlString
  page?: Pages
  func: () => void
  caption?: IntlString
}

export * from './utils'
export { loginTheme, loginThemeName, setLoginTheme } from './theme'
export type { LoginTheme, LoginThemeName } from './theme'
