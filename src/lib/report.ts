import type { TermConfig } from './config'
import { dailyTargetHours } from './config'
import { addDays, daysBetween, isoWeek, type DayKey } from './day'
import { minutesByDay, pace, sumRange, unitsFor, zetamacSeries, type AppData } from './stats'
import { weakness, type Obs } from './weakness'
import { familyLabel } from './zetamac'

export interface WeekSummary {
  week: string
  from: DayKey
  to: DayKey
  rows: { name: string; hours: number; target: number; pct: number; units: string }[]
  total: { hours: number; target: number }
  zetamac: { games: number; avg: number | null; prevAvg: number | null; best: number | null }
  weakest: { family: string; latency: number; score: number }[]
  behind: { name: string; behind: number; needPerDay: number }[]
}

/** Summary of the ISO week starting Monday `from`, evaluated as of `asOf` (default: Sunday of that week). */
export function weekSummary(c: TermConfig, d: AppData, from: DayKey, asOf: DayKey = addDays(from, 6)): WeekSummary {
  const to = addDays(from, 6)
  const days = daysBetween(from, to)
  const rows = c.tracks.map((t) => {
    const hours = sumRange(minutesByDay(d.logs, t.id), from, to) / 60
    const target = days.reduce((s, k) => s + dailyTargetHours(t, k), 0)
    const u = unitsFor(t, d)
    return { name: t.name, hours, target, pct: target ? hours / target : hours > 0 ? 1 : 0, units: u.target ? `${fmt(u.done)}/${fmt(u.target)}` : '-' }
  })
  const std = zetamacSeries(d.games).games
  const inWeek = std.filter((g) => g.day >= from && g.day <= to)
  const prev = std.filter((g) => g.day >= addDays(from, -7) && g.day < from)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
  const obs: Obs[] = []
  for (const g of d.games) if (g.day <= to) for (const p of g.problems) obs.push({ family: p.family, ms: p.ms, wrong: p.wrong, day: g.day })
  const weakest = weakness(obs, to).slice(0, 5).map((s) => ({ family: familyLabel(s.family), latency: s.latency, score: s.score }))
  const behind = c.tracks
    .map((t) => {
      const u = unitsFor(t, d)
      if (!u.target) return null
      const p = pace(u.done, u.target, asOf, c.start, c.end)
      return p.behind > 0 ? { name: t.name, behind: p.behind, needPerDay: p.needPerDay } : null
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
  return {
    week: isoWeek(from), from, to, rows,
    total: { hours: rows.reduce((s, r) => s + r.hours, 0), target: rows.reduce((s, r) => s + r.target, 0) },
    zetamac: { games: inWeek.length, avg: avg(inWeek.map((g) => g.score)), prevAvg: avg(prev.map((g) => g.score)), best: inWeek.length ? Math.max(...inWeek.map((g) => g.score)) : null },
    weakest, behind,
  }
}

const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1))
const f1 = (x: number | null) => (x == null ? '-' : x.toFixed(1))

export function toMarkdown(s: WeekSummary, review?: { worked: string; didnt: string; change: string }): string {
  const L: string[] = []
  L.push(`# Week ${s.week} (${s.from} to ${s.to})`, '')
  L.push('## Hours per track', '', '| Track | Hours | Target | Completion | Units |', '|---|---:|---:|---:|---:|')
  for (const r of s.rows) L.push(`| ${r.name} | ${r.hours.toFixed(1)} | ${r.target.toFixed(1)} | ${Math.round(r.pct * 100)}% | ${r.units} |`)
  L.push(`| Total | ${s.total.hours.toFixed(1)} | ${s.total.target.toFixed(1)} | ${s.total.target ? Math.round((s.total.hours / s.total.target) * 100) : 0}% | |`, '')
  L.push('## Zetamac', '', '| Games | Avg | Prev week avg | Best |', '|---:|---:|---:|---:|')
  L.push(`| ${s.zetamac.games} | ${f1(s.zetamac.avg)} | ${f1(s.zetamac.prevAvg)} | ${s.zetamac.best ?? '-'} |`, '')
  L.push('## Weakest fact families', '')
  if (s.weakest.length) {
    L.push('| Family | Latency (ms) | Weakness |', '|---|---:|---:|')
    for (const w of s.weakest) L.push(`| ${w.family} | ${Math.round(w.latency)} | ${w.score.toFixed(2)} |`)
  } else L.push('Not enough data.')
  L.push('', '## Behind pace', '')
  if (s.behind.length) {
    L.push('| Track | Behind by | Needed per day |', '|---|---:|---:|')
    for (const b of s.behind) L.push(`| ${b.name} | ${b.behind} | ${b.needPerDay.toFixed(1)} |`)
  } else L.push('No track behind pace.')
  if (review && (review.worked || review.didnt || review.change)) {
    L.push('', '## Review', '', `- Worked: ${review.worked || '-'}`, `- Did not work: ${review.didnt || '-'}`, `- One change: ${review.change || '-'}`)
  }
  return L.join('\n') + '\n'
}
