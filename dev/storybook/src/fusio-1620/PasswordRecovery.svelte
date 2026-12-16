<!--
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
-->
<script lang="ts">
  import { getMetadata, setMetadata } from '@hcengineering/platform'
  import { onDestroy } from 'svelte'
  import { get } from 'svelte/store'
  import login from '../../../../plugins/login/src'
  import PasswordOtp from '../../../../plugins/login-resources/src/components/PasswordOtp.svelte'
  import LoginAppBase from '../../../../plugins/login-resources/src/components/LoginAppBase.svelte'
  import { loginThemeName, setLoginTheme } from '../../../../plugins/login-resources/src/theme'

  const passwordClient = {
    requestPasswordOtp: async () => ({ sent: true, retryOn: Date.now() + 30000 }),
    verifyPasswordOtp: async () => 'demo',
    savePasswordWithOtp: async () => null
  }

  const previousCopyright = getMetadata(login.metadata.Copyright)
  const previousTheme = getMetadata(login.metadata.LoginTheme)
  const previousThemeName = get(loginThemeName)
  setMetadata(login.metadata.Copyright, login.string.IntabiaFusion)
  setMetadata(login.metadata.LoginTheme, 'intabia')
  setLoginTheme('intabia')
  onDestroy(() => {
    setMetadata<string | undefined>(login.metadata.Copyright, previousCopyright)
    setMetadata<string | undefined>(login.metadata.LoginTheme, previousTheme)
    setLoginTheme(previousThemeName)
  })
</script>

<LoginAppBase>
  <svelte:fragment slot="form-content">
    <PasswordOtp mode="recovery" {passwordClient} />
  </svelte:fragment>
</LoginAppBase>
