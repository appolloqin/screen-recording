# Screen Recorder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use chevron (❯) or numbered lists; TDD tasks must not be reordered.

**Goal:** 按设计文档实现 Electron 桌面录屏软件（完整版）：自定义区域录制、暂停/继续、倒计时、系统声音与麦克风、区域预设、历史列表、预览、重命名、删除、设置、MP4 导出、快捷键。

**Architecture:** Electron 45 主进程（窗口管理、状态机、SQLite、分片落盘、ffmpeg、快捷键）+ 三个渲染窗口（React 19：主窗口、区域选择、控制条）。采集在控制条窗口内完成（屏幕流 → canvas 裁剪 → MediaRecorder → IPC 分片落盘），MP4 由主进程 ffmpeg 转码。

**Tech Stack:** Electron 45.7, electron-vite 6, React 19.3, TypeScript 7, Tailwind 4, node:sqlite（Node 内置，无原生模块）, ffmpeg-static 5, electron-builder 26, vitest 5, vite 8。

**设计文档（实现前必读）:** `docs/plans/2026-12-11-screen-recorder-design.md`

**执行说明:**
- 环境：Windows + PowerShell。命令在仓库根目录执行。
- 每个任务完成后按任务里的 Commit 步骤提交。
- 任务 1-8 顺序执行；任务 9 是 spike，其结果决定任务 10 采集代码的最终取舍，必须在任务 10 之前完成并记录结论。

---

## Chunk 1 — 项目脚手架与 shared 纯函数

### Task 1: 项目脚手架

**Files:**
- Create: `package.json`
- Create: `.npmrc`
- Create: `electron.vite.config.ts`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/main/index.ts`
- Create: `src/preload/index.ts`
- Create: `src/renderer/index.html`
- Create: `src/renderer/selector.html`
- Create: `src/renderer/bar.html`
- Create: `src/renderer/src/main-window/index.tsx`
- Create: `src/renderer/src/selector/index.tsx`
- Create: `src/renderer/src/bar/index.tsx`
- Create: `src/renderer/src/styles.css`

- [ ] **Step 1: 写 package.json**

```json
{
  "name": "screen-recording",
  "version": "0.1.0",
  "private": true,
  "main": "out/main/index.js",
  "scripts": {
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "test": "node --experimental-sqlite node_modules/vitest/vitest.mjs run",
    "typecheck": "tsc --noEmit",
    "dist": "electron-vite build && electron-builder"
  },
  "dependencies": {
    "ffmpeg-static": "^5.3.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.5",
    "@types/node": "^22.0.0",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.1",
    "electron": "^45.7.0",
    "electron-builder": "^26.18.0",
    "electron-vite": "^6.0.0",
    "lucide-react": "^1.90.0",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "tailwindcss": "^4.3.5",
    "typescript": "^7.0.2",
    "vite": "^8.4.2",
    "vitest": "^5.1.2"
  }
}
```

- [ ] **Step 2: 写 electron.vite.config.ts**

```ts
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': resolve('src/shared') } },
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') } } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts') } } }
  },
  renderer: {
    root: 'src/renderer',
    resolve: { alias: { '@shared': resolve('src/shared') } },
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          selector: resolve('src/renderer/selector.html'),
          bar: resolve('src/renderer/bar.html')
        }
      }
    }
  }
})
```

- [ ] **Step 3: 写 tsconfig.json、vitest.config.ts、.npmrc、.gitignore**

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "jsx": "react-jsx",
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["node"],
    "baseUrl": ".",
    "paths": { "@shared/*": ["src/shared/*"] }
  },
  "include": ["src", "tests", "electron.vite.config.ts", "vitest.config.ts"]
}
```

`vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared') } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] }
})
```

`.npmrc`（本机 GitHub 直连卡死，Electron 二进制必须走 npmmirror 镜像；不要删除这行）:

```
electron_mirror=https://npmmirror.com/mirrors/electron/
```

`.gitignore`:

```
node_modules/
out/
dist/
release/
*.log
```

- [ ] **Step 4: 写主进程与 preload 占位**

`src/main/index.ts`（占位，Chunk 3 重写）:

```ts
import { app, BrowserWindow } from 'electron'
import { join } from 'path'

function createWindow(name: string, options: Electron.BrowserWindowConstructorOptions = {}) {
  const win = new BrowserWindow({
    ...options,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${name}.html`)
  } else {
    void win.loadFile(join(__dirname, `../renderer/${name}.html`))
  }
  return win
}

