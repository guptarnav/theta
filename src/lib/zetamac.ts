import { mulberry32, randInt } from './rng'

export type Op = '+' | '-' | '*' | '/'

/** Mirrors arithmetic.zetamac.com: subtraction reverses addition, division reverses multiplication. */
export interface ZSettings {
  add: boolean
  sub: boolean
  mul: boolean
  div: boolean
  addA: [number, number]
  addB: [number, number]
  mulA: [number, number]
  mulB: [number, number]
  duration: number // seconds
}

export const DEFAULT_SETTINGS: ZSettings = {
  add: true,
  sub: true,
  mul: true,
  div: true,
  addA: [2, 100],
  addB: [2, 100],
  mulA: [2, 12],
  mulB: [2, 100],
  duration: 120,
}

export const DURATIONS = [30, 60, 120, 300]

export interface Problem {
  a: number
  b: number
  op: Op
  answer: number
}

export const OP_SYMBOL: Record<Op, string> = { '+': '+', '-': '–', '*': '×', '/': '÷' }

export function enabledOps(s: ZSettings): Op[] {
  const ops: Op[] = []
  if (s.add) ops.push('+')
  if (s.sub) ops.push('-')
  if (s.mul) ops.push('*')
  if (s.div) ops.push('/')
  return ops.length ? ops : ['+']
}

export function makeProblem(op: Op, x: number, y: number): Problem {
  switch (op) {
    case '+':
      return { a: x, b: y, op, answer: x + y }
    case '-':
      return { a: x + y, b: x, op, answer: y }
    case '*':
      return { a: x, b: y, op, answer: x * y }
    case '/':
      return { a: x * y, b: x, op, answer: y }
  }
}

export function genProblem(rng: () => number, s: ZSettings): Problem {
  const ops = enabledOps(s)
  const op = ops[Math.floor(rng() * ops.length)]
  if (op === '+' || op === '-') return makeProblem(op, randInt(rng, s.addA[0], s.addA[1]), randInt(rng, s.addB[0], s.addB[1]))
  return makeProblem(op, randInt(rng, s.mulA[0], s.mulA[1]), randInt(rng, s.mulB[0], s.mulB[1]))
}

// ---------- fact families ----------
// add-carry / add-nocarry: whether any column carries.
// sub-borrow / sub-noborrow: whether any column borrows.
// mul-N: the factor drawn from the small range (2..12); mul-big if it exceeds 12.
// div-N: the divisor; div-big if it exceeds 12.

export function hasCarry(x: number, y: number): boolean {
  while (x > 0 || y > 0) {
    if ((x % 10) + (y % 10) >= 10) return true
    x = Math.floor(x / 10)
    y = Math.floor(y / 10)
  }
  return false
}

export function hasBorrow(x: number, y: number): boolean {
  while (y > 0) {
    if (x % 10 < y % 10) return true
    x = Math.floor(x / 10)
    y = Math.floor(y / 10)
  }
  return false
}

export function familyOf(p: Pick<Problem, 'a' | 'b' | 'op'>): string {
  switch (p.op) {
    case '+':
      return hasCarry(p.a, p.b) ? 'add-carry' : 'add-nocarry'
    case '-':
      return hasBorrow(p.a, p.b) ? 'sub-borrow' : 'sub-noborrow'
    case '*':
      return p.a <= 12 ? `mul-${p.a}` : 'mul-big'
    case '/':
      return p.b <= 12 ? `div-${p.b}` : 'div-big'
  }
}

export function familyLabel(f: string): string {
  if (f === 'add-carry') return 'carry addition'
  if (f === 'add-nocarry') return 'addition, no carry'
  if (f === 'sub-borrow') return 'borrow subtraction'
  if (f === 'sub-noborrow') return 'subtraction, no borrow'
  const [k, n] = f.split('-')
  const sym = k === 'mul' ? '×' : '÷'
  return n === 'big' ? `${sym}13+` : `${sym}${n}`
}

