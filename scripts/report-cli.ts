// Weekly report generator for the lockin-data repo. Bundled into data-repo/scripts/report.mjs
// by `npm run build:report`, so the report and the in-app Review screen share one implementation.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_CONFIG, validateConfig, type TermConfig } from '../src/lib/config'
import { dayKey, isoWeek, localParts, weekStart } from '../src/lib/day'
import type { Rec } from '../src/lib/db'
import { toMarkdown, weekSummary } from '../src/lib/report'
import type { AppData } from '../src/lib/stats'

const root = process.argv[2] ?? '.'
const read = <T>(p: string, fb: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : fb)
const live = <T extends Rec>(xs: T[]) => xs.filter((x) => !x.deleted)
const dir = <T extends Rec>(d: string): T[] => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.json')).flatMap((f) => read<T[]>(join(d, f), [])) : [])

const cfgRaw = read<unknown>(join(root, 'data/config.json'), null)
const c: TermConfig = validateConfig(cfgRaw) ? cfgRaw : DEFAULT_CONFIG
const tz = c.reportTimezone || c.timezone
const now = Date.now()
const force = process.env.FORCE === '1'
const lp = localParts(now, tz)
const dow = new Date(Date.UTC(lp.y, lp.m - 1, lp.d)).getUTCDay()
// Runs hourly on Sunday/Monday UTC; writes only at 21:00 local on Sunday unless forced.
if (!force && !(dow === 0 && lp.h === 21)) {
  console.log(`skip: local ${tz} time is day ${dow} hour ${lp.h}`)
  process.exit(0)
}
const today = dayKey(now, 0, tz)
const from = weekStart(today)
const d: AppData = {
  logs: live(dir(join(root, 'data/logs'))),
  games: live(dir(join(root, 'data/zetamac'))),
  leetcode: live(read(join(root, 'data/leetcode.json'), [])),
  probability: live(read(join(root, 'data/probability.json'), [])),
  outreach: live(read(join(root, 'data/outreach.json'), [])),
  milestones: live(read(join(root, 'data/milestones.json'), [])),
}
const reviews = read<{ id: string; worked: string; didnt: string; change: string }[]>(join(root, 'data/reviews.json'), [])
const week = isoWeek(from)
const md = toMarkdown(weekSummary(c, d, from, today), reviews.find((r) => r.id === week))
mkdirSync(join(root, 'reports'), { recursive: true })
const out = join(root, `reports/week-${week}.md`)
writeFileSync(out, md)
console.log(`wrote ${out}`)
