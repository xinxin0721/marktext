import { describe, it, expect, vi } from 'vitest'
import type { Stats } from 'fs'

// The fs.ts module imports `electron` (ipcMain) which is unavailable in the
// test environment, so we stub it before importing the module under test.
vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))

import { toBuffer, serializeStat } from 'main_renderer/ipc/fs'
import type { SerializedStat, FileData } from '@shared/types/files'

// ---------------------------------------------------------------------------
// toBuffer — Uint8Array write path
// ---------------------------------------------------------------------------

describe('toBuffer', () => {
  it('converts a Uint8Array to a Node Buffer', () => {
    const bytes = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]) // "Hello"
    const result = toBuffer(bytes)

    expect(Buffer.isBuffer(result)).toBe(true)
    expect((result as Buffer).toString('utf-8')).toBe('Hello')
  })

  it('preserves an empty Uint8Array as an empty Buffer', () => {
    const result = toBuffer(new Uint8Array(0))

    expect(Buffer.isBuffer(result)).toBe(true)
    expect((result as Buffer).length).toBe(0)
  })

  it('passes strings through unchanged', () => {
    expect(toBuffer('hello')).toBe('hello')
  })

  it('passes null and undefined through unchanged', () => {
    expect(toBuffer(null)).toBeNull()
    expect(toBuffer(undefined)).toBeUndefined()
  })

  it('handles Electron structured-clone Buffer representation', () => {
    // Electron serializes Buffer as { type: 'Buffer', data: number[] }
    const serialized = { type: 'Buffer', data: [0x41, 0x42, 0x43] } as unknown as FileData
    const result = toBuffer(serialized)

    expect(Buffer.isBuffer(result)).toBe(true)
    expect((result as Buffer).toString('utf-8')).toBe('ABC')
  })
})

// ---------------------------------------------------------------------------
// serializeStat — stat serialization
// ---------------------------------------------------------------------------

describe('serializeStat', () => {
  const makeFakeStats = (overrides: Partial<Stats> = {}): Stats =>
    ({
      size: 1024,
      mtimeMs: 1_700_000_000_000,
      ctimeMs: 1_600_000_000_000,
      isFile: () => true,
      isDirectory: () => false,
      isSymbolicLink: () => false,
      ...overrides
    }) as unknown as Stats

  it('produces a SerializedStat with all six fields', () => {
    const result: SerializedStat = serializeStat(makeFakeStats())

    expect(result).toEqual({
      size: 1024,
      mtimeMs: 1_700_000_000_000,
      ctimeMs: 1_600_000_000_000,
      isFile: true,
      isDirectory: false,
      isSymbolicLink: false
    })
  })

  it('correctly serializes a directory symlink', () => {
    const result = serializeStat(
      makeFakeStats({
        size: 0,
        mtimeMs: 500,
        ctimeMs: 400,
        isFile: () => false,
        isDirectory: () => true,
        isSymbolicLink: () => true
      })
    )

    expect(result.isFile).toBe(false)
    expect(result.isDirectory).toBe(true)
    expect(result.isSymbolicLink).toBe(true)
    expect(result.size).toBe(0)
    expect(result.mtimeMs).toBe(500)
    expect(result.ctimeMs).toBe(400)
  })

  it('matches the shared SerializedStat interface shape', () => {
    const result = serializeStat(makeFakeStats())
    const keys = Object.keys(result).sort()

    expect(keys).toEqual(
      ['ctimeMs', 'isDirectory', 'isFile', 'isSymbolicLink', 'mtimeMs', 'size']
    )
  })
})
