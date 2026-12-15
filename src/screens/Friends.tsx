import { useCallback, useEffect, useState } from 'react'
import { today as todayKey } from '../lib/actions'
import { weekStart, type DayKey } from '../lib/day'
import { socialConfig } from '../lib/social-config'
import { createGroup, joinGroup, leaderboard, leaveGroup, myGroups, myProfile, publish, session, setName, signInEmail, signInOAuth, signOut, type Group, type Profile, type Row } from '../lib/social'
import { fmtShort } from '../lib/quick'
import { Bar } from '../components/ui'
import { useUI } from '../store'

type Metric = 'minutes' | 'problems' | 'zetamac_best' | 'streak'
const METRICS: [Metric, string][] = [['minutes', 'Hours'], ['problems', 'Problems'], ['zetamac_best', 'Zetamac'], ['streak', 'Streak']]
type Period = 'today' | 'week' | 'term'

export default function Friends() {
  const go = useUI((s) => s.go)
  if (!socialConfig())
    return (
      <div className="card p-6">
        <h1 className="text-xl font-semibold">Leaderboards</h1>
        <p className="mt-2 text-sm text-fg-2">This copy of lockin is not connected to a leaderboard server yet. Add a Supabase URL and anon key in Settings, or set them as build variables.</p>
        <button className="btn mt-4" onClick={() => go('settings')}>Open Settings</button>
      </div>
    )
  return <Social />
}

function Social() {
  const [state, setState] = useState<'loading' | 'out' | 'in'>('loading')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  const refresh = useCallback(async () => {
    const s = await session()
    if (!s) return setState('out')
    setProfile(await myProfile())
    setState('in')
    publish(useUI.getState().config, todayKey()).catch(() => {})
  }, [])
  useEffect(() => {
    refresh()
  }, [refresh])

  if (state === 'loading') return <div className="h-64" />
  if (state === 'out')
    return (
      <div className="card p-6">
        <h1 className="text-xl font-semibold">Compete with friends</h1>
        <p className="mt-2 text-sm text-fg-2">Join a group and see a weekly leaderboard of hours, problems, and Zetamac scores. Only daily totals are shared, never notes or problem lists.</p>
        {sent ? (
          <p className="mt-6 rounded-2xl bg-surface-2 p-4 text-sm">Check {email} for a sign-in link. Open it on this device.</p>
        ) : (
          <form className="mt-6 flex gap-2" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await signInEmail(email); setSent(true) } catch (x) { setErr((x as Error).message) } }}>
            <input type="email" required aria-label="Email" className="field flex-1" placeholder="you@school.edu" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn btn-on" type="submit">Send link</button>
          </form>
        )}
        <div className="mt-3 flex gap-2">
          <button className="btn flex-1" onClick={() => signInOAuth('github').catch((x) => setErr((x as Error).message))}>Continue with GitHub</button>
          <button className="btn flex-1" onClick={() => signInOAuth('google').catch((x) => setErr((x as Error).message))}>Continue with Google</button>
        </div>
        {err && <p className="mt-3 text-sm text-fg-2" role="alert">{err}</p>}
      </div>
    )
  if (!profile) return <NamePrompt onDone={refresh} />
  return <Groups profile={profile} onSignOut={async () => { await signOut(); setState('out') }} />
}

function NamePrompt({ onDone }: { onDone: () => void }) {
  const [name, setN] = useState('')
  return (
    <form className="card p-6" onSubmit={async (e) => { e.preventDefault(); await setName(name); onDone() }}>
      <h1 className="text-xl font-semibold">What should friends see?</h1>
      <input autoFocus aria-label="Display name" className="field mt-4 w-full" placeholder="Display name" maxLength={40} value={name} onChange={(e) => setN(e.target.value)} />
      <button className="btn btn-on mt-4 w-full py-3" disabled={!name.trim()}>Continue</button>
    </form>
  )
}

