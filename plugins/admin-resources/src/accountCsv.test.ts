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

import { parseAccountCsv } from './accountCsv'

test('imports quoted CSV with BOM, CRLF and password spaces', () => {
  expect(
    parseAccountCsv('\uFEFFemail,password,firstName,lastName\r\na@example.com," pass,word ","A ""B""",C\r\n')
  ).toEqual([{ email: 'a@example.com', password: ' pass,word ', firstName: 'A "B"', lastName: 'C', blocked: false }])
})

test('rejects invalid headers', () => {
  expect(() => parseAccountCsv('email,password,firstName\na,b,c')).toThrow()
  expect(() => parseAccountCsv('email,password,firstName,lastName,blocked\na,b,c,d,true')).toThrow()
})
