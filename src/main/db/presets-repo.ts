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
    return this.db.prepare('SELECT * FROM region_presets ORDER BY created_at DESC').all() as unknown as RegionPreset[]
  }

  get(id: string): RegionPreset | null {
    return (this.db.prepare('SELECT * FROM region_presets WHERE id = ?').get(id) as RegionPreset | undefined) ?? null
  }

  create(input: NewPresetInput): RegionPreset {
    const id = randomUUID()
    try {
      this.db
        .prepare(
          'INSERT INTO region_presets (id, name, display_id, x, y, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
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
