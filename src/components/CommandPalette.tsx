import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { SCREENS, useUI } from '../store'

interface Cmd {
  id: string
  label: string
  hint?: string
  run: () => void
}

export function CommandPalette({ startZetamac }: { startZetamac: () => void }) {
  const { paletteOpen, setPalette, go, openLog, config } = useUI()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)

  const cmds = useMemo<Cmd[]>(() => {
    const toggleTheme = () => {
      const dark = document.documentElement.classList.toggle('dark')
      localStorage.setItem('lockin-theme', dark ? 'dark' : 'light')
    }
    return [
      { id: 'log', label: 'Log time', hint: 'L', run: () => openLog() },
      ...config.tracks.map((t) => ({ id: `log-${t.id}`, label: `Log ${t.name}`, run: () => openLog(t.id) })),
      { id: 'z', label: 'Start Zetamac', hint: 'Z', run: startZetamac },
      { id: 'drill', label: 'Start weakness drill', run: () => go('zetamac', 'drill') },
      { id: 'zstats', label: 'Zetamac stats', run: () => go('zetamac', 'stats') },
      ...SCREENS.map((s, i) => ({ id: s, label: `Go to ${s}`, hint: String(i + 1), run: () => go(s) })),
      ...config.tracks.map((t) => ({ id: `t-${t.id}`, label: `Open ${t.name}`, run: () => go('tracks', t.id) })),
      { id: 'theme', label: 'Toggle light/dark', run: toggleTheme },
    ]
  }, [config.tracks, go, openLog, startZetamac])

  const list = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()))
  useEffect(() => {
    if (paletteOpen) {
      setQ('')
      setSel(0)
    }
  }, [paletteOpen])

  const run = (c?: Cmd) => {
    if (!c) return
    setPalette(false)
    c.run()
  }

  return (
    <AnimatePresence>
      {paletteOpen && (
        <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[15vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} onMouseDown={(e) => e.target === e.currentTarget && setPalette(false)}>
          <motion.div role="dialog" aria-label="Command palette" className="card w-full max-w-[520px] overflow-hidden" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.15 }}>
            <input
              autoFocus
              aria-label="Command"
              className="w-full border-b border-line bg-transparent px-4 py-3 text-sm outline-none"
              placeholder="Type a command"
              value={q}
              onChange={(e) => { setQ(e.target.value); setSel(0) }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setPalette(false)
                else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)) }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
                else if (e.key === 'Enter') run(list[sel])
              }}
            />
            <ul className="max-h-80 overflow-y-auto py-1 text-sm">
              {list.map((c, i) => (
                <li key={c.id}>
                  <button className={`flex w-full justify-between px-4 py-2 text-left ${i === sel ? 'bg-surface-2 text-fg' : 'text-fg-2'}`} onMouseEnter={() => setSel(i)} onClick={() => run(c)}>
                    <span>{c.label}</span>
                    {c.hint && <span className="num text-fg-3">{c.hint}</span>}
                  </button>
                </li>
              ))}
              {!list.length && <li className="px-4 py-2 text-fg-3">No match</li>}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
