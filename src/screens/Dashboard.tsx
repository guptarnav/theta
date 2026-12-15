import { useMemo } from 'react'
import { addLog, deleteLog, resolveQueue, reviewQueue, setLeet, today as todayKey } from '../lib/actions'
import type { Track } from '../lib/config'
import { addDays, dayDiff, fmtMinutes } from '../lib/day'
import { followUps, trackTodayMinutes, zetamacPlan } from '../lib/derive'
import { useData, useNow } from '../lib/hooks'
import { defaultMinutes, fmtShort } from '../lib/quick'
import { insightFor, insights, minutesByDay, minutesOn, streaks, todayCompletion, unitsFor, zetamacSeries, type AppData } from '../lib/stats'
import { Bar, Num, PB, Ring, Spark } from '../components/ui'
import { Heatmap } from '../components/Heatmap'
import { LeaderboardCard } from '../components/LeaderboardCard'
import { useUI } from '../store'
import neet from '../data/neetcode150.json'

const NAME = new Map(neet.map((p) => [p.id, p]))

export default function Dashboard() {
  useNow(60000)
  const d = useData()
  const { config: c, go } = useUI()
  const today = todayKey()
  const comp = todayCompletion(c, d.logs, today)
  const byDay = useMemo(() => minutesByDay(d.logs), [d.logs])
  const st = streaks(byDay, c.streakMinHours, today)
  const daysLeft = Math.max(0, dayDiff(today, c.end))
  const z = useMemo(() => zetamacSeries(d.games), [d.games])
  const plan = zetamacPlan(c, d, today)
  const insight = useMemo(() => insightFor(insights(d, c, today), today), [d, c, today])
  const resolves = resolveQueue(d.leetcode, today)
  const reviews = reviewQueue(d.probability, today)
  const fups = followUps(d.outreach, today)
  const todayMin = minutesOn(d.logs, today)
  const prevBestDay = Math.max(0, ...[...byDay.entries()].filter(([k]) => k < today).map(([, v]) => v))
  const heatFrom = c.start <= today ? c.start : addDays(today, -27)
  const active = c.tracks.filter((t) => trackTodayMinutes(t, d, today).target > 0 || minutesOn(d.logs, today, t.id) > 0)
  const resting = c.tracks.filter((t) => !active.includes(t))

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between px-1">
        <h1 className="text-2xl font-semibold tracking-tight">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h1>
        <span className="num text-sm text-fg-3">{daysLeft}d left</span>
      </div>

      <div className="card flex items-center gap-6 p-5 sm:p-6">
        <Ring value={comp.ratio} size={132} stroke={12}>
          <Num value={comp.ratio * 100} className="text-3xl font-medium" suffix="%" />
        </Ring>
        <div className="min-w-0">
          <div className="num text-4xl font-medium leading-none tracking-tight" data-testid="left-today">
            {comp.left > 0 ? fmtMinutes(comp.left) : 'Done'}
          </div>
          <div className="mt-2 text-sm text-fg-2">
            {comp.left > 0 ? `left across ${comp.tracksLeft} track${comp.tracksLeft === 1 ? '' : 's'}` : 'Every target met today.'}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="num rounded-full bg-surface-2 px-3 py-1 text-xs text-fg-2" data-testid="streak">
              {st.current} day streak
            </span>
            <span className="num rounded-full bg-surface-2 px-3 py-1 text-xs text-fg-2">
              {fmtMinutes(todayMin)} today
              <PB show={todayMin > 0 && prevBestDay > 0 && todayMin > prevBestDay} />
            </span>
          </div>
        </div>
      </div>

      {insight && <p className="px-1 text-sm text-fg-2" data-testid="insight">{insight}</p>}

      <div className="grid grid-cols-2 gap-3">
        {active.map((t) => <TrackTile key={t.id} t={t} d={d} />)}
      </div>
      {resting.length > 0 && (
        <div className="flex flex-wrap gap-2 px-1 text-xs text-fg-3">
          <span>Not scheduled today:</span>
          {resting.map((t) => <button key={t.id} className="underline-offset-2 hover:underline" onClick={() => useUI.getState().openLog(t.id)}>{t.name}</button>)}
        </div>
      )}

      {(resolves.length > 0 || reviews.length > 0 || fups.length > 0) && (
        <div className="card p-2">
          <div className="px-3 pb-1 pt-2 text-sm font-medium text-fg-2">Due today</div>
          <ul className="text-sm">
            {resolves.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-surface-2">
                <a href={NAME.get(r.id)?.url} target="_blank" rel="noreferrer" className="min-w-0 truncate">Re-solve {NAME.get(r.id)?.name ?? r.id}</a>
                <button className="btn shrink-0 px-3 py-1 text-xs" onClick={() => setLeet(r.id, 'alone', 0)}>Done</button>
              </li>
            ))}
            {reviews.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-surface-2">
                <span className="min-w-0 truncate">Review {r.source} {r.chapter}.{r.number}</span>
                <button className="btn shrink-0 px-3 py-1 text-xs" onClick={() => go('tracks', 'probability')}>Open</button>
              </li>
            ))}
            {fups.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-surface-2">
                <span className="min-w-0 truncate">Follow up with {r.founder || r.company}</span>
                <button className="btn shrink-0 px-3 py-1 text-xs" onClick={() => go('tracks', 'outreach')}>Open</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <LeaderboardCard />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-fg-2">Consistency</span>
            <span className="num text-xs text-fg-3">best {st.longest}</span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <Heatmap byDay={byDay} from={heatFrom} to={c.end > today ? c.end : today} today={today} fullMin={c.streakMinHours * 60} cell={13} gap={4} />
          </div>
        </div>
        <button className="card tile flex flex-col justify-start p-5 text-left" onClick={() => go('zetamac', 'play')}>
          <div className="flex w-full items-baseline justify-between">
            <span className="text-sm font-medium text-fg-2">Mental math</span>
            <span className="text-xs text-fg-3">Z to play</span>
          </div>
          <div className="mt-3 flex w-full items-end justify-between gap-3">
            <div>
              <div className="num text-3xl font-medium">{z.avg7 != null ? z.avg7.toFixed(1) : '-'}</div>
              <div className="text-xs text-fg-3">7-game avg{z.pb ? ` · best ${z.pb}` : ''}</div>
            </div>
            <Spark values={z.points.slice(-30).map((p) => p.score)} />
          </div>
          {plan && <p className="mt-3 text-xs text-fg-2" data-testid="zplan">{plan}</p>}
        </button>
      </div>
    </div>
  )
}

