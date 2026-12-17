import { execFile, spawn } from 'node:child_process'
import { existsSync, renameSync, rmSync } from 'node:fs'
import ffmpegStatic from 'ffmpeg-static'
import {
  buildExportArgs,
  buildRemuxArgs,
  isProgressEnd,
  parseFfmpegDuration,
  parseProgressTime
} from '@shared/ffmpeg-args'

/** 打包后二进制在 app.asar.unpacked 里，asar 内的路径不能执行 */
export function resolveFfmpegPath(): string | null {
  const raw = ffmpegStatic as unknown as string | null
  if (!raw) return null
  const path = raw.replace('app.asar', 'app.asar.unpacked')
  return existsSync(path) ? path : null
}

/** 跑一次 ffmpeg 并等它结束；不因非零退出码抛错，交给调用方看 code */
export function runFfmpeg(
  ffmpegPath: string,
  args: string[],
  timeoutMs = 60_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(ffmpegPath, args, { windowsHide: true, timeout: timeoutMs }, (err, stdout, stderr) => {
      const code = err
        ? typeof (err as { code?: unknown }).code === 'number'
          ? (err as { code: number }).code
          : 1
        : 0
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
export async function remuxForDuration(
  ffmpegPath: string,
  input: string,
  output: string
): Promise<{ ok: boolean; durationMs: number | null }> {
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
