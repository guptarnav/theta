import seed from '../../config/winter-2026.json'
import type { DayKey } from './day'

export type TrackKind = 'zetamac' | 'leetcode' | 'probability' | 'outreach' | 'milestones' | 'generic'

export interface Track {
  id: string
  name: string
  kind: TrackKind
  /** Unit target for the term. null means the target is the milestone checklist. */
  unitTarget: number | null
  unitLabel: string
  /** Daily hours schedule. Each entry applies from its date until the next entry. */
  daily: { from: DayKey; hours: number }[]
  githubRepo?: string
  milestones?: string[]
}

export interface TermConfig {
  id: string
  name: string
  start: DayKey
  end: DayKey
  timezone: string
  reportTimezone: string
  dayBoundaryHour: number
  streakMinHours: number
  accent: string
  tracks: Track[]
}

export const DEFAULT_CONFIG = seed as TermConfig

export function dailyTargetHours(t: Track, day: DayKey): number {
  let h = 0
  for (const e of [...t.daily].sort((a, b) => a.from.localeCompare(b.from))) if (e.from <= day) h = e.hours
  return h
}

export function totalTargetHours(c: TermConfig, day: DayKey): number {
  return c.tracks.reduce((s, t) => s + dailyTargetHours(t, day), 0)
}

export function validateConfig(c: unknown): c is TermConfig {
  if (!c || typeof c !== 'object') return false
  const o = c as TermConfig
  return (
    typeof o.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.start) && /^\d{4}-\d{2}-\d{2}$/.test(o.end) &&
    Array.isArray(o.tracks) && o.tracks.every((t) => typeof t.id === 'string' && Array.isArray(t.daily))
  )
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'track'
}
