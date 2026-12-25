import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import { listTransactions } from '../db/repository'

export const reconciliation = z.strictObject({
  matched: z.int().nonnegative(),
  discrepancies: z.int().nonnegative(),
  rows: z.array(
    z.strictObject({
      date: z.string(),
      amount: z.int(),
      transactionId: z.string().nullable(),
      bankReference: z.string().optional(),
      registerAmount: z.int().optional(),
      settlementStatus: z.string().optional(),
      status: z.enum(['matched', 'discrepancy']),
      reason: z.enum([
        'exact',
        'amount_mismatch',
        'missing_from_bank',
        'missing_from_register',
        'pending_settlement'
      ])
    })
  )
})

function dateKey(date: string) {
  // ponytail: Demo dates have no year. Keep full dates intact for real records.
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(date)
  return match
    ? [match[3], match[2].padStart(2, '0'), match[1].padStart(2, '0')].join('-')
    : date.trim().toLowerCase()
}

function rupiah(text: string) {
  const value = text.replace(/^Rp\.?\s*/i, '')
  if (/^-?\d{1,3}(\.\d{3})+(,00)?$/.test(value))
    return Number(value.replaceAll('.', '').replace(',00', ''))
  if (/^-?\d{1,3}(,\d{3})+(\.00)?$/.test(value)) return Number(value.replaceAll(',', ''))
  if (/^-?\d+([.,]00)?$/.test(value)) return Number(value.replace(',', '.'))
  throw new Error('Nominal harus berupa rupiah bulat.')
}

function isPendingSettlement(status?: string): boolean {
  if (!status) return false
  return /^(pending|unsettled|tertunda|hold|on_hold|processing)$/i.test(status.trim())
}

export function reconcile(csv: string) {
  const delimiter = csv.split(/\r?\n/, 1)[0].includes(';') ? ';' : ','
  const [header, ...records]: string[][] = parse(csv, {
    delimiter,
    bom: true,
    trim: true,
    skip_empty_lines: true
  })
  if (!header || !records.length || records.length > 1000)
    throw new Error('CSV harus berisi 1–1000 transaksi.')
  const index = (...names: string[]) =>
    header.findIndex((name) => names.includes(name.toLowerCase()))
  const date = index('tanggal', 'date', 'tx_date')
  const amount = index('nominal', 'amount', 'jumlah', 'kredit')
  const reference = index('transaction_id', 'id_transaksi', 'id')
  const settlement = index('status_settlement', 'settlement_status', 'status')
  if (date < 0 || amount < 0) throw new Error('Kolom tanggal dan nominal wajib diisi.')
  const bank = records.map((row) => ({
    date: z
      .string()
      .trim()
      .refine(
        (value) =>
          z.iso.date().safeParse(dateKey(value)).success ||
          /^(0?[1-9]|[12]\d|3[01]) (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)$/i.test(value)
      )
      .parse(row[date]),
    amount: z.int().parse(rupiah(row[amount])),
    id: row[reference]?.trim(),
    settlementStatus: settlement >= 0 ? row[settlement]?.trim() || undefined : undefined
  }))
  const dates = new Set(bank.map((row) => dateKey(row.date)))
  const remaining = new Map(
    listTransactions()
      .filter(
        (tx) => dates.has(dateKey(tx.txDate)) && /qris/i.test(tx.source + ' ' + tx.description)
      )
      .map((tx) => [tx.id, tx])
  )
  const rows: z.infer<typeof reconciliation>['rows'] = []
  // Reserve explicit references before matching anonymous deposits by amount.
  for (const entry of bank.sort((a, b) => Number(!!b.id) - Number(!!a.id))) {
    const tx = entry.id
      ? remaining.get(entry.id)
      : Array.from(remaining.values()).find(
          (item) => dateKey(item.txDate) === dateKey(entry.date) && item.amount === entry.amount
        )
    const found = tx && dateKey(tx.txDate) === dateKey(entry.date) ? tx : undefined
    if (found) remaining.delete(found.id)
    const pending = isPendingSettlement(entry.settlementStatus)
    const exact = !pending && found?.amount === entry.amount
    rows.push({
      date: entry.date,
      amount: entry.amount,
      transactionId: found?.id ?? null,
      bankReference: entry.id || undefined,
      registerAmount: found?.amount,
      settlementStatus: entry.settlementStatus,
      status: exact ? 'matched' : 'discrepancy',
      reason: pending
        ? 'pending_settlement'
        : exact
          ? 'exact'
          : found
            ? 'amount_mismatch'
            : 'missing_from_register'
    })
  }
  for (const tx of remaining.values()) {
    rows.push({
      date: tx.txDate,
      amount: tx.amount,
      transactionId: tx.id,
      status: 'discrepancy',
      reason: 'missing_from_bank'
    })
  }
  const matched = rows.filter((row) => row.status === 'matched').length
  return reconciliation.parse({ matched, discrepancies: rows.length - matched, rows })
}
