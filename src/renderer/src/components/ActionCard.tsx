import { ArrowUpRight } from 'lucide-react'
import type { RamAction } from '../../../shared/types'
import { cn } from '../lib/cn'
import { ACCENT, ActionIcon } from './ActionIcon'
import { Button } from './ui/Button'
import { RiskBadge } from './ui/RiskBadge'

export function ActionCard({
  action,
  onRun,
  disabled
}: {
  action: RamAction
  onRun: () => void
  disabled: boolean
}): JSX.Element {
  const accent = ACCENT[action.accent]

  return (
    <div className="panel panel-interactive group relative flex flex-col rounded-[8px] p-4">
      <div className="flex items-center justify-between gap-3">
        <span
          className={cn(
            'grid h-8 w-8 place-items-center rounded-md border',
            accent.bg,
            accent.border,
            accent.text
          )}
        >
          <ActionIcon name={action.icon} className="h-4 w-4" />
        </span>
        <RiskBadge risk={action.risk} />
      </div>

      <h3 className="mt-3 text-[13.5px] font-semibold tracking-tight text-ink">{action.title}</h3>
      <p className="mt-1 min-h-[40px] text-[12px] leading-relaxed text-muted">{action.description}</p>

      <div className="tabular mt-3 rounded border border-[var(--line-2)] bg-[var(--inset-3)] px-2.5 py-1.5 font-mono text-[10.5px] text-faint">
        RAMMap {action.switch}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--line-2)] pt-3">
        <span className="truncate text-[11px] text-faint">{action.short}</span>
        <Button
          size="sm"
          variant={action.risk === 'disruptive' ? 'danger' : 'primary'}
          disabled={disabled}
          onClick={onRun}
        >
          Run
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  )
}
