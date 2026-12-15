import { useState } from 'react'
import { useUI } from '../store'

const COLOR = { synced: 'var(--accent)', pending: 'var(--fg-3)', off: 'var(--fg-3)', error: '#ef4444' }

export function SyncDot({ onSync }: { onSync: () => void }) {
  const sync = useUI((s) => s.sync)
  const [open, setOpen] = useState(false)
  const label = sync.state === 'synced' ? 'Synced' : sync.state === 'pending' ? 'Pending sync' : sync.state === 'off' ? 'Sync off: no token' : 'Sync error'
  return (
    <div className="relative">
      <button aria-label={label} title={label} className="flex h-8 w-8 items-center justify-center rounded-full" onClick={() => (sync.state === 'error' || sync.state === 'off' ? setOpen(!open) : onSync())}>
        <span className="block h-2 w-2 rounded-full" style={{ background: COLOR[sync.state] }} />
      </button>
      {open && (
        <div className="card absolute right-0 top-8 z-40 w-64 p-3 text-xs text-fg-2">
          <div className="mb-2 text-fg">{label}</div>
          <div className="break-words">{sync.detail ?? 'Add a token in Settings.'}</div>
          <div className="mt-3 flex gap-2">
            <button className="btn text-xs" onClick={() => { setOpen(false); onSync() }}>Retry</button>
            <button className="btn text-xs" onClick={() => setOpen(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
