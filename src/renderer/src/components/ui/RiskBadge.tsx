import type { Risk } from '../../../../shared/types'
import { RISK_LABEL } from '../../../../shared/actions'
import { cn } from '../../lib/cn'

const styles: Record<Risk, string> = {
  safe: 'border-signal/25 bg-signal/[0.08] text-[var(--signal-bright)]',
  advanced: 'border-amber/25 bg-amber/[0.08] text-[var(--amber-bright)]',
  disruptive: 'border-rose/30 bg-rose/[0.09] text-[var(--rose-bright)]'
}

export function RiskBadge({ risk, className }: { risk: Risk; className?: string }): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded border px-1.5 py-[2px] text-[10px] font-semibold uppercase tracking-[0.06em]',
        styles[risk],
        className
      )}
    >
      <span className="h-1 w-1 rounded-full bg-current" />
      {RISK_LABEL[risk]}
    </span>
  )
}
