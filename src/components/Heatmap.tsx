import { addDays, dayDiff, weekStart, type DayKey } from '../lib/day'
import { fmtMinutes } from '../lib/day'

/** GitHub-style daily heatmap, single-hue intensity. Rows Mon..Sun, columns weeks. */
export function Heatmap({ byDay, from, to, today, fullMin, cell = 11, gap = 3 }: { byDay: Map<DayKey, number>; from: DayKey; to: DayKey; today: DayKey; fullMin: number; cell?: number; gap?: number }) {
  const start = weekStart(from)
  const weeks = Math.floor(dayDiff(start, to) / 7) + 1
  const cells = []
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const k = addDays(start, w * 7 + d)
      if (k < from || k > to) continue
      const m = byDay.get(k) ?? 0
      const r = Math.min(1, m / (fullMin || 1))
      const level = m <= 0 ? 0 : r < 0.25 ? 0.25 : r < 0.5 ? 0.45 : r < 1 ? 0.7 : 1
      const isToday = k === today
      const future = k > today
      cells.push(
        <rect
          key={k}
          x={w * (cell + gap)}
          y={d * (cell + gap)}
          width={cell}
          height={cell}
          rx={Math.max(2, cell / 4)}
          fill={level ? 'var(--accent)' : future ? 'transparent' : 'var(--surface-2)'}
          fillOpacity={level || 1}
          stroke={isToday && !level ? 'var(--fg-3)' : future ? 'var(--line)' : 'none'}
          strokeWidth={1}
        >
          <title>{`${k}: ${fmtMinutes(m)}`}</title>
        </rect>,
      )
    }
  }
  const W = weeks * (cell + gap) - gap
  const H = 7 * (cell + gap) - gap
  return (
    <svg width={W} height={H} viewBox={`-1 -1 ${W + 2} ${H + 2}`} className="max-w-full" role="img" aria-label="Daily hours heatmap">
      {cells}
    </svg>
  )
}
