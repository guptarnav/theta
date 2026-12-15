import type { TermConfig } from './config'
import { addDays, currentTz, dayKey, type DayKey } from './day'
import { db, type GameRec, type LcStatus, type LeetRec, type MilestoneRec, type OutreachStatus, type ProbRec } from './db'
import { uid } from './rng'

let boundary = 4
export function setBoundary(h: number) {
  boundary = h
}
export const today = (): DayKey => dayKey(Date.now(), boundary)
const now = () => Date.now()

export async function addLog(trackId: string, minutes: number, note?: string, source: 'manual' | 'zetamac' = 'manual', id = uid()) {
  const ts = now()
  await db.logs.put({ id, trackId, minutes, note: note || undefined, ts, day: dayKey(ts, boundary), tz: currentTz(), source, updatedAt: ts })
  return id
}

export async function deleteLog(id: string) {
  await db.logs.update(id, { deleted: true, updatedAt: now() })
}

export async function saveGame(g: Omit<GameRec, 'updatedAt' | 'day' | 'tz'>, mentalMathTrackId: string | undefined) {
  const rec: GameRec = { ...g, day: dayKey(g.ts, boundary), tz: currentTz(), updatedAt: now() }
  await db.games.put(rec)
  if (mentalMathTrackId) {
    const ts = g.ts + g.durationS * 1000
    await db.logs.put({
      id: `z-${g.id}`, trackId: mentalMathTrackId, minutes: g.durationS / 60, note: `${g.mode === 'drill' ? 'Drill' : 'Zetamac'} ${g.score}`,
      ts, day: dayKey(ts, boundary), tz: currentTz(), source: 'zetamac', updatedAt: now(),
    })
  }
  return rec
}

// ---------- LeetCode ----------

export const RESOLVE_OFFSETS = [1, 3, 7]

export async function setLeet(id: string, status: LcStatus, minutes: number) {
  const d = today()
  const prev = await db.leetcode.get(id)
  const history = [...(prev?.history ?? [])]
  if (status !== 'todo') history.push({ day: d, status, minutes })
  const isResolve = !!prev && prev.status !== 'todo' && status !== 'todo'
  let resolveDue = prev?.resolveDue ?? []
  if (isResolve) resolveDue = resolveDue.filter((k) => k > d)
  if (status === 'help' && !isResolve) resolveDue = RESOLVE_OFFSETS.map((o) => addDays(d, o))
  if (status === 'todo') resolveDue = []
  const rec: LeetRec = {
    id, status: isResolve ? prev!.status : status, minutes: (prev?.minutes ?? 0) + (status === 'todo' ? 0 : minutes),
    date: status === 'todo' ? undefined : prev?.date ?? d, resolveDue, history, updatedAt: now(),
  }
  if (status === 'todo') rec.minutes = 0
  await db.leetcode.put(rec)
}

export const resolveQueue = (rows: LeetRec[], d: DayKey) => rows.filter((r) => !r.deleted && r.resolveDue.some((k) => k <= d))

// ---------- Probability ----------

export const REVIEW_OFFSETS = [2, 7]

export async function addProb(p: Omit<ProbRec, 'id' | 'updatedAt' | 'ts' | 'day' | 'reviewDue'>) {
  const ts = now()
  const d = dayKey(ts, boundary)
  await db.probability.put({ ...p, id: uid(), ts, day: d, updatedAt: ts, reviewDue: p.correct ? [] : REVIEW_OFFSETS.map((o) => addDays(d, o)) })
}

export async function reviewProb(id: string, correct: boolean) {
  const r = await db.probability.get(id)
  if (!r) return
  const d = today()
  const due = r.reviewDue.filter((k) => k > d)
  await db.probability.update(id, { reviewDue: correct ? due : due.length ? due : [addDays(d, 2)], updatedAt: now() })
}

export const reviewQueue = (rows: ProbRec[], d: DayKey) => rows.filter((r) => !r.deleted && r.reviewDue.some((k) => k <= d))

// ---------- Outreach ----------

export async function addOutreach(company: string, founder: string, date: DayKey) {
  await db.outreach.put({ id: uid(), company, founder, date, status: 'sent', updatedAt: now() })
}
export async function setOutreach(id: string, patch: Partial<{ status: OutreachStatus; followedUp: DayKey; deleted: boolean }>) {
  await db.outreach.update(id, { ...patch, updatedAt: now() })
}

// ---------- Milestones ----------

export async function seedMilestones(c: TermConfig) {
  for (const t of c.tracks) {
    if (t.kind !== 'milestones' || !t.milestones?.length) continue
    const n = await db.milestones.where('trackId').equals(t.id).count()
    if (n) continue
    await db.milestones.bulkPut(
      t.milestones.map((text, i): MilestoneRec => ({ id: `${t.id}-${i}`, trackId: t.id, text, done: false, order: i, updatedAt: now() })),
    )
  }
}
export async function toggleMilestone(m: MilestoneRec) {
  await db.milestones.update(m.id, { done: !m.done, doneDay: !m.done ? today() : undefined, updatedAt: now() })
}
export async function addMilestone(trackId: string, text: string, order: number) {
  await db.milestones.put({ id: uid(), trackId, text, done: false, order, updatedAt: now() })
}
export async function editMilestone(id: string, patch: Partial<Pick<MilestoneRec, 'text' | 'deleted' | 'order'>>) {
  await db.milestones.update(id, { ...patch, updatedAt: now() })
}

// ---------- Review ----------

export async function saveReview(id: string, patch: { worked: string; didnt: string; change: string }) {
  await db.reviews.put({ id, ...patch, updatedAt: now() })
}
