import { describe, it, expect } from 'vitest'
import {
  buildRemuxArgs,
  buildExportArgs,
  parseFfmpegDuration,
  parseProgressTime,
  isProgressEnd
} from '@shared/ffmpeg-args'

describe('buildRemuxArgs', () => {
  it('c copy 修时长', () => {
    expect(buildRemuxArgs('in.webm', 'out.webm')).toEqual(['-y', '-i', 'in.webm', '-c', 'copy', 'out.webm'])
  })
})

describe('buildExportArgs', () => {
  it('有音轨时带 aac', () => {
    const a = buildExportArgs('in.webm', 'out.mp4', true)
    expect(a).toContain('libx264')
    expect(a).toContain('aac')
    expect(a).not.toContain('-an')
  })
  it('无音轨时 -an', () => {
    const a = buildExportArgs('in.webm', 'out.mp4', false)
    expect(a).toContain('-an')
    expect(a).not.toContain('aac')
  })
  it('色彩参数显式指定 BT.601 输入 BT.709 输出', () => {
    const a = buildExportArgs('in.webm', 'out.mp4', true)
    const vf = a[a.indexOf('-vf') + 1]
    expect(vf).toContain('in_color_matrix=bt601')
    expect(vf).toContain('out_color_matrix=bt709')
    expect(a).toContain('-colorspace')
  })
})

describe('parseFfmpegDuration', () => {
  it('解析 Duration 行', () => {
    expect(parseFfmpegDuration('  Duration: 00:00:40.12, start: 0.000000')).toBe(40120)
  })
  it('没有 Duration 返回 null', () => {
    expect(parseFfmpegDuration('random output')).toBeNull()
  })
})

describe('parseProgressTime', () => {
  it('解析 out_time（HH:MM:SS.micro）', () => {
    expect(parseProgressTime('out_time=00:00:12.500000')).toBe(12500)
  })
  it('忽略其他行', () => {
    expect(parseProgressTime('out_time_ms=12500000')).toBeNull()
    expect(parseProgressTime('frame=100')).toBeNull()
  })
})

describe('isProgressEnd', () => {
  it('progress=end 判定', () => {
    expect(isProgressEnd('progress=end')).toBe(true)
    expect(isProgressEnd('progress=continue')).toBe(false)
  })
})
