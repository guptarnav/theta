import { lazy, Suspense, useCallback, useEffect } from 'react'
import { seedMilestones, setBoundary, today } from './lib/actions'
import { liveQuery } from 'dexie'
import { db } from './lib/db'
import { socialConfig } from './lib/social-config'
import { validateConfig, type TermConfig } from './lib/config'
import { kvGet, migrateLegacy } from './lib/db'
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
const Friends = lazy(() => import('./screens/Friends'))

const LABEL: Record<Screen, string> = { dashboard: 'Today', tracks: 'Tracks', zetamac: 'Zetamac', friends: 'Friends', stats: 'Stats', review: 'Review', settings: 'Settings' }
const TABS: Screen[] = ['dashboard', 'tracks', 'zetamac', 'friends', 'stats']

// Publish daily totals to the leaderboard a few seconds after data changes.
let pubTimer: ReturnType<typeof setTimeout> | undefined
export function schedulePublish(delay = 8000) {
  if (!socialConfig()) return
  clearTimeout(pubTimer)
  pubTimer = setTimeout(() => {
    import('./lib/social').then((s) => s.publish(useUI.getState().config, today())).catch(() => {})
  }, delay)
}

export function applyConfig(c: TermConfig) {
  setBoundary(c.dayBoundaryHour)
  document.documentElement.style.setProperty('--accent', c.accent)
  localStorage.setItem('theta-accent', c.accent)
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
      await migrateLegacy().catch((e) => console.error('migration', e))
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

  useEffect(() => {
    const sub = liveQuery(() => Promise.all([db.logs.orderBy('updatedAt').last(), db.games.orderBy('updatedAt').last()])).subscribe({ next: () => schedulePublish() })
    return () => sub.unsubscribe()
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
    sessionStorage.setItem('theta-autostart', '1')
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
      else if (/^[1-7]$/.test(k)) go(SCREENS[Number(k) - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [logOpen, paletteOpen, playing, openLog, go, setPalette, startZetamac])

  return (
    <div className="mx-auto min-h-dvh max-w-[720px] px-4 pb-32 pt-[max(16px,env(safe-area-inset-top))] sm:px-6 sm:pb-16">
      <header className={`mb-6 flex items-center justify-between transition-opacity ${playing ? 'opacity-30' : ''}`}>
        <nav className="hidden gap-1 rounded-full bg-surface p-1 text-sm sm:flex" aria-label="Screens">
          {TABS.concat('review').map((s) => (
            <button key={s} onClick={() => go(s)} className={`rounded-full px-3.5 py-1.5 transition-colors ${screen === s ? 'bg-surface-3 text-fg' : 'text-fg-3 hover:text-fg-2'}`} aria-current={screen === s ? 'page' : undefined} title={`${LABEL[s]} (${SCREENS.indexOf(s) + 1})`}>
              {LABEL[s]}
            </button>
          ))}
        </nav>
        <span className="text-lg font-semibold tracking-tight sm:hidden">theta</span>
        <div className="flex items-center gap-1">
          <button className="hidden rounded-full px-3 py-1.5 text-sm text-fg-3 hover:bg-surface hover:text-fg-2 sm:block" onClick={() => openLog()} title="Log (L)">Log</button>
          <button className={`rounded-full px-3 py-1.5 text-sm hover:bg-surface ${screen === 'settings' ? 'text-fg' : 'text-fg-3 hover:text-fg-2'}`} onClick={() => go('settings')} aria-label="Settings" title="Settings (7)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          </button>
          <SyncDot onSync={runSync} />
        </div>
      </header>
      <main>
        <Suspense fallback={<div className="h-64" />}>
          {screen === 'dashboard' && <Dashboard />}
          {screen === 'zetamac' && <Zetamac />}
          {screen === 'tracks' && <Tracks />}
          {screen === 'friends' && <Friends />}
          {screen === 'stats' && <Stats />}
          {screen === 'review' && <Review />}
          {screen === 'settings' && <Settings />}
        </Suspense>
      </main>
      {!playing && (
        <nav className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(12px,env(safe-area-inset-bottom))] sm:hidden" aria-label="Tabs">
          <div className="mx-auto flex max-w-[420px] items-center gap-0 rounded-full border border-line bg-surface/90 p-1 backdrop-blur-xl">
            {TABS.map((s) => (
              <button key={s} onClick={() => go(s)} className={`min-w-0 flex-1 truncate rounded-full px-0 py-2.5 text-[12px] tracking-tight transition-colors ${screen === s ? 'bg-surface-3 font-medium text-fg' : 'text-fg-3'}`} aria-current={screen === s ? 'page' : undefined}>
                {s === 'zetamac' ? 'Math' : LABEL[s]}
              </button>
            ))}
            <button onClick={() => openLog()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg" aria-label="Log time" data-testid="quicklog-bar">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--bg)" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </div>
        </nav>
      )}
      <QuickLog />
      <UndoToast />
      <CommandPalette startZetamac={startZetamac} />
    </div>
  )
}
