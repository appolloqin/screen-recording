import type { DatabaseSync } from 'node:sqlite'
import { transaction } from './database'

export class SettingsRepo {
  constructor(private readonly db: DatabaseSync) {}

  /** 读取全部设置；库里有就用库里的值，没有或损坏就用默认值，未知键忽略 */
  getAll<T extends object>(defaults: T): T {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as unknown as { key: string; value: string }[]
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
    const upsert = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    transaction(this.db, () => {
      for (const [key, value] of Object.entries(patch)) upsert.run(key, JSON.stringify(value))
    })
  }
}
