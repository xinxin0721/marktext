import { describe, it, expect } from 'vitest'
import { START_UP_ACTIONS } from '@shared/types/preferences'
import schema from 'main_renderer/preferences/schema.json'

describe('startUpAction preference enum', () => {
  it('TypeScript constant matches schema.json enum', () => {
    const schemaEnum = schema.startUpAction.enum
    expect([...START_UP_ACTIONS].sort()).toEqual([...schemaEnum].sort())
  })

  it('contains the expected four values', () => {
    expect(START_UP_ACTIONS).toContain('restoreAll')
    expect(START_UP_ACTIONS).toContain('openLastFolder')
    expect(START_UP_ACTIONS).toContain('blank')
    expect(START_UP_ACTIONS).toContain('folder')
    expect(START_UP_ACTIONS).toHaveLength(4)
  })

  it('does not contain deprecated values', () => {
    const actions: readonly string[] = START_UP_ACTIONS
    expect(actions).not.toContain('lastSession')
    expect(actions).not.toContain('lastState')
  })
})
