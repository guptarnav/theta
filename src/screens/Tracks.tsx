import { useEffect, useMemo, useState } from 'react'
import { addMilestone, addOutreach, addProb, deleteLog, editMilestone, resolveQueue, reviewProb, reviewQueue, setLeet, setOutreach, today as todayKey, toggleMilestone } from '../lib/actions'
import type { Track } from '../lib/config'
import { dailyTargetHours } from '../lib/config'
import { fmtMinutes, localParts } from '../lib/day'
import type { LcStatus, OutreachStatus } from '../lib/db'
import { followUps } from '../lib/derive'
import { useData } from '../lib/hooks'
import { minutesByDay, pace, paceLine, sumRange, unitsFor, type AppData } from '../lib/stats'
import { Bar, Num, Section } from '../components/ui'
import { useUI } from '../store'
import neet from '../data/neetcode150.json'

export default function Tracks() {
  const { config: c, sub, go } = useUI()
  const d = useData()
  const t = c.tracks.find((x) => x.id === sub)
  if (!t)
    return (
      <div className="card divide-y divide-line overflow-hidden px-4">
        {c.tracks.map((x) => {
          const u = unitsFor(x, d)
          return (
            <button key={x.id} className="flex w-full items-center justify-between gap-4 py-3 text-left" onClick={() => go('tracks', x.id)}>
              <span className="text-sm">{x.name}</span>
              <span className="flex w-1/2 items-center gap-3">
                <Bar value={u.target ? u.done / u.target : 0} />
                <span className="num w-16 text-right text-sm text-fg-2">{fmtU(u.done)}/{u.target ? fmtU(u.target) : '-'}</span>
              </span>
            </button>
          )
        })}
      </div>
    )
  return <TrackDetail t={t} d={d} />
}

const fmtU = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1))

function TrackDetail({ t, d }: { t: Track; d: AppData }) {
  const { config: c, go, openLog } = useUI()
  const today = todayKey()
  const u = unitsFor(t, d)
  const byDay = minutesByDay(d.logs, t.id)
  const total = sumRange(byDay, '0000', '9999')
  const p = u.target ? pace(u.done, u.target, today, c.start, c.end) : null
  const logs = d.logs.filter((l) => l.trackId === t.id).sort((a, b) => b.ts - a.ts).slice(0, 30)
  return (
    <div>
      <button className="text-sm text-fg-3 hover:text-fg-2" onClick={() => go('tracks')}>Tracks /</button>
      <div className="mt-2 flex items-end justify-between gap-4">
        <h1 className="text-xl">{t.name}</h1>
        <button className="btn text-sm" onClick={() => openLog(t.id)}>Log time</button>
      </div>
      <div className="mt-6 grid grid-cols-3 gap-4">
        <div><div className="label">Progress</div><div className="num mt-1 text-3xl"><Num value={u.done} digits={Number.isInteger(u.done) ? 0 : 1} /><span className="text-fg-3 text-lg">/{u.target ? fmtU(u.target) : '-'}</span></div></div>
        <div><div className="label">Hours</div><div className="num mt-1 text-3xl"><Num value={total / 60} digits={1} /></div></div>
        <div><div className="label">Daily target</div><div className="num mt-1 text-3xl">{dailyTargetHours(t, today)}h</div></div>
      </div>
      <Bar value={u.target ? u.done / u.target : 0} className="mt-4" />
      {p && <p className="mt-3 text-sm text-fg-2">{paceLine(t.name, p)}</p>}

      {t.kind === 'leetcode' && <LeetCode d={d} />}
      {t.kind === 'probability' && <Probability d={d} />}
      {t.kind === 'outreach' && <Outreach d={d} />}
      {t.kind === 'milestones' && <Milestones t={t} d={d} />}
      {t.githubRepo && <Commits repo={t.githubRepo} />}

      <Section title="Recent logs">
        {logs.length ? (
          <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
            {logs.map((l) => {
              const lp = localParts(l.ts)
              return (
                <li key={l.id} className="flex items-center justify-between gap-4 py-2">
                  <span className="num text-fg-3">{l.day} {String(lp.h).padStart(2, '0')}:{String(lp.min).padStart(2, '0')}</span>
                  <span className="flex-1 truncate text-fg-2">{l.note}</span>
                  <span className="num">{fmtMinutes(l.minutes)}</span>
                  <button aria-label="Delete log" className="text-fg-3 hover:text-fg" onClick={() => deleteLog(l.id)}>×</button>
                </li>
              )
            })}
          </ul>
        ) : <p className="text-sm text-fg-3">No logs yet.</p>}
      </Section>
    </div>
  )
}

