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

import { ADMIN_CREATE_ACCOUNTS_LIMIT, type AdminAccountInput } from '@hcengineering/account-client'
import { parse } from 'csv-parse/browser/esm/sync'

export function parseAccountCsv (text: string): Array<AdminAccountInput & { blocked: boolean }> {
  const rows: string[][] = parse(text, { bom: true, skip_empty_lines: true })
  const headers = rows.shift()
  const required = ['email', 'password', 'firstName', 'lastName']
  if (headers == null) throw new Error('Invalid CSV')
  if (
    headers.length !== required.length ||
    required.some((name) => !headers.includes(name)) ||
    rows.length === 0 ||
    rows.length > ADMIN_CREATE_ACCOUNTS_LIMIT
  ) {
    throw new Error('Invalid CSV')
  }
  return rows.map((row) => {
    if (row.length !== headers.length) throw new Error('Invalid CSV')
    const value = (name: string): string => row[headers.indexOf(name)] ?? ''
    return {
      email: value('email'),
      password: value('password'),
      firstName: value('firstName'),
      lastName: value('lastName'),
      blocked: false
    }
  })
}
