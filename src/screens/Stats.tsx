import { useMemo } from 'react'
import { Bar as RBar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { today as todayKey } from '../lib/actions'
import { totalTargetHours } from '../lib/config'
import { addDays, dayDiff, daysBetween, fmtMinutes } from '../lib/day'
import { useData } from '../lib/hooks'
import { bestWeek, hoursProjection, minutesByDay, pace, paceLine, projection, streaks, sumRange, termTargetMinutes, timeOfDay, unitsFor, weekTotals } from '../lib/stats'
import { Bar, PB, Section, Stat } from '../components/ui'
import { Heatmap } from '../components/Heatmap'
import { useUI } from '../store'
import { fmtDate } from './Dashboard'

const axis = { stroke: 'var(--fg-3)', fontSize: 11, tickLine: false, axisLine: false } as const
const tip = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }, labelStyle: { color: 'var(--fg-2)' }, cursor: { fill: 'var(--surface-2)' } }
const GRAYS = ['#ededee', '#c4c4c8', '#9a9aa1', '#74747b', '#55555b', '#3c3c41', '#2c2c30']

export default function Stats() {
  const d = useData()
  const c = useUI((s) => s.config)
  const today = todayKey()
  const byDay = useMemo(() => minutesByDay(d.logs), [d.logs])
  const st = streaks(byDay, c.streakMinHours, today)
  const wk = weekTotals(byDay, today)
  const prevBestWeek = bestWeek(byDay, today)
  const total = sumRange(byDay, '0000', '9999')
  const activeDays = [...byDay.values()].filter((v) => v > 0).length
  const best = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0]
  const elapsedDays = Math.max(1, Math.min(dayDiff(c.start, today) + 1, dayDiff(c.start, c.end) + 1))
  const termTotal = sumRange(byDay, c.start, c.end)

  const termDays = daysBetween(c.start, c.end)
  const shownDays = termDays.filter((k) => k <= today)
  const stacked = useMemo(
    () =>
      shownDays.map((k) => {
        const row: Record<string, number | string> = { day: k.slice(5) }
        for (const t of c.tracks) row[t.id] = +(d.logs.filter((l) => l.day === k && l.trackId === t.id).reduce((s, l) => s + l.minutes, 0) / 60).toFixed(2)
        return row
      }),
    [shownDays.length, d.logs, c.tracks], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const cumulative = useMemo(() => {
    let a = 0
    let p = 0
    return termDays.map((k) => {
      a += byDay.get(k) ?? 0
      p += totalTargetHours(c, k) * 60
      return { day: k.slice(5), actual: k <= today ? +(a / 60).toFixed(1) : null, pace: +(p / 60).toFixed(1) }
    })
  }, [termDays.length, byDay, c, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const tod = useMemo(() => timeOfDay(d.logs).map((m, h) => ({ h: String(h).padStart(2, '0'), hours: +(m / 60).toFixed(2) })), [d.logs])

  return (
    <div>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
        <Stat label="Total hours">{(total / 60).toFixed(1)}</Stat>
        <Stat label="This week">
          {(wk.thisWeek / 60).toFixed(1)}h<PB show={wk.thisWeek > 0 && prevBestWeek > 0 && wk.thisWeek > prevBestWeek} />
          <span className="ml-2 text-sm text-fg-3">last {(wk.lastWeek / 60).toFixed(1)}h</span>
        </Stat>
        <Stat label="Best day">{best ? `${fmtMinutes(best[1])}` : '-'}<span className="ml-2 text-sm text-fg-3">{best ? fmtDate(best[0]) : ''}</span></Stat>
        <Stat label="Avg per day (term)">{(termTotal / 60 / elapsedDays).toFixed(1)}h</Stat>
        <Stat label="Current streak">{st.current}</Stat>
        <Stat label="Longest streak">{st.longest}</Stat>
      </div>
      <p className="mt-3 text-xs text-fg-3">A streak day needs at least {c.streakMinHours}h logged. {activeDays} days with any work.</p>

      <Section title="Daily hours by track">
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={stacked} margin={{ left: -20, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="day" {...axis} />
              <YAxis {...axis} />
              <Tooltip {...tip} />
              {c.tracks.map((t, i) => <RBar key={t.id} dataKey={t.id} name={t.name} stackId="a" fill={GRAYS[i % GRAYS.length]} isAnimationActive={false} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-fg-2">
          {c.tracks.map((t, i) => <span key={t.id} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: GRAYS[i % GRAYS.length] }} />{t.name}</span>)}
        </div>
      </Section>

      <Section title="Cumulative hours vs target pace">
        <div className="h-48">
          <ResponsiveContainer>
            <LineChart data={cumulative} margin={{ left: -20, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="day" {...axis} />
              <YAxis {...axis} />
              <Tooltip {...tip} />
              <Line dataKey="pace" stroke="var(--fg-3)" strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              <Line dataKey="actual" stroke="var(--accent)" strokeWidth={1.75} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Section>

      <Section title="Last 12 months">
        <div className="overflow-x-auto">
          <Heatmap byDay={byDay} from={addDays(today, -364)} to={today} today={today} fullMin={c.streakMinHours * 60} cell={9} gap={2} />
        </div>
      </Section>

      <Section title="Pace and projection">
        <ul className="card divide-y divide-line overflow-hidden px-4 text-sm">
          {c.tracks.map((t) => {
            const u = unitsFor(t, d)
            const tgt = u.target ?? 0
            const proj = tgt ? projection(u, tgt, today, c.end) : hoursProjection(minutesByDay(d.logs, t.id), termTargetMinutes(t, c), today, c.start, c.end)
            return (
              <li key={t.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-3">
                <span>{tgt ? paceLine(t.name, pace(u.done, tgt, today, c.start, c.end)) : `${t.name}: no unit target.`}</span>
                <span className="num text-right text-fg-2" title={`Projected completion on ${c.end} at the current 7-day rate`}>{Math.round(proj * 100)}%</span>
                <Bar value={proj} h={2} className="col-span-2" />
              </li>
            )
          })}
        </ul>
        <p className="mt-2 text-xs text-fg-3">Right column: projected completion on {fmtDate(c.end)} at the trailing 7-day rate.</p>
      </Section>

      <Section title="When you work (hours by local time of day)">
        <div className="h-40">
          <ResponsiveContainer>
            <BarChart data={tod} margin={{ left: -20, right: 8, top: 8 }}>
              <XAxis dataKey="h" {...axis} interval={2} />
              <YAxis {...axis} />
              <Tooltip {...tip} />
              <RBar dataKey="hours" fill="var(--fg-2)" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Section>
    </div>
  )
}
