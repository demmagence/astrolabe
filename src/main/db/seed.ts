import type Database from 'better-sqlite3'

function insertDemoData(db: Database.Database): void {
  const insertSupplier = db.prepare(`
    INSERT INTO suppliers (id, name, category, contact_phone)
    VALUES (?, ?, ?, ?)
  `)

  insertSupplier.run('SUP-01', 'PT Roastery Nusantara', 'Biji Kopi', '0812-0000-1101')
  insertSupplier.run('SUP-02', 'CV Dairy Segar', 'Susu & Dairy', '0812-0000-1102')
  insertSupplier.run('SUP-03', 'UD Gula Nusantara', 'Pemanis & Sirup', '0812-0000-1103')
  insertSupplier.run('SUP-04', 'CV Kemasan Prima', 'Kemasan & Cup', '0812-0000-1104')

  const insertTx = db.prepare(`
    INSERT INTO transactions (id, tx_date, description, source, amount, status, note)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  insertTx.run('TRX-101', '12 Des', 'Penjualan QRIS Shift Pagi', 'QRIS BCA', 6850000, 'matched', 'Cocok dengan kasir')
  insertTx.run('TRX-102', '12 Des', 'Penjualan QRIS Shift Sore', 'QRIS BCA', 7420000, 'matched', 'Cocok dengan kasir')
  insertTx.run('TRX-103', '12 Des', 'Settlement QRIS Tertunda (#44)', 'Mutasi Bank', 485000, 'discrepancy', 'Belum masuk mutasi H+0')
  insertTx.run('TRX-104', '12 Des', 'Belanja Es Batu & Cup Darurat', 'Kas Tunai', -120000, 'discrepancy', 'Struk belum tercatat')
  insertTx.run('TRX-105', '11 Des', 'Penjualan Tunai & GoFood', 'POS Lokal', 4180000, 'matched', 'Cocok dengan setor tunai')

  const insertItem = db.prepare(`
    INSERT INTO inventory_items (id, name, stock, min_stock, unit, unit_price, supplier_id, default_order_qty)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)

  insertItem.run('SKU-01', 'Biji Kopi Arabika Gayo (1 kg)', 3, 10, 'kg', 185000, 'SUP-01', 12)
  insertItem.run('SKU-02', 'Susu UHT Barista (1 L)', 8, 24, 'karton', 21500, 'SUP-02', 24)
  insertItem.run('SKU-03', 'Sirup Gula Aren Cair (1 L)', 14, 8, 'botol', 48000, 'SUP-03', 0)
  insertItem.run('SKU-04', 'Gelas Cup 12oz (pack 50)', 19, 10, 'pack', 32000, 'SUP-04', 0)

  const poItems = [
    { skuId: 'SKU-01', name: 'Biji Kopi Arabika Gayo (1 kg)', unit: 'kg', qty: 12, unitPrice: 185000 },
    { skuId: 'SKU-02', name: 'Susu UHT Barista (1 L)', unit: 'karton', qty: 24, unitPrice: 21500 }
  ]
  const poTotal = poItems.reduce((sum, item) => sum + item.qty * item.unitPrice, 0)

  db.prepare(`
    INSERT INTO purchase_orders (id, po_number, supplier_id, items_json, total_amount, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('PO-01', 'PO-2026-1213', 'SUP-01', JSON.stringify(poItems), poTotal, 'draft')

  const insertApproval = db.prepare(`
    INSERT INTO approval_queue (id, task_id, title, action_type, payload_json, summary, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  insertApproval.run(
    'APR-01',
    'task-reconcile',
    'Rekonsiliasi QRIS Desember',
    'reconciliation',
    JSON.stringify({
      matchedTotal: 18450000,
      discrepancyIds: ['TRX-103', 'TRX-104'],
      outputDocumentTitle: 'Laporan_Laba_Rugi_Des2026.pdf'
    }),
    'Sebesar Rp18.450.000 sudah cocok penuh dengan rekap kasir. Ditemukan 2 selisih yang perlu persetujuanmu sebelum jurnal diperbarui dan Laporan Laba Rugi diterbitkan.',
    'pending_approval'
  )

  insertApproval.run(
    'APR-02',
    'task-po',
    'Draf PO Kopi & Susu Barista',
    'purchase_order',
    JSON.stringify({
      poId: 'PO-01',
      poNumber: 'PO-2026-1213',
      items: poItems
    }),
    'Ditemukan 2 bahan baku kritis menjelang akhir pekan. Draf Purchase Order sudah siap di panel kanan—kamu bisa mengubah jumlahnya sebelum menyetujui.',
    'pending_approval'
  )

  db.prepare(`
    INSERT INTO documents (id, title, doc_type, file_path, size_label, created_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('DOC-01', 'Rekap_Kas_November_2026.pdf', 'Laba Rugi', null, '184 KB', '01 Des 2026')

  db.prepare(`
    INSERT INTO audit_logs (id, approval_id, actor, action_type, decision, summary)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'AUD-01',
    null,
    'system',
    'workspace_initialized',
    'seeded',
    'Basis data lokal Kedai Kopi Pagi diinisialisasi dengan data demo awal.'
  )
}

export function seedIfEmpty(db: Database.Database): void {
  const row = db.prepare('SELECT COUNT(*) AS count FROM suppliers').get() as { count: number }
  if (row.count > 0) {
    return
  }

  const tx = db.transaction(() => {
    insertDemoData(db)
  })
  tx()
}

export function resetDemoData(db: Database.Database): void {
  const tx = db.transaction(() => {
    db.exec(`
      DELETE FROM audit_logs;
      DELETE FROM approval_queue;
      DELETE FROM purchase_orders;
      DELETE FROM inventory_items;
      DELETE FROM transactions;
      DELETE FROM documents;
      DELETE FROM suppliers;
    `)
    insertDemoData(db)
  })
  tx()
}
