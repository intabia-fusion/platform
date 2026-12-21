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
  import { onDestroy } from 'svelte'
  import { getEmbeddedLabel } from '@hcengineering/platform'
  import { FormButton, StylishEdit, loginTheme } from '@hcengineering/login-resources'
  import Brand from '../fusio-1620/Brand.svelte'
  export let comparison = false
  export let passwordRequired = true
  export let platformUrl = 'http://localhost:8083'
  let firstName = ''
  let lastName = ''
  let password = ''
  let recording = true
  let consent = false
  let video = true
  let audio = true
  let stream: MediaStream | undefined
  let videoElement: HTMLVideoElement
  let cameraError = ''
  let cameraStarting = false
  let destroyed = false
  async function startCamera (): Promise<void> {
    if (cameraStarting || stream) return
    cameraStarting = true
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      if (destroyed) {
        acquired.getTracks().forEach((track) => {
          track.stop()
        })
        return
      }
      stream = acquired
      videoElement.srcObject = stream
      cameraError = ''
    } catch {
      cameraError = 'Не удалось включить камеру'
    } finally {
      cameraStarting = false
    }
  }
  function stopCamera (): void {
    stream?.getTracks().forEach((track) => {
      track.stop()
    })
    stream = undefined
    if (videoElement) videoElement.srcObject = null
  }
  onDestroy(() => {
    destroyed = true
    stopCamera()
  })
</script>