app.whenReady().then(() => {
  createWindow('index', { width: 960, height: 640 })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

`src/preload/index.ts`（占位，Chunk 3 重写）:

```ts
import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('api', { platform: process.platform })
```

- [ ] **Step 5: 写三个 HTML 入口和 React 占位页**

`src/renderer/index.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>录屏</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main-window/index.tsx"></script>
  </body>
</html>
```

`src/renderer/selector.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>区域选择</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/selector/index.tsx"></script>
  </body>
</html>
```

`src/renderer/bar.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>录制控制</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/bar/index.tsx"></script>
  </body>
</html>
```

`src/renderer/src/main-window/index.tsx`:

```tsx
import { createRoot } from 'react-dom/client'
import '../styles.css'

createRoot(document.getElementById('root')!).render(
  <div className="p-6 text-lg">主窗口占位</div>
)
```

`src/renderer/src/selector/index.tsx`:

```tsx
import { createRoot } from 'react-dom/client'
import '../styles.css'

createRoot(document.getElementById('root')!).render(
  <div className="p-6 text-lg">区域选择占位</div>
)
```

`src/renderer/src/bar/index.tsx`:

```tsx
import { createRoot } from 'react-dom/client'
import '../styles.css'

createRoot(document.getElementById('root')!).render(
  <div className="p-6 text-lg">控制条占位</div>
)
```

`src/renderer/src/styles.css`:

```css
@import "tailwindcss";
```

- [ ] **Step 6: 安装依赖**

Run: `npm install`

Expected: 成功。说明与失败预案：

1. Electron 二进制约 110MB，经 `.npmrc` 的 `electron_mirror` 从 npmmirror 下载（已实测本机 GitHub 直连会卡死），首次安装要几分钟，耐心等。Electron 45 的 npm 包没有 install 脚本，二进制在首次用到 `electron`（例如 `npm run dev`）时才按需下载，此时 npm 会把 `.npmrc` 的镜像配置传进去。如果 `node_modules/electron/dist/electron.exe` 一直不存在，在 PowerShell 里设 `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'` 后跑 `node node_modules/electron/install.js`。
2. `ffmpeg-static` 的 postinstall 从 GitHub 下载约 30MB（gzip）。失败或卡死时，PowerShell 里设环境变量后重装：
   ```powershell
   $env:FFMPEG_BINARIES_URL='https://registry.npmmirror.com/-/binary/ffmpeg-static'; npm rebuild ffmpeg-static
   ```
   （install.js 只认 `FFMPEG_BINARIES_URL` 环境变量，不认 npm 配置；镜像目录已实测存在 `b6.0/ffmpeg-win32-x64.gz`。）
3. 报 `ERESOLVE`（peer 冲突）：用 `npm view <包名> peerDependencies` 核对冲突的包，调整 package.json 里的版本。
4. 报 `ETARGET`（版本不存在）：用 `npm view <包名> version` 取当前最新版本，写回 package.json。

注意：`npm run dist` 依赖打包配置（打包任务才补 `electron-builder.yml`），现在跑会失败，不要在 Task 1 验证它。

- [ ] **Step 7: 验证 dev 能跑**

Run: `npm run dev`

Expected: 打开一个窗口显示「主窗口占位」。验证后关闭窗口（Ctrl+C 结束进程）。

- [ ] **Step 8: Commit**

```bash
git add .
git commit -m "chore: 初始化 electron-vite 项目脚手架"
```

### Task 2: shared 纯函数与单元测试

**Files:**
- Create: `src/shared/types.ts`
- Create: `src/shared/display-id.ts`
- Create: `src/shared/geometry.ts`
- Create: `src/shared/filename.ts`
- Create: `src/shared/ffmpeg-args.ts`
- Create: `tests/shared/display-id.test.ts`
- Create: `tests/shared/geometry.test.ts`
- Create: `tests/shared/filename.test.ts`
- Create: `tests/shared/ffmpeg-args.test.ts`

- [ ] **Step 1: 写失败的测试 — display-id**

`tests/shared/display-id.test.ts`:

```ts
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- display-id`

Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现 display-id.ts**

```ts
/** 屏幕标识归一化：数字转字符串；-1（无效）、-10（统一桌面）、空串都归一为 '' */
export function normalizeDisplayId(value: unknown): string {
  const s = String(value ?? '')
  if (s === '' || s === '-1' || s === '-10') return ''
  return s
}

/** 空 id 不参与匹配（走回退逻辑） */
export function displayIdsMatch(a: string, b: string): boolean {
  return a !== '' && b !== '' && a === b
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test -- display-id`

Expected: PASS。

- [ ] **Step 5: 写失败的测试 — geometry**

`tests/shared/geometry.test.ts`:

```ts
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
    expect(sourceRect({ x: 10, y: 20, width: 100, height: 50 }, 1, 1920, 1080))
      .toEqual({ sx: 10, sy: 20, sw: 100, sh: 50 })
  })
  it('k≠1 时按比例取整', () => {
    expect(sourceRect({ x: 10, y: 20, width: 100, height: 50 }, 1.5, 2880, 1620))
      .toEqual({ sx: 15, sy: 30, sw: 150, sh: 75 })
  })
  it('夹到视频帧范围内', () => {
    const r = sourceRect({ x: 1900, y: 0, width: 100, height: 50 }, 1, 1920, 1080)
    expect(r.sx + r.sw).toBeLessThanOrEqual(1920)
  })
})
```

- [ ] **Step 6: 跑测试确认失败**

Run: `npm test -- geometry`

Expected: FAIL（找不到模块 `@shared/geometry`）。

- [ ] **Step 7: 实现 geometry.ts**

```ts
/** 奇数向下取偶（H.264 编码要求宽高为偶数） */
export function floorEven(n: number): number {
  const f = Math.floor(n)
  return f - (f % 2)
}

export interface Rect { x: number; y: number; width: number; height: number }

/** 把区域裁剪到屏幕物理范围内，宽高取偶数、最小 16，位置随之左移保持不越界 */
export function clampRegion(r: Rect, physW: number, physH: number): Rect {
  let { x, y, width, height } = r
  if (x < 0) { width += x; x = 0 }
  if (y < 0) { height += y; y = 0 }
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
    { x: Math.round(sel.x * dpr), y: Math.round(sel.y * dpr),
      width: Math.round(sel.width * dpr), height: Math.round(sel.height * dpr) },
    physW, physH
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
export function sourceRect(region: Rect, k: number, videoW: number, videoH: number): { sx: number; sy: number; sw: number; sh: number } {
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
```

Run: `npm test -- geometry`

Expected: PASS。

- [ ] **Step 8: 写失败的测试 — filename**

`tests/shared/filename.test.ts`:

```ts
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
```

- [ ] **Step 9: 跑测试确认失败，然后实现 filename.ts**

Run: `npm test -- filename`

Expected: FAIL（找不到模块 `@shared/filename`）。

实现 `src/shared/filename.ts`:

```ts
/** 文件名：YYYY-MM-DD_HH-mm-ss_<4位随机十六进制>.webm */
export function recordingFileName(date: Date = new Date(), rand: () => number = Math.random): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`
  const suffix = Math.floor(rand() * 0x10000).toString(16).padStart(4, '0')
  return `${stamp}_${suffix}.webm`
}

export function rawPathFor(finalPath: string): string {
  return finalPath.replace(/\.webm$/i, '.raw.webm')
}
```

Run: `npm test -- filename`

Expected: PASS。

- [ ] **Step 10: 写失败的测试 — ffmpeg-args**

`tests/shared/ffmpeg-args.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { buildRemuxArgs, buildExportArgs, parseFfmpegDuration, parseProgressTime, isProgressEnd } from '@shared/ffmpeg-args'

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
```

- [ ] **Step 11: 跑测试确认失败，然后实现 ffmpeg-args.ts**

Run: `npm test -- ffmpeg-args`

Expected: FAIL（找不到模块 `@shared/ffmpeg-args`）。

实现 `src/shared/ffmpeg-args.ts`:

```ts
/** remux 修时长：ffmpeg -i in.webm -c copy out.webm */
export function buildRemuxArgs(input: string, output: string): string[] {
  return ['-y', '-i', input, '-c', 'copy', output]
}

/** 导出 MP4：显式指定 BT.601 输入、BT.709 输出（Chromium 把 canvas RGB 转 YUV 用 BT.601） */
export function buildExportArgs(input: string, output: string, hasAudio: boolean): string[] {
  const args = [
    '-y', '-i', input,
    '-progress', 'pipe:1',
    '-vf', 'scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=tv:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'
  ]
  if (hasAudio) args.push('-c:a', 'aac', '-b:a', '128k')
  else args.push('-an')
  args.push('-movflags', '+faststart', output)
  return args
}

/** 解析 ffmpeg stderr 的 Duration: 00:00:40.12，返回毫秒 */
export function parseFfmpegDuration(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) return null
  return Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000)
}

