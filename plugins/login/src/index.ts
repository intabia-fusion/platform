//
// Copyright © 2020-2024 Anticrm Platform Contributors.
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

import { AccountRole, Person, type WorkspaceUuid, WorkspaceInfoWithStatus } from '@hcengineering/core'
import type { Asset, IntlString, Metadata, Plugin, Resource, Status, StatusCode } from '@hcengineering/platform'
import { plugin } from '@hcengineering/platform'
import type { AnyComponent } from '@hcengineering/platform/ui'
import type { LoginInfo, PasswordValidations, WorkspaceLoginInfo } from '@hcengineering/account-client'

export type { LoginInfo, WorkspaceLoginInfo, OtpInfo, RegionInfo } from '@hcengineering/account-client'
export type { PasswordStrictness, PasswordValidations } from '@hcengineering/account-client'

/**
 * @public
 */
export interface PasswordValidationError {
  label: IntlString<{ count: number }>
  params: { count: number }
}

/**
 * @public
 */
export const loginId = 'login' as Plugin

export const pages = [
  'login',
  'signup',
  'createWorkspace',
  'onboarding',
  'password',
  'recovery',
  'selectWorkspace',
  'join',
  'autoJoin',
  'confirm',
  'confirmationSend',
  'loginLink',
  'registered',
  'auth',
  'login-password',
  'password-expired',
  'downloads'
] as const

export type Pages = (typeof pages)[number]

