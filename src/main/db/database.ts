import { existsSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'
import { app } from 'electron'
import Database from 'better-sqlite3'
import { runMigrations } from './schema'
import { seedIfEmpty } from './seed'

let dbInstance: Database.Database | null = null
let activeDbPath = ''

function resolveNativeBinding(): string | undefined {
  if (!app.isPackaged) {
    return undefined
  }

  const unpackedRoot = join(
    process.resourcesPath,
    'app.asar.unpacked',
    'node_modules',
    'better-sqlite3'
  )

  const prebuildPath = join(
    unpackedRoot,
    'prebuilds',
    `${process.platform}-${process.arch}.node`
  )
  if (existsSync(prebuildPath)) {
    return prebuildPath
  }

  const releasePath = join(unpackedRoot, 'build', 'Release', 'better_sqlite3.node')
  if (existsSync(releasePath)) {
    return releasePath
  }

  return undefined
}

export function initDatabase(customPath?: string): Database.Database {
  if (dbInstance) {
    return dbInstance
  }

  activeDbPath = customPath ?? join(app.getPath('userData'), 'kedai-kopi-pagi.sqlite')
  mkdirSync(dirname(activeDbPath), { recursive: true })

  const nativeBinding = resolveNativeBinding()
  const db = new Database(activeDbPath, nativeBinding ? { nativeBinding } : undefined)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  runMigrations(db)
  seedIfEmpty(db)

  dbInstance = db
  return db
}

export function getDatabase(): Database.Database {
  if (!dbInstance) {
    return initDatabase()
  }
  return dbInstance
}

export function getDatabasePath(): string {
  return activeDbPath
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close()
    dbInstance = null
  }
}
