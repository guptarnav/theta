import type { DayKey } from './day'
import { dayDiff } from './day'

/**
 * Weakness model.
 *
 * For each solved problem p in family f, with age a_p in days (relative to today):
 *   w_p = 0.5 ^ (a_p / 5)                                  (half-life 5 days)
 *   L_f = sum(w_p * ln(ms_p)) / sum(w_p)                    (recency-weighted mean log latency)
 *   E_f = sum(w_p * [wrong_p > 0]) / sum(w_p)               (recency-weighted error rate)
 * Across families with effective sample size sum(w_p) >= MIN_WEIGHT:
 *   zL_f = (L_f - mean(L)) / sd(L),  zE_f = (E_f - mean(E)) / sd(E)   (sd = 0 -> z = 0)
 *   W_f  = 0.7 * zL_f + 0.3 * zE_f
 * A family is weak when W_f > WEAK_THRESHOLD and it has not graduated.
 * Graduation: on 3 separate days (counted since the last day it failed), the family's
 * median latency was <= 1.2x the overall median latency of that day. A day where the
 * ratio exceeds 1.2 resets the count.
 */
export const HALF_LIFE_DAYS = 5
export const MIN_WEIGHT = 3
export const WEAK_THRESHOLD = 0.5
export const GRAD_RATIO = 1.2
export const GRAD_DAYS = 3

export interface Obs {
  family: string
  ms: number
  wrong: number
  day: DayKey
}

export interface FamilyScore {
  family: string
  n: number
  weight: number
  latency: number // weighted geometric mean, ms
  errorRate: number
  zLatency: number
  zError: number
  score: number
  graduated: boolean
  weak: boolean
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function zs(xs: number[]): number[] {
  const n = xs.length
  if (n < 2) return xs.map(() => 0)
  const mu = xs.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / n)
  return xs.map((x) => (sd > 0 ? (x - mu) / sd : 0))
}

export function graduated(obs: Obs[], family: string): boolean {
  const byDay = new Map<DayKey, Obs[]>()
  for (const o of obs) {
    const a = byDay.get(o.day)
    if (a) a.push(o)
    else byDay.set(o.day, [o])
  }
  let count = 0
  for (const day of [...byDay.keys()].sort()) {
    const all = byDay.get(day)!
    const fam = all.filter((o) => o.family === family)
    if (!fam.length) continue
    const ratio = median(fam.map((o) => o.ms)) / median(all.map((o) => o.ms))
    if (ratio <= GRAD_RATIO) count++
    else count = 0
  }
  return count >= GRAD_DAYS
}

export function weakness(obs: Obs[], today: DayKey): FamilyScore[] {
  const acc = new Map<string, { w: number; l: number; e: number; n: number }>()
  for (const o of obs) {
    const age = Math.max(0, dayDiff(o.day, today))
    const w = Math.pow(0.5, age / HALF_LIFE_DAYS)
    const a = acc.get(o.family) ?? { w: 0, l: 0, e: 0, n: 0 }
    a.w += w
    a.l += w * Math.log(Math.max(1, o.ms))
    a.e += w * (o.wrong > 0 ? 1 : 0)
    a.n++
    acc.set(o.family, a)
  }
  const fams = [...acc.entries()].filter(([, a]) => a.w >= MIN_WEIGHT)
  const L = fams.map(([, a]) => a.l / a.w)
  const E = fams.map(([, a]) => a.e / a.w)
  const zL = zs(L)
  const zE = zs(E)
  return fams
    .map(([family, a], i) => {
      const score = 0.7 * zL[i] + 0.3 * zE[i]
      const grad = graduated(obs, family)
      return {
        family, n: a.n, weight: a.w, latency: Math.exp(L[i]), errorRate: E[i], zLatency: zL[i], zError: zE[i], score,
        graduated: grad, weak: score > WEAK_THRESHOLD && !grad,
      }
    })
    .sort((a, b) => b.score - a.score)
}

/** Families to drill: weak ones, else the top 3 by score once enough data exists. */
export function drillFamilies(scores: FamilyScore[]): { family: string; weight: number }[] {
  const weak = scores.filter((s) => s.weak)
  const pick = weak.length ? weak.slice(0, 6) : scores.filter((s) => s.score > 0).slice(0, 3)
  return pick.map((s) => ({ family: s.family, weight: Math.max(0.25, s.score) }))
}
