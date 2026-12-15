import { describe, expect, it } from 'vitest'
import { drillFamilies, graduated, median, weakness, type Obs } from '../../src/lib/weakness'

const obs = (family: string, ms: number, day: string, n = 10, wrong = 0): Obs[] => Array.from({ length: n }, () => ({ family, ms, wrong, day }))

describe('weakness score', () => {
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
  })

  it('ranks slow and error-prone families highest', () => {
    const o = [...obs('mul-7', 3000, '2026-12-20', 10, 1), ...obs('mul-2', 800, '2026-12-20'), ...obs('add-nocarry', 900, '2026-12-20'), ...obs('mul-3', 1000, '2026-12-20')]
    const s = weakness(o, '2026-12-20')
    expect(s[0].family).toBe('mul-7')
    expect(s[0].weak).toBe(true)
    expect(s[0].errorRate).toBe(1)
    // score = 0.7 zL + 0.3 zE
    expect(s[0].score).toBeCloseTo(0.7 * s[0].zLatency + 0.3 * s[0].zError, 10)
  })

  it('applies a 5-day half-life to old observations', () => {
    const o = [...obs('mul-7', 4000, '2026-12-01', 10), ...obs('mul-7', 1000, '2026-12-20', 10), ...obs('mul-2', 1000, '2026-12-20', 10)]
    const s = weakness(o, '2026-12-20')
    const m7 = s.find((x) => x.family === 'mul-7')!
    // weight of the old block: 0.5^(19/5) ~= 0.072 per obs
    expect(m7.weight).toBeCloseTo(10 + 10 * Math.pow(0.5, 19 / 5), 6)
    expect(m7.latency).toBeLessThan(1200)
  })

  it('ignores families with too little weight', () => {
    const s = weakness([...obs('mul-9', 5000, '2026-12-20', 2), ...obs('mul-2', 900, '2026-12-20')], '2026-12-20')
    expect(s.find((x) => x.family === 'mul-9')).toBeUndefined()
  })

  it('graduates after 3 separate days within 1.2x of the overall median', () => {
    const day = (d: string, fam: number) => [...obs('mul-8', fam, d, 5), ...obs('add-nocarry', 1000, d, 5), ...obs('mul-2', 1000, d, 5)]
    const base = [...day('2026-12-16', 3000)]
    expect(graduated(base, 'mul-8')).toBe(false)
    const two = [...base, ...day('2026-12-17', 1100), ...day('2026-12-18', 1100)]
    expect(graduated(two, 'mul-8')).toBe(false)
    const three = [...two, ...day('2026-12-19', 1100)]
    expect(graduated(three, 'mul-8')).toBe(true)
    const relapse = [...three, ...day('2026-12-20', 2500)]
    expect(graduated(relapse, 'mul-8')).toBe(false)
  })

  it('drill picks weak families', () => {
    const o = [...obs('mul-7', 3000, '2026-12-20'), ...obs('mul-2', 800, '2026-12-20'), ...obs('mul-3', 850, '2026-12-20'), ...obs('mul-4', 900, '2026-12-20')]
    expect(drillFamilies(weakness(o, '2026-12-20')).map((f) => f.family)).toContain('mul-7')
  })
})
