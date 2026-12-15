import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../src/lib/rng'
import { DEFAULT_SETTINGS, familyOf, genForFamily, genProblem, hasBorrow, hasCarry, ZGame, type Problem } from '../../src/lib/zetamac'

const N = 40000
function sample(seed = 1, s = DEFAULT_SETTINGS): Problem[] {
  const rng = mulberry32(seed)
  return Array.from({ length: N }, () => genProblem(rng, s))
}

describe('zetamac default ranges match arithmetic.zetamac.com', () => {
  const ps = sample()
  const by = (op: string) => ps.filter((p) => p.op === op)

  it('addition: (2-100) + (2-100), both bounds reached', () => {
    const a = by('+')
    expect(Math.min(...a.map((p) => p.a))).toBe(2)
    expect(Math.max(...a.map((p) => p.a))).toBe(100)
    expect(Math.min(...a.map((p) => p.b))).toBe(2)
    expect(Math.max(...a.map((p) => p.b))).toBe(100)
    a.forEach((p) => expect(p.answer).toBe(p.a + p.b))
  })

  it('subtraction: addition problems reversed, (x+y) - x = y', () => {
    const s = by('-')
    s.forEach((p) => {
      expect(p.a - p.b).toBe(p.answer)
      expect(p.b).toBeGreaterThanOrEqual(2)
      expect(p.b).toBeLessThanOrEqual(100)
      expect(p.answer).toBeGreaterThanOrEqual(2)
      expect(p.answer).toBeLessThanOrEqual(100)
    })
    s.forEach((p) => expect(p.a).toBeGreaterThanOrEqual(4))
    s.forEach((p) => expect(p.a).toBeLessThanOrEqual(200))
  })

  it('multiplication: (2-12) x (2-100)', () => {
    const m = by('*')
    expect(Math.min(...m.map((p) => p.a))).toBe(2)
    expect(Math.max(...m.map((p) => p.a))).toBe(12)
    expect(Math.min(...m.map((p) => p.b))).toBe(2)
    expect(Math.max(...m.map((p) => p.b))).toBe(100)
    m.forEach((p) => expect(p.answer).toBe(p.a * p.b))
  })

  it('division: multiplication problems reversed, (x*y) / x = y', () => {
    const d = by('/')
    d.forEach((p) => {
      expect(p.a).toBe(p.b * p.answer)
      expect(p.b).toBeGreaterThanOrEqual(2)
      expect(p.b).toBeLessThanOrEqual(12)
      expect(p.answer).toBeGreaterThanOrEqual(2)
      expect(p.answer).toBeLessThanOrEqual(100)
    })
  })

  it('operations are chosen uniformly among those enabled', () => {
    for (const op of ['+', '-', '*', '/']) expect(by(op).length / N).toBeCloseTo(0.25, 1)
  })

  it('respects disabled operations and custom ranges', () => {
    const s = { ...DEFAULT_SETTINGS, add: false, sub: false, div: false, mulA: [3, 3] as [number, number], mulB: [10, 20] as [number, number] }
    const ps2 = sample(7, s).slice(0, 2000)
    ps2.forEach((p) => {
      expect(p.op).toBe('*')
      expect(p.a).toBe(3)
      expect(p.b).toBeGreaterThanOrEqual(10)
      expect(p.b).toBeLessThanOrEqual(20)
    })
  })

  it('is deterministic for a seed', () => {
    expect(sample(42).slice(0, 50)).toEqual(sample(42).slice(0, 50))
    expect(sample(42).slice(0, 50)).not.toEqual(sample(43).slice(0, 50))
  })
})

