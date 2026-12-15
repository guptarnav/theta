import { describe, expect, it } from 'vitest'
import { b64decode, b64encode, fileFor, GitHubFiles, mergeFile, mergeRecords, tableForPath } from '../../src/lib/sync'

describe('merge', () => {
  it('unions by id and keeps the newest version', () => {
    const a = [{ id: '1', updatedAt: 1, v: 'a' }, { id: '2', updatedAt: 5, v: 'a' }]
    const b = [{ id: '2', updatedAt: 3, v: 'b' }, { id: '3', updatedAt: 1, v: 'b' }]
    expect(mergeRecords(a, b)).toEqual([{ id: '1', updatedAt: 1, v: 'a' }, { id: '2', updatedAt: 5, v: 'a' }, { id: '3', updatedAt: 1, v: 'b' }])
  })
  it('tombstones win when newer', () => {
    const m = mergeRecords([{ id: '1', updatedAt: 1 }], [{ id: '1', updatedAt: 2, deleted: true }])
    expect(m[0].deleted).toBe(true)
  })
  it('is commutative', () => {
    const a = [{ id: 'x', updatedAt: 2 }, { id: 'y', updatedAt: 1 }]
    const b = [{ id: 'x', updatedAt: 1 }, { id: 'z', updatedAt: 9 }]
    expect(mergeRecords(a, b)).toEqual(mergeRecords(b, a))
  })
})

describe('paths', () => {
  it('maps records to files', () => {
    expect(fileFor('logs', { id: 'a', updatedAt: 0, day: '2026-12-20' } as never)).toBe('data/logs/2026-12-20.json')
    expect(fileFor('games', { id: 'a', updatedAt: 0, day: '2026-12-20' } as never)).toBe('data/zetamac/2026-12-20.json')
    expect(fileFor('leetcode', { id: 'a', updatedAt: 0 })).toBe('data/leetcode.json')
    expect(tableForPath('data/zetamac/2026-12-20.json')).toBe('games')
    expect(tableForPath('data/reviews.json')).toBe('reviews')
    expect(tableForPath('data/config.json')).toBeNull()
  })
  it('base64 round-trips unicode', () => {
    const s = 'note: ×7 ÷8 – done'
    expect(b64decode(b64encode(s))).toBe(s)
  })
})

/** Minimal in-memory fake of the GitHub contents API. */
function fakeGitHub(opts: { conflictTimes?: number } = {}) {
  const files = new Map<string, { sha: string; text: string }>()
  let conflicts = opts.conflictTimes ?? 0
  let n = 0
  const f = async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).split('/contents/')[1].split('?')[0]
    if (!init?.method || init.method === 'GET') {
      const e = files.get(path)
      if (!e) return new Response('', { status: 404 })
      return new Response(JSON.stringify({ sha: e.sha, content: b64encode(e.text), size: e.text.length }), { status: 200 })
    }
    const body = JSON.parse(String(init.body))
    if (conflicts > 0) {
      conflicts--
      // someone else wrote in between
      files.set(path, { sha: `other${n++}`, text: JSON.stringify([{ id: 'remote', updatedAt: 1 }]) })
      return new Response('', { status: 409 })
    }
    if ((files.get(path)?.sha ?? undefined) !== body.sha) return new Response('', { status: 409 })
    files.set(path, { sha: `s${n++}`, text: b64decode(body.content) })
    return new Response('{}', { status: 200 })
  }
  return { files, gh: new GitHubFiles({ owner: 'o', repo: 'r', token: 't' }, f as typeof fetch) }
}

describe('mergeFile', () => {
  it('creates, then merges with remote', async () => {
    const { files, gh } = fakeGitHub()
    await mergeFile(gh, 'data/leetcode.json', [{ id: 'a', updatedAt: 1 }])
    await mergeFile(gh, 'data/leetcode.json', [{ id: 'b', updatedAt: 1 }])
    expect(JSON.parse(files.get('data/leetcode.json')!.text).map((r: { id: string }) => r.id)).toEqual(['a', 'b'])
  })
  it('retries on SHA conflict and keeps both sides', async () => {
    const { files, gh } = fakeGitHub({ conflictTimes: 2 })
    const merged = await mergeFile(gh, 'data/outreach.json', [{ id: 'local', updatedAt: 2 }])
    expect(merged.map((r) => r.id)).toEqual(['local', 'remote'])
    expect(JSON.parse(files.get('data/outreach.json')!.text)).toHaveLength(2)
  })
  it('throws after exhausting retries without losing local data', async () => {
    const { gh } = fakeGitHub({ conflictTimes: 10 })
    const local = [{ id: 'keep', updatedAt: 1 }]
    await expect(mergeFile(gh, 'data/x.json', local, 3)).rejects.toThrow()
    expect(local).toEqual([{ id: 'keep', updatedAt: 1 }])
  })
})