/** 解析 -progress 的 out_time 行（HH:MM:SS.micro）。不解析 out_time_ms：它的单位是微秒，是 ffmpeg 的命名坑 */
export function parseProgressTime(line: string): number | null {
  const m = line.match(/^out_time=(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) return null
  return Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000)
}

export function isProgressEnd(line: string): boolean {
  return line.trim() === 'progress=end'
}
```

Run: `npm test -- ffmpeg-args`

Expected: PASS。

- [ ] **Step 12: 写 types.ts（无测试，纯类型）**

```ts
export interface Region {
  displayId: string
  x: number
  y: number
  width: number
  height: number
}

export interface DisplayInfo {
  id: string
  bounds: { x: number; y: number; width: number; height: number }
  scaleFactor: number
  isPrimary: boolean
}

export type RecordingStatus = 'recording' | 'ready' | 'failed'

export interface Recording {
  id: string
  title: string
  file_path: string
  file_size: number
  mp4_path: string | null
  duration_ms: number
  width: number
  height: number
  fps: number
  actual_fps: number | null
  bitrate: number
  has_system_audio: 0 | 1
  has_mic_audio: 0 | 1
  display_id: string
  region_x: number
  region_y: number
  region_width: number
  region_height: number
  status: RecordingStatus
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface RegionPreset {
  id: string
  name: string
  display_id: string
  x: number
  y: number
  width: number
  height: number
  created_at: string
}

export type RecordingState = 'idle' | 'countdown' | 'recording' | 'paused' | 'finalizing'

export type Quality = 'low' | 'medium' | 'high'

export interface RecordingConfig {
  region: Region
  displayBounds: { width: number; height: number }
  scaleFactor: number
  fps: 30 | 60
  quality: Quality
  outputScale: number
  outputWidth: number
  outputHeight: number
  bitrate: number
  countdownSeconds: 0 | 3 | 5
  captureSystemAudio: boolean
  micDeviceId: string | null
}

export interface Settings {
  recordingsDir: string
  fps: 30 | 60
  quality: Quality
  outputScale: 1 | 0.75 | 0.5
  countdownSeconds: 0 | 3 | 5
  captureSystemAudio: boolean
  captureMic: boolean
  micDeviceId: string | null
  shortcuts: { startStop: string; pauseResume: string }
}

export const DEFAULT_SETTINGS: Omit<Settings, 'recordingsDir'> = {
  fps: 30,
  quality: 'medium',
  outputScale: 1,
  countdownSeconds: 3,
  captureSystemAudio: true,
  captureMic: false,
  micDeviceId: null,
  shortcuts: { startStop: 'CommandOrControl+Shift+R', pauseResume: 'CommandOrControl+Shift+P' }
}
```

- [ ] **Step 13: 全部测试跑一遍，然后 Commit**

Run: `npm test`

Expected: 全部 PASS（4 个测试文件）。

```bash
git add .
git commit -m "feat: shared 纯函数（坐标换算、屏幕标识、文件名、ffmpeg 参数）与测试"
```

---

## Chunk 2 — 数据库层与主进程核心服务

### Task 3: 数据库层（node:sqlite）

**Files:**
- Create: `src/main/db/database.ts`
- Create: `src/main/db/recordings-repo.ts`
- Create: `src/main/db/presets-repo.ts`
- Create: `src/main/db/settings-repo.ts`
- Create: `tests/main/database.test.ts`
- Create: `tests/main/recordings-repo.test.ts`
- Create: `tests/main/presets-repo.test.ts`
- Create: `tests/main/settings-repo.test.ts`

用 Node 内置的 `node:sqlite`（`DatabaseSync`），不需要装任何依赖或类型包。`npm test` 脚本已带 `--experimental-sqlite` 标志。

- [ ] **Step 1: 写失败的测试 — database**

`tests/main/database.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { openDatabase, migrate, readUserVersion } from '../../src/main/db/database'

describe('openDatabase', () => {
  it('建好三张表', () => {
    const db = openDatabase(':memory:')
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    const names = tables.map((t) => t.name)
    expect(names).toContain('recordings')
    expect(names).toContain('region_presets')
    expect(names).toContain('settings')
  })

  it('user_version 为 1', () => {
    const db = openDatabase(':memory:')
    expect(readUserVersion(db)).toBe(1)
  })

  it('重复迁移不报错', () => {
    const db = openDatabase(':memory:')
    expect(() => migrate(db)).not.toThrow()
    expect(readUserVersion(db)).toBe(1)
  })
})
```

- [ ] **Step 2: 写失败的测试 — recordings-repo**

`tests/main/recordings-repo.test.ts`:

```ts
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
```

- [ ] **Step 3: 写失败的测试 — presets-repo**

`tests/main/presets-repo.test.ts`:

```ts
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
```

- [ ] **Step 4: 写失败的测试 — settings-repo**

`tests/main/settings-repo.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { openDatabase } from '../../src/main/db/database'
import { SettingsRepo } from '../../src/main/db/settings-repo'

const defaults = { fps: 30, quality: 'medium', captureMic: false }

function makeRepo() {
  return new SettingsRepo(openDatabase(':memory:'))
}

describe('SettingsRepo', () => {
  it('空库返回默认值', () => {
    expect(makeRepo().getAll(defaults)).toEqual(defaults)
  })

  it('set 后 getAll 合并', () => {
    const repo = makeRepo()
    repo.set({ fps: 60, captureMic: true })
    expect(repo.getAll(defaults)).toEqual({ fps: 60, quality: 'medium', captureMic: true })
  })

  it('set 可以覆盖已有值', () => {
    const repo = makeRepo()
    repo.set({ fps: 60 })
    repo.set({ fps: 30 })
    expect(repo.getAll(defaults).fps).toBe(30)
  })

  it('损坏的 JSON 回退默认值', () => {
    const repo = makeRepo()
    const db = (repo as unknown as { db: import('node:sqlite').DatabaseSync }).db
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('fps', '{坏')
    expect(repo.getAll(defaults).fps).toBe(30)
  })

  it('未知键被忽略', () => {
    const repo = makeRepo()
    repo.set({ unknownKey: 1 })
    expect(repo.getAll(defaults)).toEqual(defaults)
  })
})
```

- [ ] **Step 5: 跑测试确认失败**

Run: `npm test -- tests/main`

Expected: FAIL（找不到 `src/main/db/*` 模块）。

- [ ] **Step 6: 实现 database.ts**

```ts
import { DatabaseSync } from 'node:sqlite'

/** 迁移数组：下标 i 的迁移把 user_version 设为 i+1 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS recordings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    mp4_path TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    fps INTEGER NOT NULL DEFAULT 0,
    actual_fps REAL,
    bitrate INTEGER NOT NULL DEFAULT 0,
    has_system_audio INTEGER NOT NULL DEFAULT 0,
    has_mic_audio INTEGER NOT NULL DEFAULT 0,
    display_id TEXT NOT NULL DEFAULT '',
    region_x INTEGER NOT NULL DEFAULT 0,
    region_y INTEGER NOT NULL DEFAULT 0,
    region_width INTEGER NOT NULL DEFAULT 0,
    region_height INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'recording',
    error_message TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_recordings_created ON recordings(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_recordings_status ON recordings(status);

  CREATE TABLE IF NOT EXISTS region_presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    display_id TEXT NOT NULL DEFAULT '',
    x INTEGER NOT NULL,
    y INTEGER NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  PRAGMA user_version = 1;
  `
]

/** 读 user_version（node:sqlite 没有 pragma 辅助方法） */
export function readUserVersion(db: DatabaseSync): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
}

