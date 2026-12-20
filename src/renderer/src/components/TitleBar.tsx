import { useMemoryFeed } from '../lib/memoryFeed'
import { useEffect, useState } from 'react'
import { Minus, Square, X } from 'lucide-react'
import logoUrl from '../assets/logo.svg?url'
import { cn } from '../lib/cn'

export function TitleBar({ version }: { version: string }): JSX.Element {
  const lastUpdateAt = useMemoryFeed().at(-1)?.timestamp ?? null
  const [maximized, setMaximized] = useState(false)
  const [expired, setExpired] = useState<number | null>(null)

  useEffect(() => {
    void window.api.window.isMaximized().then(setMaximized)
    return window.api.window.onMaximized(setMaximized)
  }, [])

  useEffect(() => {
    if (lastUpdateAt === null) return
    const timer = window.setTimeout(() => setExpired(lastUpdateAt), Math.max(0, lastUpdateAt + 6000 - Date.now()))
    return () => window.clearTimeout(timer)
  }, [lastUpdateAt])

  const live = lastUpdateAt !== null && expired !== lastUpdateAt && Date.now() - lastUpdateAt < 6000

  const toggleMaximize = async (): Promise<void> => {
    const next = await window.api.window.toggleMaximize()
    setMaximized(next)
  }

  return (
    <header
      onDoubleClick={() => void toggleMaximize()}
      className="titlebar hairline-b relative z-30 flex h-10 shrink-0 items-stretch justify-between bg-[var(--chrome)]"
    >
      <div className="flex min-w-0 items-center gap-2.5 pl-3">
        <img src={logoUrl} alt="" className="h-5 w-5 shrink-0 rounded-[5px]" />
        <span className="text-[12px] font-semibold tracking-tight text-ink">Switchboard</span>
        <span className="tabular font-mono text-[10px] text-faint">v{version}</span>
        <span className="mx-1 h-3 w-px bg-[var(--line-4)]" aria-hidden="true" />
        <button
          type="button"
          onClick={() => {
            if (!live) void window.api.restartMonitor()
          }}
          title={live ? 'Live telemetry' : 'Reconnect telemetry'}
          className={cn(
            'no-drag inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-[3px] text-[10px] font-medium transition-colors',
            live
              ? 'border-[var(--line-4)] bg-[var(--overlay-3)] text-muted'
              : 'cursor-pointer border-amber/30 bg-amber/[0.08] text-amber hover:bg-amber/[0.14]'
          )}
        >
          <span
            className={cn(
              'h-[6px] w-[6px] rounded-full',
              live ? 'bg-signal' : 'bg-amber'
            )}
          />
          <span className="tabular uppercase tracking-[0.06em]">
            {live ? 'Live' : 'Reconnect'}
          </span>
        </button>
        <span className="h-3 w-px bg-[var(--line-4)]" aria-hidden="true" />
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[10px]">
          <span className="font-semibold text-rose">Developer</span>
          <span className="text-faint">—</span>
          <span className="font-medium text-[var(--signal-bright)]">Flynn</span>
        </span>
      </div>

      <div className="no-drag flex items-stretch">
        <button
          type="button"
          aria-label="Minimize"
          onClick={() => void window.api.window.minimize()}
          className="grid w-[46px] place-items-center text-muted transition-colors hover:bg-[var(--overlay-5)] hover:text-ink"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'Restore' : 'Maximize'}
          onClick={() => void toggleMaximize()}
          className="grid w-[46px] place-items-center text-muted transition-colors hover:bg-[var(--overlay-5)] hover:text-ink"
        >
          <Square className="h-3 w-3" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => void window.api.window.close()}
          className="grid w-[46px] place-items-center text-muted transition-colors hover:bg-[#E81123] hover:text-white"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>
    </header>
  )
}
