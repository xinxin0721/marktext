import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { launchElectron, sendIpcToRenderer, waitForEditor } from './helpers'

// Regression test for the Quick Open race condition: typing "a" then quickly
// "ab" could let the first (slower) search for "a" overwrite the second
// search results for "ab". We create a fixture tree where some files match
// "a" but NOT "ab", so stale results are detectable.

const writeFixtureTree = (): string => {
  const dir = path.join(os.tmpdir(), 'mt-qopen-' + Math.random().toString(36).slice(2, 8))
  fs.mkdirSync(dir, { recursive: true })
  // Matches "a" only (no "ab" substring).
  fs.writeFileSync(path.join(dir, 'alpha.md'), '# Alpha\n')
  fs.writeFileSync(path.join(dir, 'archive.md'), '# Archive\n')
  // Matches both "a" and "ab".
  fs.writeFileSync(path.join(dir, 'about.md'), '# About\n')
  fs.writeFileSync(path.join(dir, 'abs.md'), '# Abs\n')
  return dir
}

test.describe('Quick Open consecutive queries', () => {
  let app: ElectronApplication
  let page: Page
  let fixtureDir: string | null = null

  test.beforeAll(async() => {
    fixtureDir = writeFixtureTree()
    // Pass the fixture directory as an arg so the app opens it as a folder.
    const launched = await launchElectron([fixtureDir])
    app = launched.app
    page = launched.page
    // Wait for the editor to be ready (folder view may not have a doc open).
    await waitForEditor(page).catch(() => {
      // Folder-only open may not render an editor; ignore.
    })
  })

  test.afterAll(async() => {
    if (app) await app.close().catch(() => {})
    if (fixtureDir) {
      try {
        fs.rmSync(fixtureDir, { recursive: true, force: true })
      } catch {
        /* ignore */
      }
    }
  })

  test('second query results are not overwritten by first query', async() => {
    // Open the command palette via IPC.
    await sendIpcToRenderer(app, 'mt::show-command-palette')
    const searchInput = page.locator('input.search').first()
    await expect(searchInput).toBeVisible({ timeout: 5000 })

    // Type "a" — triggers the first search after 300ms debounce.
    await searchInput.fill('a')
    // Wait long enough for the debounce to fire and the ripgrep search to start.
    await page.waitForTimeout(500)

    // Now type "b" (query becomes "ab") — triggers a second search.
    await searchInput.fill('ab')

    // Wait for the second search to settle (debounce + ripgrep).
    await page.waitForTimeout(800)

    // Collect the visible result descriptions from the palette list.
    const resultTexts = await page.evaluate(() => {
      const items = document.querySelectorAll('.command-list .item .description')
      return Array.from(items).map((el) => el.textContent || '')
    })

    // "alpha.md" and "archive.md" match "a" but NOT "ab". They must not
    // appear — if they do, the first search overwrote the second.
    const hasAlpha = resultTexts.some((t) => t.toLowerCase().includes('alpha'))
    const hasArchive = resultTexts.some((t) => t.toLowerCase().includes('archive'))
    expect(hasAlpha).toBe(false)
    expect(hasArchive).toBe(false)

    // "about" and "abs" match "ab" and should appear (unless the fixture
    // folder has >30 files which triggers the early cancel; our fixture is
    // small so this should pass).
    const hasAbout = resultTexts.some((t) => t.toLowerCase().includes('about'))
    const hasAbs = resultTexts.some((t) => t.toLowerCase().includes('abs'))
    expect(hasAbout || hasAbs).toBe(true)
  })

  test('empty query shows opened files', async() => {
    // Clear the query — should show opened files (or empty list if none).
    const searchInput = page.locator('input.search').first()
    await searchInput.fill('')
    await page.waitForTimeout(200)

    // Verify the palette did not crash and the list is rendered (may be empty).
    const listVisible = await page.evaluate(() => {
      const list = document.querySelector('.command-list')
      return !!list
    })
    expect(listVisible).toBe(true)

    // Close the palette for cleanliness.
    await page.keyboard.press('Escape')
  })
})