function TrackTile({ t, d }: { t: Track; d: AppData }) {
  const { openLog, setUndo, go } = useUI()
  const today = todayKey()
  const tm = trackTodayMinutes(t, d, today)
  const u = unitsFor(t, d)
  const amount = defaultMinutes(t, today)
  const ratio = tm.target ? tm.done / tm.target : tm.done > 0 ? 1 : 0
  const done = ratio >= 1
  const isZ = t.kind === 'zetamac'
  const tap = async () => {
    if (isZ) {
      sessionStorage.setItem('lockin-autostart', '1')
      go('zetamac', 'play')
      return
    }
    const id = await addLog(t.id, amount)
    setUndo({ label: `+${fmtShort(amount)} ${t.name}`, run: () => deleteLog(id), alt: { label: 'Change', run: () => { deleteLog(id); openLog(t.id) } } })
  }
  return (
    <div className="tile relative flex flex-col p-4" data-testid={`tile-${t.id}`}>
      <button className="absolute inset-0 rounded-[var(--radius)]" aria-label={isZ ? `Play Zetamac for ${t.name}` : `Log ${fmtShort(amount)} to ${t.name}`} onClick={tap} />
      <div className="pointer-events-none flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[15px] font-medium leading-snug">{t.name}</span>
        <span className={`num shrink-0 rounded-full px-2 py-0.5 text-xs ${done ? 'bg-accent text-black' : 'bg-surface-2 text-fg-2'}`}>{isZ ? 'Play' : `+${fmtShort(amount)}`}</span>
      </div>
      <div className="pointer-events-none num mt-3 text-2xl font-medium tracking-tight">
        {fmtShort(tm.done)}
        <span className="text-base text-fg-3"> / {tm.target ? fmtShort(tm.target) : '-'}</span>
      </div>
      <Bar value={ratio} className="pointer-events-none mt-3" label={`${t.name} today`} />
      <div className="mt-3 flex items-center justify-between text-xs text-fg-3">
        <span className="num pointer-events-none" data-testid={`units-${t.id}`}>
          {u.target ? `${fmtU(u.done)}/${fmtU(u.target)} ${t.unitLabel.split(' ')[0]}` : ''}
        </span>
        <button className="relative z-10 -mr-2 -mb-1 flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-3 hover:text-fg" aria-label={`More options for ${t.name}`} onClick={() => openLog(t.id)}>
          •••
        </button>
      </div>
    </div>
  )
}

const fmtU = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1))
export function fmtDate(k: string) {
  const [y, m, dd] = k.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}
