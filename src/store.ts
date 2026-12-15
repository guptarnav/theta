import { create } from 'zustand'
import { DEFAULT_CONFIG, type TermConfig } from './lib/config'

export const SCREENS = ['dashboard', 'tracks', 'zetamac', 'friends', 'stats', 'review', 'settings'] as const
export type Screen = (typeof SCREENS)[number]

export type SyncState = 'off' | 'synced' | 'pending' | 'error'

interface UI {
  screen: Screen
  sub: string // screen-specific sub route, e.g. zetamac tab or track id
  go: (s: Screen, sub?: string) => void
  logOpen: boolean
  logTrack: string | null
  openLog: (trackId?: string | null) => void
  closeLog: () => void
  paletteOpen: boolean
  setPalette: (v: boolean) => void
  config: TermConfig
  setConfig: (c: TermConfig) => void
  sync: { state: SyncState; detail?: string }
  setSync: (s: { state: SyncState; detail?: string }) => void
  undo: { label: string; run: () => void; alt?: { label: string; run: () => void }; key: number } | null
  setUndo: (u: { label: string; run: () => void; alt?: { label: string; run: () => void } } | null) => void
  playing: boolean
  setPlaying: (v: boolean) => void
}

function parseHash(): { screen: Screen; sub: string } {
  const [s, sub = ''] = location.hash.replace(/^#\/?/, '').split('/')
  return { screen: (SCREENS as readonly string[]).includes(s) ? (s as Screen) : 'dashboard', sub }
}

export const useUI = create<UI>((set) => ({
  ...parseHash(),
  go: (screen, sub = '') => {
    const h = `#/${screen}${sub ? '/' + sub : ''}`
    if (location.hash !== h) history.replaceState(null, '', h)
    set({ screen, sub })
  },
  logOpen: false,
  logTrack: null,
  openLog: (trackId = null) => set({ logOpen: true, logTrack: trackId, undo: null }),
  closeLog: () => set({ logOpen: false }),
  paletteOpen: false,
  setPalette: (v) => set({ paletteOpen: v }),
  config: DEFAULT_CONFIG,
  setConfig: (c) => set({ config: c }),
  sync: { state: 'off' },
  setSync: (sync) => set({ sync }),
  undo: null,
  setUndo: (u) => set({ undo: u ? { ...u, key: Date.now() } : null }),
  playing: false,
  setPlaying: (v) => set({ playing: v }),
}))

if (typeof window !== 'undefined') window.addEventListener('hashchange', () => useUI.setState(parseHash()))
