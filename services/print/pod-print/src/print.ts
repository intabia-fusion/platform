//
// Copyright © 2024 Hardcore Engineering Inc.
// Copyright © 2026 TraceX SAS.
// Copyright © 2026 Intabia Fusion.
//
import { MeasureContext } from '@hcengineering/core'
import puppeteer, { Browser, Page, Viewport } from 'puppeteer'

import config from './config'

export interface PrintOptions {
  kind?: ExportKind
  viewport?: Viewport
}

export const validKinds = ['pdf', 'jpeg', 'png', 'webp'] as const

export type ExportKind = (typeof validKinds)[number]

let sharedBrowser: Browser | null = null
let sharedBrowserPromise: Promise<Browser> | null = null

async function getBrowser (): Promise<Browser> {
  if (sharedBrowser?.connected === true) {
    return sharedBrowser
  }

  sharedBrowserPromise ??= puppeteer
    .launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--disable-extensions',
        '--disable-setuid-sandbox',
        ...config.PuppeteerArgs
      ]
    })
    .then((browser) => {
      sharedBrowser = browser
      return browser
    })
    .finally(() => {
      sharedBrowserPromise = null
    })

  return await sharedBrowserPromise
}

/**
 * Prints a webpage with the specified options
 * @public
 * @param url - The URL of the webpage to print.
 * @param options - The options to use when printing the webpage.
 * @returns Buffer with the printed content.
 */
export async function print (ctx: MeasureContext, url: string, options?: PrintOptions): Promise<Buffer | undefined> {
  const kind = options?.kind ?? 'pdf'
  const viewport = options?.viewport ?? { width: 1440, height: 900 }

  ctx.info('print', { url, kind, viewport })

  const browser = await getBrowser()
  const page = await browser.newPage()

  let res: Uint8Array | undefined

  try {
    page
      .on('pageerror', (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err)
        ctx.warn('pageerror', { message })
      })
      .on('requestfailed', (request) => {
        ctx.warn('requestfailed', { url: request.url(), errorText: request.failure()?.errorText })
      })
      .on('console', (message) => {
        const type = message.type()
        if (type === 'error') {
          ctx.error(`${message.text()}`)
        }
      })

    await page.setViewport(viewport)

    // NOTE: Issues opened with a guest link worked fine only with networkidle0 here and
    // waitForNetworkIdle 1000 afterwards. Also tried 700 but sometimes it was not enough.
    await page.goto(url, {
      waitUntil: ['domcontentloaded', 'networkidle0']
    })

    if (kind === 'pdf') {
      await page.emulateMediaType('print')
      await waitForPrintLayout(page)
      await scrollThrough(page)
      await waitForImages(page)
      await waitForMermaidDiagrams(ctx, page)

      // Read page header and footer if defined
      const pageHeader = await page.evaluate(() => {
        const header = document.querySelector('#page-header')
        return header?.innerHTML ?? ''
      })

      const pageFooter = await page.evaluate(() => {
        const footer = document.querySelector('#page-footer')
        return footer?.innerHTML ?? ''
      })

      const displayHeaderFooter = pageHeader !== '' || pageFooter !== ''

      res = await ctx.with('pdf', {}, () =>
        page.pdf({
          format: 'A4',
          landscape: false,
          timeout: 0,
          headerTemplate: pageHeader,
          footerTemplate: pageFooter,
          displayHeaderFooter,
          margin: {
            top: '1.5cm',
            right: '1cm',
            bottom: '1.5cm',
            left: '1cm'
          }
        })
      )
    } else {
      // Note: currently we do not take the full page screenshot - only the viewport
      // might make it configurable in the future
      res = await ctx.with('screenshot', { kind }, () => page.screenshot({ type: kind }))
    }
  } finally {
    await page.close()
  }

  return res !== undefined ? Buffer.from(res) : undefined
}

async function scrollThrough (page: Page): Promise<void> {
  const MAX_SCROLLS = 10
  const TIMEOUT_BETWEEN_SCROLLS_MS = 400

  await page.evaluate(
    async (maxScrolls, timeoutBetweenScrollsMs) => {
      let oldScrollY: number = 0
      let newScrollY: number = 0
      let count = 0

      do {
        oldScrollY = window.scrollY
        window.scrollBy(0, window.innerHeight)
        newScrollY = window.scrollY
        // Wait for the page to render previously loaded images
        // as they are only displayed when visible also content dependent on
        // intersection observers etc...
        await new Promise((resolve) => setTimeout(resolve, timeoutBetweenScrollsMs))
      } while (oldScrollY < newScrollY && count++ < maxScrolls)
    },
    MAX_SCROLLS,
    TIMEOUT_BETWEEN_SCROLLS_MS
  )
}

async function waitForPrintLayout (page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          resolve()
        })
      })
    })
  })
}

export async function waitForImages (page: Page): Promise<void> {
  // Chromium evaluates this callback in a separate runtime without Node's coverage counters.
  await page.evaluate(
    /* istanbul ignore next */ async () => {
      const IMAGE_LOAD_TIMEOUT_MS = 10000
      const storagePath = /\/blob\/[^/]+\/[^/]+(?:\/|$)/

      await Promise.all(
        Array.from(document.images).map(async (image) => {
          if (!image.complete) {
            await new Promise<void>((resolve) => {
              image.addEventListener(
                'load',
                () => {
                  resolve()
                },
                { once: true }
              )
              image.addEventListener(
                'error',
                () => {
                  resolve()
                },
                { once: true }
              )
              window.setTimeout(resolve, IMAGE_LOAD_TIMEOUT_MS)
            })
          }

          try {
            await Promise.race([
              image.decode(),
              new Promise<void>((resolve) => window.setTimeout(resolve, IMAGE_LOAD_TIMEOUT_MS))
            ])
          } catch {
            // Decorative images may fail, but content images must not silently disappear from a PDF.
          }
          if (image.complete && image.naturalWidth > 0) return
          const contentImage = image.matches(
            '.tiptap img, .text-editor-image-container img, img[data-type="image"], img[data-type="emoji"], .imgContainer img'
          )
          if (!contentImage) return
          // Rendered markup can retain only the storage URL.
          const url = URL.parse(image.currentSrc === '' ? image.src : image.currentSrc, document.baseURI)
          if (
            image.hasAttribute('file-id') ||
            storagePath.test(url?.pathname ?? '') ||
            (url?.searchParams.has('workspace') === true && url.searchParams.has('file'))
          ) {
            throw new Error('Could not load a document image. Please retry printing after the image is available.')
          }
        })
      )
    }
  )
}

async function waitForMermaidDiagrams (ctx: MeasureContext, page: Page): Promise<void> {
  try {
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll<HTMLElement>('.proseMermaidDiagram')).every(
          (diagram) => diagram.dataset.mermaidRenderState !== 'pending'
        ),
      { timeout: 10000 }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    ctx.warn('mermaid diagrams were not ready before PDF generation', { message })
  }
}
