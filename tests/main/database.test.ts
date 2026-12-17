import { describe, it, expect } from 'vitest'
import { openDatabase, migrate, readUserVersion } from '../../src/main/db/database'

describe('openDatabase', () => {
  it('建好三张表', () => {
    const db = openDatabase(':memory:')
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as unknown as {
      name: string
    }[]
    const names = tables.map((t) => t.name)
    expect(names).toContain('recordings')
    expect(names).toContain('region_presets')
    expect(names).toContain('settings')
  })

  it('user_version 为 1', () => {
    const db = openDatabase(':memory:')
    expect(readUserVersion(db)).toBe(1)
  })

  it('重复迁移不报错', () => {
    const db = openDatabase(':memory:')
    expect(() => migrate(db)).not.toThrow()
    expect(readUserVersion(db)).toBe(1)
  })
})
