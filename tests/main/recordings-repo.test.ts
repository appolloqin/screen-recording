import { describe, it, expect } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { RecordingsRepo } from '../../src/main/db/recordings-repo'

const base = {
  title: '录制 1',
  file_path: 'C:\\rec\\a.webm',
  width: 1280,
  height: 720,
  fps: 30,
  bitrate: 6_000_000,
  has_system_audio: true,
  has_mic_audio: false,
  display_id: '1',
  region_x: 0,
  region_y: 0,
  region_width: 1280,
  region_height: 720
}

function makeRepo() {
  const db = openDatabase(':memory:')
  let n = 0
  const repo = new RecordingsRepo(db, () => new Date(2026, 0, 1, 0, 0, n++).toISOString())
  return repo
}

describe('RecordingsRepo', () => {
  it('create 插入 recording 状态的行', () => {
    const repo = makeRepo()
    const r = repo.create(base)
    expect(r.status).toBe('recording')
    expect(r.file_size).toBe(0)
    expect(r.mp4_path).toBeNull()
    expect(r.has_system_audio).toBe(1)
    expect(r.has_mic_audio).toBe(0)
    expect(r.created_at).toBe(r.updated_at)
    expect(repo.get(r.id)).toEqual(r)
  })

  it('get 未知 id 返回 null', () => {
    expect(makeRepo().get('nope')).toBeNull()
  })

  it('list 按创建时间倒序', () => {
    const repo = makeRepo()
    const a = repo.create(base)
    const b = repo.create({ ...base, title: '录制 2' })
    expect(repo.list().map((r) => r.id)).toEqual([b.id, a.id])
  })

  it('markReady 写入大小、时长、实际帧率并改状态', () => {
    const repo = makeRepo()
    const r = repo.create(base)
    const done = repo.markReady(r.id, { file_size: 1234, duration_ms: 5000, actual_fps: 29.7 })
    expect(done.status).toBe('ready')
    expect(done.file_size).toBe(1234)
    expect(done.duration_ms).toBe(5000)
    expect(done.actual_fps).toBe(29.7)
    expect(done.updated_at).not.toBe(r.updated_at)
  })

  it('markFailed 写失败原因', () => {
    const repo = makeRepo()
    const r = repo.create(base)
    const f = repo.markFailed(r.id, '文件损坏')
    expect(f.status).toBe('failed')
    expect(f.error_message).toBe('文件损坏')
  })

  it('rename、setMp4Path、updateFilePath', () => {
    const repo = makeRepo()
    const r = repo.create(base)
    expect(repo.rename(r.id, '新标题').title).toBe('新标题')
    expect(repo.setMp4Path(r.id, 'C:\\rec\\a.mp4').mp4_path).toBe('C:\\rec\\a.mp4')
    expect(repo.updateFilePath(r.id, 'C:\\rec\\b.webm').file_path).toBe('C:\\rec\\b.webm')
  })

  it('delete 删除行', () => {
    const repo = makeRepo()
    const r = repo.create(base)
    repo.delete(r.id)
    expect(repo.get(r.id)).toBeNull()
  })

  it('listStale 只返回 recording 状态的行', () => {
    const repo = makeRepo()
    const a = repo.create(base)
    const b = repo.create({ ...base, title: '录制 2' })
    repo.markReady(a.id, { file_size: 1, duration_ms: 1 })
    expect(repo.listStale().map((r) => r.id)).toEqual([b.id])
  })
})