// ---------- LeetCode ----------

function LeetCode({ d }: { d: AppData }) {
  const today = todayKey()
  const [filter, setFilter] = useState<'all' | 'todo' | 'done'>('all')
  const [q, setQ] = useState('')
  const status = new Map(d.leetcode.map((r) => [r.id, r]))
  const queue = resolveQueue(d.leetcode, today)
  const topics = [...new Set(neet.map((p) => p.topic))]
  return (
    <>
      {queue.length > 0 && (
        <Section title={`Re-solve today (${queue.length})`}>
          <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
            {queue.map((r) => {
              const p = neet.find((x) => x.id === r.id)
              return (
                <li key={r.id} className="flex items-center justify-between py-2">
                  <a className="hover:underline" href={p?.url} target="_blank" rel="noreferrer">{p?.name ?? r.id}</a>
                  <button className="btn text-xs" onClick={() => setLeet(r.id, 'alone', 0)}>Re-solved</button>
                </li>
              )
            })}
          </ul>
        </Section>
      )}
      <Section title="NeetCode 150" right={<div className="flex gap-2">{(['all', 'todo', 'done'] as const).map((f) => <button key={f} className={`btn px-2 py-0.5 text-xs ${filter === f ? 'btn-on' : ''}`} onClick={() => setFilter(f)}>{f}</button>)}</div>}>
        <input className="field mb-4 w-full text-sm" placeholder="Filter problems" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter problems" />
        {topics.map((topic) => {
          const ps = neet.filter((p) => p.topic === topic && p.name.toLowerCase().includes(q.toLowerCase())).filter((p) => {
            const s = status.get(p.id)?.status ?? 'todo'
            return filter === 'all' || (filter === 'todo' ? s === 'todo' : s !== 'todo')
          })
          if (!ps.length) return null
          const done = neet.filter((p) => p.topic === topic && (status.get(p.id)?.status ?? 'todo') !== 'todo').length
          const all = neet.filter((p) => p.topic === topic).length
          return (
            <div key={topic} className="mb-6">
              <div className="mb-1 flex justify-between text-xs text-fg-3"><span>{topic}</span><span className="num">{done}/{all}</span></div>
              <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
                {ps.map((p) => <LcRow key={p.id} p={p} rec={status.get(p.id)} />)}
              </ul>
            </div>
          )
        })}
      </Section>
    </>
  )
}

function LcRow({ p, rec }: { p: (typeof neet)[number]; rec?: AppData['leetcode'][number] }) {
  const [min, setMin] = useState('')
  const s: LcStatus = rec?.status ?? 'todo'
  const set = (st: LcStatus) => setLeet(p.id, st, Number(min) || 0)
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <a className={`min-w-0 flex-1 truncate hover:underline ${s !== 'todo' ? 'text-fg-2' : ''}`} href={p.url} target="_blank" rel="noreferrer">{p.name}</a>
      <span className="w-12 text-xs text-fg-3">{p.difficulty}</span>
      {s === 'todo' && <input aria-label={`Minutes for ${p.name}`} className="field num w-14 py-0.5 text-xs" placeholder="min" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} />}
      <span className="flex gap-1">
        {(['alone', 'help'] as const).map((st) => (
          <button key={st} className={`rounded px-2 py-0.5 text-xs ${s === st ? 'bg-accent text-black' : 'border border-line text-fg-3 hover:text-fg'}`} onClick={() => set(s === st ? 'todo' : st)} aria-pressed={s === st}>
            {st === 'alone' ? 'solved' : 'w/ help'}
          </button>
        ))}
      </span>
      {rec?.date && <span className="num w-20 text-right text-xs text-fg-3">{rec.date.slice(5)} · {rec.minutes}m</span>}
    </li>
  )
}

// ---------- Probability ----------

const SOURCES = ['Green Book', 'Fifty Challenging Problems', 'Other']

