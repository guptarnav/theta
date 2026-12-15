import Dexie, { type Table } from 'dexie'
import type { DayKey } from './day'
import type { Op, ZSettings } from './zetamac'

/** Every synced record carries id + updatedAt; deletes are tombstones so merges never resurrect them. */
export interface Rec {
  id: string
  updatedAt: number
  deleted?: boolean
}

export interface LogRec extends Rec {
  trackId: string
  minutes: number
  note?: string
  ts: number // UTC ms, end of the work
  day: DayKey // computed at write time with the local day boundary
  tz: string
  source: 'manual' | 'zetamac'
}

export interface ProblemRec {
  i: number
  a: number // left operand as displayed
  b: number // right operand as displayed
  op: Op
  answer: number
  ms: number // time to correct
  wrong: number // wrong keystrokes
  ts: number
  seed: number // game seed; problem i is reproducible from (seed, i)
  family: string
}

export interface GameRec extends Rec {
  ts: number // start, UTC ms
  day: DayKey
  tz: string
  mode: 'standard' | 'drill'
  settings: ZSettings
  seed: number
  score: number
  durationS: number
  drillFamilies?: string[]
  problems: ProblemRec[]
}

export type LcStatus = 'todo' | 'alone' | 'help'
export interface LeetRec extends Rec {
  // id = leetcode slug
  status: LcStatus
  minutes: number
  date?: DayKey // first solved
  resolveDue: DayKey[] // pending re-solve dates
  history: { day: DayKey; status: LcStatus; minutes: number }[]
}

export interface ProbRec extends Rec {
  source: string
  chapter: string
  number: string
  topic: string
  correct: boolean
  minutes: number
  ts: number
  day: DayKey
  reviewDue: DayKey[]
}

export type OutreachStatus = 'sent' | 'replied' | 'call' | 'rejected' | 'no reply'
export interface OutreachRec extends Rec {
  company: string
  founder: string
  date: DayKey
  status: OutreachStatus
  followedUp?: DayKey
}

export interface MilestoneRec extends Rec {
  trackId: string
  text: string
  done: boolean
  doneDay?: DayKey
  order: number
}

export interface ReviewRec extends Rec {
  // id = ISO week, e.g. 2026-51
  worked: string
  didnt: string
  change: string
}

export interface KV {
  key: string
  value: unknown
}

export class ThetaDB extends Dexie {
  logs!: Table<LogRec, string>
  games!: Table<GameRec, string>
  leetcode!: Table<LeetRec, string>
  probability!: Table<ProbRec, string>
  outreach!: Table<OutreachRec, string>
  milestones!: Table<MilestoneRec, string>
  reviews!: Table<ReviewRec, string>
  kv!: Table<KV, string>

  constructor(name = 'theta') {
    super(name)
    this.version(1).stores({
      logs: 'id, day, trackId, updatedAt',
      games: 'id, day, ts, updatedAt',
      leetcode: 'id, updatedAt',
      probability: 'id, day, updatedAt',
      outreach: 'id, updatedAt',
      milestones: 'id, trackId, updatedAt',
      reviews: 'id, updatedAt',
      kv: 'key',
    })
  }
}

export const db = new ThetaDB()

export const SYNCED_TABLES = ['logs', 'games', 'leetcode', 'probability', 'outreach', 'milestones', 'reviews'] as const
export type SyncedTable = (typeof SYNCED_TABLES)[number]

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const r = await db.kv.get(key)
  return r ? (r.value as T) : fallback
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value })
}

export const live = <T extends Rec>(rows: T[]) => rows.filter((r) => !r.deleted)

/** The app was first published as "lockin". Copy that database into this one once, keeping the old copy. */
export const LEGACY_DB = 'lock' + 'in'
export async function migrateLegacy(): Promise<number> {
  if (await kvGet('migratedLegacy', false)) return 0
  let n = 0
  if (await Dexie.exists(LEGACY_DB)) {
    const old = new ThetaDB(LEGACY_DB)
    try {
      await old.open()
      for (const t of [...SYNCED_TABLES, 'kv'] as const) {
        const rows = await old.table(t).toArray()
        if (!rows.length) continue
        const cur = db.table(t)
        const keyPath = t === 'kv' ? 'key' : 'id'
        const have = new Set((await cur.toCollection().primaryKeys()) as string[])
        const fresh = rows.filter((r: Record<string, string>) => !have.has(r[keyPath]))
        await cur.bulkPut(fresh)
        n += fresh.length
      }
    } finally {
      old.close()
    }
  }
  const sync = await kvGet<{ repo: string; token: string } | null>('sync', null)
  const legacyRepo = '/' + LEGACY_DB + '-data'
  if (sync?.repo.endsWith(legacyRepo)) await kvSet('sync', { ...sync, repo: sync.repo.slice(0, -legacyRepo.length) + '/theta-data' })
  await kvSet('migratedLegacy', true)
  return n
}