describe('ZGame', () => {
  it('advances the instant the typed value is correct, no Enter', () => {
    const g = new ZGame(123, DEFAULT_SETTINGS, 0)
    const first = g.current
    const next = g.next
    const ans = String(first.answer)
    for (let i = 1; i < ans.length; i++) expect(g.input(ans.slice(0, i), i)).toBe(false)
    expect(g.current).toBe(first)
    expect(g.input(ans, 1500)).toBe(true)
    expect(g.current).toBe(next) // pre-generated problem shown immediately
    expect(g.score).toBe(1)
    expect(g.solved[0].ms).toBe(1500)
    expect(g.solved[0].wrong).toBe(0)
  })

  it('counts wrong keystrokes and still scores only correct answers', () => {
    const g = new ZGame(5, DEFAULT_SETTINGS, 0)
    const ans = String(g.current.answer)
    const bad = ans[0] === '9' ? '8' : '9'
    expect(g.input(bad, 100)).toBe(false)
    expect(g.input('', 200)).toBe(false) // deletion is not a wrong keystroke
    expect(g.input(bad, 250)).toBe(false)
    expect(g.input('', 260)).toBe(false)
    g.input(ans, 1000)
    expect(g.solved[0].wrong).toBe(2)
    expect(g.score).toBe(1)
  })

  it('score equals number solved over a simulated game', () => {
    const g = new ZGame(99, DEFAULT_SETTINGS, 0)
    let t = 0
    for (let i = 0; i < 37; i++) {
      t += 900
      g.input(String(g.current.answer), t)
    }
    expect(g.score).toBe(37)
    expect(g.solved.map((p) => p.i)).toEqual(Array.from({ length: 37 }, (_, i) => i))
  })

  it('same seed and same answers reproduce the same problem sequence', () => {
    const run = () => {
      const g = new ZGame(2024, DEFAULT_SETTINGS, 0)
      for (let i = 0; i < 20; i++) g.input(String(g.current.answer), i)
      return g.solved.map((p) => `${p.a}${p.op}${p.b}`)
    }
    expect(run()).toEqual(run())
  })

  it('drill mode samples ~70% from weak families', () => {
    const g = new ZGame(11, DEFAULT_SETTINGS, 0, { families: [{ family: 'mul-7', weight: 1 }, { family: 'sub-borrow', weight: 1 }], weakShare: 0.7 })
    for (let i = 0; i < 4000; i++) g.input(String(g.current.answer), i)
    const weak = g.solved.filter((p) => p.family === 'mul-7' || p.family === 'sub-borrow').length / g.solved.length
    // 70% drawn from weak families, plus the share of the standard 30% that lands in them by chance
    expect(weak).toBeGreaterThan(0.7)
    expect(weak).toBeLessThan(0.85)
  })
})

describe('fact families', () => {
  it('carry and borrow detection', () => {
    expect(hasCarry(15, 7)).toBe(true)
    expect(hasCarry(12, 7)).toBe(false)
    expect(hasCarry(50, 60)).toBe(true) // tens column carries
    expect(hasBorrow(42, 7)).toBe(true)
    expect(hasBorrow(47, 12)).toBe(false)
    expect(hasBorrow(120, 30)).toBe(true)
  })

  it('classifies each operation', () => {
    expect(familyOf({ a: 15, b: 7, op: '+' })).toBe('add-carry')
    expect(familyOf({ a: 11, b: 7, op: '+' })).toBe('add-nocarry')
    expect(familyOf({ a: 42, b: 7, op: '-' })).toBe('sub-borrow')
    expect(familyOf({ a: 48, b: 7, op: '-' })).toBe('sub-noborrow')
    expect(familyOf({ a: 7, b: 64, op: '*' })).toBe('mul-7')
    expect(familyOf({ a: 448, b: 7, op: '/' })).toBe('div-7')
    expect(familyOf({ a: 13, b: 64, op: '*' })).toBe('mul-big')
  })

  it('genForFamily produces the requested family within ranges', () => {
    const rng = mulberry32(3)
    for (const f of ['add-carry', 'add-nocarry', 'sub-borrow', 'sub-noborrow', 'mul-8', 'div-12']) {
      for (let i = 0; i < 200; i++) {
        const p = genForFamily(rng, f, DEFAULT_SETTINGS)
        expect(familyOf(p)).toBe(f)
      }
    }
  })
})
