import { describe, it, expect } from 'vitest'
import { recordingFileName, rawPathFor } from '@shared/filename'

describe('recordingFileName', () => {
  it('按时间戳加随机后缀命名', () => {
    const d = new Date(2026, 11, 11, 9, 8, 7)
    expect(recordingFileName(d, () => 0)).toBe('2026-12-11_09-08-07_0000.webm')
  })
  it('后缀是 4 位十六进制', () => {
    expect(recordingFileName(new Date(), () => 0.99999)).toMatch(/_[0-9a-f]{4}\.webm$/)
  })
})

describe('rawPathFor', () => {
  it('webm 换成 raw.webm', () => {
    expect(rawPathFor('D:\\a\\b.webm')).toBe('D:\\a\\b.raw.webm')
  })
})
