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
export function getAdminEmails (): string[] {
  return [
    ...new Set(
      (process.env.ADMIN_EMAILS ?? '')
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    )
  ].slice(0, 10)
}

export function isAdminEmail (email: string): boolean {
  return getAdminEmails().includes(email.trim().toLowerCase())
}

// Read-only admin panel access: sees everything, cannot mutate.
export function isBillingAdminEmail (email: string): boolean {
  return getBillingAdminEmails().includes(email.trim().toLowerCase())
}

export function getBillingAdminEmails (): string[] {
  return [
    ...new Set(
      (process.env.BILLING_EMAILS ?? '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    )
  ]
}
