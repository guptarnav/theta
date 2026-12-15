import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, dailyTargetHours } from '../../src/lib/config'
import type { LogRec } from '../../src/lib/db'
import { followUps } from '../../src/lib/derive'
import { pace, paceLine, projection, streaks, timeOfDay, todayCompletion, type Units } from '../../src/lib/stats'

const m = (o: Record<string, number>) => new Map(Object.entries(o))

describe('streaks', () => {
  it('counts consecutive qualifying days; today pending does not break it', () => {
    const d = m({ '2026-12-15': 300, '2026-12-16': 250, '2026-12-17': 240, '2026-12-18': 60 })
    expect(streaks(d, 4, '2026-12-18')).toEqual({ current: 3, longest: 3 })
    expect(streaks(d, 4, '2026-12-19').current).toBe(0)
  })
  it('longest survives gaps', () => {
    const d = m({ '2026-12-15': 300, '2026-12-16': 300, '2026-12-17': 300, '2026-12-19': 300 })
    expect(streaks(d, 4, '2026-12-19')).toEqual({ current: 1, longest: 3 })
  })
  it('respects the configurable minimum', () => {
    const d = m({ '2026-12-15': 130, '2026-12-16': 130 })
    expect(streaks(d, 2, '2026-12-16').current).toBe(2)
    expect(streaks(d, 4, '2026-12-16').current).toBe(0)
  })
})

describe('pace', () => {
  it('matches the example format', () => {
    // 28-day term Dec 15..Jan 11; on Dec 27, 12 days elapsed, 16 days left including today
    const p = pace(23, 60, '2026-12-27', '2026-12-15', '2027-01-11')
    expect(p.daysLeft).toBe(16)
    expect(p.needPerDay).toBeCloseTo(37 / 16)
    expect(p.expected).toBeCloseTo((60 * 12) / 28)
    expect(p.behind).toBe(3)
    expect(paceLine('LeetCode', p)).toBe('LeetCode 23/60, need 2.3/day for 16 days. Behind by 3.')
  })
  it('reports ahead and complete', () => {
    expect(paceLine('X', pace(30, 60, '2026-12-20', '2026-12-15', '2027-01-11'))).toContain('Ahead by')
    expect(paceLine('X', pace(60, 60, '2026-12-20', '2026-12-15', '2027-01-11'))).toBe('X 60/60, complete.')
  })
  it('projects completion at the trailing 7-day rate', () => {
    const u: Units = { done: 20, target: 60, byDay: m({ '2026-12-21': 7, '2026-12-25': 7 }) }
    // rate 2/day, 10 days after today -> 20 + 20 = 40 of 60
    expect(projection(u, 60, '2026-12-27', '2027-01-06')).toBeCloseTo(40 / 60)
  })
})

describe('daily targets', () => {
  it('Java is 0 until Jan 5, then 1h', () => {
    const java = DEFAULT_CONFIG.tracks.find((t) => t.id === 'java')!
    expect(dailyTargetHours(java, '2027-01-04')).toBe(0)
    expect(dailyTargetHours(java, '2027-01-05')).toBe(1)
  })
  it('completion caps each track at its target and counts tracks left', () => {
    const log = (trackId: string, minutes: number): LogRec => ({ id: trackId, trackId, minutes, ts: 0, day: '2026-12-20', tz: 'UTC', source: 'manual', updatedAt: 0 })
    const c = todayCompletion(DEFAULT_CONFIG, [log('leetcode', 300), log('probability', 30)], '2026-12-20')
    expect(c.target).toBe((0.25 + 2 + 1.25 + 1.75 + 1) * 60)
    expect(c.done).toBe(120 + 30)
    expect(c.tracksLeft).toBe(4)
    expect(c.left).toBe(c.target - c.done)
  })
})

describe('outreach follow-up', () => {
  it('flags sent emails after 5 business days', () => {
    const r = { id: 'a', company: 'c', founder: 'f', date: '2026-12-18', status: 'sent' as const, updatedAt: 0 }
    expect(followUps([r], '2026-12-24')).toHaveLength(0)
    expect(followUps([r], '2026-12-25')).toHaveLength(1)
    expect(followUps([{ ...r, status: 'replied' }], '2026-12-30')).toHaveLength(0)
  })
})

describe('time of day', () => {
  it('spreads minutes backward from the end time', () => {
    const d = new Date(2026, 11, 20, 10, 30).getTime()
    const h = timeOfDay([{ id: 'x', trackId: 't', minutes: 90, ts: d, day: '2026-12-20', tz: '', source: 'manual', updatedAt: 0 }])
    expect(h[10]).toBe(30)
    expect(h[9]).toBe(60)
  })
})