export default plugin(loginId, {
  metadata: {
    AccountsUrl: '' as Asset,
    LastAccount: '' as Metadata<string>,
    LoginEndpoint: '' as Metadata<string>,
    LoginAccount: '' as Metadata<string>,
    AuthEmail: '' as Metadata<string>,
    DisableSignUp: '' as Metadata<boolean>,
    HideLocalLogin: '' as Metadata<boolean>,
    LoginTheme: '' as Metadata<string>,
    TransactorOverride: '' as Metadata<string>,
    PasswordValidations: '' as Metadata<PasswordValidations>,
    DesktopUpdatesUrl: '' as Metadata<string>,
    DesktopUpdatesChannel: '' as Metadata<string[][]>,
    Copyright: '' as Metadata<string>,
    UsageUrl: '' as Metadata<string>,
    SupportUrl: '' as Metadata<string>,
    LicenseUrl: '' as Metadata<string>,
    UserAgreementUrl: '' as Metadata<string>,
    ConfidentialUrl: '' as Metadata<string>,
    PersonalDataUrl: '' as Metadata<string>
  },
  component: {
    PasswordOtp: '' as AnyComponent,
    LoginApp: '' as AnyComponent,
    InviteLink: '' as AnyComponent
  },
  icon: {
    InviteWorkspace: '' as Asset
  },
  status: {
    RequiredField: '' as StatusCode<{ field: string }>,
    FieldTooLong: '' as StatusCode<{ field: string, count: number }>,
    FieldsDoNotMatch: '' as StatusCode<{ field: string, field2: string }>,
    ConnectingToServer: '' as StatusCode,
    IncorrectValue: '' as StatusCode<{ field: string }>,
    InvalidEmailFormat: '' as StatusCode,
    JoinWorkspaceError: '' as StatusCode
  },
  string: {
    LogIn: '' as IntlString,
    LinkValidHours: '' as IntlString,
    NoLimit: '' as IntlString,
    InviteLimit: '' as IntlString,
    PasswordMinLength: '' as IntlString<{ count: number }>,
    PasswordMinSpecialChars: '' as IntlString<{ count: number }>,
    PasswordMinDigits: '' as IntlString<{ count: number }>,
    PasswordMinUpperChars: '' as IntlString<{ count: number }>,
    PasswordMinLowerChars: '' as IntlString<{ count: number }>,
    SelectWorkspace: '' as IntlString,
    DeleteAccount: '' as IntlString,
    DeleteAccountConfirm: '' as IntlString<{ days: number }>,
    DeleteAccountBlocked: '' as IntlString<{ workspaces: string }>,
    DeleteAccountBlockedAdmin: '' as IntlString,
    CodeSent: '' as IntlString,
    NoPassword: '' as IntlString,
    PasswordSet: '' as IntlString,
    ConfirmEmailForPassword: '' as IntlString,
    PasswordResetDone: '' as IntlString,
    PasswordMismatch: '' as IntlString,
    ResetPassword: '' as IntlString,
    UpdatePassword: '' as IntlString,
    SendPasswordCode: '' as IntlString,
    ConfirmPasswordCode: '' as IntlString<{ email: string }>,
    PasswordCodeSent: '' as IntlString,
    PasswordSaveUnconfirmed: '' as IntlString,
    PasswordCodeExpired: '' as IntlString,
    CreatePassword: '' as IntlString,
    ChangePassword: '' as IntlString,
    CurrentPassword: '' as IntlString,
    NewPassword: '' as IntlString,
    EnterCurrentPassword: '' as IntlString,
    EnterNewPassword: '' as IntlString,
    RepeatNewPassword: '' as IntlString,
    WorkspaceArchived: '' as IntlString,
    WorkspaceArchivedDesc: '' as IntlString,
    RestoreArchivedWorkspace: '' as IntlString,
    ScheduledForDeletion: '' as IntlString<{ date: string }>,
    WorkspaceDeletionScheduledDesc: '' as IntlString<{ date: string }>,
    CancelWorkspaceDeletion: '' as IntlString,
    AccountDeletionScheduled: '' as IntlString,
    AccountDeletionScheduledDesc: '' as IntlString<{ date: string }>,
    CancelAccountDeletion: '' as IntlString,
    PasswordExpiredDesc: '' as IntlString,
    Downloads: '' as IntlString,
    BackLabel: '' as IntlString,
    Email: '' as IntlString,
    PhoneNumber: '' as IntlString,
    Password: '' as IntlString,
    PasswordRepeat: '' as IntlString,
    UsageConditions: '' as IntlString,
    IntabiaFusion: '' as IntlString,
    NoFreeSeats: '' as IntlString,
    NoFreeSeatsDescription: '' as IntlString,
    NoFreeSeatsForInvite: '' as IntlString,
    CreateWorkspace: '' as IntlString,
    OnboardingCreateWorkspace: '' as IntlString,
    OnboardingResumeWorkspace: '' as IntlString,
    OnboardingWorkspaceName: '' as IntlString,
    HaveWorkspace: '' as IntlString,
    LastName: '' as IntlString,
    FirstName: '' as IntlString,
    HaveAccount: '' as IntlString,
    LoadingAccount: '' as IntlString,
    Join: '' as IntlString,
    Workspace: '' as IntlString,
    PersonalSpace: '' as IntlString<{ email: string }>,
    SignUp: '' as IntlString,
    SignUpTab: '' as IntlString,
    DoNotHaveAnAccount: '' as IntlString,
    Copy: '' as IntlString,
    Copied: '' as IntlString,
    Close: '' as IntlString,
    InviteDescription: '' as IntlString,
    WantAnotherWorkspace: '' as IntlString,
    NotSeeingWorkspace: '' as IntlString,
    ChangeAccount: '' as IntlString,
    ForgotPassword: '' as IntlString,
    Recover: '' as IntlString,
    KnowPassword: '' as IntlString,
    PasswordRecovery: '' as IntlString,
    RecoveryLinkSent: '' as IntlString,
    UseWorkspaceInviteSettings: '' as IntlString,
    GetLink: '' as IntlString,
    AlreadyJoined: '' as IntlString,
    ConfirmationSent: '' as IntlString,
    ConfirmationSent2: '' as IntlString,
    ContinueWith: '' as IntlString,
    SignInVia: '' as IntlString,
    OAuthCancelled: '' as IntlString,
    OAuthFailed: '' as IntlString,
    OAuthLinkTitle: '' as IntlString,
    OAuthLinkPrompt: '' as IntlString,
    OAuthLinkCode: '' as IntlString,
    OAuthLinkInvalid: '' as IntlString,
    HaventReceivedCode: '' as IntlString,
    ResendCode: '' as IntlString,
    ResendAvailableIn: '' as IntlString,
    WrongEmail: '' as IntlString,
    ChangeEmail: '' as IntlString,
    SentTo: '' as IntlString,
    EnterCode: '' as IntlString,
    ConfirmCode: '' as IntlString,
    CanFindCode: '' as IntlString,
    LoginWithCode: '' as IntlString,
    LoginWithPassword: '' as IntlString,
    LoginAsGuest: '' as IntlString,
    SignUpWithCode: '' as IntlString,
    SignUpWithPassword: '' as IntlString,
    Hello: '' as IntlString,
    ProcessingInvite: '' as IntlString,
    SignToProceed: '' as IntlString,
    Proceed: '' as IntlString,
    SetPasswordLater: '' as IntlString,
    SetPasswordNow: '' as IntlString,
    AgreedPersonalData: '' as IntlString,
    AgreedRules: '' as IntlString,
    GuestConsent: '' as IntlString,
    SignUpToCreateWorkspace: '' as IntlString,
    WhatIsYourName: '' as IntlString,
    WorkspacePurposeHint: '' as IntlString,
    NameVisibilityHint: '' as IntlString,
    InvitationFrom: '' as IntlString<{ name: string, workspace: string }>,
    InvitationTo: '' as IntlString<{ workspace: string }>,
    JoinWorkspaceAction: '' as IntlString,
    AccessExpired: '' as IntlString,
    AccessNotActive: '' as IntlString,
    DesktopApp: '' as IntlString,
    EditBoxPlaceholder: '' as IntlString,
    JoinWithThisAccount: '' as IntlString,
    JoinAs: '' as IntlString<{ name: string }>,
    UseDifferentAccount: '' as IntlString,
    UseCurrentAccountToJoin: '' as IntlString,
    LogInAndJoin: '' as IntlString,
    SignUpAndJoin: '' as IntlString,
    CreateNewAccount: '' as IntlString,
    SignedInAs: '' as IntlString<{ name: string }>,
    HowToLogin: '' as IntlString,
    AlreadySignedIn: '' as IntlString,
    ExpiredLink: '' as IntlString,
    ExpiredLinkDescription: '' as IntlString,
    Continue: '' as IntlString,
    StartWithEmail: '' as IntlString,
    EmailCodeHint: '' as IntlString,
    GetCode: '' as IntlString,
    CheckingLink: '' as IntlString,
    InvalidLink: '' as IntlString,
    LoginLinkCaption: '' as IntlString,
    LoginLinkInvalid: '' as IntlString,
    ConfirmationFailed: '' as IntlString,
    AlreadyRegistered: '' as IntlString,
    RegistrationComplete: '' as IntlString,
    RegistrationCompleteHint: '' as IntlString
  },
  function: {
    SendInvite: '' as Resource<(email: string, role: AccountRole) => Promise<void>>,
    ResendInvite: '' as Resource<(email: string, role: AccountRole) => Promise<void>>,
    GetInviteLink: '' as Resource<
      (expHours: number, limit: number | undefined, role: AccountRole, navigateUrl?: string) => Promise<string>
    >,
    LeaveWorkspace: '' as Resource<(account: string, otpCode?: string) => Promise<LoginInfo | null>>,
    ValidatePassword: '' as Resource<(password: string) => Promise<PasswordValidationError | undefined>>,
    SelectWorkspace: '' as Resource<
      (
        workspace: string,
        token: string | null | undefined,
        doNavigate?: boolean | undefined // Default to true
      ) => Promise<[Status, WorkspaceLoginInfo | undefined, boolean]>
    >,
    ExchangeGuestToken: '' as Resource<(token: string) => Promise<string>>,
    FetchWorkspace: '' as Resource<() => Promise<[Status, WorkspaceInfoWithStatus | undefined, boolean]>>,
    GetPerson: '' as Resource<() => Promise<[Status, Person]>>,
    GetWorkspaces: '' as Resource<() => Promise<WorkspaceInfoWithStatus[]>>,
    GetWorkspacePermissions: '' as Resource<(permission: string) => Promise<WorkspaceUuid[]>>
  }
})
