import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db, kvGet, kvSet, LEGACY_DB, migrateLegacy, ThetaDB } from '../../src/lib/db'

describe('legacy migration', () => {
  it('copies the old database once, keeps newer local rows, and repoints the data repo', async () => {
    const old = new ThetaDB(LEGACY_DB)
    await old.logs.bulkPut([
      { id: 'a', trackId: 't', minutes: 30, ts: 1, day: '2026-12-15', tz: 'UTC', source: 'manual', updatedAt: 1 },
      { id: 'b', trackId: 't', minutes: 45, ts: 2, day: '2026-12-15', tz: 'UTC', source: 'manual', updatedAt: 1 },
    ])
    await old.kv.put({ key: 'sync', value: { repo: 'someone/' + LEGACY_DB + '-data', token: 'x' } })
    old.close()
    await db.logs.put({ id: 'b', trackId: 't', minutes: 90, ts: 2, day: '2026-12-15', tz: 'UTC', source: 'manual', updatedAt: 5 })

    expect(await migrateLegacy()).toBe(2) // log a, kv sync
    expect((await db.logs.get('a'))?.minutes).toBe(30)
    expect((await db.logs.get('b'))?.minutes).toBe(90) // existing row untouched
    expect(await kvGet<{ repo: string }>('sync', { repo: '' })).toMatchObject({ repo: 'someone/theta-data' })
    expect(await migrateLegacy()).toBe(0) // only once
    await kvSet('migratedLegacy', true)
  })
})
