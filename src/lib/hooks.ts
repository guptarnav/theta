import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { db } from './db'
import { EMPTY, type AppData } from './stats'

export function useLive<T>(q: () => Promise<T>, deps: unknown[], init: T): T {
  const [v, setV] = useState<T>(init)
  useEffect(() => {
    const sub = liveQuery(q).subscribe({ next: setV, error: (e) => console.error(e) })
    return () => sub.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return v
}

let cache: AppData = EMPTY
/** All synced data, live. Data volumes for one person over a term are small (thousands of rows). */
export function useData(): AppData {
  const d = useLive(
    async () => {
      const [logs, games, leetcode, probability, outreach, milestones] = await Promise.all([
        db.logs.toArray(), db.games.toArray(), db.leetcode.toArray(), db.probability.toArray(), db.outreach.toArray(), db.milestones.toArray(),
      ])
      cache = {
        logs: logs.filter((r) => !r.deleted), games: games.filter((r) => !r.deleted), leetcode: leetcode.filter((r) => !r.deleted),
        probability: probability.filter((r) => !r.deleted), outreach: outreach.filter((r) => !r.deleted), milestones: milestones.filter((r) => !r.deleted),
      }
      return cache
    },
    [],
    cache,
  )
  return d
}

export function useNow(ms = 60000): number {
  const [n, setN] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setN(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return n
}

export function useReducedMotion(): boolean {
  const [r, setR] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const f = () => setR(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return r
}
