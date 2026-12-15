import type { TermConfig, Track } from './config'
import { dailyTargetHours } from './config'
import { businessDaysBetween, type DayKey } from './day'
import type { OutreachRec } from './db'
import { minutesOn, type AppData } from './stats'
import { drillFamilies, weakness, type Obs } from './weakness'
import { familyLabel } from './zetamac'

export function followUps(rows: OutreachRec[], today: DayKey): OutreachRec[] {
  return rows.filter((r) => !r.deleted && r.status === 'sent' && !r.followedUp && businessDaysBetween(r.date, today) >= 5)
}

export function zetamacPlan(c: TermConfig, d: AppData, today: DayKey): string | null {
  const t = c.tracks.find((x) => x.kind === 'zetamac')
  if (!t) return null
  const target = dailyTargetHours(t, today) * 60
  if (!target) return null
  const done = minutesOn(d.logs, today, t.id)
  const sessions = Math.ceil(Math.max(0, target - done) / 2)
  if (!sessions) return 'Today: mental math done.'
  const obs: Obs[] = []
  for (const g of d.games) for (const p of g.problems) obs.push({ family: p.family, ms: p.ms, wrong: p.wrong, day: g.day })
  const fams = drillFamilies(weakness(obs, today))
  if (!fams.length) return `Today: ${sessions} game${sessions === 1 ? '' : 's'}.`
  const drills = Math.max(1, Math.round(sessions * 0.4))
  const games = sessions - drills
  const parts = [games ? `${games} game${games === 1 ? '' : 's'}` : null, `${drills} drill${drills === 1 ? '' : 's'}`].filter(Boolean)
  return `Today: ${parts.join(' + ')} (${fams.slice(0, 3).map((f) => familyLabel(f.family)).join(', ')}).`
}

export function trackTodayMinutes(t: Track, d: AppData, today: DayKey) {
  return { done: minutesOn(d.logs, today, t.id), target: dailyTargetHours(t, today) * 60 }
}
