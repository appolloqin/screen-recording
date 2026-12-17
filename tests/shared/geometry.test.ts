import { describe, it, expect } from 'vitest'
import { floorEven, toPhysicalRegion, clampRegion, outputSize, bitrateFor, sourceRect } from '@shared/geometry'

describe('floorEven', () => {
  it('奇数向下取偶', () => {
    expect(floorEven(639)).toBe(638)
    expect(floorEven(640)).toBe(640)
  })
})

describe('toPhysicalRegion', () => {
  it('按 dpr 换算', () => {
    const r = toPhysicalRegion({ x: 100, y: 50, width: 640, height: 360, dpr: 1.5 }, 2880, 1620)
    expect(r).toEqual({ x: 150, y: 75, width: 960, height: 540 })
  })
  it('宽高向下取偶', () => {
    const r = toPhysicalRegion({ x: 0, y: 0, width: 213.3, height: 119.7, dpr: 1 }, 1920, 1080)
    expect(r.width % 2).toBe(0)
    expect(r.height % 2).toBe(0)
  })
  it('越界裁剪到屏幕范围', () => {
    const r = toPhysicalRegion({ x: 1800, y: 900, width: 500, height: 500, dpr: 1 }, 1920, 1080)
    expect(r.x + r.width).toBeLessThanOrEqual(1920)
    expect(r.y + r.height).toBeLessThanOrEqual(1080)
  })
  it('小于最小尺寸时取 16', () => {
    const r = toPhysicalRegion({ x: 0, y: 0, width: 3, height: 3, dpr: 1 }, 1920, 1080)
    expect(r.width).toBe(16)
    expect(r.height).toBe(16)
  })
  it('dpr 非法时按 1 处理', () => {
    const r = toPhysicalRegion({ x: 10, y: 10, width: 100, height: 100, dpr: 0 }, 1920, 1080)
    expect(r.x).toBe(10)
  })
})

describe('clampRegion', () => {
  it('超宽时收缩并保持偶数', () => {
    const r = clampRegion({ x: 1900, y: 1000, width: 100, height: 100 }, 1920, 1080)
    expect(r.x + r.width).toBeLessThanOrEqual(1920)
    expect(r.width % 2).toBe(0)
  })
})

describe('outputSize', () => {
  it('按缩放输出偶数尺寸', () => {
    expect(outputSize(1280, 720, 0.75)).toEqual({ width: 960, height: 540 })
    expect(outputSize(1281, 721, 1)).toEqual({ width: 1280, height: 720 })
  })
})

describe('bitrateFor', () => {
  it('1080p30 中档约 6.8Mbps', () => {
    const b = bitrateFor(1920, 1080, 30, 'medium')
    expect(b).toBeGreaterThan(6_000_000)
    expect(b).toBeLessThan(8_000_000)
  })
  it('4K60 高档封顶 40Mbps', () => {
    expect(bitrateFor(3840, 2160, 60, 'high')).toBe(40_000_000)
  })
})

describe('sourceRect', () => {
  it('k=1 时等于区域', () => {
    expect(sourceRect({ x: 10, y: 20, width: 100, height: 50 }, 1, 1920, 1080)).toEqual({
      sx: 10,
      sy: 20,
      sw: 100,
      sh: 50
    })
  })
  it('k≠1 时按比例取整', () => {
    expect(sourceRect({ x: 10, y: 20, width: 100, height: 50 }, 1.5, 2880, 1620)).toEqual({
      sx: 15,
      sy: 30,
      sw: 150,
      sh: 75
    })
  })
  it('夹到视频帧范围内', () => {
    const r = sourceRect({ x: 1900, y: 0, width: 100, height: 50 }, 1, 1920, 1080)
    expect(r.sx + r.sw).toBeLessThanOrEqual(1920)
  })
})