/** 在事务里执行 fn；出错时回滚 */
export function transaction(db: DatabaseSync, fn: () => void): void {
  db.exec('BEGIN')
  try {
    fn()
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function migrate(db: DatabaseSync): void {
  const version = readUserVersion(db)
  if (version >= MIGRATIONS.length) return
  transaction(db, () => {
    for (let i = version; i < MIGRATIONS.length; i++) {
      db.exec(MIGRATIONS[i])
    }
  })
}

export function openDatabase(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL')
  migrate(db)
  return db
}
```

- [ ] **Step 7: 实现 recordings-repo.ts**

```ts
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Recording } from '@shared/types'

export interface NewRecordingInput {
  title: string
  file_path: string
  width: number
  height: number
  fps: number
  bitrate: number
  has_system_audio: boolean
  has_mic_audio: boolean
  display_id: string
  region_x: number
  region_y: number
  region_width: number
  region_height: number
}

const SELECT = 'SELECT * FROM recordings'

export class RecordingsRepo {
  /** now 可注入，方便测试控制时间 */
  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => string = () => new Date().toISOString()
  ) {}

  create(input: NewRecordingInput): Recording {
    const id = randomUUID()
    const ts = this.now()
    this.db
      .prepare(
        `INSERT INTO recordings (id, title, file_path, width, height, fps, bitrate,
          has_system_audio, has_mic_audio, display_id, region_x, region_y, region_width, region_height,
          status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recording', ?, ?)`
      )
      .run(
        id, input.title, input.file_path, input.width, input.height, input.fps, input.bitrate,
        input.has_system_audio ? 1 : 0, input.has_mic_audio ? 1 : 0, input.display_id,
        input.region_x, input.region_y, input.region_width, input.region_height, ts, ts
      )
    return this.get(id)!
  }

  get(id: string): Recording | null {
    return (this.db.prepare(`${SELECT} WHERE id = ?`).get(id) as Recording | undefined) ?? null
  }

  list(): Recording[] {
    return this.db.prepare(`${SELECT} ORDER BY created_at DESC`).all() as Recording[]
  }

  /** 状态仍是 recording 的行（上次运行崩溃留下的，启动清理用） */
  listStale(): Recording[] {
    return this.db.prepare(`${SELECT} WHERE status = 'recording'`).all() as Recording[]
  }

  /** 私有：更新指定字段并刷新 updated_at。字段名是代码里写死的，不接受外部输入 */
  private update(id: string, patch: Record<string, unknown>): Recording {
    const keys = Object.keys(patch)
    const sets = keys.map((k) => `${k} = ?`).join(', ')
    this.db.prepare(`UPDATE recordings SET ${sets}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => patch[k]), this.now(), id)
    return this.get(id)!
  }

  markReady(
    id: string,
    patch: { file_size: number; duration_ms: number; actual_fps?: number | null; error_message?: string | null }
  ): Recording {
    return this.update(id, { ...patch, status: 'ready' })
  }

  markFailed(id: string, errorMessage: string): Recording {
    return this.update(id, { status: 'failed', error_message: errorMessage })
  }

  updateFilePath(id: string, filePath: string): Recording {
    return this.update(id, { file_path: filePath })
  }

  setMp4Path(id: string, mp4Path: string): Recording {
    return this.update(id, { mp4_path: mp4Path })
  }

  rename(id: string, title: string): Recording {
    return this.update(id, { title })
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM recordings WHERE id = ?').run(id)
  }
}
```

- [ ] **Step 8: 实现 presets-repo.ts**

```ts
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { RegionPreset } from '@shared/types'

export interface NewPresetInput {
  name: string
  display_id: string
  x: number
  y: number
  width: number
  height: number
}

/** node:sqlite 的约束错误：errcode 2067 是 UNIQUE，或消息里带 UNIQUE constraint failed */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { errcode?: number; message?: string }
  return e.errcode === 2067 || (e.message ?? '').includes('UNIQUE constraint failed')
}

export class PresetsRepo {
  constructor(private readonly db: DatabaseSync) {}

  list(): RegionPreset[] {
    return this.db.prepare('SELECT * FROM region_presets ORDER BY created_at DESC').all() as RegionPreset[]
  }

  get(id: string): RegionPreset | null {
    return (this.db.prepare('SELECT * FROM region_presets WHERE id = ?').get(id) as RegionPreset | undefined) ?? null
  }

  create(input: NewPresetInput): RegionPreset {
    const id = randomUUID()
    try {
      this.db
        .prepare('INSERT INTO region_presets (id, name, display_id, x, y, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, input.name, input.display_id, input.x, input.y, input.width, input.height, new Date().toISOString())
    } catch (err) {
      if (isUniqueViolation(err)) throw new Error('预设名称已存在')
      throw err
    }
    return this.get(id)!
  }

  rename(id: string, name: string): RegionPreset {
    try {
      this.db.prepare('UPDATE region_presets SET name = ? WHERE id = ?').run(name, id)
    } catch (err) {
      if (isUniqueViolation(err)) throw new Error('预设名称已存在')
      throw err
    }
    return this.get(id)!
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM region_presets WHERE id = ?').run(id)
  }
}
```

- [ ] **Step 9: 实现 settings-repo.ts**

```ts
import type { DatabaseSync } from 'node:sqlite'
import { transaction } from './database'

export class SettingsRepo {
  constructor(private readonly db: DatabaseSync) {}

  /** 读取全部设置；库里有就用库里的值，没有或损坏就用默认值，未知键忽略 */
  getAll<T extends object>(defaults: T): T {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
    const result = { ...defaults } as Record<string, unknown>
    for (const row of rows) {
      if (!(row.key in defaults)) continue
      try {
        result[row.key] = JSON.parse(row.value)
      } catch {
        // 损坏的值保留默认值
      }
    }
    return result as T
  }

  /** 写入若干键（JSON 编码），事务保证要么全成功要么全不写 */
  set(patch: Record<string, unknown>): void {
    const upsert = this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    transaction(this.db, () => {
      for (const [key, value] of Object.entries(patch)) upsert.run(key, JSON.stringify(value))
    })
  }
}
```

- [ ] **Step 10: 跑测试和类型检查，然后 Commit**

Run: `npm test`

Expected: 全部 PASS。

Run: `npm run typecheck`

Expected: 无错误输出（退出码 0）。

```bash
git add .
git commit -m "feat: SQLite 数据库层（迁移、录制、预设、设置仓储）与测试"
```

### Task 4: 主进程核心服务（分片写入、状态机、ffmpeg、预览协议）

**Files:**
- Create: `src/main/types/ffmpeg-static.d.ts`
- Create: `src/main/services/chunk-writer.ts`
- Create: `src/main/services/state-machine.ts`
- Create: `src/main/services/ffmpeg.ts`
- Create: `src/main/services/protocol.ts`
- Create: `tests/main/chunk-writer.test.ts`
- Create: `tests/main/state-machine.test.ts`
- Create: `tests/main/protocol.test.ts`

- [ ] **Step 1: 写失败的测试 — chunk-writer**

`tests/main/chunk-writer.test.ts`:

```ts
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
  })
})
```

- [ ] **Step 2: 写失败的测试 — state-machine**

`tests/main/state-machine.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { RecordingStateMachine } from '../../src/main/services/state-machine'

describe('RecordingStateMachine 用户操作', () => {
  it('idle → countdown → idle', () => {
    const sm = new RecordingStateMachine()
    expect(sm.state).toBe('idle')
    expect(sm.dispatch('start')).toBe('countdown')
    expect(sm.dispatch('cancel')).toBe('idle')
  })

  it('countdown → recording → paused → recording → finalizing', () => {
    const sm = new RecordingStateMachine()
    sm.dispatch('start')
    sm.onStarted()
    expect(sm.state).toBe('recording')
    expect(sm.dispatch('pause')).toBe('paused')
    expect(sm.dispatch('resume')).toBe('recording')
    expect(sm.dispatch('stop')).toBe('finalizing')
  })

  it('paused 可以直接 stop', () => {
    const sm = new RecordingStateMachine()
    sm.dispatch('start')
    sm.onStarted()
    sm.dispatch('pause')
    expect(sm.dispatch('stop')).toBe('finalizing')
  })

  it('finalize 和 fail 都回到 idle', () => {
    const a = new RecordingStateMachine()
    a.dispatch('start')
    a.onStarted()
    a.dispatch('stop')
    a.onFinalize()
    expect(a.state).toBe('idle')

    const b = new RecordingStateMachine()
    b.dispatch('start')
    b.onStarted()
    b.onFail()
    expect(b.state).toBe('idle')
  })

  it('非法操作抛错且不改状态', () => {
    const sm = new RecordingStateMachine()
    expect(() => sm.dispatch('pause')).toThrow()
    expect(sm.state).toBe('idle')
    sm.dispatch('start')
    expect(() => sm.dispatch('pause')).toThrow()
    expect(() => sm.dispatch('resume')).toThrow()
    expect(sm.state).toBe('countdown')
  })
})

describe('RecordingStateMachine 生命周期通道', () => {
  it('started 只在 countdown 允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('started')).toBe(false)
    expect(() => sm.onStarted()).toThrow()
    sm.dispatch('start')
    expect(sm.allow('started')).toBe(true)
  })

  it('chunk 在 recording / paused / finalizing 允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('chunk')).toBe(false)
    sm.dispatch('start')
    sm.onStarted()
    expect(sm.allow('chunk')).toBe(true)
    sm.dispatch('pause')
    expect(sm.allow('chunk')).toBe(true)
    sm.dispatch('stop')
    expect(sm.allow('chunk')).toBe(true)
  })

  it('fail 在 countdown 及之后都允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('fail')).toBe(false)
    sm.dispatch('start')
    expect(sm.allow('fail')).toBe(true)
  })

  it('finalize 在 idle 不允许', () => {
    const sm = new RecordingStateMachine()
    expect(sm.allow('finalize')).toBe(false)
    expect(() => sm.onFinalize()).toThrow()
  })
})
```

- [ ] **Step 3: 写失败的测试 — protocol**

`tests/main/protocol.test.ts`:

```ts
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
})
```

- [ ] **Step 4: 跑测试确认失败**

Run: `npm test -- tests/main`

Expected: 三个新测试文件 FAIL（找不到模块），数据库测试仍 PASS。

- [ ] **Step 5: 实现 chunk-writer.ts**

```ts
import { createWriteStream, type WriteStream } from 'node:fs'

/**
 * 分片写入器：一个文件一个写流，按 append 的调用顺序写入。
 * 用 wx 打开防止覆盖已有文件。
 */
export class ChunkWriter {
  private readonly stream: WriteStream
  private chain: Promise<void> = Promise.resolve()
  private failure: Error | null = null
  private total = 0

  constructor(private readonly path: string) {
    this.stream = createWriteStream(path, { flags: 'wx' })
    // 打开失败（如 wx 撞名）时 stream 会发 error；没有监听会直接抛，必须接住
    this.stream.on('error', (err) => {
      this.failure = err
    })
  }

  /** 追加一个分片；返回写入后的累计字节数。调用顺序即写入顺序 */
  append(chunk: Uint8Array): Promise<number> {
    this.chain = this.chain.then(() => this.writeOne(chunk))
    return this.chain.then(() => this.total)
  }

  private writeOne(chunk: Uint8Array): Promise<void> {
    if (this.failure) return Promise.reject(this.failure)
    return new Promise((resolve, reject) => {
      this.stream.write(chunk, (err) => {
        if (err) {
          this.failure = err
          reject(err)
        } else {
          this.total += chunk.byteLength
          resolve()
        }
      })
    })
  }

  /** 关闭写流；resolve 时数据已全部落盘 */
  end(): Promise<void> {
    // 之前的写入失败时先销毁写流，避免 fd 泄漏
    this.chain = this.chain.catch(() => {
      this.stream.destroy()
    })
    return this.chain.then(
      () =>
        new Promise<void>((resolve, reject) => {
          if (this.failure) {
            this.stream.destroy()
            reject(this.failure)
            return
          }
          this.stream.end(() => resolve())
        })
    )
  }
}
```

- [ ] **Step 6: 实现 state-machine.ts**

```ts
import type { RecordingState } from '@shared/types'

export type UserAction = 'start' | 'cancel' | 'pause' | 'resume' | 'stop'
export type LifecycleEvent = 'config' | 'started' | 'chunk' | 'finalize' | 'fail'

/** 每个状态下允许的用户操作及其目标状态 */
const USER_TRANSITIONS: Record<RecordingState, Partial<Record<UserAction, RecordingState>>> = {
  idle: { start: 'countdown' },
  countdown: { cancel: 'idle' },
  recording: { pause: 'paused', stop: 'finalizing' },
  paused: { resume: 'recording', stop: 'finalizing' },
  finalizing: {}
}

/** 每个生命周期通道允许的状态 */
const LIFECYCLE_STATES: Record<LifecycleEvent, RecordingState[]> = {
  config: ['countdown'],
  started: ['countdown'],
  chunk: ['recording', 'paused', 'finalizing'],
  finalize: ['recording', 'paused', 'finalizing'],
  fail: ['countdown', 'recording', 'paused', 'finalizing']
}

/** 录制状态机：唯一状态源在主进程，非法操作抛错且不改状态 */
export class RecordingStateMachine {
  state: RecordingState = 'idle'

  dispatch(action: UserAction): RecordingState {
    const next = USER_TRANSITIONS[this.state][action]
    if (!next) throw new Error(`状态 ${this.state} 下不允许操作 ${action}`)
    this.state = next
    return next
  }

  allow(event: LifecycleEvent): boolean {
    return LIFECYCLE_STATES[event].includes(this.state)
  }

  onStarted(): void {
    if (!this.allow('started')) throw new Error(`状态 ${this.state} 下不允许 started`)
    this.state = 'recording'
  }

  onFinalize(): void {
    if (!this.allow('finalize')) throw new Error(`状态 ${this.state} 下不允许 finalize`)
    this.state = 'idle'
  }

  onFail(): void {
    if (!this.allow('fail')) throw new Error(`状态 ${this.state} 下不允许 fail`)
    this.state = 'idle'
  }
}
```

- [ ] **Step 7: 实现 protocol.ts**

```ts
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
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | 'invalid' {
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
export function handleRecordingRequest(req: ProtocolRequestLike, lookup: RecordingFileLookup): ProtocolResponseLike {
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
```

- [ ] **Step 8: 实现 ffmpeg.ts 和类型声明**

`src/main/types/ffmpeg-static.d.ts`:

```ts
declare module 'ffmpeg-static' {
  /** ffmpeg 可执行文件的绝对路径；不支持的平台为 null */
  const path: string | null
  export default path
}
```

`src/main/services/ffmpeg.ts`:

```ts
import { execFile, spawn } from 'node:child_process'
import { existsSync, renameSync, rmSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import { buildExportArgs, buildRemuxArgs, isProgressEnd, parseFfmpegDuration, parseProgressTime } from '@shared/ffmpeg-args'

/** 打包后二进制在 app.asar.unpacked 里，asar 内的路径不能执行 */
export function resolveFfmpegPath(): string | null {
  const raw = ffmpegStatic as unknown as string | null
  if (!raw) return null
  const path = raw.replace('app.asar', 'app.asar.unpacked')
  return existsSync(path) ? path : null
}

/** 跑一次 ffmpeg 并等它结束；不因非零退出码抛错，交给调用方看 code */
export function runFfmpeg(ffmpegPath: string, args: string[], timeoutMs = 60_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(ffmpegPath, args, { windowsHide: true, timeout: timeoutMs }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : 1) : 0
      resolve({ code, stdout: String(stdout), stderr: String(stderr) })
    })
  })
}

/** 启动时自检：能跑且带 libx264 编码器 */
export async function checkFfmpeg(ffmpegPath: string): Promise<boolean> {
  const version = await runFfmpeg(ffmpegPath, ['-version'], 10_000)
  if (version.code !== 0) return false
  const encoders = await runFfmpeg(ffmpegPath, ['-encoders'], 10_000)
  return encoders.code === 0 && encoders.stdout.includes('libx264')
}

/** remux 修时长；ok=false 时输出文件不可用 */
export async function remuxForDuration(ffmpegPath: string, input: string, output: string): Promise<{ ok: boolean; durationMs: number | null }> {
  const r = await runFfmpeg(ffmpegPath, buildRemuxArgs(input, output))
  return { ok: r.code === 0, durationMs: parseFfmpegDuration(r.stderr) }
}

export interface ExportJob {
  promise: Promise<void>
  cancel: () => void
}

/**
 * 导出 MP4。输出先写 <目标>.part.mp4，成功后改名；取消或失败时删临时文件。
 * durationMs 为 0 时不上报进度百分比。
 */
export function startExport(
  ffmpegPath: string,
  input: string,
  output: string,
  hasAudio: boolean,
  durationMs: number,
  onProgress: (percent: number) => void
): ExportJob {
  const partPath = output.replace(/\.mp4$/i, '') + '.part.mp4'
  const child = spawn(ffmpegPath, buildExportArgs(input, partPath, hasAudio), { windowsHide: true })
  let cancelled = false
  let buffer = ''
  let stderr = ''

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk
    let idx: number
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 1)
      if (durationMs <= 0) continue
      const t = parseProgressTime(line)
      if (t !== null) onProgress(Math.min(100, Math.round((t / durationMs) * 100)))
      else if (isProgressEnd(line)) onProgress(100)
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk
  })

  const cleanup = () => {
    try {
      rmSync(partPath, { force: true })
    } catch {
      // 临时文件删不掉不影响结果
    }
  }

  const promise = new Promise<void>((resolve, reject) => {
    child.on('error', (err) => {
      cleanup()
      reject(err)
    })
    child.on('close', (code) => {
      if (cancelled) {
        cleanup()
        reject(new Error('已取消'))
        return
      }
      if (code !== 0) {
        cleanup()
        reject(new Error(`ffmpeg 退出码 ${code}：${stderr.slice(-500)}`))
        return
      }
      try {
        renameSync(partPath, output)
      } catch (err) {
        cleanup()
        reject(err as Error)
        return
      }
      resolve()
    })
  })

  return {
    promise,
    cancel: () => {
      cancelled = true
      child.kill()
    }
  }
}
```

`ffmpeg.ts` 依赖真实二进制，不写单元测试；Task 14 的手工验证覆盖它。

- [ ] **Step 9: 跑测试确认通过，然后 Commit**

Run: `npm test`

Expected: 全部 PASS。

```bash
git add .
git commit -m "feat: 主进程核心服务（分片写入、状态机、ffmpeg、预览协议）与测试"
```

<!-- APPEND -->
