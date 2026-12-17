import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handleRecordingRequest } from '../../src/main/services/protocol'

let dir: string
let filePath: string

function req(method: string, url: string, range?: string) {
  return { method, url, headers: { get: (name: string) => (name.toLowerCase() === 'range' ? (range ?? null) : null) } }
}

async function readAll(body: ReadableStream | null): Promise<string> {
  if (!body) return ''
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value as Uint8Array)
  }
  return Buffer.concat(chunks).toString('utf8')
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'protocol-'))
  filePath = join(dir, 'v.webm')
  writeFileSync(filePath, '0123456789')
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const lookup = { getReadyFilePath: (id: string) => (id === 'ok' ? filePath : null) }

describe('handleRecordingRequest', () => {
  it('无 Range 返回 200 和完整内容', async () => {
    const res = handleRecordingRequest(req('GET', 'recording://record/ok'), lookup)
    expect(res.status).toBe(200)
    expect(res.headers['Content-Length']).toBe('10')
    expect(res.headers['Accept-Ranges']).toBe('bytes')
    expect(await readAll(res.body)).toBe('0123456789')
  })

  it('Range 返回 206 和片段', async () => {
    const res = handleRecordingRequest(req('GET', 'recording://record/ok', 'bytes=2-5'), lookup)
    expect(res.status).toBe(206)
    expect(res.headers['Content-Range']).toBe('bytes 2-5/10')
    expect(res.headers['Content-Length']).toBe('4')
    expect(await readAll(res.body)).toBe('2345')
  })

  it('后缀 Range 取最后 N 字节', async () => {
    const res = handleRecordingRequest(req('GET', 'recording://record/ok', 'bytes=-3'), lookup)
    expect(res.status).toBe(206)
    expect(await readAll(res.body)).toBe('789')
  })

  it('越界 Range 返回 416', () => {
    const res = handleRecordingRequest(req('GET', 'recording://record/ok', 'bytes=50-'), lookup)
    expect(res.status).toBe(416)
    expect(res.body).toBeNull()
  })

  it('HEAD 不带 body', () => {
    const res = handleRecordingRequest(req('HEAD', 'recording://record/ok'), lookup)
    expect(res.status).toBe(200)
    expect(res.body).toBeNull()
  })

  it('非 ready 记录返回 404', () => {
    const res = handleRecordingRequest(req('GET', 'recording://record/other'), lookup)
    expect(res.status).toBe(404)
    expect(res.body).toBeNull()
  })

  it('非 record 主机返回 404', () => {
    expect(handleRecordingRequest(req('GET', 'recording://evil/ok'), lookup).status).toBe(404)
  })

  it('非法方法返回 405', () => {
    expect(handleRecordingRequest(req('POST', 'recording://record/ok'), lookup).status).toBe(405)
  })

  it('文件已删除返回 404', () => {
    rmSync(filePath)
    expect(handleRecordingRequest(req('GET', 'recording://record/ok'), lookup).status).toBe(404)
  })

  it('id 非法编码返回 404', () => {
    expect(handleRecordingRequest(req('GET', 'recording://record/%E0%A4%A'), lookup).status).toBe(404)
  })
})
