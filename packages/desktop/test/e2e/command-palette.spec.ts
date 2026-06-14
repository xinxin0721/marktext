import * as fs from 'node:fs'
import * as path from 'node:path'
import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { launchWithMarkdown, sendIpcToRenderer } from './helpers'

test.describe('Command palette', () => {
  let app: ElectronApplication
  let page: Page

  test.beforeAll(async() => {
    const launched = await launchWithMarkdown('# Palette\n')
    app = launched.app
    page = launched.page
  })

  test.afterAll(async() => {
    if (app) await app.close()
  })

  test('IPC opens the palette', async() => {
    await sendIpcToRenderer(app, 'mt::show-command-palette')
    // The el-dialog renders a search input. It may be teleported outside
    // the .command-palette wrapper; locate by the search-wrapper or input.search.
    const searchInput = page.locator('.search-wrapper input.search, input.search').first()
    await expect(searchInput).toBeVisible({ timeout: 5000 })
  })

  test('Escape closes the palette', async() => {
    await page.keyboard.press('Escape')
    await page.waitForFunction(
      () => {
        const inputs = document.querySelectorAll('input.search')
        for (const i of inputs) {
          const r = i.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) return false
        }
        return true
      },
      null,
      { timeout: 5000 }
    )
  })
})

// ---------------------------------------------------------------------------
// Quick Open — verify that a late-arriving search result from a superseded
// query does not overwrite the current result list (race-condition guard).
// ---------------------------------------------------------------------------

test.describe('Quick Open — stale result guard', () => {
  let app: ElectronApplication
  let page: Page
  let fixtureDir: string

  test.beforeAll(async() => {
    // Launch with a markdown file; the temp dir becomes our fixture root.
    const launched = await launchWithMarkdown('# Test\n')
    app = launched.app
    page = launched.page
    fixtureDir = path.dirname(launched.filePath)

    // Create fixture files whose names distinguish query "a" from "ab".
    //   glob *a.md  → tea.md, pea.md          (match query "a")
    //   glob *ab.md → tab.md, cab.md          (match query "ab")
    for (const name of ['tea.md', 'pea.md', 'tab.md', 'cab.md']) {
      fs.writeFileSync(path.join(fixtureDir, name), `# ${path.basename(name, '.md')}\n`)
    }

    // Open the folder so the project tree is available for Quick Open.
    await sendIpcToRenderer(app, 'mt::open-directory', fixtureDir)
    await page.waitForTimeout(1500)
  })

  test.afterAll(async() => {
    if (app) await app.close().catch(() => {})
  })

  test('rapid typing shows only the latest query results', async() => {
    // Monkey-patch webContents.send in the main process to delay the first
    // mt::rg::done event by 1.5 s.  This guarantees the "a" search result
    // arrives *after* the "ab" search has already completed — the exact
    // race condition the sequence-counter fix guards against.
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      if (!win) return
      const wc = win.webContents
      const origSend: typeof wc.send = wc.send.bind(wc)
      let firstRgDone = true
      ;(globalThis as Record<string, unknown>).__origWcSend = origSend
      wc.send = ((channel: string, ...args: unknown[]) => {
        if (channel === 'mt::rg::done' && firstRgDone) {
          firstRgDone = false
          setTimeout(() => origSend(channel, ...args), 1500)
          return
        }
        return origSend(channel, ...args)
      }) as typeof wc.send
    })

    // Open Quick Open (file.quick-open triggers QuickOpenCommand.execute →
    // delay(100) → bus.emit('show-command-palette', this)).
    await sendIpcToRenderer(app, 'mt::execute-command-by-id', 'file.quick-open')
    const searchInput = page.locator('input.search').first()
    await expect(searchInput).toBeVisible({ timeout: 5000 })

    // Type "a" — triggers search for *a.md files (tea.md, pea.md).
    await searchInput.pressSequentially('a', { delay: 50 })

    // Wait past the 300 ms Quick Open debounce so the first ripgrep search
    // fires and its mt::rg::done gets intercepted (delayed 1.5 s).
    await page.waitForTimeout(500)

    // Type "b" — query becomes "ab", triggers search for *ab.md (tab.md, cab.md).
    await searchInput.pressSequentially('b', { delay: 50 })

    // Wait for both the second search to complete AND the delayed first
    // mt::rg::done to arrive and be (correctly) discarded.
    await page.waitForTimeout(2500)

    // The list must show "ab" results, not the stale "a" results.
    const results = await page.locator('ul.commands li span.title').allTextContents()
    expect(results.some((r) => r.includes('tab'))).toBe(true)
    expect(results.some((r) => r.includes('cab'))).toBe(true)
    expect(results.some((r) => r.includes('tea'))).toBe(false)
    expect(results.some((r) => r.includes('pea'))).toBe(false)

    // Restore original webContents.send.
    await app.evaluate(({ BrowserWindow }) => {
      const g = globalThis as Record<string, unknown>
      const orig = g.__origWcSend as typeof BrowserWindow.prototype extends never ? never : unknown
      if (orig) {
        const win = BrowserWindow.getAllWindows()[0]
        if (win) win.webContents.send = orig as typeof win.webContents.send
        delete g.__origWcSend
      }
    })

    // Close the palette.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  })

  test('empty query shows opened files', async() => {
    // Open Quick Open again.
    await sendIpcToRenderer(app, 'mt::execute-command-by-id', 'file.quick-open')
    const searchInput = page.locator('input.search').first()
    await expect(searchInput).toBeVisible({ timeout: 5000 })

    // With an empty query the palette should list currently opened tabs.
    // We launched with note.md, so at least one entry must be present.
    const items = page.locator('ul.commands li')
    await expect(items.first()).toBeVisible({ timeout: 3000 })
    const texts = await page.locator('ul.commands li span.title').allTextContents()
    expect(texts.some((t) => t.includes('note'))).toBe(true)

    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  })
})
