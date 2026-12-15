import { lazy, Suspense, useCallback, useEffect } from 'react'
import { seedMilestones, setBoundary } from './lib/actions'
import { validateConfig, type TermConfig } from './lib/config'
import { kvGet } from './lib/db'
import { dirtyCount, getSyncSettings, syncNow } from './lib/sync'
import { QuickLog, UndoToast } from './components/QuickLog'
import { SyncDot } from './components/SyncDot'
import { CommandPalette } from './components/CommandPalette'
import Dashboard from './screens/Dashboard'
import { SCREENS, useUI, type Screen } from './store'

const Zetamac = lazy(() => import('./screens/Zetamac'))
const Tracks = lazy(() => import('./screens/Tracks'))
const Stats = lazy(() => import('./screens/Stats'))
const Review = lazy(() => import('./screens/Review'))
const Settings = lazy(() => import('./screens/Settings'))

const LABEL: Record<Screen, string> = { dashboard: 'Today', zetamac: 'Zetamac', tracks: 'Tracks', stats: 'Stats', review: 'Review', settings: 'Settings' }

export function applyConfig(c: TermConfig) {
  setBoundary(c.dayBoundaryHour)
  document.documentElement.style.setProperty('--accent', c.accent)
  localStorage.setItem('lockin-accent', c.accent)
  useUI.getState().setConfig(c)
}

let syncing = false
export async function runSync() {
  const { setSync, config } = useUI.getState()
  if (!(await getSyncSettings())) return setSync({ state: 'off' })
  if (syncing) return
  if (!navigator.onLine) return setSync({ state: 'pending', detail: 'Offline. Will retry.' })
  syncing = true
  try {
    await syncNow(config)
    const n = await dirtyCount()
    setSync({ state: n ? 'pending' : 'synced', detail: `Last sync ${new Date().toLocaleTimeString()}` })
  } catch (e) {
    setSync({ state: 'error', detail: String((e as Error).message ?? e) })
  } finally {
    syncing = false
  }
}

export default function App() {
  const { screen, go, openLog, setPalette, logOpen, paletteOpen, playing } = useUI()

  useEffect(() => {
    ;(async () => {
      const c = await kvGet<TermConfig | null>('config', null)
      if (c && validateConfig(c)) applyConfig(c)
      await seedMilestones(useUI.getState().config)
      runSync()
    })()
    const t = setInterval(runSync, 10 * 60 * 1000)
    const online = () => runSync()
    window.addEventListener('online', online)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', online)
    }
  }, [])

  // reflect pending writes on the dot quickly
  useEffect(() => {
    const t = setInterval(async () => {
      const s = useUI.getState().sync
      if (s.state === 'synced' && (await dirtyCount()) > 0) useUI.getState().setSync({ state: 'pending', detail: 'Changes waiting to sync.' })
    }, 3000)
    return () => clearInterval(t)
  }, [])

  const startZetamac = useCallback(() => {
    sessionStorage.setItem('lockin-autostart', '1')
    if (screen === 'zetamac') go('dashboard')
    setTimeout(() => go('zetamac', 'play'), 0)
  }, [screen, go])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(!paletteOpen)
        return
      }
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return
      if (logOpen || paletteOpen || playing) return
      const k = e.key.toLowerCase()
      if (k === 'l') { e.preventDefault(); openLog() }
      else if (k === 'z') { e.preventDefault(); startZetamac() }
      else if (/^[1-6]$/.test(k)) go(SCREENS[Number(k) - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [logOpen, paletteOpen, playing, openLog, go, setPalette, startZetamac])

  return (
    <div className="mx-auto min-h-dvh max-w-[720px] px-4 pb-28 pt-[max(16px,env(safe-area-inset-top))] sm:px-6 sm:pb-16">
      <header className={`mb-8 flex items-center justify-between ${playing ? 'opacity-30' : ''}`}>
        <nav className="-ml-2 flex gap-1 overflow-x-auto text-sm" aria-label="Screens">
          {SCREENS.map((s, i) => (
            <button key={s} onClick={() => go(s)} className={`rounded-md px-2 py-1 ${screen === s ? 'text-fg' : 'text-fg-3 hover:text-fg-2'}`} aria-current={screen === s ? 'page' : undefined} title={`${LABEL[s]} (${i + 1})`}>
              {LABEL[s]}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <button className="hidden rounded-md px-2 py-1 text-sm text-fg-3 hover:text-fg-2 sm:block" onClick={() => openLog()} title="Log (L)">Log</button>
          <SyncDot onSync={runSync} />
        </div>
      </header>
      <main>
        <Suspense fallback={<div className="h-64" />}>
          {screen === 'dashboard' && <Dashboard />}
          {screen === 'zetamac' && <Zetamac />}
          {screen === 'tracks' && <Tracks />}
          {screen === 'stats' && <Stats />}
          {screen === 'review' && <Review />}
          {screen === 'settings' && <Settings />}
        </Suspense>
      </main>
      {!playing && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:hidden">
          <div className="mx-auto flex max-w-[720px] gap-2">
            <button className="btn btn-on flex-1 py-2.5" onClick={() => openLog()} data-testid="quicklog-bar">Log time</button>
            <button className="btn py-2.5" onClick={startZetamac}>Zetamac</button>
          </div>
        </div>
      )}
      <QuickLog />
      <UndoToast />
      <CommandPalette startZetamac={startZetamac} />
    </div>
  )
}
