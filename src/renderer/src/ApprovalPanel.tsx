import { useEffect, useState } from 'react'
import type { ApprovalQueueRecord, ApprovalStatus, DatabaseSummary } from '@shared/db'
import type { HitlMode } from '@shared/ipc'

const db = window.astrolabe.db

export function ApprovalPanel({
  busy,
  refresh,
  revise,
  onSummary
}: {
  busy: boolean
  refresh: number
  revise: (message: string) => Promise<void>
  onSummary: (db: DatabaseSummary) => void
}) {
  const [queue, setQueue] = useState<ApprovalQueueRecord[]>([])
  const [mode, setMode] = useState<HitlMode>()
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  async function reload() {
    const [pending, current, summary] = await Promise.all([
      db.listApprovals('pending_approval'),
      db.mode(),
      db.getSummary()
    ])
    setQueue(pending)
    setMode(current)
    onSummary(summary)
  }
  useEffect(() => {
    void reload().catch(() => setNotice('Gagal memuat antrean.'))
  }, [refresh])
  async function decide(
    entry: ApprovalQueueRecord,
    decision: Exclude<ApprovalStatus, 'pending_approval'>,
    form: HTMLFormElement
  ) {
    const data = new FormData(form)
    const note = String(data.get('note') ?? '').trim()
    if (decision === 'revision_requested' && !note) {
      setNotice('Isi catatan revisi terlebih dahulu.')
      return
    }
    if (decision === 'approved' && !form.reportValidity()) return
    data.delete('note')
    const quantities = Object.fromEntries(Array.from(data, ([key, val]) => [key, Number(val)]))
    setSaving(true)
    try {
      const result = await db.resolveApproval(entry.id, decision, note, quantities)
      setNotice(
        decision === 'approved'
          ? 'Disetujui. ' + (result?.payload.filePath ?? '')
          : decision === 'rejected'
            ? 'Draf ditolak.'
            : 'Revisi dicatat.'
      )
      await reload()
      if (decision === 'revision_requested') {
        await revise(
          'Revisi draf ' +
            entry.title +
            ' sesuai catatan pemilik: ' +
            note +
            '\nData draf: ' +
            JSON.stringify(entry.payload).slice(0, 13000)
        )
      }
    } catch {
      setNotice('Keputusan gagal diproses. Periksa kembali antrean.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="flex flex-col gap-3 text-sm">
      <label className="flex justify-between items-center">
        Persetujuan pemilik
        <select
          className="bg-composer-inner p-2 rounded-lg text-brass"
          disabled={!mode || saving}
          value={mode ?? 'ask'}
          onChange={async (e) => {
            setSaving(true)
            try {
              setMode(await db.mode(e.target.value as HitlMode))
              setNotice('')
            } catch {
              setNotice('Gagal mengganti mode.')
            } finally {
              setSaving(false)
            }
          }}
        >
          <option value="ask">Tanya dulu</option>
          <option value="read_only">Mode baca saja</option>
        </select>
      </label>
      {notice && (
        <p role="status" className="text-brass break-all">
          {notice}
        </p>
      )}
      {queue.map((entry) => (
        <details key={entry.id} className="rounded-xl border border-hairline p-3 bg-composer-inner">
          <summary className="cursor-pointer">{entry.title}</summary>
          <form onSubmit={(e) => e.preventDefault()}>
            <fieldset
              disabled={mode !== 'ask' || busy || saving}
              className="flex flex-col gap-3 pt-3 text-xs disabled:opacity-60"
            >
              <p className="text-ink-secondary">{entry.summary}</p>
              {entry.lines && (
                <div className="max-h-40 overflow-auto">
                  {entry.lines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              )}
              {entry.orders?.map((po) => (
                <div key={po.poNumber} className="space-y-2">
                  <p className="text-teal-light">{po.supplierName}</p>
                  {po.items.map((item) => (
                    <label className="flex justify-between items-center" key={item.skuId}>
                      {item.name} · Rp{item.unitPrice.toLocaleString('id-ID')} / {item.unit}
                      <input
                        className="w-16 p-2 bg-floating rounded"
                        name={item.skuId}
                        type="number"
                        min="1"
                        required
                        defaultValue={item.qty}
                      />
                    </label>
                  ))}
                </div>
              ))}
              <input
                className="bg-floating p-2 rounded"
                name="note"
                aria-label="Catatan revisi"
                placeholder="Catatan revisi"
                maxLength={2000}
              />
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  className="bg-brass text-canvas rounded px-3 py-2"
                  onClick={(e) => decide(entry, 'approved', e.currentTarget.form!)}
                >
                  Setujui
                </button>
                <button
                  type="button"
                  onClick={(e) => decide(entry, 'revision_requested', e.currentTarget.form!)}
                >
                  Minta Revisi
                </button>
                <button
                  type="button"
                  className="text-danger"
                  onClick={(e) => decide(entry, 'rejected', e.currentTarget.form!)}
                >
                  Tolak
                </button>
              </div>
            </fieldset>
          </form>
        </details>
      ))}
    </section>
  )
}
