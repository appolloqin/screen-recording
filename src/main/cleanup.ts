import { existsSync, renameSync, rmSync, statSync } from 'node:fs'
import { parseFfmpegDuration } from '@shared/ffmpeg-args'
import { rawPathFor } from '@shared/filename'
import type { RecordingsRepo } from './db/recordings-repo'
import { remuxForDuration, runFfmpeg } from './services/ffmpeg'

/**
 * 启动时处理残留的 recording 行：
 * 1. raw 存在 → remux；失败则改名并提示
 * 2. 最终文件存在 → 置 ready 并补时长/大小
 * 3. 都不存在 → 删行
 */
export async function cleanupStaleRecordings(
  repo: RecordingsRepo,
  ffmpegPath: string | null
): Promise<void> {
  for (const rec of repo.listStale()) {
    const finalPath = rec.file_path
    const raw = rawPathFor(finalPath)
    try {
      if (existsSync(raw)) {
        if (ffmpegPath) {
          const { ok, durationMs } = await remuxForDuration(ffmpegPath, raw, finalPath)
          if (ok) {
            try {
              rmSync(raw, { force: true })
            } catch {
              /* ignore */
            }
            const size = existsSync(finalPath) ? statSync(finalPath).size : 0
            repo.markReady(rec.id, {
              file_size: size,
              duration_ms: durationMs ?? 0,
              error_message: durationMs == null ? '时长信息缺失，无法拖动进度' : null
            })
            continue
          }
        }
        try {
          renameSync(raw, finalPath)
        } catch {
          /* keep raw if rename fails */
        }
        const size = existsSync(finalPath) ? statSync(finalPath).size : 0
        repo.markReady(rec.id, {
          file_size: size,
          duration_ms: 0,
          error_message: '时长信息缺失，无法拖动进度'
        })
        continue
      }

      if (existsSync(finalPath)) {
        const size = statSync(finalPath).size
        let durationMs = rec.duration_ms
        let error: string | null = null
        if (ffmpegPath && durationMs <= 0) {
          const r = await runFfmpeg(ffmpegPath, ['-i', finalPath], 15_000)
          const parsed = parseFfmpegDuration(r.stderr)
          if (parsed != null) durationMs = parsed
          else {
            durationMs = 0
            error = '时长未知'
          }
        }
        repo.markReady(rec.id, { file_size: size, duration_ms: durationMs, error_message: error })
        continue
      }

      repo.delete(rec.id)
    } catch {
      try {
        repo.markFailed(rec.id, '启动清理失败')
      } catch {
        /* ignore */
      }
    }
  }
}
