import { useEffect, useState } from 'react'
import { applyConfig, runSync } from '../App'
import { seedMilestones } from '../lib/actions'
import { DEFAULT_CONFIG, slug, validateConfig, type TermConfig, type Track, type TrackKind } from '../lib/config'
import { kvGet, kvSet } from '../lib/db'
import { exportAll, importAll, restoreAll } from '../lib/sync'
import { Section } from '../components/ui'
import { fromTemplate, TEMPLATES } from '../lib/templates'
import { saveSocialConfig, socialConfig } from '../lib/social-config'
import { useUI } from '../store'

const KINDS: TrackKind[] = ['generic', 'milestones', 'leetcode', 'probability', 'outreach', 'zetamac']
const ACCENTS = ['#22C55E', '#10B981', '#3B82F6', '#F59E0B', '#EF4444', '#A855F7', '#EDEDEE']

async function saveConfig(c: TermConfig) {
  await kvSet('config', c)
  const all = await kvGet<TermConfig[]>('configs', [])
  await kvSet('configs', [...all.filter((x) => x.id !== c.id), c])
  applyConfig(c)
  await seedMilestones(c)
}

export default function Settings() {
  const current = useUI((s) => s.config)
  const [c, setC] = useState<TermConfig>(current)
  const [msg, setMsg] = useState('')
  const [configs, setConfigs] = useState<TermConfig[]>([])
  useEffect(() => setC(current), [current])
  useEffect(() => {
    kvGet<TermConfig[]>('configs', []).then((x) => setConfigs(x.length ? x : [current]))
  }, [current])
  const dirty = JSON.stringify(c) !== JSON.stringify(current)
  const upd = (p: Partial<TermConfig>) => setC({ ...c, ...p })
  const updTrack = (i: number, p: Partial<Track>) => upd({ tracks: c.tracks.map((t, j) => (j === i ? { ...t, ...p } : t)) })
  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 4000)
  }

  return (
    <div>
      <div className="sticky top-0 z-20 -mx-1 flex items-center justify-between bg-bg/95 px-1 py-2 backdrop-blur">
        <h1 className="text-lg">Settings</h1>
        <div className="flex items-center gap-3">
          {msg && <span className="text-xs text-fg-2" role="status">{msg}</span>}
          <button className="btn text-sm" disabled={!dirty} onClick={() => setC(current)}>Revert</button>
          <button className={`btn text-sm ${dirty ? 'btn-on' : ''}`} disabled={!dirty || !validateConfig(c)} onClick={async () => { await saveConfig(c); flash('Saved') }}>Save</button>
        </div>
      </div>

      <Section title="Term">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <L label="Name" className="col-span-2"><input className="field w-full" value={c.name} onChange={(e) => upd({ name: e.target.value })} /></L>
          <L label="Start"><input type="date" className="field num w-full" value={c.start} onChange={(e) => upd({ start: e.target.value })} /></L>
          <L label="End"><input type="date" className="field num w-full" value={c.end} onChange={(e) => upd({ end: e.target.value })} /></L>
          <L label="Day ends at (hour)"><input type="number" min={0} max={12} className="field num w-full" value={c.dayBoundaryHour} onChange={(e) => upd({ dayBoundaryHour: Number(e.target.value) })} /></L>
          <L label="Streak min hours"><input type="number" min={0} step={0.5} className="field num w-full" value={c.streakMinHours} onChange={(e) => upd({ streakMinHours: Number(e.target.value) })} /></L>
          <L label="Report time zone" className="col-span-2"><input className="field w-full" value={c.reportTimezone} onChange={(e) => upd({ reportTimezone: e.target.value })} /></L>
        </div>
        <div className="mt-4">
          <span className="label">Accent</span>
          <div className="mt-2 flex items-center gap-2">
            {ACCENTS.map((a) => (
              <button key={a} aria-label={`Accent ${a}`} className={`h-6 w-6 rounded-full border ${c.accent.toLowerCase() === a.toLowerCase() ? 'border-fg' : 'border-transparent'}`} style={{ background: a }} onClick={() => upd({ accent: a })} />
            ))}
            <input aria-label="Custom accent" type="color" className="h-6 w-8 bg-transparent" value={c.accent} onChange={(e) => upd({ accent: e.target.value })} />
          </div>
        </div>
        <div className="mt-4">
          <button className="btn text-sm" onClick={() => { const dark = document.documentElement.classList.toggle('dark'); localStorage.setItem('lockin-theme', dark ? 'dark' : 'light') }}>Toggle light / dark</button>
        </div>
      </Section>

      <Section title="Tracks" right={<button className="btn text-xs" onClick={() => upd({ tracks: [...c.tracks, { id: uniqueId('new-track', c.tracks), name: 'New track', kind: 'generic', unitTarget: null, unitLabel: 'units', daily: [{ from: c.start, hours: 1 }] }] })}>Add track</button>}>
        <div className="mb-4">
          <span className="label">Add from a template</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {TEMPLATES.filter((tpl) => !c.tracks.some((t) => t.name === tpl.name)).map((tpl) => (
              <button key={tpl.id} className="btn text-sm" onClick={() => upd({ tracks: [...c.tracks, fromTemplate(tpl, c.start, c.tracks)] })}>+ {tpl.name}</button>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          {c.tracks.map((t, i) => (
            <div key={t.id} className="card p-3 text-sm">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <L label="Name" className="col-span-2"><input className="field w-full" value={t.name} onChange={(e) => updTrack(i, { name: e.target.value })} /></L>
                <L label="Kind"><select className="field w-full" value={t.kind} onChange={(e) => updTrack(i, { kind: e.target.value as TrackKind })}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></L>
                <L label="Unit target"><input type="number" className="field num w-full" placeholder="none" value={t.unitTarget ?? ''} onChange={(e) => updTrack(i, { unitTarget: e.target.value === '' ? null : Number(e.target.value) })} /></L>
                <L label="Unit label"><input className="field w-full" value={t.unitLabel} onChange={(e) => updTrack(i, { unitLabel: e.target.value })} /></L>
                {(t.kind === 'milestones' || t.githubRepo !== undefined) && <L label="GitHub repo (owner/name)" className="col-span-2"><input className="field w-full" value={t.githubRepo ?? ''} placeholder="optional" onChange={(e) => updTrack(i, { githubRepo: e.target.value || undefined })} /></L>}
              </div>
              <div className="mt-3">
                <span className="label">Daily hours schedule</span>
                {t.daily.map((e, j) => (
                  <div key={j} className="mt-1 flex items-center gap-2">
                    <span className="text-fg-3">from</span>
                    <input type="date" aria-label="From" className="field num" value={e.from} onChange={(ev) => updTrack(i, { daily: t.daily.map((x, k) => (k === j ? { ...x, from: ev.target.value } : x)) })} />
                    <input type="number" aria-label="Hours" step={0.25} min={0} className="field num w-20" value={e.hours} onChange={(ev) => updTrack(i, { daily: t.daily.map((x, k) => (k === j ? { ...x, hours: Number(ev.target.value) } : x)) })} />
                    <span className="text-fg-3">h/day</span>
                    {t.daily.length > 1 && <button className="text-fg-3 hover:text-fg" aria-label="Remove entry" onClick={() => updTrack(i, { daily: t.daily.filter((_, k) => k !== j) })}>×</button>}
                  </div>
                ))}
                <button className="mt-2 text-xs text-fg-3 hover:text-fg" onClick={() => updTrack(i, { daily: [...t.daily, { from: c.end, hours: 1 }] })}>+ schedule change</button>
              </div>
              <div className="mt-3 flex justify-between text-xs">
                <span className="num text-fg-3">id: {t.id}</span>
                <span className="flex gap-3">
                  {i > 0 && <button className="text-fg-3 hover:text-fg" onClick={() => { const ts = [...c.tracks]; [ts[i - 1], ts[i]] = [ts[i], ts[i - 1]]; upd({ tracks: ts }) }}>move up</button>}
                  <button className="text-fg-3 hover:text-fg" onClick={() => confirm(`Remove ${t.name}? Its logs stay in the database.`) && upd({ tracks: c.tracks.filter((_, j) => j !== i) })}>remove</button>
                </span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Terms">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {configs.map((x) => (
            <button key={x.id} className={`btn text-sm ${x.id === current.id ? 'btn-on' : ''}`} onClick={() => saveConfig(x).then(() => flash(`Switched to ${x.name}`))}>{x.name}</button>
          ))}
          <button className="btn text-sm" onClick={() => {
            const name = prompt('Name for the new term', 'Spring 2027')
            if (!name) return
            const next: TermConfig = { ...c, id: uniqueId(slug(name), configs as unknown as Track[]), name, start: c.end, end: c.end, tracks: c.tracks.map((t) => ({ ...t, daily: [{ from: c.end, hours: t.daily[t.daily.length - 1]?.hours ?? 1 }] })) }
            saveConfig(next).then(() => flash('New term created. Set its dates.'))
          }}>New term from current</button>
          <button className="btn text-sm" onClick={() => setC(DEFAULT_CONFIG)}>Load default</button>
        </div>
        <p className="mt-2 text-xs text-fg-3">A term is a JSON config: dates, tracks, targets. Data is shared across terms; each term shows its own date range.</p>
      </Section>

      <SyncSettings flash={flash} />
      <SocialSettings flash={flash} />

      <Section title="Data">
        <div className="flex flex-wrap gap-2">
          <button className="btn text-sm" onClick={async () => {
            const blob = new Blob([await exportAll()], { type: 'application/json' })
            const a = document.createElement('a')
            a.href = URL.createObjectURL(blob)
            a.download = `lockin-export-${new Date().toISOString().slice(0, 10)}.json`
            a.click()
          }}>Export JSON</button>
          <label className="btn cursor-pointer text-sm">Import JSON<input type="file" accept="application/json" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try { flash(`Imported ${await importAll(await f.text())} records`) } catch (err) { flash(`Import failed: ${(err as Error).message}`) }
          }} /></label>
          <button className="btn text-sm" onClick={() => {
            const blob = new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' })
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${current.id}.json`; a.click()
          }}>Export term config</button>
          <label className="btn cursor-pointer text-sm">Import term config<input type="file" accept="application/json" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try { const j = JSON.parse(await f.text()); if (!validateConfig(j)) throw new Error('invalid config'); await saveConfig(j); flash(`Loaded ${j.name}`) } catch (err) { flash(`Import failed: ${(err as Error).message}`) }
          }} /></label>
        </div>
      </Section>
    </div>
  )
}

function uniqueId(base: string, existing: { id: string }[]): string {
  let id = base
  for (let i = 2; existing.some((t) => t.id === id); i++) id = `${base}-${i}`
  return id
}

function L({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  )
}

function SyncSettings({ flash }: { flash: (m: string) => void }) {
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [has, setHas] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    kvGet<{ repo: string; token: string } | null>('sync', null).then((s) => {
      if (s) { setRepo(s.repo); setHas(!!s.token) }
    })
  }, [])
  return (
    <Section title="GitHub sync">
      <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <L label="Data repo (owner/name)"><input className="field w-full" placeholder="you/lockin-data" value={repo} onChange={(e) => setRepo(e.target.value.trim())} /></L>
        <L label={has ? 'Token (saved; enter to replace)' : 'Fine-grained token'}><input type="password" autoComplete="off" className="field w-full" placeholder={has ? '••••••••' : 'github_pat_...'} value={token} onChange={(e) => setToken(e.target.value.trim())} /></L>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn text-sm" disabled={!repo.includes('/')} onClick={async () => {
          const prev = await kvGet<{ repo: string; token: string } | null>('sync', null)
          await kvSet('sync', { repo, token: token || prev?.token || '' })
          setToken(''); setHas(!!(token || prev?.token)); flash('Sync settings saved'); runSync()
        }}>Save</button>
        <button className="btn text-sm" disabled={!has || busy} onClick={async () => { setBusy(true); await runSync(); setBusy(false); flash(useUI.getState().sync.detail ?? '') }}>Sync now</button>
        <button className="btn text-sm" disabled={!has || busy} onClick={async () => {
          setBusy(true)
          try { flash(`Restored ${await restoreAll()} records`) } catch (e) { flash(`Restore failed: ${(e as Error).message}`) }
          setBusy(false)
        }}>Restore from GitHub</button>
        {has && <button className="btn text-sm" onClick={async () => { await kvSet('sync', { repo, token: '' }); setHas(false); useUI.getState().setSync({ state: 'off' }); flash('Token removed') }}>Remove token</button>}
      </div>
      <p className="mt-2 text-xs text-fg-3">Token: fine-grained, repository access limited to the data repo, Contents read and write. Stored only in this browser's IndexedDB.</p>
    </Section>
  )
}

function SocialSettings({ flash }: { flash: (m: string) => void }) {
  const cur = socialConfig()
  const [url, setUrl] = useState(cur?.url ?? '')
  const [key, setKey] = useState(cur?.key ?? '')
  return (
    <Section title="Leaderboard server">
      <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <L label="Supabase URL"><input className="field w-full" placeholder="https://xyz.supabase.co" value={url} onChange={(e) => setUrl(e.target.value.trim())} /></L>
        <L label="Anon (public) key"><input className="field w-full" placeholder="eyJ..." value={key} onChange={(e) => setKey(e.target.value.trim())} /></L>
      </div>
      <div className="mt-3 flex gap-2">
        <button className="btn text-sm" disabled={!url.startsWith('https://') || !key} onClick={() => { saveSocialConfig({ url, key }); flash('Leaderboard server saved') }}>Save</button>
        <button className="btn text-sm" onClick={() => { saveSocialConfig(null); setUrl(''); setKey(''); flash('Using build defaults') }}>Reset</button>
      </div>
      <p className="mt-2 text-xs text-fg-3">Only needed for a self-hosted copy. The anon key is public; row-level security protects the data.</p>
    </Section>
  )
}
