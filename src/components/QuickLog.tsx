import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { addLog, deleteLog } from '../lib/actions'
import { useUI } from '../store'

const CHIPS: [string, number][] = [['15m', 15], ['30m', 30], ['45m', 45], ['1h', 60], ['1.5h', 90], ['2h', 120]]

export function parseDuration(s: string): number | null {
  const t = s.trim().toLowerCase()
  if (!t) return null
  const hm = t.match(/^(\d+(?:\.\d+)?)\s*h(?:\s*(\d+)\s*m?)?$/)
  if (hm) return Math.round(Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0))
  const m = t.match(/^(\d+)\s*m?$/)
  if (m) return Number(m[1])
  const c = t.match(/^(\d+):(\d{1,2})$/)
  if (c) return Number(c[1]) * 60 + Number(c[2])
  return null
}

/** Pick track, pick time, Enter. Three taps or keystrokes. */
export function QuickLog() {
  const { logOpen, logTrack, closeLog, config, setUndo } = useUI()
  const tracks = config.tracks
  const [track, setTrack] = useState<string>(tracks[0]?.id ?? '')
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState('')
  const [mins, setMins] = useState<number | null>(null)
  const noteRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (logOpen) {
      const last = localStorage.getItem('lockin-last-track')
      setTrack(logTrack ?? (last && tracks.some((t) => t.id === last) ? last : tracks[0]?.id ?? ''))
      setMins(null)
      setCustom('')
      setNote('')
    }
  }, [logOpen, logTrack, tracks])

  const submit = async (m: number | null = mins) => {
    if (!m || m <= 0 || !track) return
    localStorage.setItem('lockin-last-track', track)
    const id = await addLog(track, m, note)
    closeLog()
    const name = tracks.find((t) => t.id === track)?.name ?? track
    setUndo({ label: `Logged ${m}m to ${name}`, run: () => deleteLog(id) })
  }

  return (
    <AnimatePresence>
      {logOpen && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onMouseDown={(e) => e.target === e.currentTarget && closeLog()}>
          <motion.form
            role="dialog"
            aria-label="Quick log"
            className="card w-full max-w-[520px] rounded-b-none p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-b-lg"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={(e) => { e.preventDefault(); submit(mins ?? parseDuration(custom)) }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeLog()
              const tag = (e.target as HTMLElement).tagName
              if (tag !== 'INPUT' && /^[1-9]$/.test(e.key) && tracks[Number(e.key) - 1]) { e.preventDefault(); setTrack(tracks[Number(e.key) - 1].id) }
            }}
          >
            <div className="label mb-2">Track</div>
            <div className="flex flex-wrap gap-2" data-testid="ql-tracks">
              {tracks.map((t, i) => (
                <button key={t.id} type="button" autoFocus={i === 0 && !logTrack} className={`btn text-sm ${track === t.id ? 'btn-on' : ''}`} onClick={() => setTrack(t.id)}>
                  {t.name}
                </button>
              ))}
            </div>
            <div className="label mb-2 mt-4">Time</div>
            <div className="flex flex-wrap gap-2">
              {CHIPS.map(([l, m]) => (
                <button key={l} type="button" className={`btn num text-sm ${mins === m ? 'btn-on' : ''}`} onClick={() => { setMins(m); setCustom(''); noteRef.current?.focus() }} onDoubleClick={() => submit(m)}>
                  {l}
                </button>
              ))}
              <input aria-label="Custom duration" className="field num w-24 text-sm" placeholder="custom" inputMode="decimal" value={custom} onChange={(e) => { setCustom(e.target.value); setMins(null) }} />
            </div>
            <input ref={noteRef} aria-label="Note" className="field mt-4 w-full text-sm" placeholder="Note (optional)" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs text-fg-3">Enter to save. Esc to close.</span>
              <button type="submit" className="btn btn-on text-sm" disabled={!(mins ?? parseDuration(custom))}>Log</button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function UndoToast() {
  const undo = useUI((s) => s.undo)
  const setUndo = useUI((s) => s.setUndo)
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 5000)
    return () => clearTimeout(t)
  }, [undo, setUndo])
  return (
    <AnimatePresence>
      {undo && (
        <motion.div key={undo.key} className="card fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 px-4 py-2 text-sm sm:bottom-6" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} role="status">
          <span className="text-fg-2">{undo.label}</span>
          <button className="text-fg underline-offset-2 hover:underline" onClick={() => { undo.run(); setUndo(null) }}>Undo</button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
