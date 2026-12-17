import { randomUUID } from 'node:crypto'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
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
        id,
        input.title,
        input.file_path,
        input.width,
        input.height,
        input.fps,
        input.bitrate,
        input.has_system_audio ? 1 : 0,
        input.has_mic_audio ? 1 : 0,
        input.display_id,
        input.region_x,
        input.region_y,
        input.region_width,
        input.region_height,
        ts,
        ts
      )
    return this.get(id)!
  }

  get(id: string): Recording | null {
    return (this.db.prepare(`${SELECT} WHERE id = ?`).get(id) as Recording | undefined) ?? null
  }

  list(): Recording[] {
    return this.db.prepare(`${SELECT} ORDER BY created_at DESC`).all() as unknown as Recording[]
  }

  /** 状态仍是 recording 的行（上次运行崩溃留下的，启动清理用） */
  listStale(): Recording[] {
    return this.db.prepare(`${SELECT} WHERE status = 'recording'`).all() as unknown as Recording[]
  }

  /** 私有：更新指定字段并刷新 updated_at。字段名是代码里写死的，不接受外部输入 */
  private update(id: string, patch: Record<string, unknown>): Recording {
    const keys = Object.keys(patch)
    const sets = keys.map((k) => `${k} = ?`).join(', ')
    const values = keys.map((k) => patch[k]) as SQLInputValue[]
    this.db
      .prepare(`UPDATE recordings SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...values, this.now(), id)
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
