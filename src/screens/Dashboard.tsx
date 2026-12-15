import { useMemo } from 'react'
import { resolveQueue, reviewQueue, setLeet, today as todayKey } from '../lib/actions'
import { addDays, dayDiff, fmtMinutes } from '../lib/day'
import { followUps, trackTodayMinutes, zetamacPlan } from '../lib/derive'
import { useData, useNow } from '../lib/hooks'
import { insightFor, insights, minutesByDay, minutesOn, streaks, todayCompletion, unitsFor, zetamacSeries } from '../lib/stats'
import { Bar, Num, PB, Ring, Section, Spark } from '../components/ui'
import { Heatmap } from '../components/Heatmap'
import { useUI } from '../store'
import neet from '../data/neetcode150.json'

const NAME = new Map(neet.map((p) => [p.id, p]))

export default function Dashboard() {
  useNow(60000)
  const d = useData()
  const { config: c, openLog, go } = useUI()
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

  return (
    <div>
      <div className="flex items-center gap-6 sm:gap-10">
        <Ring value={comp.ratio} size={148}>
          <Num value={comp.ratio * 100} className="text-3xl" />
          <span className="label mt-1">today %</span>
        </Ring>
        <div className="min-w-0">
          <div className="label">Left today</div>
          <div className="num mt-1 text-4xl leading-none sm:text-5xl" data-testid="left-today">
            {comp.left > 0 ? fmtMinutes(comp.left) : 'Done'}
          </div>
          <div className="mt-2 text-sm text-fg-2">
            {comp.left > 0 ? `across ${comp.tracksLeft} track${comp.tracksLeft === 1 ? '' : 's'}` : 'All daily targets met.'}
          </div>
          <div className="num mt-3 text-sm text-fg-3">
            {fmtMinutes(todayMin)} logged
            <PB show={todayMin > 0 && prevBestDay > 0 && todayMin > prevBestDay} />
            <span className="mx-2">·</span>
            {daysLeft} days to {fmtDate(c.end)}
          </div>
        </div>
      </div>

      {insight && <p className="mt-6 text-sm text-fg-2" data-testid="insight">{insight}</p>}

      <Section title="Tracks">
        <div className="divide-y divide-line border-y border-line">
          {c.tracks.map((t) => {
            const tm = trackTodayMinutes(t, d, today)
            const u = unitsFor(t, d)
            const tgt = u.target ?? 0
            return (
              <div key={t.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[140px_1fr_auto]">
                <button className="truncate text-left text-sm hover:underline underline-offset-2" onClick={() => go('tracks', t.id)}>
                  {t.name}
                </button>
                <div className="col-span-2 row-start-2 grid gap-1.5 sm:col-span-1 sm:row-start-auto">
                  <Bar value={tm.target ? tm.done / tm.target : tm.done > 0 ? 1 : 0} />
                  <Bar value={tgt ? u.done / tgt : 0} h={2} />
                </div>
                <div className="flex items-center gap-3 sm:col-start-3 sm:row-start-1">
                  <span className="num text-sm" title="today / daily target">
                    {fmtMinutes(tm.done)}
                    <span className="text-fg-3">/{tm.target ? fmtMinutes(tm.target) : '-'}</span>
                  </span>
                  <span className="num w-16 text-right text-sm text-fg-2" data-testid={`units-${t.id}`}>
                    {fmtU(u.done)}/{tgt ? fmtU(tgt) : '-'}
                  </span>
                  <button aria-label={`Log ${t.name}`} className="btn px-2 py-0.5 text-sm" onClick={() => openLog(t.id)}>+</button>
                </div>
              </div>
            )
          })}
        </div>
        <div className="mt-2 text-xs text-fg-3">Upper bar: today. Lower bar: full term.</div>
      </Section>

      <Section title="Chain" right={<span className="num text-sm text-fg-2">longest {st.longest}</span>}>
        <div className="flex items-end gap-6">
          <div>
            <div className="num text-4xl" data-testid="streak">{st.current}</div>
            <div className="label mt-1">day streak</div>
          </div>
          <div className="overflow-x-auto">
            <Heatmap byDay={byDay} from={heatFrom} to={c.end > today ? c.end : today} today={today} fullMin={c.streakMinHours * 60} />
          </div>
        </div>
      </Section>

      <Section title="Mental math" right={<button className="btn text-xs" onClick={() => go('zetamac', 'play')}>Play (Z)</button>}>
        <div className="flex items-center justify-between gap-4">
          <div>
            {plan && <p className="text-sm" data-testid="zplan">{plan}</p>}
            <p className="num mt-1 text-sm text-fg-3">
              {z.games.length ? `avg7 ${z.avg7?.toFixed(1)} · pb ${z.pb}${z.baseline != null ? ` · base ${z.baseline.toFixed(1)}` : ''}` : 'No games yet.'}
            </p>
          </div>
          <Spark values={z.points.slice(-30).map((p) => p.score)} />
        </div>
      </Section>

      {(resolves.length > 0 || reviews.length > 0 || fups.length > 0) && (
        <Section title="Queues">
          <ul className="divide-y divide-line border-y border-line text-sm">
            {resolves.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <span><span className="label mr-2">Re-solve</span><a href={NAME.get(r.id)?.url} target="_blank" rel="noreferrer" className="hover:underline">{NAME.get(r.id)?.name ?? r.id}</a></span>
                <button className="btn text-xs" onClick={() => setLeet(r.id, 'alone', 0)}>Done</button>
              </li>
            ))}
            {reviews.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <span><span className="label mr-2">Review</span>{r.source} {r.chapter}.{r.number}</span>
                <button className="btn text-xs" onClick={() => go('tracks', 'probability')}>Open</button>
              </li>
            ))}
            {fups.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <span><span className="label mr-2">Follow up</span>{r.founder}, {r.company}</span>
                <button className="btn text-xs" onClick={() => go('tracks', 'outreach')}>Open</button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

const fmtU = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1))
export function fmtDate(k: string) {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}
