import { m, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, type ReactNode } from 'react'

const ease = [0.16, 1, 0.3, 1] as const

/** Number that ticks toward its new value (ease-out, 300ms) instead of jumping. */
export function Num({ value, digits = 0, className = '', suffix = '' }: { value: number; digits?: number; className?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  const reduce = useReducedMotion()
  useEffect(() => {
    const fmt = (v: number) => v.toFixed(digits) + suffix
    const from = shown.current
    if (reduce || from === value) {
      shown.current = value
      if (ref.current) ref.current.textContent = fmt(value)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 300)
      const v = from + (value - from) * (1 - Math.pow(1 - k, 3))
      shown.current = v
      if (ref.current) ref.current.textContent = fmt(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, digits, suffix, reduce])
  return (
    <span ref={ref} className={`num ${className}`}>
      {value.toFixed(digits) + suffix}
    </span>
  )
}

/** Thin progress bar. Partial fill is dimmed accent; at 100% it locks into solid accent. */
export function Bar({ value, className = '', h = 6, label = 'Progress' }: { value: number; className?: string; h?: number; label?: string }) {
  const v = Math.max(0, Math.min(1, value || 0))
  const full = v >= 1
  return (
    <div className={`w-full overflow-hidden rounded-full bg-surface-2 ${className}`} style={{ height: h }} role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <m.div
        className="h-full rounded-full bg-accent"
        initial={false}
        animate={{ width: `${v * 100}%`, opacity: full ? 1 : 0.6 }}
        transition={{ width: { type: 'spring', stiffness: 260, damping: 32 }, opacity: { duration: 0.3, ease } }}
      />
    </div>
  )
}

/** Composite daily ring. Closing it fills smoothly and pulses a faint glow exactly once. */
export function Ring({ value, size = 168, stroke = 10, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const v = Math.max(0, Math.min(1, value || 0))
  const r = (size - stroke) / 2
  const closed = v >= 1
  const reduce = useReducedMotion()
  const wasClosed = useRef(closed)
  const pulse = closed && !wasClosed.current && !reduce
  useEffect(() => {
    wasClosed.current = closed
  }, [closed])
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <m.svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        animate={pulse ? { filter: ['drop-shadow(0 0 0px var(--accent))', 'drop-shadow(0 0 10px var(--accent))', 'drop-shadow(0 0 0px var(--accent))'] } : undefined}
        transition={{ duration: 1.2, ease: 'easeOut', delay: 0.3 }}
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <m.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: v, opacity: v > 0 ? 1 : 0 }}
          transition={{ pathLength: { type: 'spring', stiffness: 120, damping: 24 }, opacity: { duration: 0.15 } }}
        />
      </m.svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function Spark({ values, w = 120, h = 28 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return <div style={{ width: w, height: h }} />
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)}`).join(' ')
  return (
    <svg width={w} height={h} aria-hidden>
      <polyline points={pts} fill="none" stroke="var(--fg-2)" strokeWidth={1.25} strokeLinejoin="round" />
    </svg>
  )
}

export function PB({ show }: { show: boolean }) {
  if (!show) return null
  return <span className="num ml-2 align-middle text-[10px] tracking-wider text-accent">PB</span>
}

export function Section({ title, right, children, className = '' }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mt-8 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-medium text-fg-2">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Chips<T extends string | number>({ options, value, onChange, fmt }: { options: T[]; value: T; onChange: (v: T) => void; fmt?: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={String(o)} type="button" className={`btn num text-sm ${o === value ? 'btn-on' : ''}`} onClick={() => onChange(o)}>
          {fmt ? fmt(o) : String(o)}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="num mt-1 text-xl">{children}</div>
    </div>
  )
}