export const ALL_FAMILIES = [
  'add-nocarry', 'add-carry', 'sub-noborrow', 'sub-borrow',
  ...Array.from({ length: 11 }, (_, i) => `mul-${i + 2}`),
  ...Array.from({ length: 11 }, (_, i) => `div-${i + 2}`),
]

/** Generate a problem in a given family within the configured ranges (rejection sampling). */
export function genForFamily(rng: () => number, fam: string, s: ZSettings): Problem {
  const [k, n] = fam.split('-')
  if ((k === 'mul' || k === 'div') && n !== 'big') {
    const f = Number(n)
    return makeProblem(k === 'mul' ? '*' : '/', f, randInt(rng, s.mulB[0], s.mulB[1]))
  }
  for (let i = 0; i < 200; i++) {
    const op: Op = k === 'add' ? '+' : k === 'sub' ? '-' : k === 'mul' ? '*' : '/'
    const p =
      op === '+' || op === '-'
        ? makeProblem(op, randInt(rng, s.addA[0], s.addA[1]), randInt(rng, s.addB[0], s.addB[1]))
        : makeProblem(op, randInt(rng, s.mulA[0], s.mulA[1]), randInt(rng, s.mulB[0], s.mulB[1]))
    if (familyOf(p) === fam) return p
  }
  return genProblem(rng, s)
}

// ---------- game engine ----------

export interface Drill {
  families: { family: string; weight: number }[]
  weakShare: number // 0.7
}

export interface Solved extends Problem {
  i: number
  ms: number
  wrong: number
  ts: number
  family: string
}

/**
 * Engine for one game. The next problem is always generated ahead of time so the
 * switch on a correct answer is a pointer swap. Answers are accepted the instant the
 * typed value equals the answer; there is no Enter.
 */
export class ZGame {
  readonly rng: () => number
  current: Problem
  next: Problem
  solved: Solved[] = []
  private shownAt: number
  private wrong = 0
  private prev = ''
  private idx = 0

  readonly seed: number
  readonly settings: ZSettings
  readonly drill?: Drill

  constructor(seed: number, settings: ZSettings, now: number, drill?: Drill) {
    this.seed = seed
    this.settings = settings
    this.drill = drill
    this.rng = mulberry32(seed)
    this.current = this.gen()
    this.next = this.gen()
    this.shownAt = now
  }

  private gen(): Problem {
    const d = this.drill
    if (d && d.families.length) {
      const r = this.rng()
      if (r < d.weakShare) {
        const total = d.families.reduce((s, f) => s + f.weight, 0)
        let x = this.rng() * total
        for (const f of d.families) {
          x -= f.weight
          if (x <= 0) return genForFamily(this.rng, f.family, this.settings)
        }
        return genForFamily(this.rng, d.families[d.families.length - 1].family, this.settings)
      }
    }
    return genProblem(this.rng, this.settings)
  }

  get score(): number {
    return this.solved.length
  }

  /**
   * Feed the full current input value. Returns true when it solved the problem
   * (caller clears the field). A keystroke is "wrong" when it lengthens the input
   * and the result is no longer a prefix of the answer.
   */
  input(value: string, now: number): boolean {
    const ans = String(this.current.answer)
    const v = value.trim()
    if (v.length > this.prev.length && !ans.startsWith(v)) this.wrong++
    this.prev = v
    if (v === ans) {
      this.solved.push({ ...this.current, i: this.idx++, ms: Math.round(now - this.shownAt), wrong: this.wrong, ts: Date.now(), family: familyOf(this.current) })
      this.current = this.next
      this.next = this.gen()
      this.shownAt = now
      this.wrong = 0
      this.prev = ''
      return true
    }
    return false
  }
}

export function validSettings(s: ZSettings): boolean {
  const ok = (r: [number, number]) => Number.isInteger(r[0]) && Number.isInteger(r[1]) && r[0] >= 0 && r[1] >= r[0] && r[1] <= 100000
  return ok(s.addA) && ok(s.addB) && ok(s.mulA) && ok(s.mulB) && s.duration > 0 && (s.add || s.sub || s.mul || s.div)
}