function Probability({ d }: { d: AppData }) {
  const today = todayKey()
  const last = [...d.probability].sort((a, b) => b.ts - a.ts)[0]
  const nextNum = (n?: string) => (n && /^\d+$/.test(n) ? String(Number(n) + 1) : '')
  const [f, setF] = useState({ source: last?.source ?? SOURCES[0], chapter: last?.chapter ?? '', number: nextNum(last?.number), topic: last?.topic ?? '', minutes: '' })
  const [details, setDetails] = useState(false)
  const queue = reviewQueue(d.probability, today)
  const rows = [...d.probability].sort((a, b) => b.ts - a.ts).slice(0, 40)
  const todayCount = d.probability.filter((r) => r.day === today).length
  const submit = (correct: boolean) => {
    addProb({ source: f.source, chapter: f.chapter, number: f.number || String(d.probability.length + 1), topic: f.topic, correct, minutes: Number(f.minutes) || 0 })
    setF({ ...f, number: nextNum(f.number || String(d.probability.length + 1)), minutes: '' })
  }
  return (
    <>
      {queue.length > 0 && (
        <Section title={`Review today (${queue.length})`}>
          <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
            {queue.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <span>{r.source} {r.chapter}.{r.number} <span className="text-fg-3">{r.topic}</span></span>
                <span className="flex gap-2">
                  <button className="btn text-xs" onClick={() => reviewProb(r.id, true)}>Got it</button>
                  <button className="btn text-xs" onClick={() => reviewProb(r.id, false)}>Missed</button>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <div className="card mt-6 p-5">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-fg-2">Next: {f.source}{f.chapter ? ` ch. ${f.chapter}` : ''}{f.number ? ` #${f.number}` : ''}</span>
          <span className="num text-sm text-fg-3">{todayCount} today</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button className="btn py-4 text-base" onClick={() => submit(true)} data-testid="prob-correct">Got it right</button>
          <button className="btn py-4 text-base" onClick={() => submit(false)} data-testid="prob-wrong">Got it wrong</button>
        </div>
        <button className="mt-3 text-sm text-fg-3 hover:text-fg-2" onClick={() => setDetails(!details)}>{details ? 'Hide details' : 'Change book, chapter, number'}</button>
        {details && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <select aria-label="Source" className="field col-span-2 text-sm" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
            <input aria-label="Chapter" className="field text-sm" placeholder="Chapter" value={f.chapter} onChange={(e) => setF({ ...f, chapter: e.target.value })} />
            <input aria-label="Number" className="field text-sm" placeholder="No." value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} />
            <input aria-label="Topic" className="field text-sm" placeholder="Topic" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} />
          </div>
        )}
        <p className="mt-3 text-xs text-fg-3">Wrong ones come back for review in 2 and 7 days.</p>
      </div>
      <Section title="History">
        <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <span className="num w-12 text-fg-3">{r.day.slice(5)}</span>
              <span className="flex-1 truncate">{r.source} {r.chapter}.{r.number} <span className="text-fg-3">{r.topic}</span></span>
              <span className="num text-fg-3">{r.minutes}m</span>
              <span className={`w-12 text-right text-xs ${r.correct ? 'text-accent' : 'text-fg-3'}`}>{r.correct ? 'right' : 'wrong'}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  )
}

// ---------- Outreach ----------

const OSTATUS: OutreachStatus[] = ['sent', 'replied', 'call', 'rejected', 'no reply']

function Outreach({ d }: { d: AppData }) {
  const today = todayKey()
  const [f, setF] = useState({ company: '', founder: '', date: today })
  const fups = new Set(followUps(d.outreach, today).map((r) => r.id))
  const rows = [...d.outreach].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  const counts = OSTATUS.map((s) => [s, d.outreach.filter((r) => r.status === s).length] as const)
  return (
    <>
      <div className="card mt-6 p-5">
        <div className="flex gap-2">
          <input aria-label="Company" className="field min-w-0 flex-1 text-sm" placeholder="Company (optional)" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} />
          <input aria-label="Founder" className="field min-w-0 flex-1 text-sm" placeholder="Founder (optional)" value={f.founder} onChange={(e) => setF({ ...f, founder: e.target.value })} />
        </div>
        <button className="btn btn-on mt-3 w-full py-3.5 text-base" onClick={() => { addOutreach(f.company || 'Untitled', f.founder, today); setF({ ...f, company: '', founder: '' }) }} data-testid="outreach-add">+1 email sent</button>
        <div className="num mt-3 flex flex-wrap gap-3 text-xs text-fg-3">{counts.map(([s, n]) => <span key={s}>{s} {n}</span>)}</div>
      </div>
      <Section title="Emails">
        <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="num w-12 text-fg-3">{r.date.slice(5)}</span>
              <span className="min-w-0 flex-1 truncate">{r.company} <span className="text-fg-3">{r.founder}</span></span>
              {fups.has(r.id) && <button className="btn px-2 py-0.5 text-xs" onClick={() => setOutreach(r.id, { followedUp: today })}>Follow up due</button>}
              {r.followedUp && <span className="text-xs text-fg-3">followed up {r.followedUp.slice(5)}</span>}
              <select aria-label={`Status for ${r.company}`} className="field py-0.5 text-xs" value={r.status} onChange={(e) => setOutreach(r.id, { status: e.target.value as OutreachStatus })}>
                {OSTATUS.map((s) => <option key={s}>{s}</option>)}
              </select>
              <button aria-label="Delete" className="text-fg-3 hover:text-fg" onClick={() => setOutreach(r.id, { deleted: true })}>×</button>
            </li>
          ))}
          {!rows.length && <li className="py-2 text-fg-3">No emails yet.</li>}
        </ul>
        <p className="mt-2 text-xs text-fg-3">Sent emails without a reply after 5 business days are flagged for follow-up.</p>
      </Section>
    </>
  )
}

