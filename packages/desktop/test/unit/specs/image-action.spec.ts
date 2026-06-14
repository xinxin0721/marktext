import { describe, it, expect, assert } from 'vitest'
import {
  escapeRegExp,
  replaceImagePlaceholder
} from '@/util'

describe('escapeRegExp', () => {
  it('escapes regex special characters', () => {
    expect(escapeRegExp('foo.bar')).toBe('foo\\.bar')
    expect(escapeRegExp('a[b]c')).toBe('a\\[b\\]c')
    expect(escapeRegExp('a+b')).toBe('a\\+b')
    expect(escapeRegExp('a*b')).toBe('a\\*b')
    expect(escapeRegExp('a?b')).toBe('a\\?b')
    expect(escapeRegExp('a^b')).toBe('a\\^b')
    expect(escapeRegExp('a$b')).toBe('a\\$b')
    expect(escapeRegExp('a{b}')).toBe('a\\{b\\}')
    expect(escapeRegExp('a(b)')).toBe('a\\(b\\)')
    expect(escapeRegExp('a|b')).toBe('a\\|b')
    expect(escapeRegExp('a\\b')).toBe('a\\\\b')
  })

  it('leaves normal characters unchanged', () => {
    expect(escapeRegExp('loading-1')).toBe('loading-1')
    expect(escapeRegExp('abc123')).toBe('abc123')
  })
})

describe('replaceImagePlaceholder', () => {
  it('replaces a normal id placeholder', () => {
    const value = 'Hello\n![loading-1](/tmp/image.png)\nWorld'
    const result = replaceImagePlaceholder(value, 'loading-1', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('Hello\n![photo](/uploads/img.png)\nWorld')
    expect(result.index).toBe(1)
    expect(result.oldMatch).toBe('![loading-1](/tmp/image.png)')
    expect(result.replacement).toBe('![photo](/uploads/img.png)')
    expect(result.matchIndex).toBe(0)
  })

  it('replaces placeholder with dot in id', () => {
    const value = '![loading.1](/tmp/image.png)'
    const result = replaceImagePlaceholder(value, 'loading.1', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('![photo](/uploads/img.png)')
  })

  it('replaces placeholder with bracket in id', () => {
    const value = '![loading[1]](/tmp/image.png)'
    const result = replaceImagePlaceholder(value, 'loading[1]', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('![photo](/uploads/img.png)')
  })

  it('replaces placeholder with plus in id', () => {
    const value = '![loading+1](/tmp/image.png)'
    const result = replaceImagePlaceholder(value, 'loading+1', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('![photo](/uploads/img.png)')
  })

  it('replaces placeholder with multiple special chars in id', () => {
    const value = '![load.ing[0]+x](/tmp/image.png)'
    const result = replaceImagePlaceholder(value, 'load.ing[0]+x', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('![photo](/uploads/img.png)')
  })

  it('does not match wrong content when id has dot', () => {
    // "loading.1" should NOT match "loadingX1" (. should be literal, not wildcard)
    const value = '![loadingX1](/tmp/other.png)\n![loading.1](/tmp/target.png)'
    const result = replaceImagePlaceholder(value, 'loading.1', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.index).toBe(1)
    expect(result.newValue).toBe('![loadingX1](/tmp/other.png)\n![photo](/uploads/img.png)')
  })

  it('returns null when id is not found', () => {
    const value = '![other](/tmp/image.png)'
    const result = replaceImagePlaceholder(value, 'loading-1', '/uploads/img.png', 'photo')

    expect(result).toBeNull()
  })

  it('returns null when image syntax is broken', () => {
    // id exists in line but not in proper ![id](...) format
    const value = 'some text loading-1 more text'
    const result = replaceImagePlaceholder(value, 'loading-1', '/uploads/img.png', 'photo')

    expect(result).toBeNull()
  })

  it('handles inline text before the image placeholder', () => {
    const value = 'Some text ![loading-1](/tmp/image.png) more text'
    const result = replaceImagePlaceholder(value, 'loading-1', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('Some text ![photo](/uploads/img.png) more text')
    expect(result.matchIndex).toBe(10)
  })

  it('preserves other lines unchanged', () => {
    const value = '# Title\n\nParagraph\n\n![loading-1](/tmp/img.png)\n\nEnd'
    const result = replaceImagePlaceholder(value, 'loading-1', '/uploads/img.png', 'photo')

    assert(result)
    expect(result.newValue).toBe('# Title\n\nParagraph\n\n![photo](/uploads/img.png)\n\nEnd')
    expect(result.index).toBe(4)
  })
})
