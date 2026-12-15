import type { Track } from './config'
import { dailyTargetHours } from './config'
import type { DayKey } from './day'

const KEY = 'lockin-default-mins'

/** The one-tap amount for a track: the last amount logged to it, else about half its daily target. */
export function defaultMinutes(t: Track, day: DayKey): number {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? '{}')[t.id]
    if (typeof m === 'number' && m > 0) return m
  } catch {
    /* ignore */
  }
  const target = dailyTargetHours(t, day) * 60
  return target ? Math.min(60, Math.max(15, Math.round(target / 2 / 15) * 15)) : 30
}

export function rememberMinutes(trackId: string, m: number) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    all[trackId] = m
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

export function fmtShort(min: number): string {
  const m = Math.round(min)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`
}