// ---------- Milestones ----------

function Milestones({ t, d }: { t: Track; d: AppData }) {
  const ms = d.milestones.filter((m) => m.trackId === t.id).sort((a, b) => a.order - b.order)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <Section title="Milestones">
      <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
        {ms.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-2">
            <input type="checkbox" aria-label={m.text} checked={m.done} onChange={() => toggleMilestone(m)} className="accent-[var(--accent)]" />
            {editing === m.id ? (
              <input autoFocus className="field flex-1 text-sm" defaultValue={m.text} onBlur={(e) => { editMilestone(m.id, { text: e.target.value || m.text }); setEditing(null) }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            ) : (
              <span className={`flex-1 ${m.done ? 'text-fg-3 line-through' : ''}`} onDoubleClick={() => setEditing(m.id)}>{m.text}</span>
            )}
            {m.doneDay && <span className="num text-xs text-fg-3">{m.doneDay.slice(5)}</span>}
            <button aria-label="Edit" className="text-xs text-fg-3 hover:text-fg" onClick={() => setEditing(m.id)}>edit</button>
            <button aria-label="Delete" className="text-fg-3 hover:text-fg" onClick={() => editMilestone(m.id, { deleted: true })}>×</button>
          </li>
        ))}
      </ul>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { addMilestone(t.id, text.trim(), ms.length ? ms[ms.length - 1].order + 1 : 0); setText('') } }}>
        <input aria-label="New milestone" className="field flex-1 text-sm" placeholder="Add milestone" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn text-sm" type="submit">Add</button>
      </form>
    </Section>
  )
}

// ---------- RAPT commits ----------

function Commits({ repo }: { repo: string }) {
  const [days, setDays] = useState<{ day: string; n: number }[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const since = new Date(Date.now() - 13 * 86400000).toISOString()
    fetch(`https://api.github.com/repos/${repo}/commits?since=${since}&per_page=100`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub ${r.status}`))))
      .then((cs: { commit: { author: { date: string } } }[]) => {
        const m = new Map<string, number>()
        for (const c of cs) {
          const p = localParts(Date.parse(c.commit.author.date))
          const k = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
          m.set(k, (m.get(k) ?? 0) + 1)
        }
        const out = []
        for (let i = 13; i >= 0; i--) {
          const p = localParts(Date.now() - i * 86400000)
          const k = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
          out.push({ day: k, n: m.get(k) ?? 0 })
        }
        setDays(out)
      })
      .catch((e) => setErr(String(e.message)))
  }, [repo])
  const max = useMemo(() => Math.max(1, ...(days ?? []).map((d) => d.n)), [days])
  return (
    <Section title={`Commits · ${repo}`} right={days && <span className="num text-sm">{days[days.length - 1].n} today</span>}>
      {err && <p className="text-sm text-fg-3">Could not load commits ({err}). Public repos only.</p>}
      {days && (
        <div className="flex h-16 items-end gap-1">
          {days.map((d) => (
            <div key={d.day} className="flex-1 rounded-sm bg-accent" style={{ height: `${Math.max(4, (d.n / max) * 100)}%`, opacity: d.n ? 0.8 : 0.12 }} title={`${d.day}: ${d.n}`} />
          ))}
        </div>
      )}
    </Section>
  )
}
