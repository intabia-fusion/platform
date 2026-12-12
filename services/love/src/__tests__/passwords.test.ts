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
import { hashGuestPassword, verifyGuestPassword } from '../passwords'

describe('hashGuestPassword / verifyGuestPassword', () => {
  it('derives the key off the event loop', async () => {
    // 100k iterations on the main thread would stall every webhook and token of the service.
    const hashing = hashGuestPassword('sunny-otter-42')
    expect(hashing).toBeInstanceOf(Promise)
    await expect(hashing).resolves.toBeDefined()
  })

  it('verifies the correct password', async () => {
    const stored = await hashGuestPassword('sunny-otter-42')
    await expect(verifyGuestPassword('sunny-otter-42', stored)).resolves.toBe(true)
  })

  it('rejects a wrong password', async () => {
    const stored = await hashGuestPassword('sunny-otter-42')
    await expect(verifyGuestPassword('wrong-guess', stored)).resolves.toBe(false)
  })

  it('rejects an empty password against a real one', async () => {
    const stored = await hashGuestPassword('sunny-otter-42')
    await expect(verifyGuestPassword('', stored)).resolves.toBe(false)
  })

  it('rejects when no password is stored', async () => {
    await expect(verifyGuestPassword('anything', undefined)).resolves.toBe(false)
  })

  it('would accept an empty password if one were ever stored', async () => {
    // Exactly why POST /meetingPassword refuses '': hashing it makes the link open to anyone
    // who sends an empty string. Removing a password is `null`, not ''.
    await expect(verifyGuestPassword('', await hashGuestPassword(''))).resolves.toBe(true)
  })

  it('salts each hash differently', async () => {
    const a = await hashGuestPassword('same-password')
    const b = await hashGuestPassword('same-password')
    expect(a.salt).not.toBe(b.salt)
    expect(a.hash).not.toBe(b.hash)
  })
})
