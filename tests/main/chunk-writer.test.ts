import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ChunkWriter } from '../../src/main/services/chunk-writer'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'chunk-writer-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('ChunkWriter', () => {
  it('并发 append 仍按调用顺序写入', async () => {
    const path = join(dir, 'a.raw.webm')
    const w = new ChunkWriter(path)
    const totals = await Promise.all([
      w.append(Buffer.from('aaa')),
      w.append(Buffer.from('bb')),
      w.append(Buffer.from('c'))
    ])
    await w.end()
    expect(readFileSync(path, 'utf8')).toBe('aaabbc')
    expect(totals).toEqual([3, 5, 6])
  })

  it('end 之后数据全部落盘', async () => {
    const path = join(dir, 'b.raw.webm')
    const w = new ChunkWriter(path)
    await w.append(Buffer.from('hello'))
    await w.end()
    expect(readFileSync(path, 'utf8')).toBe('hello')
  })

  it('路径已存在时 append 拒绝（wx 防覆盖）', async () => {
    const path = join(dir, 'c.raw.webm')
    writeFileSync(path, 'old')
    const w = new ChunkWriter(path)
    await expect(w.append(Buffer.from('x'))).rejects.toThrow()
    expect(readFileSync(path, 'utf8')).toBe('old')
    await expect(w.end()).rejects.toThrow()
  })
})
