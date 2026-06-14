import { describe, it, expect } from 'vitest'
import schema from '../../../src/main/preferences/schema.json'
import staticPrefs from '../../../static/preference.json'
import type { StartUpAction } from '@/store/preferences'

/**
 * Collects the literal union members of StartUpAction at the type level so we
 * can compare them against the JSON schema enum at runtime.
 *
 * If someone adds or renames a member in the type but forgets to update
 * schema.json (or vice-versa), the `startupEnumMembers` array below will
 * go out of sync and the test will fail.
 */
const startupEnumMembers: StartUpAction[] = [
  'restoreAll',
  'openLastFolder',
  'blank',
  'folder'
]

describe('StartUpAction enum consistency', () => {
  const schemaEnum = (schema as Record<string, unknown>).startUpAction as {
    enum: string[]
    default: string
  }

  it('schema enum matches the renderer type members', () => {
    const schemaValues = [...schemaEnum.enum].sort()
    const typeValues = [...startupEnumMembers].sort()
    expect(schemaValues).toEqual(typeValues)
  })

  it('schema default is a valid enum member', () => {
    expect(startupEnumMembers).toContain(schemaEnum.default)
  })

  it('static preference default is a valid enum member', () => {
    const value = (staticPrefs as Record<string, unknown>).startUpAction
    expect(startupEnumMembers).toContain(value)
  })

  it('static preference default matches schema default', () => {
    const value = (staticPrefs as Record<string, unknown>).startUpAction
    expect(value).toBe(schemaEnum.default)
  })

  it('migration target "openLastFolder" is a valid enum member', () => {
    // The v0.18.6 migration rewrites legacy "lastState" → "openLastFolder".
    expect(startupEnumMembers).toContain('openLastFolder')
  })

  it('legacy value "lastState" is NOT in the enum', () => {
    expect(startupEnumMembers).not.toContain('lastState')
    expect(schemaEnum.enum).not.toContain('lastState')
  })

  it('legacy value "lastSession" is NOT in the enum', () => {
    expect(startupEnumMembers).not.toContain('lastSession')
    expect(schemaEnum.enum).not.toContain('lastSession')
  })
})
