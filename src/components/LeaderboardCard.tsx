import { useEffect, useState } from 'react'
import { today as todayKey } from '../lib/actions'
import { weekStart } from '../lib/day'
import { fmtShort } from '../lib/quick'
import { socialConfig } from '../lib/social-config'
import { useUI } from '../store'

interface Mini {
  name: string
  minutes: number
  me: boolean
}

/** Top of the active group this week. Loads the Supabase client only when configured and signed in. */
export function LeaderboardCard() {
  const go = useUI((s) => s.go)
  const [rows, setRows] = useState<Mini[] | null>(null)
  const [state, setState] = useState<'off' | 'out' | 'nogroup' | 'ok'>(socialConfig() ? 'out' : 'off')
  useEffect(() => {
    if (!socialConfig()) return
    let live = true
    import('../lib/social').then(async (s) => {
      const sess = await s.session()
      if (!sess || !live) return
      const groups = await s.myGroups()
      if (!groups.length) return live && setState('nogroup')
      const g = groups.find((x) => x.id === localStorage.getItem('lockin-group')) ?? groups[0]
      const today = todayKey()
      const r = await s.leaderboard(g.id, weekStart(today), today)
      if (!live) return
      setRows(r.sort((a, b) => b.minutes - a.minutes).slice(0, 3).map((x) => ({ name: x.name, minutes: x.minutes, me: x.user_id === sess.user.id })))
      setState('ok')
    }).catch(() => {})
    return () => {
      live = false
    }
  }, [])
  if (state === 'off') return null
  return (
    <button className="card tile block w-full p-5 text-left" onClick={() => go('friends')}>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-fg-2">Leaderboard · this week</span>
        <span className="text-xs text-fg-3">See all</span>
      </div>
      {state === 'ok' && rows ? (
        <ol className="mt-3 space-y-2">
          {rows.map((r, i) => (
            <li key={r.name + i} className="flex items-center gap-3 text-sm">
              <span className={`num flex h-6 w-6 items-center justify-center rounded-full text-xs ${i === 0 ? 'bg-accent text-black' : 'bg-surface-2 text-fg-2'}`}>{i + 1}</span>
              <span className={`flex-1 truncate ${r.me ? 'font-medium' : ''}`}>{r.name}{r.me ? ' (you)' : ''}</span>
              <span className="num">{fmtShort(r.minutes)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-sm text-fg-2">{state === 'nogroup' ? 'Create or join a group to compete.' : 'Sign in to compete with friends.'}</p>
      )}
    </button>
  )
}
