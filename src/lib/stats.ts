import type { Track, TermConfig } from './config'
import { dailyTargetHours } from './config'
import type { DayKey } from './day'
import { addDays, dayDiff, daysBetween, localParts, weekStart } from './day'
import type { GameRec, LeetRec, LogRec, MilestoneRec, OutreachRec, ProbRec } from './db'

export interface AppData {
  logs: LogRec[]
  games: GameRec[]
  leetcode: LeetRec[]
  probability: ProbRec[]
  outreach: OutreachRec[]
  milestones: MilestoneRec[]
}

export const EMPTY: AppData = { logs: [], games: [], leetcode: [], probability: [], outreach: [], milestones: [] }

// ---------- hours ----------

export function minutesByDay(logs: LogRec[], trackId?: string): Map<DayKey, number> {
  const m = new Map<DayKey, number>()
  for (const l of logs) if (!l.deleted && (!trackId || l.trackId === trackId)) m.set(l.day, (m.get(l.day) ?? 0) + l.minutes)
  return m
}

export function minutesOn(logs: LogRec[], day: DayKey, trackId?: string): number {
  let s = 0
  for (const l of logs) if (!l.deleted && l.day === day && (!trackId || l.trackId === trackId)) s += l.minutes
  return s
}

export function sumRange(m: Map<DayKey, number>, from: DayKey, to: DayKey): number {
  let s = 0
  for (const [k, v] of m) if (k >= from && k <= to) s += v
  return s
}

export interface Streaks {
  current: number
  longest: number
}

/** A day counts when its total >= minHours. An unfinished today does not break the current streak. */
export function streaks(byDay: Map<DayKey, number>, minHours: number, today: DayKey): Streaks {
  const ok = (k: DayKey) => (byDay.get(k) ?? 0) >= minHours * 60
  let current = 0
  let k = ok(today) ? today : addDays(today, -1)
  while (ok(k)) {
    current++
    k = addDays(k, -1)
  }
  const days = [...byDay.keys()].filter((d) => d <= today).sort()
  let longest = 0
  let run = 0
  let prev: DayKey | null = null
  for (const d of days) {
    if (!ok(d)) {
      run = 0
      prev = d
      continue
    }
    run = prev && dayDiff(prev, d) === 1 && run > 0 ? run + 1 : 1
    longest = Math.max(longest, run)
    prev = d
  }
  return { current, longest: Math.max(longest, current) }
}

/** Today's completion across tracks: each track's minutes capped at its target, over total target. */
export function todayCompletion(c: TermConfig, logs: LogRec[], today: DayKey) {
  let target = 0
  let done = 0
  let left = 0
  let tracksLeft = 0
  for (const t of c.tracks) {
    const tgt = dailyTargetHours(t, today) * 60
    if (tgt <= 0) continue
    const m = minutesOn(logs, today, t.id)
    target += tgt
    done += Math.min(m, tgt)
    if (m < tgt) {
      left += tgt - m
      tracksLeft++
    }
  }
  return { target, done, left, tracksLeft, ratio: target ? done / target : 0 }
}

export function termTargetMinutes(t: Track, c: TermConfig): number {
  return daysBetween(c.start, c.end).reduce((s, d) => s + dailyTargetHours(t, d) * 60, 0)
}

// ---------- zetamac ----------

export const ZETAMAC_STANDARD = (g: GameRec) => g.mode === 'standard' && g.durationS === 120 && !g.deleted

export function zetamacSeries(games: GameRec[]) {
  const gs = games.filter(ZETAMAC_STANDARD).sort((a, b) => a.ts - b.ts)
  const base = gs.length >= 3 ? (gs[0].score + gs[1].score + gs[2].score) / 3 : null
  const pts = gs.map((g, i) => {
    const w = gs.slice(Math.max(0, i - 6), i + 1)
    return { i, ts: g.ts, day: g.day, score: g.score, avg7: w.reduce((s, x) => s + x.score, 0) / w.length }
  })
  const pb = gs.reduce((m, g) => Math.max(m, g.score), 0)
  const last7 = gs.slice(-7)
  const avg7 = last7.length ? last7.reduce((s, g) => s + g.score, 0) / last7.length : null
  return { games: gs, baseline: base, points: pts, pb, avg7, delta: base != null && avg7 != null ? avg7 - base : null }
}

