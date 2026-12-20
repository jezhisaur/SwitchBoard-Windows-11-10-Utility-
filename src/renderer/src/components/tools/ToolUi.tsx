import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export function ToolSection({
  title,
  description,
  action,
  children,
  className = ''
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <section className={`panel rounded-[8px] p-4 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
          ) : null}
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function ToolEmpty({
  icon: Icon,
  title,
  detail
}: {
  icon: LucideIcon
  title: string
  detail: string
}): JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-[var(--line-4)] bg-[var(--overlay-1)] px-6 py-9 text-center">
      <Icon className="h-4 w-4 text-faint" strokeWidth={1.5} />
      <p className="text-[12px] font-medium text-ink">{title}</p>
      <p className="max-w-md text-[11px] leading-relaxed text-faint">{detail}</p>
    </div>
  )
}

export function MetricTile({
  label,
  value,
  detail,
  icon: Icon
}: {
  label: string
  value: string
  detail: string
  icon?: LucideIcon
}): JSX.Element {
  return (
    <div className="panel rounded-[8px] px-3.5 py-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">{label}</p>
        {Icon ? <Icon className="h-3.5 w-3.5 text-faint" strokeWidth={1.75} /> : null}
      </div>
      <p className="tabular mt-1.5 truncate font-mono text-[19px] font-semibold tracking-tight text-ink">
        {value}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-faint">{detail}</p>
    </div>
  )
}

export function InlineNotice({
  children,
  tone = 'muted'
}: {
  children: ReactNode
  tone?: 'muted' | 'warning' | 'success'
}): JSX.Element {
  const style =
    tone === 'warning'
      ? 'border-amber/25 bg-amber/[0.05] text-muted'
      : tone === 'success'
        ? 'border-signal/20 bg-signal/[0.04] text-muted'
        : 'border-[var(--line-2)] bg-[var(--overlay-1)] text-muted'
  return (
    <div className={`rounded-md border px-3.5 py-2.5 text-[11px] leading-relaxed ${style}`}>
      {children}
    </div>
  )
}
