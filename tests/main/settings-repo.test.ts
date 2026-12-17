import { describe, it, expect } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { SettingsRepo } from '../../src/main/db/settings-repo'

const defaults = { fps: 30, quality: 'medium', captureMic: false }

function makeRepo() {
  return new SettingsRepo(openDatabase(':memory:'))
}

describe('SettingsRepo', () => {
  it('空库返回默认值', () => {
    expect(makeRepo().getAll(defaults)).toEqual(defaults)
  })

  it('set 后 getAll 合并', () => {
    const repo = makeRepo()
    repo.set({ fps: 60, captureMic: true })
    expect(repo.getAll(defaults)).toEqual({ fps: 60, quality: 'medium', captureMic: true })
  })

  it('set 可以覆盖已有值', () => {
    const repo = makeRepo()
    repo.set({ fps: 60 })
    repo.set({ fps: 30 })
    expect(repo.getAll(defaults).fps).toBe(30)
  })

  it('损坏的 JSON 回退默认值', () => {
    const repo = makeRepo()
    const db = (repo as unknown as { db: import('node:sqlite').DatabaseSync }).db
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('fps', '{坏')
    expect(repo.getAll(defaults).fps).toBe(30)
  })

  it('未知键被忽略', () => {
    const repo = makeRepo()
    repo.set({ unknownKey: 1 })
    expect(repo.getAll(defaults)).toEqual(defaults)
  })
})