function Groups({ profile, onSignOut }: { profile: Profile; onSignOut: () => void }) {
  const c = useUI((s) => s.config)
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [active, setActive] = useState<string>(() => localStorage.getItem('lockin-group') ?? '')
  const [metric, setMetric] = useState<Metric>('minutes')
  const [period, setPeriod] = useState<Period>('week')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [mode, setMode] = useState<'' | 'create' | 'join'>('')
  const [input, setInput] = useState('')
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    const gs = await myGroups()
    setGroups(gs)
    if (gs.length && !gs.some((g) => g.id === active)) setActive(gs[0].id)
  }, [active])
  useEffect(() => {
    load().catch((e) => setErr(e.message))
  }, [load])
  useEffect(() => {
    if (!active) return
    localStorage.setItem('lockin-group', active)
    const today = todayKey()
    const from: DayKey = period === 'today' ? today : period === 'week' ? weekStart(today) : c.start
    setRows(null)
    leaderboard(active, from, today).then(setRows).catch((e) => setErr(e.message))
  }, [active, period, c.start])

  const group = groups?.find((g) => g.id === active)
  const sorted = [...(rows ?? [])].sort((a, b) => b[metric] - a[metric] || b.minutes - a.minutes)
  const top = Math.max(1, ...sorted.map((r) => r[metric]))
  const fmt = (r: Row) => (metric === 'minutes' ? fmtShort(r.minutes) : metric === 'streak' ? `${r.streak}d` : String(r[metric]))

  const submit = async () => {
    setErr('')
    try {
      const g = mode === 'create' ? await createGroup(input) : await joinGroup(input)
      setActive(g.id)
      setMode('')
      setInput('')
      await load()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h1 className="text-2xl font-semibold tracking-tight">Friends</h1>
        <button className="text-sm text-fg-3 hover:text-fg-2" onClick={onSignOut}>Sign out {profile.name}</button>
      </div>

      <div className="flex flex-wrap gap-2">
        {groups?.map((g) => <button key={g.id} className={`btn text-sm ${g.id === active ? 'btn-on' : ''}`} onClick={() => setActive(g.id)}>{g.name}</button>)}
        <button className="btn btn-ghost text-sm" onClick={() => setMode(mode === 'join' ? '' : 'join')}>Join</button>
        <button className="btn btn-ghost text-sm" onClick={() => setMode(mode === 'create' ? '' : 'create')}>New group</button>
      </div>
      {mode && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <input autoFocus aria-label={mode === 'join' ? 'Invite code' : 'Group name'} className="field num flex-1 uppercase" placeholder={mode === 'join' ? 'Invite code' : 'Group name, e.g. GT CS 2030'} value={input} onChange={(e) => setInput(e.target.value)} style={{ textTransform: mode === 'join' ? 'uppercase' : 'none' }} />
          <button className="btn btn-on" disabled={!input.trim()}>{mode === 'join' ? 'Join' : 'Create'}</button>
        </form>
      )}
      {err && <p className="px-1 text-sm text-fg-2" role="alert">{err}</p>}

      {groups && !groups.length && !mode && (
        <div className="card p-6 text-sm text-fg-2">Create a group and share its invite code, or join one with a code from a friend.</div>
      )}

      {group && (
        <div className="card p-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2">
            <div className="flex gap-1 rounded-full bg-surface-2 p-1">
              {(['today', 'week', 'term'] as Period[]).map((p) => (
                <button key={p} className={`rounded-full px-3 py-1 text-xs ${period === p ? 'bg-surface text-fg' : 'text-fg-3'}`} onClick={() => setPeriod(p)}>{p === 'week' ? 'This week' : p === 'today' ? 'Today' : 'Term'}</button>
              ))}
            </div>
            <div className="flex gap-1 rounded-full bg-surface-2 p-1">
              {METRICS.map(([m, l]) => (
                <button key={m} className={`rounded-full px-3 py-1 text-xs ${metric === m ? 'bg-surface text-fg' : 'text-fg-3'}`} onClick={() => setMetric(m)}>{l}</button>
              ))}
            </div>
          </div>
          <ol className="mt-2" data-testid="leaderboard">
            {!rows && <li className="h-24" />}
            {sorted.map((r, i) => (
              <li key={r.user_id} className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${r.user_id === profile.id ? 'bg-surface-2' : ''}`}>
                <span className={`num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm ${i === 0 && r[metric] > 0 ? 'bg-accent text-black' : 'bg-surface-3 text-fg-2'}`}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px]">{r.name}{r.user_id === profile.id ? ' (you)' : ''}</span>
                    <span className="num text-[15px] font-medium">{fmt(r)}</span>
                  </div>
                  <Bar value={r[metric] / top} h={4} className="mt-2" label={`${r.name} ${metric}`} />
                </div>
              </li>
            ))}
          </ol>
          <div className="flex items-center justify-between px-3 pb-2 pt-1 text-xs text-fg-3">
            <span>Invite code <span className="num text-fg-2">{group.code}</span></span>
            <span className="flex gap-3">
              <button className="hover:text-fg" onClick={async () => { await navigator.clipboard.writeText(`Join my lockin group: ${location.origin}${location.pathname}#/friends  code ${group.code}`); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>{copied ? 'Copied' : 'Copy invite'}</button>
              <button className="hover:text-fg" onClick={async () => { if (confirm(`Leave ${group.name}?`)) { await leaveGroup(group.id); setActive(''); load() } }}>Leave</button>
            </span>
          </div>
        </div>
      )}
      <p className="px-1 text-xs text-fg-3">Shared per day: total minutes, problems solved, best 2-minute Zetamac score, and streak.</p>
    </div>
  )
}
