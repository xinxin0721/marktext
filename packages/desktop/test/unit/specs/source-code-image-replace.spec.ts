import { describe, it, expect } from 'vitest'
import { replaceImagePlaceholder } from '@/components/editorWithTabs/sourceCodeImageReplace'

// Helpers ----------------------------------------------------------------

/** Build a markdown document with an image placeholder on the given line. */
const doc = (id: string, src = '/tmp/original.png') =>
  `# Title\n\nSome text\n\n![${id}](${src})\n\nMore text`

const RESULT_PATH = '/images/final.png'
const ALT = 'photo'

// Tests ------------------------------------------------------------------

describe('replaceImagePlaceholder', () => {
  it('replaces a plain id without regex meta-characters', () => {
    const r = replaceImagePlaceholder(doc('loading-ag-0'), 'loading-ag-0', ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.newValue).toContain(`![${ALT}](${RESULT_PATH})`)
    expect(r!.newValue).not.toContain('loading-ag-0')
  })

  it('handles id containing dots (.)', () => {
    const id = 'loading-ag-0.png'
    const r = replaceImagePlaceholder(doc(id), id, ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.newValue).toContain(`![${ALT}](${RESULT_PATH})`)
    expect(r!.newValue).not.toContain(id)
  })

  it('handles id containing square brackets ([])', () => {
    const id = 'loading-ag-[0]'
    const r = replaceImagePlaceholder(doc(id), id, ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.newValue).toContain(`![${ALT}](${RESULT_PATH})`)
    expect(r!.newValue).not.toContain(id)
  })

  it('handles id containing plus (+)', () => {
    const id = 'loading+ag+1'
    const r = replaceImagePlaceholder(doc(id), id, ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.newValue).toContain(`![${ALT}](${RESULT_PATH})`)
    expect(r!.newValue).not.toContain(id)
  })

  it('handles id containing mixed special characters', () => {
    const id = 'load.(+*?^${}|[]\\)'
    const r = replaceImagePlaceholder(doc(id), id, ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.newValue).toContain(`![${ALT}](${RESULT_PATH})`)
  })

  it('does not match a dot-id against a different character', () => {
    // "a.b" must NOT match "aXb" — the dot must be literal.
    const value = '# Title\n\n![aXb](/tmp/x.png)\n\n![a.b](/tmp/y.png)'
    const r = replaceImagePlaceholder(value, 'a.b', ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    // The "aXb" image must remain untouched.
    expect(r!.newValue).toContain('![aXb](/tmp/x.png)')
    expect(r!.newValue).toContain(`![${ALT}](${RESULT_PATH})`)
  })

  it('returns null when the id is not found', () => {
    const r = replaceImagePlaceholder(doc('loading-ag-0'), 'nonexistent', ALT, RESULT_PATH)
    expect(r).toBeNull()
  })

  it('preserves surrounding lines', () => {
    const r = replaceImagePlaceholder(doc('loading-ag-0'), 'loading-ag-0', ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.newValue).toContain('# Title')
    expect(r!.newValue).toContain('Some text')
    expect(r!.newValue).toContain('More text')
  })

  it('reports correct lineIndex, oldRange, and delta', () => {
    const input = doc('loading-ag-0')
    const r = replaceImagePlaceholder(input, 'loading-ag-0', ALT, RESULT_PATH)
    expect(r).not.toBeNull()
    expect(r!.lineIndex).toBe(4)
    expect(r!.oldRange.start).toBe(0)
    expect(r!.delta).toBe(
      ALT.length + RESULT_PATH.length + 5
      - '![loading-ag-0](/tmp/original.png)'.length,
    )
  })
})
