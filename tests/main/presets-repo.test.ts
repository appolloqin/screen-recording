import { describe, it, expect } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { PresetsRepo } from '../../src/main/db/presets-repo'

const base = { name: '左侧半屏', display_id: '1', x: 0, y: 0, width: 960, height: 1080 }

function makeRepo() {
  return new PresetsRepo(openDatabase(':memory:'))
}

describe('PresetsRepo', () => {
  it('create 后能 list 和 get', () => {
    const repo = makeRepo()
    const p = repo.create(base)
    expect(repo.list()).toHaveLength(1)
    expect(repo.get(p.id)).toEqual(p)
  })

  it('重名抛出「预设名称已存在」', () => {
    const repo = makeRepo()
    repo.create(base)
    expect(() => repo.create(base)).toThrow('预设名称已存在')
  })

  it('rename 成已存在的名字也报错', () => {
    const repo = makeRepo()
    const a = repo.create(base)
    repo.create({ ...base, name: '右侧半屏' })
    expect(() => repo.rename(a.id, '右侧半屏')).toThrow('预设名称已存在')
  })

  it('rename 改名字', () => {
    const repo = makeRepo()
    const p = repo.create(base)
    expect(repo.rename(p.id, '新名字').name).toBe('新名字')
  })

  it('delete 删除', () => {
    const repo = makeRepo()
    const p = repo.create(base)
    repo.delete(p.id)
    expect(repo.get(p.id)).toBeNull()
    expect(repo.list()).toHaveLength(0)
  })
})
