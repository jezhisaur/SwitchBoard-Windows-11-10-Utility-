import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'

type Tone = 'cyan' | 'violet' | 'amber' | 'emerald'

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  progress
}: {
  label: string
  value: string
  hint: string
  icon: LucideIcon
  tone: Tone
  progress?: number
}): JSX.Element {
  return (
    <div className="panel panel-interactive rounded-[8px] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">
            {label}
          </p>
          <p className="tabular mt-1.5 truncate font-mono text-[19px] font-semibold leading-none tracking-tight text-ink">
            {value}
          </p>
          <p className="mt-1.5 truncate text-[11px] text-muted">{hint}</p>
        </div>
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)]">
          <Icon className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
        </span>
      </div>
      {progress != null ? (
        <div className="mt-3 h-[3px] overflow-hidden rounded-full bg-[var(--overlay-6)]">
          <div
            className={cn(
              'h-full rounded-full',
              tone === 'emerald' ? 'bg-signal' : tone === 'amber' ? 'bg-amber' : 'bg-muted'
            )}
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      ) : null}
    </div>
  )
}
