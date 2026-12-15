import { describe, expect, it } from 'vitest'
import { addDays, businessDaysBetween, dayKey, isoWeek, weekStart } from '../../src/lib/day'
import { minutesByDay, streaks } from '../../src/lib/stats'
import type { LogRec } from '../../src/lib/db'

const IST = 'Asia/Kolkata'
const ET = 'America/New_York'

describe('day boundary', () => {
  it('counts work before 4:00 local toward the previous day', () => {
    expect(dayKey(Date.parse('2026-12-20T20:00:00Z'), 4, IST)).toBe('2026-12-20') // 01:30 IST on the 21st
    expect(dayKey(Date.parse('2026-12-20T22:29:00Z'), 4, IST)).toBe('2026-12-20') // 03:59 IST
    expect(dayKey(Date.parse('2026-12-20T22:30:00Z'), 4, IST)).toBe('2026-12-21') // 04:00 IST
  })

  it('respects the configured boundary hour', () => {
    expect(dayKey(Date.parse('2026-12-20T20:00:00Z'), 0, IST)).toBe('2026-12-21')
    expect(dayKey(Date.parse('2026-12-20T23:30:00Z'), 6, IST)).toBe('2026-12-20') // 05:00 IST
  })

  it('works in ET, including the month and year rollover', () => {
    expect(dayKey(Date.parse('2027-01-12T08:00:00Z'), 4, ET)).toBe('2027-01-11') // 03:00 ET
    expect(dayKey(Date.parse('2027-01-01T08:30:00Z'), 4, ET)).toBe('2026-12-31') // 03:30 ET on Jan 1
    expect(dayKey(Date.parse('2027-01-12T09:00:00Z'), 4, ET)).toBe('2027-01-12') // 04:00 ET
  })

  it('same instant maps to different days in IST and ET; stored day keys keep history stable', () => {
    const ts = Date.parse('2027-01-11T21:00:00Z') // 02:30 IST Jan 12, 16:00 ET Jan 11
    expect(dayKey(ts, 4, IST)).toBe('2027-01-11')
    expect(dayKey(ts, 4, ET)).toBe('2027-01-11')
    const ts2 = Date.parse('2027-01-12T00:00:00Z') // 05:30 IST Jan 12, 19:00 ET Jan 11
    expect(dayKey(ts2, 4, IST)).toBe('2027-01-12')
    expect(dayKey(ts2, 4, ET)).toBe('2027-01-11')
  })

  it('streak stays unbroken across the IST to ET move', () => {
    // Daily 5h sessions: Jan 8-11 logged in India (IST), Jan 12-13 in Atlanta (ET).
    const mk = (iso: string, tz: string): LogRec => {
      const ts = Date.parse(iso)
      return { id: iso, trackId: 't', minutes: 300, ts, day: dayKey(ts, 4, tz), tz, source: 'manual', updatedAt: ts }
    }
    const logs = [
      mk('2027-01-08T15:00:00Z', IST), mk('2027-01-09T15:00:00Z', IST), mk('2027-01-10T15:00:00Z', IST),
      mk('2027-01-11T20:00:00Z', IST), // 01:30 IST Jan 12 -> counts for Jan 11
      mk('2027-01-12T23:00:00Z', ET), // 18:00 ET Jan 12
      mk('2027-01-14T06:00:00Z', ET), // 01:00 ET Jan 14 -> counts for Jan 13
    ]
    const days = logs.map((l) => l.day)
    expect(days).toEqual(['2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'])
    const s = streaks(minutesByDay(logs), 4, '2027-01-13')
    expect(s.current).toBe(6)
    expect(s.longest).toBe(6)
  })

  it('date helpers', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(isoWeek('2026-12-15')).toBe('2026-51')
    expect(isoWeek('2027-01-01')).toBe('2026-53')
    expect(isoWeek('2027-01-04')).toBe('2027-01')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(businessDaysBetween('2026-12-18', '2026-12-25')).toBe(5) // Fri -> next Fri
  })
})
