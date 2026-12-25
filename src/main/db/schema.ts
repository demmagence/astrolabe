import type Database from 'better-sqlite3'

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS approval_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      mode TEXT NOT NULL CHECK (mode IN ('ask', 'read_only'))
    );

    CREATE TABLE IF NOT EXISTS business_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      business_type TEXT NOT NULL,
      payment_methods_json TEXT NOT NULL DEFAULT '[]',
      inventory_notes TEXT NOT NULL DEFAULT '',
      avatar_data_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      contact_phone TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      tx_date TEXT NOT NULL,
      description TEXT NOT NULL,
      source TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('matched', 'discrepancy')),
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_status
      ON transactions (status);

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      stock REAL NOT NULL,
      min_stock REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id),
      default_order_qty REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_inventory_supplier
      ON inventory_items (supplier_id);

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL UNIQUE,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id),
      items_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_po_status
      ON purchase_orders (status);

    CREATE TABLE IF NOT EXISTS approval_queue (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      action_type TEXT NOT NULL CHECK (action_type IN ('reconciliation', 'purchase_order', 'export_pdf', 'record_transactions')),
      payload_json TEXT NOT NULL,
      summary TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending_approval', 'approved', 'revision_requested', 'rejected')),
      revision_note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_approval_status
      ON approval_queue (status);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      approval_id TEXT REFERENCES approval_queue(id) ON DELETE SET NULL,
      actor TEXT NOT NULL,
      action_type TEXT NOT NULL,
      decision TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created_at
      ON audit_logs (created_at DESC);

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      doc_type TEXT NOT NULL,
      file_path TEXT,
      size_label TEXT NOT NULL,
      created_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  const profileColumns = db
    .prepare('PRAGMA table_info(business_profile)')
    .all() as Array<{ name: string }>
  if (!profileColumns.some((col) => col.name === 'avatar_data_url')) {
    db.exec('ALTER TABLE business_profile ADD COLUMN avatar_data_url TEXT;')
  }

  const approvalTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'approval_queue'")
    .get() as { sql?: string } | undefined
  if (approvalTable?.sql && !approvalTable.sql.includes("'record_transactions'")) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN;
      CREATE TABLE approval_queue_new (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        title TEXT NOT NULL,
        action_type TEXT NOT NULL CHECK (action_type IN ('reconciliation', 'purchase_order', 'export_pdf', 'record_transactions')),
        payload_json TEXT NOT NULL,
        summary TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending_approval', 'approved', 'revision_requested', 'rejected')),
        revision_note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        resolved_at TEXT
      );
      INSERT INTO approval_queue_new
        (id, task_id, title, action_type, payload_json, summary, status, revision_note, created_at, resolved_at)
      SELECT id, task_id, title, action_type, payload_json, summary, status, revision_note, created_at, resolved_at
      FROM approval_queue;
      DROP TABLE approval_queue;
      ALTER TABLE approval_queue_new RENAME TO approval_queue;
      CREATE INDEX IF NOT EXISTS idx_approval_status ON approval_queue (status);
      COMMIT;
      PRAGMA foreign_keys = ON;
    `)
  }
}
