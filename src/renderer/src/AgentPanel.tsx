import { useEffect, useRef, useState } from 'react'
import type { AgentModel } from '@shared/ipc'

export function AgentPanel() {
  const [models, setModels] = useState<AgentModel[]>([])
  const [model, setModel] = useState('')
  const [loading, setLoading] = useState(true)
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [response, setResponse] = useState('')
  const [status, setStatus] = useState('')
  const [tools, setTools] = useState<Record<string, string>>({})
  const output = useRef<HTMLDivElement>(null)

  async function loadModels() {
    setLoading(true)
    setStatus('')
    try {
      const options = await window.astrolabe.agent.listModels()
      setModels(options)
      const preferred = options.find((item) => item.id === 'opencode/deepseek-v4.1-flash-free')
      setModel(preferred?.id ?? options[0]?.id ?? '')
      if (!options.length) setStatus('Belum ada model tanpa biaya di katalog.')
    } catch {
      setStatus('Katalog model gagal dimuat.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadModels()
  }, [])

  useEffect(
    () =>
      window.astrolabe.agent.subscribe((event) => {
        switch (event.type) {
          case 'token':
            setResponse((previous) => previous + event.text)
            break
          case 'tool_call_start':
            setTools((previous) => ({ ...previous, [event.id]: event.title }))
            break
          case 'tool_call_result':
            setTools((previous) => ({
              ...previous,
              [event.id]: previous[event.id] + (event.success ? ' · Selesai' : ' · Gagal')
            }))
            break
          case 'approval_required':
            setStatus('Menunggu persetujuan pemilik.')
            break
          case 'error':
            setStatus(event.message)
            if (event.localStock) setResponse('Stok menipis dari data lokal\n' + event.localStock)
            break
          case 'done':
            setResponse((previous) => previous || 'Permintaan selesai.')
        }
      }),
    []
  )

  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight
  }, [response])

  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={async (event) => {
        event.preventDefault()
        if (busy || !model || !prompt.trim()) return
        setBusy(true)
        setStatus('')
        setResponse('')
        setTools({})
        try {
          await window.astrolabe.agent.prompt({ model, prompt: prompt.trim() })
        } catch {
          setStatus('Gagal mengirim pertanyaan. Coba lagi.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="flex items-center justify-between">
        Asisten kedai
        <select
          className="max-w-[70%] bg-composer-inner text-brass p-2 rounded-lg"
          disabled={busy || !model}
          value={model}
          onChange={(event) => setModel(event.target.value)}
        >
          {!model && <option value="">{loading ? 'Memuat model…' : 'Model tidak tersedia'}</option>}
          {models.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
      </label>
      {!loading && !model && (
        <button type="button" className="text-brass" onClick={loadModels}>Muat ulang model</button>
      )}
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 bg-composer-inner rounded-lg border border-composer-border p-3"
          aria-label="Pertanyaan"
          placeholder="Bahan baku apa yang hampir habis?"
          value={prompt}
          maxLength={16000}
          disabled={busy}
          onChange={(event) => setPrompt(event.target.value)}
        />
        <button
          className="rounded-lg px-4 bg-brass text-canvas disabled:opacity-50"
          disabled={busy || !model || !prompt.trim()}
        >
          {busy ? 'Memproses…' : 'Kirim'}
        </button>
      </div>
      {Object.entries(tools).map(([id, title]) => (
        <p className="text-xs text-ink-secondary" key={id}>
          {title}
        </p>
      ))}
      {response && (
        <div ref={output} className="max-h-48 overflow-auto whitespace-pre-wrap break-words">
          {response}
        </div>
      )}
      {status && (
        <p role="status" className="text-brass">
          {status}
        </p>
      )}
    </form>
  )
}