// ---------- units ----------

export interface Units {
  done: number
  target: number | null
  byDay: Map<DayKey, number>
}

function inc(m: Map<DayKey, number>, k: DayKey | undefined, n = 1) {
  if (k) m.set(k, (m.get(k) ?? 0) + n)
}

export function unitsFor(t: Track, d: AppData): Units {
  const byDay = new Map<DayKey, number>()
  switch (t.kind) {
    case 'leetcode': {
      const solved = d.leetcode.filter((r) => !r.deleted && r.status !== 'todo')
      solved.forEach((r) => inc(byDay, r.date))
      return { done: solved.length, target: t.unitTarget, byDay }
    }
    case 'probability': {
      const ps = d.probability.filter((r) => !r.deleted)
      ps.forEach((r) => inc(byDay, r.day))
      return { done: ps.length, target: t.unitTarget, byDay }
    }
    case 'outreach': {
      const os = d.outreach.filter((r) => !r.deleted)
      os.forEach((r) => inc(byDay, r.date))
      return { done: os.length, target: t.unitTarget, byDay }
    }
    case 'milestones': {
      const ms = d.milestones.filter((m) => !m.deleted && m.trackId === t.id)
      const done = ms.filter((m) => m.done)
      done.forEach((m) => inc(byDay, m.doneDay))
      return { done: done.length, target: t.unitTarget ?? ms.length, byDay }
    }
    case 'zetamac': {
      const z = zetamacSeries(d.games)
      const gain = z.delta != null ? Math.max(0, Math.round(z.delta * 10) / 10) : 0
      return { done: gain, target: t.unitTarget, byDay }
    }
    default:
      return { done: sumRange(minutesByDay(d.logs, t.id), '0000', '9999') / 60, target: t.unitTarget, byDay }
  }
}

export interface Pace {
  done: number
  target: number
  daysLeft: number
  needPerDay: number
  expected: number
  behind: number // positive = behind, negative = ahead
}

/** Linear pace from term start. daysLeft counts today. */
export function pace(done: number, target: number, today: DayKey, start: DayKey, end: DayKey): Pace {
  const total = dayDiff(start, end) + 1
  const elapsed = Math.min(total, Math.max(0, dayDiff(start, today))) // full days before today
  const daysLeft = Math.max(0, dayDiff(today, end) + 1)
  const expected = (target * elapsed) / total
  const needPerDay = daysLeft ? Math.max(0, target - done) / daysLeft : 0
  return { done, target, daysLeft, needPerDay, expected, behind: Math.round(expected - done) }
}

export function paceLine(name: string, p: Pace): string {
  const head = `${name} ${fmtUnit(p.done)}/${fmtUnit(p.target)}`
  if (p.done >= p.target) return `${head}, complete.`
  const need = `need ${p.needPerDay.toFixed(1)}/day for ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'}`
  const b = p.behind > 0 ? ` Behind by ${p.behind}.` : p.behind < 0 ? ` Ahead by ${-p.behind}.` : ' On pace.'
  return `${head}, ${need}.${b}`
}

const fmtUnit = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1))

/** At the trailing 7-day rate, projected completion fraction at term end. */
export function projection(u: Units, target: number, today: DayKey, end: DayKey): number {
  if (!target) return 0
  const from = addDays(today, -6)
  const rate = sumRange(u.byDay, from, today) / 7
  const left = Math.max(0, dayDiff(today, end))
  return Math.min(1, (u.done + rate * left) / target)
}

export function hoursProjection(byDay: Map<DayKey, number>, targetMin: number, today: DayKey, start: DayKey, end: DayKey): number {
  if (!targetMin) return 0
  const done = sumRange(byDay, start, today)
  const rate = sumRange(byDay, addDays(today, -6), today) / 7
  return Math.min(1, (done + rate * Math.max(0, dayDiff(today, end))) / targetMin)
}

// ---------- distributions ----------

