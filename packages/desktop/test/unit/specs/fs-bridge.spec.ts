import { describe, it, expect, vi } from 'vitest'

// Mock electron before importing the module under test — registerFsHandlers
// calls ipcMain.handle at module scope when imported.
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))

import { toBuffer, serializeStat } from 'main_renderer/ipc/fs'
import type { SerializedStat } from '@shared/types/files'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface FakeStatsOverrides {
  size?: number
  mtimeMs?: number
  ctimeMs?: number
  isFile?: boolean
  isDirectory?: boolean
  isSymbolicLink?: boolean
}

const makeFakeStats = (overrides: FakeStatsOverrides = {}) => ({
  size: overrides.size ?? 1024,
  mtimeMs: overrides.mtimeMs ?? 1_700_000_000_000,
  ctimeMs: overrides.ctimeMs ?? 1_700_000_001_000,
  isFile: () => overrides.isFile ?? true,
  isDirectory: () => overrides.isDirectory ?? false,
  isSymbolicLink: () => overrides.isSymbolicLink ?? false
})

// ---------------------------------------------------------------------------
// toBuffer — Uint8Array write path
// ---------------------------------------------------------------------------

describe('toBuffer', () => {
  it('converts a Uint8Array to a Buffer', () => {
    const input = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f])
    const result = toBuffer(input)
    expect(Buffer.isBuffer(result)).toBe(true)
    expect((result as Buffer).toString()).toBe('Hello')
  })

  it('converts an empty Uint8Array to an empty Buffer', () => {
    const result = toBuffer(new Uint8Array(0))
    expect(Buffer.isBuffer(result)).toBe(true)
    expect((result as Buffer).length).toBe(0)
  })

  it('passes strings through unchanged', () => {
    expect(toBuffer('hello')).toBe('hello')
    expect(toBuffer('')).toBe('')
  })

  it('passes null and undefined through unchanged', () => {
    expect(toBuffer(null)).toBeNull()
    expect(toBuffer(undefined)).toBeUndefined()
  })

  it('handles Electron structured-clone Buffer representation', () => {
    const input = { type: 'Buffer', data: [0x41, 0x42, 0x43] }
    const result = toBuffer(input)
    expect(Buffer.isBuffer(result)).toBe(true)
    expect((result as Buffer).toString()).toBe('ABC')
  })
})

// ---------------------------------------------------------------------------
// serializeStat — stat serialization
// ---------------------------------------------------------------------------

describe('serializeStat', () => {
  it('maps a regular file stat to SerializedStat fields', () => {
    const fake = makeFakeStats({ size: 42, mtimeMs: 100, ctimeMs: 200 })
    const result = serializeStat(fake as never)

    expect(result).toEqual({
      size: 42,
      mtimeMs: 100,
      ctimeMs: 200,
      isFile: true,
      isDirectory: false,
      isSymbolicLink: false
    })
  })

  it('handles a directory that is also a symbolic link', () => {
    const fake = makeFakeStats({ isFile: false, isDirectory: true, isSymbolicLink: true })
    const result = serializeStat(fake as never)

    expect(result.isFile).toBe(false)
    expect(result.isDirectory).toBe(true)
    expect(result.isSymbolicLink).toBe(true)
  })

  it('produces exactly the keys defined by SerializedStat', () => {
    const result = serializeStat(makeFakeStats() as never)
    const expectedKeys: (keyof SerializedStat)[] = [
      'size', 'mtimeMs', 'ctimeMs', 'isFile', 'isDirectory', 'isSymbolicLink'
    ]
    expect(Object.keys(result).sort()).toEqual([...expectedKeys].sort())
  })
})
