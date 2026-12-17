import { createReadStream, statSync } from 'node:fs'
import { Readable } from 'node:stream'

export interface ProtocolRequestLike {
  method: string
  url: string
  headers: { get(name: string): string | null }
}

export interface ProtocolResponseLike {
  status: number
  headers: Record<string, string>
  body: ReadableStream | null
}

export interface RecordingFileLookup {
  /** 返回 status=ready 且文件存在的记录路径，否则 null */
  getReadyFilePath(id: string): string | null
}

const NOT_FOUND: ProtocolResponseLike = { status: 404, headers: {}, body: null }

function toWeb(stream: Readable): ReadableStream {
  return Readable.toWeb(stream) as unknown as ReadableStream
}

/** 解析 Range 头：返回 null（无 Range）、{start,end} 或 'invalid' */
export function parseRange(
  header: string | null,
  size: number
): { start: number; end: number } | null | 'invalid' {
  if (!header) return null
  const m = header.match(/^bytes=(\d*)-(\d*)$/)
  if (!m) return 'invalid'
  const [, startText, endText] = m
  if (startText === '' && endText === '') return 'invalid'
  let start: number
  let end: number
  if (startText === '') {
    // 后缀范围：最后 N 字节
    const n = Number(endText)
    if (n === 0) return 'invalid'
    start = Math.max(size - n, 0)
    end = size - 1
  } else {
    start = Number(startText)
    end = endText === '' ? size - 1 : Math.min(Number(endText), size - 1)
  }
  if (start > end || start >= size) return 'invalid'
  return { start, end }
}

/**
 * 处理 recording://record/<id> 请求。
 * 文件路径只来自查库结果，不从 URL 拼。
 */
export function handleRecordingRequest(
  req: ProtocolRequestLike,
  lookup: RecordingFileLookup
): ProtocolResponseLike {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return { status: 405, headers: { Allow: 'GET, HEAD' }, body: null }
  }
  let url: URL
  try {
    url = new URL(req.url)
  } catch {
    return NOT_FOUND
  }
  if (url.hostname !== 'record') return NOT_FOUND
  let id: string
  try {
    id = decodeURIComponent(url.pathname.replace(/^\//, ''))
  } catch {
    return NOT_FOUND
  }
  if (!id) return NOT_FOUND
  const filePath = lookup.getReadyFilePath(id)
  if (!filePath) return NOT_FOUND
  let size: number
  try {
    size = statSync(filePath).size
  } catch {
    return NOT_FOUND
  }

  const baseHeaders = { 'Accept-Ranges': 'bytes', 'Content-Type': 'video/webm' }
  const range = parseRange(req.headers.get('range'), size)
  if (range === 'invalid') {
    return { status: 416, headers: { 'Content-Range': `bytes */${size}` }, body: null }
  }
  if (range) {
    const length = range.end - range.start + 1
    return {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
        'Content-Length': String(length)
      },
      body: req.method === 'HEAD' ? null : toWeb(createReadStream(filePath, { start: range.start, end: range.end }))
    }
  }
  return {
    status: 200,
    headers: { ...baseHeaders, 'Content-Length': String(size) },
    body: req.method === 'HEAD' ? null : toWeb(createReadStream(filePath))
  }
}
