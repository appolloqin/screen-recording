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