/** Minutes per local hour of day, spreading each log backward from its end timestamp. */
export function timeOfDay(logs: LogRec[]): number[] {
  const h = new Array(24).fill(0)
  for (const l of logs) {
    if (l.deleted) continue
    let remaining = l.minutes
    let t = l.ts
    while (remaining > 0) {
      const p = localParts(t - 1)
      const inHour = p.min + 1
      const take = Math.min(remaining, inHour)
      h[p.h] += take
      remaining -= take
      t -= take * 60000
    }
  }
  return h
}

export function weekTotals(byDay: Map<DayKey, number>, today: DayKey) {
  const ws = weekStart(today)
  const thisWeek = sumRange(byDay, ws, addDays(ws, 6))
  const lastWeek = sumRange(byDay, addDays(ws, -7), addDays(ws, -1))
  return { thisWeek, lastWeek }
}

export function bestWeek(byDay: Map<DayKey, number>, excludeWeekOf?: DayKey): number {
  const w = new Map<DayKey, number>()
  for (const [k, v] of byDay) {
    const s = weekStart(k)
    if (excludeWeekOf && s === weekStart(excludeWeekOf)) continue
    w.set(s, (w.get(s) ?? 0) + v)
  }
  return Math.max(0, ...w.values())
}

// ---------- insight ----------

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Data-driven one-liners. Each requires a minimum sample; returns [] when nothing is supported. */
export function insights(d: AppData, c: TermConfig, today: DayKey): string[] {
  const out: string[] = []
  const gs = d.games.filter(ZETAMAC_STANDARD)
  const am = gs.filter((g) => localParts(g.ts).h < 12).map((g) => g.score)
  const pm = gs.filter((g) => localParts(g.ts).h >= 12).map((g) => g.score)
  if (am.length >= 3 && pm.length >= 3) {
    const diff = mean(am) - mean(pm)
    if (Math.abs(diff) >= 1) out.push(`Your Zetamac avg is ${Math.abs(diff).toFixed(0)} points ${diff > 0 ? 'higher' : 'lower'} in sessions before noon.`)
  }
  const byDay = minutesByDay(d.logs)
  const past = [...byDay.entries()].filter(([k]) => k < today)
  if (past.length >= 5) {
    const tod = timeOfDay(d.logs.filter((l) => l.day < today))
    const total = tod.reduce((a, b) => a + b, 0)
    let best = 0
    let bestH = 0
    for (let h = 0; h < 24; h++) {
      const w = tod[h] + tod[(h + 1) % 24] + tod[(h + 2) % 24]
      if (w > best) {
        best = w
        bestH = h
      }
    }
    if (total > 0) out.push(`${Math.round((best / total) * 100)}% of your logged time falls between ${bestH}:00 and ${(bestH + 3) % 24}:00.`)
    const wk = past.filter(([k]) => { const w = new Date(k + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6 }).map(([, v]) => v)
    const wd = past.filter(([k]) => { const w = new Date(k + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6 }).map(([, v]) => v)
    if (wk.length >= 2 && wd.length >= 3) {
      const diff = (mean(wd) - mean(wk)) / 60
      if (Math.abs(diff) >= 0.5) out.push(`You log ${Math.abs(diff).toFixed(1)}h more per day on ${diff > 0 ? 'weekdays' : 'weekends'}.`)
    }
  }
  if (past.length >= 7) {
    const ratios = c.tracks
      .map((t) => {
        const tgt = daysBetween(addDays(today, -7), addDays(today, -1)).reduce((s, k) => s + dailyTargetHours(t, k) * 60, 0)
        const got = sumRange(minutesByDay(d.logs, t.id), addDays(today, -7), addDays(today, -1))
        return { t, r: tgt ? got / tgt : NaN }
      })
      .filter((x) => !Number.isNaN(x.r))
      .sort((a, b) => a.r - b.r)
    if (ratios.length >= 2) {
      const lo = ratios[0]
      out.push(`Last 7 days, ${lo.t.name} got ${Math.round(lo.r * 100)}% of its target hours, the lowest of any track.`)
    }
  }
  return out
}

export function insightFor(list: string[], today: DayKey): string | null {
  if (!list.length) return null
  const n = Math.abs(dayDiff('2000-01-01', today))
  return list[n % list.length]
}
