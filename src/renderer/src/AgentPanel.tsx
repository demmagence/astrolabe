import { useEffect, useRef, useState } from 'react'
import { DEFAULT_MODELS, type AgentModel, type AstrolabeModelId } from '@shared/ipc'

import { ApprovalPanel } from './ApprovalPanel'
import type { DatabaseSummary } from '@shared/db'

export function AgentPanel({ onSummary }: { onSummary: (db: DatabaseSummary) => void }) {
  const [refresh, setRefresh] = useState(0)
  const [models, setModels] = useState<AgentModel[]>(DEFAULT_MODELS)
  const [model, setModel] = useState<AstrolabeModelId>(DEFAULT_MODELS[0].id)
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [response, setResponse] = useState('')
  const [status, setStatus] = useState('')
  const [tools, setTools] = useState<Record<string, string>>({})
  const output = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.astrolabe?.agent
      .listModels()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setModels(list)
          setModel((current) => (list.some((m) => m.id === current) ? current : list[0].id))
        }
      })
      .catch(() => {})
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
              [event.id]: !event.success
                ? previous[event.id] + ' · Gagal'
                : event.summary
                  ? event.summary + ' · ' + event.ms + ' ms'
                  : previous[event.id] + ' · Selesai'
            }))
            break
          case 'approval_required':
            setRefresh((v) => v + 1)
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
    void window.astrolabe?.agent
      .listModels()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setModels(list)
          setModel((current) => (list.some((m) => m.id === current) ? current : list[0].id))
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight
  }, [response])

  async function send(message: string) {
    if (busy || !message.trim()) return
    setBusy(true)
    setStatus('')
    setResponse('')
    setTools({})
    try {
      await window.astrolabe.agent.prompt({ model, prompt: message.trim() })
    } catch {
      setStatus('Gagal mengirim pertanyaan. Coba lagi.')
    } finally {
      setBusy(false)
      setRefresh((v) => v + 1)
    }
  }
  return (
    <>
      <form
        className="flex flex-col gap-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault()
          void send(prompt)
        }}
      >
        <label className="flex items-center justify-between">
          Asisten kedai
          <select
            className="max-w-[70%] bg-composer-inner text-brass p-2 rounded-lg"
            disabled={busy}
            value={model}
            onChange={(event) => setModel(event.target.value as AstrolabeModelId)}
          >
            {models.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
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
            disabled={busy || !prompt.trim()}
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
      <ApprovalPanel busy={busy} refresh={refresh} onSummary={onSummary} revise={send} />
    </>
  )
}
