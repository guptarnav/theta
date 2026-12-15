import { useMemo } from 'react'
import { CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { today as todayKey } from '../lib/actions'
import { addDays, daysBetween } from '../lib/day'
import { useData } from '../lib/hooks'
import { zetamacSeries } from '../lib/stats'
import { median, weakness } from '../lib/weakness'
import { ALL_FAMILIES, familyLabel, OP_SYMBOL, type Op } from '../lib/zetamac'
import { Section, Stat } from '../components/ui'
import { useUI } from '../store'
import { obsFrom } from './Zetamac'

const axis = { stroke: 'var(--fg-3)', fontSize: 11, tickLine: false, axisLine: false } as const
const tip = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }, labelStyle: { color: 'var(--fg-2)' } }

export default function ZetamacStats() {
  const d = useData()
  const c = useUI((s) => s.config)
  const target = c.tracks.find((t) => t.kind === 'zetamac')?.unitTarget ?? 10
  const today = todayKey()
  const z = useMemo(() => zetamacSeries(d.games), [d.games])
  const all = d.games
  const obs = useMemo(() => obsFrom(all), [all])
  const scores = useMemo(() => weakness(obs, today), [obs, today])

  const opSeries = useMemo(() => {
    const days = [...new Set(all.map((g) => g.day))].sort()
    return days.map((day) => {
      const row: Record<string, number | string> = { day: day.slice(5) }
      for (const op of ['+', '-', '*', '/'] as Op[]) {
        const ms = all.filter((g) => g.day === day).flatMap((g) => g.problems.filter((p) => p.op === op).map((p) => p.ms))
        if (ms.length) row[op] = Math.round(median(ms))
      }
      return row
    })
  }, [all])

  const heatDays = daysBetween(addDays(today, -13), today)
  const heat = useMemo(() => {
    const m = new Map<string, number[]>()
    for (const g of all) for (const p of g.problems) {
      const k = `${p.family}|${g.day}`
      const a = m.get(k)
      if (a) a.push(p.ms)
      else m.set(k, [p.ms])
    }
    const med = new Map([...m].map(([k, v]) => [k, median(v)]))
    const overall = median(obs.map((o) => o.ms)) || 1
    return { med, overall }
  }, [all, obs])
  const famsPresent = ALL_FAMILIES.filter((f) => obs.some((o) => o.family === f))

  const slowest = useMemo(() => {
    const m = new Map<string, { label: string; ms: number[]; wrong: number }>()
    for (const g of all) for (const p of g.problems) {
      const k = `${p.a}${p.op}${p.b}`
      const e = m.get(k) ?? { label: `${p.a} ${OP_SYMBOL[p.op]} ${p.b}`, ms: [], wrong: 0 }
      e.ms.push(p.ms)
      e.wrong += p.wrong
      m.set(k, e)
    }
    return [...m.values()].map((e) => ({ ...e, med: median(e.ms) })).sort((a, b) => b.med - a.med).slice(0, 20)
  }, [all])

  if (!all.length) return <p className="text-sm text-fg-3">Play a game to see stats.</p>

  const pts = z.points.map((p) => ({ ...p, n: p.i + 1 }))
  return (
    <div>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Stat label="Personal best">{z.pb}</Stat>
        <Stat label="7-game avg">{z.avg7?.toFixed(1) ?? '-'}</Stat>
        <Stat label="Baseline">{z.baseline?.toFixed(1) ?? '-'}</Stat>
        <Stat label="Delta">
          <span className={z.delta != null && z.delta >= target ? 'text-accent' : ''}>{z.delta != null ? (z.delta >= 0 ? '+' : '') + z.delta.toFixed(1) : '-'}</span>
          <span className="text-fg-3 text-sm"> / +{target}</span>
        </Stat>
      </div>

      <Section title="Score per game (120 s standard)">
        <div className="h-56">
          <ResponsiveContainer>
            <ComposedChart data={pts} margin={{ left: -20, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="n" {...axis} type="number" domain={['dataMin', 'dataMax']} allowDecimals={false} />
              <YAxis {...axis} domain={['auto', 'auto']} />
              <Tooltip {...tip} />
              <Scatter dataKey="score" fill="var(--fg-3)" isAnimationActive={false} />
              <Line dataKey="avg7" stroke="var(--fg)" dot={false} strokeWidth={1.5} isAnimationActive={false} />
              {z.baseline != null && <ReferenceLine y={z.baseline} stroke="var(--fg-3)" strokeDasharray="3 3" label={{ value: 'baseline', fill: 'var(--fg-3)', fontSize: 10, position: 'insideBottomLeft' }} />}
              {z.baseline != null && <ReferenceLine y={z.baseline + target} stroke="var(--accent)" strokeDasharray="3 3" label={{ value: 'target', fill: 'var(--accent)', fontSize: 10, position: 'insideTopLeft' }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Section>

      <Section title="Median latency per operation (ms)">
        <div className="h-48">
          <ResponsiveContainer>
            <LineChart data={opSeries} margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="day" {...axis} />
              <YAxis {...axis} />
              <Tooltip {...tip} />
              <Line dataKey="+" name="add" stroke="var(--fg)" dot={false} isAnimationActive={false} />
              <Line dataKey="-" name="sub" stroke="var(--fg-2)" strokeDasharray="4 2" dot={false} isAnimationActive={false} />
              <Line dataKey="*" name="mul" stroke="var(--fg-3)" dot={false} isAnimationActive={false} />
              <Line dataKey="/" name="div" stroke="var(--fg-3)" strokeDasharray="2 2" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-1 flex gap-4 text-xs text-fg-3"><span>— add</span><span>- - sub</span><span>— mul (light)</span><span>··· div</span></div>
      </Section>

      <Section title="Median latency by fact family, last 14 days">
        <div className="overflow-x-auto">
          <table className="num text-[10px]">
            <tbody>
              {famsPresent.map((f) => (
                <tr key={f}>
                  <td className="whitespace-nowrap pr-2 text-right text-fg-2">{familyLabel(f)}</td>
                  {heatDays.map((day) => {
                    const v = heat.med.get(`${f}|${day}`)
                    const r = v ? Math.min(1, Math.max(0.08, (v / heat.overall - 0.5) / 1.5)) : 0
                    return <td key={day} title={v ? `${day}: ${Math.round(v)} ms` : day} className="h-3.5 w-3.5 p-px"><div className="h-3 w-3 rounded-[4px]" style={{ background: v ? 'var(--fg)' : 'var(--surface-2)', opacity: v ? r : 1 }} /></td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-fg-3">Darker is slower relative to your overall median ({Math.round(heat.overall)} ms).</p>
        </div>
      </Section>

      <Section title="Weakness by family">
        <table className="w-full text-sm">
          <thead><tr className="label text-left"><th className="py-1 font-normal">Family</th><th className="font-normal text-right">Latency</th><th className="font-normal text-right">Errors</th><th className="font-normal text-right">Score</th><th /></tr></thead>
          <tbody className="num">
            {scores.map((s) => (
              <tr key={s.family} className="border-t border-line">
                <td className="py-1 font-sans">{familyLabel(s.family)}</td>
                <td className="text-right">{Math.round(s.latency)} ms</td>
                <td className="text-right">{Math.round(s.errorRate * 100)}%</td>
                <td className="text-right">{s.score.toFixed(2)}</td>
                <td className="w-16 text-right text-xs text-fg-3">{s.weak ? 'weak' : s.graduated ? 'cleared' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!scores.length && <p className="text-sm text-fg-3">Needs a few games of data.</p>}
      </Section>

      <Section title="Slowest 20 facts">
        <table className="w-full text-sm">
          <thead><tr className="label text-left"><th className="py-1 font-normal">Fact</th><th className="text-right font-normal">Median</th><th className="text-right font-normal">Seen</th><th className="text-right font-normal">Wrong keys</th></tr></thead>
          <tbody className="num">
            {slowest.map((f) => (
              <tr key={f.label} className="border-t border-line">
                <td className="py-1">{f.label}</td>
                <td className="text-right">{Math.round(f.med)} ms</td>
                <td className="text-right text-fg-2">{f.ms.length}</td>
                <td className="text-right text-fg-2">{f.wrong}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  )
}