<div class="background"><svelte:component this={$loginTheme.backgroundComponent} /></div>
<main class="login-theme-intabia" class:comparison>
  {#each comparison ? [false, true] : [true] as wide}
    <section class="wrap" class:wide>
      {#if comparison}<h2>{wide ? 'Стало' : 'Было'}</h2>{/if}
      <div class="panel" class:wide>
        {#if wide}
          <div class="header">
            <Brand />
            <div class="title">Подключение к встрече</div>
          </div>
        {/if}
        <div class="fields">
          {#if !wide}
            <StylishEdit label={getEmbeddedLabel('Пароль для гостей')} password />
            <div class="old-preview">Предпросмотр видео</div>
            <div class="options">
              <label><input type="checkbox" checked /> Начать с видео</label><label
                ><input type="checkbox" checked /> Начать с аудио</label
              >
            </div>
            <label class="consent"><input type="checkbox" checked /> Разрешить выполнять запись и транскрибацию.</label>
          {/if}
          {#if wide}
            <StylishEdit label={getEmbeddedLabel('Имя')} bind:value={firstName} />
            <StylishEdit label={getEmbeddedLabel('Фамилия')} bind:value={lastName} />
            <label class="consent"
              ><input type="checkbox" bind:checked={recording} /> Разрешить выполнять запись и транскрибацию.</label
            >
            <label class="consent">
              <input type="checkbox" bind:checked={consent} />
              <span
                >Я согласен на <a href="{platformUrl}/legal/agreement" target="_blank" rel="noopener noreferrer"
                  >обработку персональных данных</a
                >
                и принимаю
                <a href="{platformUrl}/legal/license" target="_blank" rel="noopener noreferrer">Лицензионный договор</a
                >,
                <a href="{platformUrl}/legal/user-agreement" target="_blank" rel="noopener noreferrer"
                  >Пользовательское соглашение</a
                >
                и
                <a href="{platformUrl}/legal/confidential" target="_blank" rel="noopener noreferrer"
                  >Политику конфиденциальности</a
                >.</span
              >
            </label>
            {#if passwordRequired}<StylishEdit
                label={getEmbeddedLabel('Пароль для гостей')}
                password
                bind:value={password}
              />{/if}
            <FormButton
              kind="primary"
              width="100%"
              disabled={!firstName.trim() ||
                !lastName.trim() ||
                !recording ||
                !consent ||
                (passwordRequired && !password)}>Присоединиться к встрече</FormButton
            >
          {:else}
            <StylishEdit label={getEmbeddedLabel('Имя')} />
            <StylishEdit label={getEmbeddedLabel('Фамилия')} />
            <label class="consent"
              ><input type="checkbox" /> <span>Я даю <b>Согласие на обработку персональных данных</b></span></label
            >
            <label class="consent"
              ><input type="checkbox" />
              <span
                >Я согласен с <b>Лицензионным договором, Пользовательским соглашением, Политикой конфиденциальности</b
                ></span
              ></label
            >
            <FormButton kind="primary" width="100%">Присоединиться к встрече</FormButton>
          {/if}
        </div>
        {#if wide}
          <div class="media">
            <div class="preview">
              <video bind:this={videoElement} autoplay muted playsinline></video>
              {#if !stream}
                <div class="placeholder">
                  <div class="avatar">Я</div>
                  <strong>Предпросмотр камеры</strong>
                  <button on:click={startCamera} disabled={cameraStarting}>Включить камеру</button>
                  {#if cameraError}<small role="alert">{cameraError}</small>{/if}
                </div>
              {:else}
                <button class="stop-camera" on:click={stopCamera}>Выключить камеру</button>
              {/if}
            </div>
            <div class="options">
              <label><input type="checkbox" bind:checked={video} /> Начать с видео</label>
              <label><input type="checkbox" bind:checked={audio} /> Начать с аудио</label>
            </div>
          </div>
        {/if}
      </div>
    </section>
  {/each}
</main>
<div class="copyright">© 2026, Интабия Фьюжн</div>

<style lang="scss">
  @use '@hcengineering/login-resources/themes/intabia.scss';
  .background {
    position: fixed;
    inset: 0;
  }
  .copyright {
    position: fixed;
    z-index: 600;
    bottom: 20px;
    left: 30px;
    color: #333;
    font-size: 13px;
  }
  main {
    position: relative;
    z-index: 700;
    min-height: 100vh;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 24px;
    box-sizing: border-box;
    font-family: system-ui, sans-serif;
  }
  main.comparison {
    gap: 20px;
    align-items: flex-start;
  }
  .wrap {
    width: 420px;
    max-width: 100%;
  }
  .wrap.wide {
    width: 850px;
  }
  h2 {
    font-size: 16px;
    color: white;
    margin: 0 0 10px;
  }
  .panel {
    box-sizing: border-box;
    background: #fafafa;
    color: #201137;
    border-radius: 16px;
    padding: 32px;
    box-shadow: 0 10px 40px #09031e55;
  }
  .panel.wide {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 32px;
    row-gap: 24px;
  }
  .header {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .title {
    font-size: 1.5rem;
    font-weight: 600;
  }
  .panel :global(.form-button.kind-primary) {
    background: #a50b80;
    color: white;
    border-radius: 6px;
    min-height: 48px;
  }

  .fields {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .consent {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    font-size: 14px;
    line-height: 1.45;
    cursor: pointer;
  }
  input[type='checkbox'] {
    accent-color: #cf13a2;
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    margin: 1px 0 0;
    cursor: pointer;
  }
  input[type='checkbox']:focus-visible,
  button:focus-visible {
    outline: 3px solid #8a1b9c;
    outline-offset: 3px;
  }
  .media {
    display: grid;
    grid-template-rows: minmax(0, 1fr) 48px;
    gap: 16px;
    min-height: 0;
  }
  .preview,
  .old-preview {
    position: relative;
    background: #16121c;
    border-radius: 6px;
    overflow: hidden;
    color: #fff;
  }
  .old-preview {
    display: grid;
    place-items: center;
    height: 150px;
    color: #aaa;
  }
  video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .placeholder {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 10px;
    font-size: 13px;
  }
  .avatar {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: #655674;
    font-size: 24px;
  }
  .placeholder button {
    background: #ffffff24;
    border: 1px solid #ffffff42;
    border-radius: 6px;
    color: white;
    padding: 8px 12px;
    cursor: pointer;
  }
  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    margin: 16px 0;
    font-size: 14px;
  }
  .options label {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .media .options {
    margin: 0;
    align-items: center;
    justify-content: center;
  }
  .stop-camera {
    position: absolute;
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
    background: #222c;
    color: white;
    border: 1px solid #fff9;
    border-radius: 6px;
    padding: 8px 12px;
    cursor: pointer;
    white-space: nowrap;
  }
  @media (max-width: 700px) {
    main {
      align-items: flex-start;
      padding: 78px 16px 45px;
    }
    main.comparison {
      flex-direction: column;
      align-items: center;
    }
    .panel.wide {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .media {
      order: -1;
      grid-template-rows: auto auto;
    }
    .header {
      order: -2;
    }
    .preview {
      aspect-ratio: 16 / 9;
    }
  }
</style>
