import { describe, it, expect } from 'vitest'
import { normalizeDisplayId, displayIdsMatch } from '@shared/display-id'

describe('normalizeDisplayId', () => {
  it('数字转字符串', () => {
    expect(normalizeDisplayId(12345)).toBe('12345')
  })
  it('哨兵值归一为空串', () => {
    expect(normalizeDisplayId('-1')).toBe('')
    expect(normalizeDisplayId(-1)).toBe('')
    expect(normalizeDisplayId('-10')).toBe('')
    expect(normalizeDisplayId('')).toBe('')
    expect(normalizeDisplayId(null)).toBe('')
    expect(normalizeDisplayId(undefined)).toBe('')
  })
})

describe('displayIdsMatch', () => {
  it('相同非空 id 匹配', () => {
    expect(displayIdsMatch('1', '1')).toBe(true)
  })
  it('空 id 不参与匹配', () => {
    expect(displayIdsMatch('', '')).toBe(false)
    expect(displayIdsMatch('', '1')).toBe(false)
  })
})
