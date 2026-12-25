import type Database from 'better-sqlite3'

export function clearWorkspaceData(db: Database.Database): void {
  const tx = db.transaction(() => {
    db.exec(`
      DELETE FROM audit_logs;
      DELETE FROM approval_queue;
      DELETE FROM purchase_orders;
      DELETE FROM inventory_items;
      DELETE FROM transactions;
      DELETE FROM documents;
      DELETE FROM suppliers;
      DELETE FROM business_profile;
      DELETE FROM approval_settings;
    `)
  })
  tx()
}

export function resetDemoData(db: Database.Database): void {
  clearWorkspaceData(db)
}
