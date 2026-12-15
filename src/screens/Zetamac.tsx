import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { saveGame, today } from '../lib/actions'
import { useData } from '../lib/hooks'
import { newSeed, uid } from '../lib/rng'
import { ZETAMAC_STANDARD } from '../lib/stats'
import { drillFamilies, weakness, type Obs } from '../lib/weakness'
import { DEFAULT_SETTINGS, DURATIONS, familyLabel, OP_SYMBOL, validSettings, ZGame, type Drill, type ZSettings } from '../lib/zetamac'
import { Chips, PB } from '../components/ui'
import { useUI } from '../store'
import type { GameRec } from '../lib/db'

const ZetamacStats = lazy(() => import('./ZetamacStats'))

export function loadSettings(): ZSettings {
  try {
    const s = JSON.parse(localStorage.getItem('lockin-zsettings') ?? 'null')
    if (s && validSettings(s)) return s
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS
}

export function obsFrom(games: GameRec[]): Obs[] {
  const o: Obs[] = []
  for (const g of games) for (const p of g.problems) o.push({ family: p.family, ms: p.ms, wrong: p.wrong, day: g.day })
  return o
}

export default function ZetamacScreen() {
  const sub = useUI((s) => s.sub) || 'play'
  const go = useUI((s) => s.go)
  const playing = useUI((s) => s.playing)
  return (
    <div>
      {!playing && (
        <div className="mb-6 flex gap-2" role="tablist">
          {['play', 'drill', 'stats'].map((t) => (
            <button key={t} role="tab" aria-selected={sub === t} className={`btn text-sm capitalize ${sub === t ? 'btn-on' : ''}`} onClick={() => go('zetamac', t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {sub === 'stats' ? (
        <Suspense fallback={<div className="h-64" />}>
          <ZetamacStats />
        </Suspense>
      ) : (
        <Play key={sub} mode={sub === 'drill' ? 'drill' : 'standard'} />
      )}
    </div>
  )
}

type Phase = 'setup' | 'play' | 'done'

function Play({ mode }: { mode: 'standard' | 'drill' }) {
  const data = useData()
  const config = useUI((s) => s.config)
  const setPlaying = useUI((s) => s.setPlaying)
  const [settings, setSettings] = useState<ZSettings>(loadSettings)
  const [phase, setPhase] = useState<Phase>('setup')
  const [game, setGame] = useState<ZGame | null>(null)
  const [left, setLeft] = useState(settings.duration)
  const [value, setValue] = useState('')
  const [, force] = useState(0)
  const [result, setResult] = useState<{ score: number; pb: boolean; prevPb: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const startRef = useRef(0)
  const savedRef = useRef(false)

  const drill: Drill | undefined = useMemo(() => {
    if (mode !== 'drill') return undefined
    const fams = drillFamilies(weakness(obsFrom(data.games), today()))
    return { families: fams, weakShare: 0.7 }
  }, [mode, data.games])

  const start = useCallback(() => {
    const qs = new URLSearchParams(location.search).get('seed')
    const seed = qs ? Number(qs) >>> 0 : newSeed()
    const g = new ZGame(seed, settings, performance.now(), drill)
    startRef.current = performance.now()
    savedRef.current = false
    setGame(g)
    setLeft(settings.duration)
    setValue('')
    setResult(null)
    setPhase('play')
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [settings, drill])

  useEffect(() => {
    if (sessionStorage.getItem('lockin-autostart')) {
      sessionStorage.removeItem('lockin-autostart')
      start()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    setPlaying(phase === 'play')
    return () => setPlaying(false)
  }, [phase, setPlaying])

  const finish = useCallback(async () => {
    if (!game || savedRef.current) return
    savedRef.current = true
    setPhase('done')
    const prevPb = data.games.filter(ZETAMAC_STANDARD).reduce((m, g) => Math.max(m, g.score), 0)
    const isStd = mode === 'standard' && settings.duration === 120
    setResult({ score: game.score, pb: isStd && prevPb > 0 && game.score > prevPb, prevPb })
    const mm = config.tracks.find((t) => t.kind === 'zetamac')?.id
    await saveGame(
      {
        id: uid(), ts: Date.now() - settings.duration * 1000, mode, settings, seed: game.seed, score: game.score, durationS: settings.duration,
        drillFamilies: drill?.families.map((f) => f.family),
        problems: game.solved.map((p) => ({ i: p.i, a: p.a, b: p.b, op: p.op, answer: p.answer, ms: p.ms, wrong: p.wrong, ts: p.ts, seed: game.seed, family: p.family })),
      },
      mm,
    )
  }, [game, data.games, mode, settings, config.tracks, drill])

  useEffect(() => {
    if (phase !== 'play') return
    const t = setInterval(() => {
      const l = settings.duration - (performance.now() - startRef.current) / 1000
      setLeft(Math.max(0, Math.ceil(l)))
      if (l <= 0) finish()
    }, 100)
    return () => clearInterval(t)
  }, [phase, settings.duration, finish])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === 'done' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); start() }
      if (phase === 'setup' && e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'INPUT') { e.preventDefault(); start() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, start])

  const onInput = (v: string) => {
    const clean = v.replace(/[^0-9-]/g, '')
    if (!game || phase !== 'play') return
    if (game.input(clean, performance.now())) {
      setValue('')
      force((n) => n + 1)
    } else setValue(clean)
  }

  const update = (p: Partial<ZSettings>) => {
    const s = { ...settings, ...p }
    setSettings(s)
    if (validSettings(s)) localStorage.setItem('lockin-zsettings', JSON.stringify(s))
  }

  if (phase === 'setup')
    return (
      <div>
        {mode === 'drill' && <DrillHeader families={drill?.families.map((f) => f.family) ?? []} />}
        <SettingsPanel s={settings} update={update} />
        <button className="btn btn-on mt-8 w-full py-3 text-base sm:w-auto sm:px-8" onClick={start} disabled={!validSettings(settings)} data-testid="z-start">
          Start {mode === 'drill' ? 'drill' : ''}
        </button>
        <p className="mt-3 text-xs text-fg-3">Enter to start. Answers submit automatically when correct. Esc abandons a game without saving.</p>
      </div>
    )

  if (!game) return null
  const p = game.current
  return (
    <div className="select-none" onMouseDown={(e) => { if (e.target !== inputRef.current) { e.preventDefault(); inputRef.current?.focus() } }}>
      {mode === 'drill' && <DrillHeader families={drill?.families.map((f) => f.family) ?? []} />}
      <div className="flex justify-between text-sm text-fg-2">
        <span>
          Seconds left: <span className="num text-fg" data-testid="z-left">{left}</span>
        </span>
        <span>
          Score: <span className="num text-fg" data-testid="z-score">{game.score}</span>
        </span>
      </div>
      {phase === 'play' ? (
        <div className="flex flex-col items-center py-16 sm:py-24">
          <div className="num text-5xl sm:text-6xl" data-testid="z-problem" aria-live="off">
            {p.a} {OP_SYMBOL[p.op]} {p.b}
          </div>
          <input
            ref={inputRef}
            data-testid="z-input"
            aria-label="Answer"
            className="num mt-8 w-40 border-b border-line bg-transparent py-2 text-center text-4xl outline-none focus:border-fg-3 focus-visible:outline-none"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            value={value}
            onChange={(e) => onInput(e.target.value)}
            onBlur={() => phase === 'play' && setTimeout(() => inputRef.current?.focus(), 0)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                savedRef.current = true // abandoned games are not saved
                setPhase('setup')
                setGame(null)
              }
            }}
          />
        </div>
      ) : (
        <div className="flex flex-col items-center py-16" data-testid="z-done">
          <div className="label">Score</div>
          <div className="num mt-2 text-7xl">
            {result?.score ?? game.score}
            <PB show={!!result?.pb} />
          </div>
          {result && result.prevPb > 0 && <div className="num mt-2 text-sm text-fg-3">best {Math.max(result.prevPb, result.score)}</div>}
          <div className="mt-8 flex gap-2">
            <button className="btn btn-on" onClick={start} autoFocus>Again</button>
            <button className="btn" onClick={() => { setPhase('setup'); setGame(null) }}>Settings</button>
          </div>
          <p className="mt-3 text-xs text-fg-3">Enter to play again.</p>
        </div>
      )}
    </div>
  )
}

function DrillHeader({ families }: { families: string[] }) {
  return (
    <div className="mb-4 text-sm text-fg-2" data-testid="drill-header">
      <span className="label mr-2">Drilling</span>
      {families.length ? families.map(familyLabel).join(', ') : 'not enough data yet, standard mix'}
    </div>
  )
}

function Range({ v, onChange, label }: { v: [number, number]; onChange: (v: [number, number]) => void; label: string }) {
  const n = (x: string) => (x === '' ? NaN : Number(x))
  return (
    <span className="inline-flex items-center gap-1">
      <span className="sr-only">{label}</span>(
      <input aria-label={`${label} min`} className="field num w-14 text-center" inputMode="numeric" value={Number.isNaN(v[0]) ? '' : v[0]} onChange={(e) => onChange([n(e.target.value), v[1]])} />
      to
      <input aria-label={`${label} max`} className="field num w-14 text-center" inputMode="numeric" value={Number.isNaN(v[1]) ? '' : v[1]} onChange={(e) => onChange([v[0], n(e.target.value)])} />)
    </span>
  )
}

function OpRow({ k, label, s, update, children }: { k: 'add' | 'sub' | 'mul' | 'div'; label: string; s: ZSettings; update: (p: Partial<ZSettings>) => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <input id={`op-${k}`} type="checkbox" checked={s[k]} onChange={(e) => update({ [k]: e.target.checked } as Partial<ZSettings>)} className="accent-[var(--accent)]" />
      <label htmlFor={`op-${k}`} className="w-28 text-fg">{label}</label>
      <span className="flex flex-wrap items-center gap-2 text-fg-2">{children}</span>
    </div>
  )
}

function SettingsPanel({ s, update }: { s: ZSettings; update: (p: Partial<ZSettings>) => void }) {
  return (
    <div className="card divide-y divide-line px-5">
      <OpRow s={s} update={update} k="add" label="Addition">
        <Range label="Addition left" v={s.addA} onChange={(addA) => update({ addA })} /> + <Range label="Addition right" v={s.addB} onChange={(addB) => update({ addB })} />
      </OpRow>
      <OpRow s={s} update={update} k="sub" label="Subtraction">Addition problems in reverse.</OpRow>
      <OpRow s={s} update={update} k="mul" label="Multiplication">
        <Range label="Multiplication left" v={s.mulA} onChange={(mulA) => update({ mulA })} /> {'×'} <Range label="Multiplication right" v={s.mulB} onChange={(mulB) => update({ mulB })} />
      </OpRow>
      <OpRow s={s} update={update} k="div" label="Division">Multiplication problems in reverse.</OpRow>
      <div className="flex flex-wrap items-center gap-3 py-3 text-sm">
        <span className="w-28 pl-7 text-fg">Duration</span>
        <Chips options={DURATIONS} value={s.duration} onChange={(duration) => update({ duration })} fmt={(d) => `${d}s`} />
      </div>
      <div className="py-3 pl-7 text-xs text-fg-3">
        Defaults match arithmetic.zetamac.com. Only 120 s standard games count toward score stats.{' '}
        <button className="underline-offset-2 hover:underline" onClick={() => update(DEFAULT_SETTINGS)}>Reset</button>
      </div>
    </div>
  )
}
