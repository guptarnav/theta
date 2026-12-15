/**
 * Day logic. A "day" is a calendar date in local time that ends at the configured
 * boundary hour (default 4:00), so work at 1:30 AM counts toward the previous date.
 * Each record stores the day key computed where and when it was written, so moving
 * from IST to ET never reassigns past work to a different day.
 */
export type DayKey = string // YYYY-MM-DD

export interface LocalParts {
  y: number
  m: number
  d: number
  h: number
  min: number
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()

export function localParts(ts: number, tz?: string): LocalParts {
  if (!tz) {
    const d = new Date(ts)
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), min: d.getMinutes() }
  }
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    })
    fmtCache.set(tz, f)
  }
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(ts)) if (p.type !== 'literal') o[p.type] = Number(p.value)
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, min: o.minute }
}

const pad = (n: number) => String(n).padStart(2, '0')
export const keyOf = (y: number, m: number, d: number): DayKey => `${y}-${pad(m)}-${pad(d)}`

export function parseKey(k: DayKey): number {
  const [y, m, d] = k.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function addDays(k: DayKey, n: number): DayKey {
  const t = new Date(parseKey(k) + n * 86400000)
  return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

export function dayDiff(a: DayKey, b: DayKey): number {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000)
}

export function dayKey(ts: number, boundaryHour = 4, tz?: string): DayKey {
  const p = localParts(ts, tz)
  const k = keyOf(p.y, p.m, p.d)
  return p.h < boundaryHour ? addDays(k, -1) : k
}

export function daysBetween(a: DayKey, b: DayKey): DayKey[] {
  const out: DayKey[] = []
  for (let k = a; k <= b; k = addDays(k, 1)) out.push(k)
  return out
}

/** 0 = Sunday */
export function weekday(k: DayKey): number {
  return new Date(parseKey(k)).getUTCDay()
}

/** ISO week key, e.g. 2026-W51 -> "2026-51". */
export function isoWeek(k: DayKey): string {
  const t = new Date(parseKey(k))
  const dow = (t.getUTCDay() + 6) % 7
  t.setUTCDate(t.getUTCDate() - dow + 3)
  const year = t.getUTCFullYear()
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7)
  return `${year}-${pad(week)}`
}

/** Monday of the ISO week containing k. */
export function weekStart(k: DayKey): DayKey {
  return addDays(k, -((weekday(k) + 6) % 7))
}

/** Business days strictly after a, up to and including b. */
export function businessDaysBetween(a: DayKey, b: DayKey): number {
  let n = 0
  for (let k = addDays(a, 1); k <= b; k = addDays(k, 1)) {
    const w = weekday(k)
    if (w !== 0 && w !== 6) n++
  }
  return n
}

export function currentTz(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min))
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h && r) return `${h}h ${r}m`
  if (h) return `${h}h`
  return `${r}m`
}

export function fmtHours(min: number, digits = 1): string {
  return (min / 60).toFixed(digits)
}
