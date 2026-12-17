/** 奇数向下取偶（H.264 编码要求宽高为偶数） */
export function floorEven(n: number): number {
  const f = Math.floor(n)
  return f - (f % 2)
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** 把区域裁剪到屏幕物理范围内，宽高取偶数、最小 16，位置随之左移保持不越界 */
export function clampRegion(r: Rect, physW: number, physH: number): Rect {
  let { x, y, width, height } = r
  if (x < 0) {
    width += x
    x = 0
  }
  if (y < 0) {
    height += y
    y = 0
  }
  if (x + width > physW) width = physW - x
  if (y + height > physH) height = physH - y
  width = Math.max(floorEven(width), 16)
  height = Math.max(floorEven(height), 16)
  if (x + width > physW) x = Math.max(floorEven(physW - width), 0)
  if (y + height > physH) y = Math.max(floorEven(physH - height), 0)
  return { x, y, width, height }
}

/** 选择窗口上报的 CSS 像素 × dpr → 物理像素，再裁剪 */
export function toPhysicalRegion(
  sel: { x: number; y: number; width: number; height: number; dpr: number },
  physW: number,
  physH: number
): Rect {
  const dpr = sel.dpr > 0 ? sel.dpr : 1
  return clampRegion(
    {
      x: Math.round(sel.x * dpr),
      y: Math.round(sel.y * dpr),
      width: Math.round(sel.width * dpr),
      height: Math.round(sel.height * dpr)
    },
    physW,
    physH
  )
}

/** 输出尺寸 = 区域物理尺寸 × outputScale，取偶 */
export function outputSize(width: number, height: number, scale: number): { width: number; height: number } {
  return { width: Math.max(floorEven(width * scale), 16), height: Math.max(floorEven(height * scale), 16) }
}

/** 码率 = 宽 × 高 × fps × bpp，封顶 40Mbps */
export function bitrateFor(width: number, height: number, fps: number, quality: 'low' | 'medium' | 'high'): number {
  const bpp = quality === 'low' ? 0.07 : quality === 'high' ? 0.17 : 0.11
  return Math.min(Math.round(width * height * fps * bpp), 40_000_000)
}

/** 源矩形 = 区域物理像素 × k（视频源分辨率与屏幕物理像素的比例），取整并夹到视频帧范围 */
export function sourceRect(
  region: Rect,
  k: number,
  videoW: number,
  videoH: number
): { sx: number; sy: number; sw: number; sh: number } {
  let sx = Math.round(region.x * k)
  let sy = Math.round(region.y * k)
  let sw = Math.round(region.width * k)
  let sh = Math.round(region.height * k)
  sx = Math.min(Math.max(sx, 0), videoW)
  sy = Math.min(Math.max(sy, 0), videoH)
  sw = Math.min(sw, videoW - sx)
  sh = Math.min(sh, videoH - sy)
  return { sx, sy, sw, sh }
}
