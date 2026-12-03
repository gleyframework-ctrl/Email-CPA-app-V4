import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell } from '@/components/AppShell'
import { useCampaign } from '@/context/CampaignContext'

const API =
  (import.meta as any).env?.VITE_API_BASE_URL ||
  'https://income-engine-backend--delcapo.replit.app'

type UploadStatus = 'idle' | 'waking' | 'uploading' | 'done' | 'error'
interface BoxState {
  status: UploadStatus
  fileName: string
  fileId: string
  rows: number
  error: string
}
const emptyBox: BoxState = { status: 'idle', fileName: '', fileId: '', rows: 0, error: '' }

async function wakeBackend() {
  try {
    await fetch(`${API}/`, { method: 'GET' })
  } catch {
    /* ignore — wake-up ping */
  }
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const bytes = new Uint8Array(buf)
  let bin = ''
  const CH = 0x8000
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CH))
  }
  return btoa(bin)
}

async function uploadFile(file: File): Promise<{ file_id: string; row_count: number }> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const data = await fileToBase64(file)
      const res = await fetch(`${API}/api/upload-json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, data }),
      })
      if (res.ok) return await res.json()
      if (res.status === 502 && attempt === 1) {
        await wakeBackend()
        await new Promise((r) => setTimeout(r, 2500))
        continue
      }
      const txt = await res.text().catch(() => '')
      throw new Error(`Server replied ${res.status}. ${txt.slice(0, 120)}`)
    } catch (e) {
      if (attempt === 1) {
        await wakeBackend()
        await new Promise((r) => setTimeout(r, 2500))
        continue
      }
      throw e
    }
  }
  throw new Error('Upload failed after retry.')
}

export const Route = createFileRoute('/upload')({ component: UploadMergePage })

function UploadMergePage() {
  const { state, setState } = useCampaign()
  const [extracted, setExtracted] = useState<BoxState>(emptyBox)
  const [validated, setValidated] = useState<BoxState>(emptyBox)
  const [merging, setMerging] = useState(false)
  const [mergeResult, setMergeResult] = useState<{ file_id: string; matched: number; unmatched: number } | null>(null)
  const [mergeError, setMergeError] = useState('')

  const handleUpload = async (file: File, which: 'extracted' | 'validated') => {
    const set = which === 'extracted' ? setExtracted : setValidated
    setMergeResult(null)
    setMergeError('')
    set((s) => ({ ...s, status: 'waking', error: '', fileName: file.name }))
    await wakeBackend()
    set((s) => ({ ...s, status: 'uploading' }))
    try {
      const res = await uploadFile(file)
      set({ status: 'done', fileName: file.name, fileId: res.file_id, rows: res.row_count, error: '' })
    } catch (e: any) {
      set((s) => ({ ...s, status: 'error', error: e?.message || 'Upload failed' }))
    }
  }

  const handleMerge = async () => {
    setMerging(true)
    setMergeError('')
    try {
      const res = await fetch(`${API}/api/merge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extracted_file_id: extracted.fileId, validated_file_id: validated.fileId }),
      })
      if (!res.ok) throw new Error(`Server replied ${res.status}`)
      const data = await res.json()
      if (!data.success) throw new Error(data.error || 'Merge failed')
      setMergeResult(data)
      setState({ fileId: data.file_id })
    } catch (e: any) {
      setMergeError(e?.message || 'Merge failed')
    } finally {
      setMerging(false)
    }
  }

  const bothDone = extracted.status === 'done' && validated.status === 'done'

  return (
    <AppShell>
      <div className="space-y-6">
        <h1 className="text-xl font-bold">Step 2 — Upload & merge</h1>

        <div className="flex gap-4 text-xs text-zinc-400">
          <span className="text-green-400">✅ 1. Offer</span>
          <span className="text-yellow-400">● 2. Upload & Merge (you are here)</span>
          <span>3. Pipeline</span>
          <span>4. Results</span>
        </div>

        <UploadCard
          title="Extracted list"
          hint="Raw scraped/exported CSV (email + website columns). Sent as encrypted-safe JSON — no more 502s."
          box={extracted}
          onFile={(f) => handleUpload(f, 'extracted')}
          successNote="✅ Extracted list uploaded! Next: validate it externally (or reuse the same file in test mode), then upload the Validated list below."
        />

        <UploadCard
          title="Validated list"
          hint="The cleaned CSV returned by your validator (must contain the email column)."
          box={validated}
          onFile={(f) => handleUpload(f, 'validated')}
          successNote="✅ Validated list uploaded! The Merge button is unlocked below."
        />

        <div className="rounded-xl border border-zinc-700 bg-zinc-900/60 p-6 space-y-3">
          <h2 className="font-semibold">Merge the two lists</h2>
          <p className="text-sm text-zinc-400">
            Keeps the rich context (websites, titles) from the Extracted list, but ONLY for emails that passed validation.
          </p>
          {!bothDone && <p className="text-sm text-zinc-500">⏳ Upload both lists above to unlock merging.</p>}
          {bothDone && (
            <button
              onClick={handleMerge}
              disabled={merging}
              className="rounded-lg bg-yellow-400 px-5 py-2 font-semibold text-zinc-900 hover:bg-yellow-300 disabled:opacity-50"
            >
              {merging ? 'Merging…' : 'Merge lists'}
            </button>
          )}
          {mergeError && <p className="text-sm text-red-400">❌ {mergeError}</p>}
          {mergeResult && (
            <div className="space-y-3 rounded-lg border border-green-500/40 bg-green-500/10 p-4">
              <p className="text-sm text-green-300">
                🎉 Merge complete! <b>{mergeResult.matched}</b> leads matched
                {mergeResult.unmatched > 0 && ` (${mergeResult.unmatched} unmatched emails dropped)`}.
              </p>
              <p className="text-sm text-zinc-300">Your merged list is saved and ready for the AI pipeline.</p>
              <Link
                to="/pipeline"
                className="inline-block rounded-lg bg-green-500 px-5 py-2 font-semibold text-zinc-900 hover:bg-green-400"
              >
                Continue to Pipeline →
              </Link>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  )
}

function UploadCard(props: {
  title: string
  hint: string
  box: BoxState
  successNote: string
  onFile: (f: File) => void
}) {
  const { title, hint, box, successNote, onFile } = props
  return (
    <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 p-6 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <label className="cursor-pointer rounded-lg border border-zinc-600 px-4 py-2 text-sm hover:bg-zinc-800">
          {box.status === 'uploading' || box.status === 'waking' ? 'Working…' : 'Choose file'}
          <input
            type="file"
            accept=".csv"
            className="hidden"
            disabled={box.status === 'uploading' || box.status === 'waking'}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onFile(f)
            }}
          />
        </label>
      </div>
      <p className="text-sm text-zinc-400">{hint}</p>

      {box.status === 'waking' && <p className="text-sm text-yellow-300">☀️ Waking up the server…</p>}
      {box.status === 'uploading' && <p className="text-sm text-yellow-300 animate-pulse">⏫ Uploading {box.fileName}…</p>}
      {box.status === 'done' && (
        <div className="space-y-1 rounded-lg border border-green-500/40 bg-green-500/10 p-3">
          <p className="text-sm text-green-300">✅ {box.fileName} uploaded — {box.rows} rows detected.</p>
          <p className="text-sm text-zinc-300">{successNote}</p>
        </div>
      )}
      {box.status === 'error' && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3">
          <p className="text-sm text-red-300">❌ {box.error}</p>
          <p className="text-sm text-zinc-400">Pick the file again to retry — the server is awake now.</p>
        </div>
      )}
    </div>
  )
}