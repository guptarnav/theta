import type { TermConfig } from './config'
import { db, kvGet, kvSet, SYNCED_TABLES, type Rec, type SyncedTable } from './db'

/**
 * GitHub sync. Local IndexedDB is the source of truth for the UI; sync is a two-way
 * merge by record id with last-writer-wins on updatedAt. Tombstones (deleted: true)
 * are kept so deletes propagate. Failures never touch local data: dirty records stay
 * dirty (updatedAt > lastSyncAt) and are retried on the next run.
 */

export interface Remote {
  owner: string
  repo: string
  token: string
  branch?: string
}

export function mergeRecords<T extends Rec>(a: T[], b: T[]): T[] {
  const m = new Map<string, T>()
  for (const r of a) m.set(r.id, r)
  for (const r of b) {
    const cur = m.get(r.id)
    if (!cur || r.updatedAt > cur.updatedAt) m.set(r.id, r)
  }
  return [...m.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

/** Which file a record lives in. */
export function fileFor(table: SyncedTable, r: Rec & { day?: string }): string {
  if (table === 'logs') return `data/logs/${r.day}.json`
  if (table === 'games') return `data/zetamac/${r.day}.json`
  return `data/${table}.json`
}

export function tableForPath(path: string): SyncedTable | null {
  if (path.startsWith('data/logs/')) return 'logs'
  if (path.startsWith('data/zetamac/')) return 'games'
  const m = path.match(/^data\/(\w+)\.json$/)
  return m && (SYNCED_TABLES as readonly string[]).includes(m[1]) ? (m[1] as SyncedTable) : null
}

// ---------- base64 utf-8 ----------
export function b64encode(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
export function b64decode(s: string): string {
  const bin = atob(s.replace(/\n/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

// ---------- REST ----------

export class SyncError extends Error {
  readonly status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

type Fetch = typeof fetch

export class GitHubFiles {
  readonly r: Remote
  readonly f: Fetch
  constructor(r: Remote, f: Fetch = (...a) => fetch(...a)) {
    this.r = r
    this.f = f
  }

  private url(path: string) {
    return `https://api.github.com/repos/${this.r.owner}/${this.r.repo}/contents/${path}`
  }
  private headers() {
    return { Authorization: `Bearer ${this.r.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
  }

  async get(path: string): Promise<{ sha: string; text: string } | null> {
    const res = await this.f(this.url(path) + (this.r.branch ? `?ref=${this.r.branch}` : ''), { headers: this.headers(), cache: 'no-store' })
    if (res.status === 404) return null
    if (!res.ok) throw new SyncError(`GET ${path}: ${res.status}`, res.status)
    const j = await res.json()
    if (j.content === '' && j.size > 0 && j.download_url) {
      const raw = await this.f(j.git_url, { headers: this.headers() })
      const blob = await raw.json()
      return { sha: j.sha, text: b64decode(blob.content) }
    }
    return { sha: j.sha, text: b64decode(j.content ?? '') }
  }

  async put(path: string, text: string, sha: string | undefined, message: string): Promise<void> {
    const res = await this.f(this.url(path), {
      method: 'PUT',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, content: b64encode(text), sha, branch: this.r.branch }),
    })
    if (!res.ok) throw new SyncError(`PUT ${path}: ${res.status}`, res.status)
  }

  async list(dir: string): Promise<string[]> {
    const res = await this.f(this.url(dir), { headers: this.headers(), cache: 'no-store' })
    if (res.status === 404) return []
    if (!res.ok) throw new SyncError(`LIST ${dir}: ${res.status}`, res.status)
    const j = await res.json()
    return Array.isArray(j) ? j.filter((e) => e.type === 'file').map((e) => e.path as string) : []
  }
}

/** Read-merge-write one file, retrying on SHA conflicts. Returns the merged records. */
export async function mergeFile<T extends Rec>(gh: GitHubFiles, path: string, local: T[], attempts = 4): Promise<T[]> {
  let lastErr: unknown
  for (let i = 0; i < attempts; i++) {
    const cur = await gh.get(path)
    const remote: T[] = cur ? parseRecords<T>(cur.text) : []
    const merged = mergeRecords(remote, local)
    if (cur && JSON.stringify(merged) === JSON.stringify(mergeRecords([], remote))) return merged
    try {
      await gh.put(path, JSON.stringify(merged, null, 1) + '\n', cur?.sha, `sync ${path}`)
      return merged
    } catch (e) {
      lastErr = e
      if (e instanceof SyncError && (e.status === 409 || e.status === 422)) continue
      throw e
    }
  }
  throw lastErr ?? new SyncError(`conflict on ${path}`)
}

export function parseRecords<T>(text: string): T[] {
  try {
    const j = JSON.parse(text)
    return Array.isArray(j) ? j : Array.isArray(j?.records) ? j.records : []
  } catch {
    return []
  }
}

// ---------- orchestration ----------

export interface SyncSettings {
  repo: string // owner/name
  token: string
}

export async function getSyncSettings(): Promise<SyncSettings | null> {
  const s = await kvGet<SyncSettings | null>('sync', null)
  return s && s.token && s.repo.includes('/') ? s : null
}

export function remoteOf(s: SyncSettings): Remote {
  const [owner, repo] = s.repo.split('/')
  return { owner, repo, token: s.token }
}

export async function dirtyCount(): Promise<number> {
  const since = await kvGet<number>('lastSyncAt', 0)
  let n = 0
  for (const t of SYNCED_TABLES) n += await db.table(t).where('updatedAt').above(since).count()
  return n
}

async function writeBack(table: SyncedTable, merged: Rec[]) {
  const t = db.table<Rec, string>(table)
  const local = await t.bulkGet(merged.map((r) => r.id))
  const newer = merged.filter((r, i) => !local[i] || r.updatedAt > local[i]!.updatedAt)
  if (newer.length) await t.bulkPut(newer)
}

export async function syncNow(config: TermConfig, gh?: GitHubFiles): Promise<{ files: number }> {
  if (!gh) {
    const s = await getSyncSettings()
    if (!s) throw new SyncError('No token set')
    gh = new GitHubFiles(remoteOf(s))
  }
  const started = Date.now()
  const since = await kvGet<number>('lastSyncAt', 0)
  const paths = new Map<string, SyncedTable>()
  for (const table of SYNCED_TABLES) {
    const dirty = await db.table(table).where('updatedAt').above(since).toArray()
    for (const r of dirty) paths.set(fileFor(table, r), table)
    if (!['logs', 'games'].includes(table)) paths.set(`data/${table}.json`, table) // always pull single files
  }
  for (const [path, table] of paths) {
    const all = await db.table(table).toArray()
    const local = all.filter((r) => fileFor(table, r) === path)
    const merged = await mergeFile(gh, path, local)
    await writeBack(table, merged)
  }
  const cfgText = JSON.stringify(config, null, 1) + '\n'
  const cfg = await gh.get('data/config.json')
  if (cfg?.text !== cfgText) await gh.put('data/config.json', cfgText, cfg?.sha, 'sync config')
  await kvSet('lastSyncAt', started)
  await kvSet('lastSyncOk', Date.now())
  return { files: paths.size }
}

/** Fresh-device restore: pull every data file and merge into local. */
export async function restoreAll(gh?: GitHubFiles): Promise<number> {
  if (!gh) {
    const s = await getSyncSettings()
    if (!s) throw new SyncError('No token set')
    gh = new GitHubFiles(remoteOf(s))
  }
  const files = [...(await gh.list('data')), ...(await gh.list('data/logs')), ...(await gh.list('data/zetamac'))]
  let n = 0
  for (const path of files) {
    const table = tableForPath(path)
    if (!table) continue
    const cur = await gh.get(path)
    if (!cur) continue
    const recs = parseRecords<Rec>(cur.text)
    await writeBack(table, recs)
    n += recs.length
  }
  return n
}

// ---------- export / import ----------

export async function exportAll(): Promise<string> {
  const out: Record<string, unknown> = { version: 1, exportedAt: new Date().toISOString() }
  for (const t of SYNCED_TABLES) out[t] = await db.table(t).toArray()
  out.config = await kvGet('config', null)
  return JSON.stringify(out, null, 1)
}

export async function importAll(text: string): Promise<number> {
  const j = JSON.parse(text)
  let n = 0
  for (const t of SYNCED_TABLES) {
    if (!Array.isArray(j[t])) continue
    const local = await db.table<Rec, string>(t).toArray()
    const merged = mergeRecords(local, j[t] as Rec[])
    await db.table(t).bulkPut(merged)
    n += j[t].length
  }
  return n
}
