import { useEffect, useMemo, useState } from 'react'
import { saveReview, today as todayKey } from '../lib/actions'
import { addDays, isoWeek, weekStart } from '../lib/day'
import { db, type ReviewRec } from '../lib/db'
import { useData, useLive } from '../lib/hooks'
import { weekSummary } from '../lib/report'
import { Bar, Section } from '../components/ui'
import { useUI } from '../store'
import { fmtDate } from './Dashboard'

export default function Review() {
  const d = useData()
  const c = useUI((s) => s.config)
  const [from, setFrom] = useState(() => weekStart(todayKey()))
  const week = isoWeek(from)
  const s = useMemo(() => weekSummary(c, d, from, addDays(from, 6) < todayKey() ? addDays(from, 6) : todayKey()), [c, d, from])
  const rec = useLive(() => db.reviews.get(week), [week], undefined as ReviewRec | undefined)
  const [f, setF] = useState({ worked: '', didnt: '', change: '' })
  useEffect(() => setF({ worked: rec?.worked ?? '', didnt: rec?.didnt ?? '', change: rec?.change ?? '' }), [rec, week])
  const save = (next: typeof f) => {
    if (next.worked !== (rec?.worked ?? '') || next.didnt !== (rec?.didnt ?? '') || next.change !== (rec?.change ?? '')) saveReview(week, next)
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <button className="btn text-sm" onClick={() => setFrom(addDays(from, -7))} aria-label="Previous week">←</button>
        <div className="text-center">
          <div className="num text-lg">Week {week}</div>
          <div className="text-xs text-fg-3">{fmtDate(from)} to {fmtDate(addDays(from, 6))}</div>
        </div>
        <button className="btn text-sm" onClick={() => setFrom(addDays(from, 7))} aria-label="Next week" disabled={from >= weekStart(todayKey())}>→</button>
      </div>

      <Section title="Hours vs target">
        <table className="w-full text-sm">
          <tbody className="num">
            {s.rows.map((r) => (
              <tr key={r.name} className="border-t border-line">
                <td className="py-2 font-sans">{r.name}</td>
                <td className="text-right">{r.hours.toFixed(1)}<span className="text-fg-3">/{r.target.toFixed(1)}h</span></td>
                <td className="w-28 pl-4"><Bar value={r.pct} /></td>
                <td className="w-12 text-right text-fg-2">{Math.round(r.pct * 100)}%</td>
                <td className="w-16 text-right text-fg-3">{r.units}</td>
              </tr>
            ))}
            <tr className="border-t border-line"><td className="py-2 font-sans text-fg-2">Total</td><td className="text-right">{s.total.hours.toFixed(1)}<span className="text-fg-3">/{s.total.target.toFixed(1)}h</span></td><td /><td className="text-right text-fg-2">{s.total.target ? Math.round((s.total.hours / s.total.target) * 100) : 0}%</td><td /></tr>
          </tbody>
        </table>
      </Section>

      <Section title="Zetamac">
        <p className="num text-sm">{s.zetamac.games} games · avg {s.zetamac.avg?.toFixed(1) ?? '-'} · prev week {s.zetamac.prevAvg?.toFixed(1) ?? '-'} · best {s.zetamac.best ?? '-'}</p>
        {s.weakest.length > 0 && <p className="mt-1 text-sm text-fg-2">Weakest: {s.weakest.slice(0, 3).map((w) => w.family).join(', ')}</p>}
      </Section>

      <Section title="Behind pace">
        {s.behind.length ? <ul className="text-sm">{s.behind.map((b) => <li key={b.name}>{b.name}: behind by {b.behind}, need {b.needPerDay.toFixed(1)}/day</li>)}</ul> : <p className="text-sm text-fg-3">Nothing behind pace.</p>}
      </Section>

      <Section title="Review">
        {([['worked', 'What worked'], ['didnt', "What didn't"], ['change', 'One change']] as const).map(([k, label]) => (
          <label key={k} className="mb-3 block">
            <span className="label">{label}</span>
            <input className="field mt-1 w-full text-sm" maxLength={200} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} onBlur={() => save(f)} />
          </label>
        ))}
        <p className="text-xs text-fg-3">Saves on blur. Synced to reviews.json.</p>
      </Section>
    </div>
  )
}
