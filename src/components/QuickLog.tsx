import { AnimatePresence, m } from 'framer-motion'
import { useEffect, useState } from 'react'
import { addLog, deleteLog, today } from '../lib/actions'
import { defaultMinutes, fmtShort, rememberMinutes } from '../lib/quick'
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

/** Pick track, pick time, done. No typing required; a note is optional. */
export function QuickLog() {
  const { logOpen, logTrack, closeLog, config, setUndo } = useUI()
  const tracks = config.tracks
  const [track, setTrack] = useState<string>(tracks[0]?.id ?? '')
  const [mins, setMins] = useState<number>(30)
  const [note, setNote] = useState('')
  const [showNote, setShowNote] = useState(false)

  useEffect(() => {
    if (logOpen) {
      const last = localStorage.getItem('lockin-last-track')
      const id = logTrack ?? (last && tracks.some((t) => t.id === last) ? last : tracks[0]?.id ?? '')
      setTrack(id)
      const t = tracks.find((x) => x.id === id)
      setMins(t ? defaultMinutes(t, today()) : 30)
      setNote('')
      setShowNote(false)
    }
  }, [logOpen, logTrack, tracks])

  const submit = async (m: number = mins) => {
    if (!m || m <= 0 || !track) return
    localStorage.setItem('lockin-last-track', track)
    rememberMinutes(track, m)
    const id = await addLog(track, m, note)
    closeLog()
    const name = tracks.find((t) => t.id === track)?.name ?? track
    setUndo({ label: `Logged ${fmtShort(m)} to ${name}`, run: () => deleteLog(id) })
  }

  return (
    <AnimatePresence>
      {logOpen && (
        <m.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onMouseDown={(e) => e.target === e.currentTarget && closeLog()}>
          <m.form
            role="dialog"
            aria-label="Quick log"
            className="w-full max-w-[480px] rounded-t-[28px] bg-surface p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-[28px]"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            onSubmit={(e) => { e.preventDefault(); submit() }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeLog()
              const tag = (e.target as HTMLElement).tagName
              if (tag !== 'INPUT' && /^[1-9]$/.test(e.key) && tracks[Number(e.key) - 1]) { e.preventDefault(); setTrack(tracks[Number(e.key) - 1].id) }
            }}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-surface-3 sm:hidden" />
            <div className="flex flex-wrap gap-2" data-testid="ql-tracks">
              {tracks.map((t, i) => (
                <button key={t.id} type="button" autoFocus={i === 0 && !logTrack} className={`btn text-sm ${track === t.id ? 'btn-on' : ''}`} onClick={() => { setTrack(t.id); setMins(defaultMinutes(t, today())) }}>
                  {t.name}
                </button>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-center gap-4">
              <button type="button" aria-label="Minus 15 minutes" className="btn h-12 w-12 p-0 text-xl" onClick={() => setMins((v) => Math.max(5, v - 15))}>−</button>
              <div className="num w-32 text-center text-5xl font-medium tracking-tight" data-testid="ql-amount">{fmtShort(mins)}</div>
              <button type="button" aria-label="Plus 15 minutes" className="btn h-12 w-12 p-0 text-xl" onClick={() => setMins((v) => v + 15)}>+</button>
            </div>
            <div className="mt-5 grid grid-cols-6 gap-2">
              {CHIPS.map(([l, v]) => (
                <button key={l} type="button" className={`btn num px-0 text-sm ${mins === v ? 'btn-on' : ''}`} onClick={() => setMins(v)} onDoubleClick={() => submit(v)}>
                  {l}
                </button>
              ))}
            </div>
            {showNote ? (
              <input autoFocus aria-label="Note" className="field mt-4 w-full text-sm" placeholder="What did you do?" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} />
            ) : (
              <button type="button" className="mt-4 text-sm text-fg-3 hover:text-fg-2" onClick={() => setShowNote(true)}>Add a note</button>
            )}
            <button type="submit" className="btn btn-on mt-5 w-full py-3.5 text-base font-medium">Log {fmtShort(mins)}</button>
          </m.form>
        </m.div>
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
        <m.div key={undo.key} className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fg py-1.5 pl-4 pr-1.5 text-sm text-bg sm:bottom-8" initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ type: 'spring', stiffness: 500, damping: 36 }} role="status">
          <span className="mr-2 whitespace-nowrap">{undo.label}</span>
          {undo.alt && <button className="rounded-full px-3 py-1 hover:bg-black/10" onClick={() => { undo.alt!.run(); setUndo(null) }}>{undo.alt.label}</button>}
          <button className="rounded-full bg-bg/15 px-3 py-1 font-medium hover:bg-bg/25" onClick={() => { undo.run(); setUndo(null) }}>Undo</button>
        </m.div>
      )}
    </AnimatePresence>
  )
}
