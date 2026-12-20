import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  FlaskConical,
  History as HistoryIcon,
  Trash2,
  XCircle
} from 'lucide-react'
import type { ActionRecord } from '../../../shared/types'
import { formatBytes, formatDuration, formatTimestamp } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'

const STATUS_META = {
  success: { icon: CheckCircle2, tone: 'text-signal', label: 'Success' },
  error: { icon: XCircle, tone: 'text-rose', label: 'Failed' },
  cancelled: { icon: Ban, tone: 'text-amber', label: 'Cancelled' },
  'dry-run': { icon: FlaskConical, tone: 'text-muted', label: 'Dry run' }
} as const

export function HistoryPage({
  history,
  onClear
}: {
  history: ActionRecord[]
  onClear: () => Promise<void>
}): JSX.Element {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [armed])

  const executed = useMemo(
    () => history.filter((record) => record.status !== 'dry-run'),
    [history]
  )
  const success = useMemo(
    () => executed.filter((record) => record.status === 'success').length,
    [executed]
  )
  const successRate = executed.length > 0 ? Math.round((success / executed.length) * 100) : 0
  const last = history[0]

  const clear = async (): Promise<void> => {
    if (!armed) {
      setArmed(true)
      return
    }
    await onClear()
    setArmed(false)
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Audit trail"
        title="Action history"
        subtitle="Last 100 RAMMap runs — outcome, duration and memory delta."
      >
        <Button variant={armed ? 'danger' : 'secondary'} size="sm" onClick={() => void clear()}>
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          {armed ? 'Confirm clear' : 'Clear'}
        </Button>
      </PageHeader>

      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryTile label="Recorded runs" value={String(history.length)} detail="Up to 100 kept" />
        <SummaryTile
          label="Success rate"
          value={executed.length ? `${successRate}%` : '—'}
          detail={`${success} of ${executed.length} live runs`}
        />
        <SummaryTile
          label="Last action"
          value={last ? last.actionTitle : '—'}
          detail={last ? formatTimestamp(last.timestamp) : 'No actions yet'}
        />
      </div>

      {history.length === 0 ? (
        <div className="panel flex flex-col items-center justify-center gap-2 rounded-[8px] px-6 py-16 text-center">
          <HistoryIcon className="h-5 w-5 text-faint" strokeWidth={1.5} />
          <p className="text-[13px] font-medium text-ink">No history yet</p>
          <p className="text-[11px] text-faint">Run a RAMMap action and it will appear here.</p>
        </div>
      ) : (
        <div className="panel overflow-hidden rounded-[8px]">
          {history.map((record, idx) => {
            const meta = STATUS_META[record.status]
            const Icon = meta.icon
            const freed = record.freed
            return (
              <div
                key={record.id}
                className={cn(
                  'flex flex-wrap items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-[var(--overlay-2)]',
                  idx !== history.length - 1 && 'border-b border-[var(--line-1)]'
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', meta.tone)} strokeWidth={1.75} />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium text-ink">{record.actionTitle}</span>
                    <span className={cn('text-[10px] font-semibold uppercase tracking-[0.06em]', meta.tone)}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="tabular mt-0.5 font-mono text-[10.5px] text-faint" title={record.message}>
                    {formatTimestamp(record.timestamp)} · {formatDuration(record.durationMs)} · exit{' '}
                    {record.exitCode ?? '—'}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3 text-right">
                  <div>
                    <div className="tabular flex items-center justify-end gap-1.5 font-mono text-[11px] text-faint">
                      <span>{formatBytes(record.beforeUsed)}</span>
                      <ArrowRight className="h-3 w-3 text-faint" strokeWidth={1.75} />
                      <span className="text-ink">{formatBytes(record.afterUsed)}</span>
                    </div>
                    {record.dryRun ? (
                      <p className="mt-0.5 text-[10px] text-faint">No memory change</p>
                    ) : freed != null ? (
                      <p
                        className={cn(
                          'tabular mt-0.5 font-mono text-[10.5px]',
                          freed >= 0 ? 'text-signal' : 'text-amber'
                        )}
                      >
                        {freed >= 0 ? '−' : '+'}
                        {formatBytes(Math.abs(freed))}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function SummaryTile({
  label,
  value,
  detail
}: {
  label: string
  value: string
  detail: string
}): JSX.Element {
  return (
    <div className="panel rounded-[8px] px-3.5 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">{label}</p>
      <p className="mt-1.5 truncate text-[15px] font-semibold tracking-tight text-ink">{value}</p>
      <p className="tabular mt-0.5 truncate text-[11px] text-faint">{detail}</p>
    </div>
  )
}
