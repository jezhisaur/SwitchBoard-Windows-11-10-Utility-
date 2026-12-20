import { useMemoryFeed } from '../lib/memoryFeed'
import {
  Activity,
  AlertTriangle,
  ChevronRight,
  Database,
  HardDrive,
  Layers3,
  MonitorCog,
  Server,
  Settings2,
  ShieldCheck,
  Timer
} from 'lucide-react'
import { RAM_ACTIONS } from '../../../shared/actions'
import type {
  RamAction,
  RamMapStatus,
  Settings
} from '../../../shared/types'
import type { Page } from '../lib/navigation'
import { formatBytes, formatClock, formatPercent } from '../lib/format'
import { cn } from '../lib/cn'
import { ACCENT, ActionIcon } from './ActionIcon'
import { MemoryGauge } from './MemoryGauge'
import { PageHeader } from './PageHeader'
import { StatCard } from './StatCard'
import { UsageChart } from './UsageChart'

export function Dashboard({
  status,
  settings,
  onAction,
  onNavigate
}: {
  status: RamMapStatus | null
  settings: Settings | null
  onAction: (action: RamAction) => void
  onNavigate: (page: Page) => void
}): JSX.Element {
  const series = useMemoryFeed()
  const memory = series.at(-1) ?? null
  const headroom = memory ? Math.max(0, 100 - memory.usedPercent) : 0

  return (
    <div>
      <PageHeader
        eyebrow="System monitor"
        title="Memory overview"
        subtitle="Live physical memory telemetry from Windows performance counters."
      >
        <span className="tabular inline-flex items-center gap-1.5 rounded border border-[var(--line-3)] bg-[var(--overlay-2)] px-2 py-1 font-mono text-[10.5px] text-faint">
          <span className="h-[6px] w-[6px] rounded-full bg-signal" />
          {memory ? formatClock(memory.timestamp) : '—'}
        </span>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[var(--line-5)] bg-[var(--overlay-3)] px-2.5 text-[12px] font-medium text-muted transition-colors hover:border-[var(--line-8)] hover:text-ink"
        >
          <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          Configure
        </button>
      </PageHeader>

      <div className="grid grid-cols-12 gap-3">
        <section className="panel col-span-12 rounded-[8px] p-4 lg:col-span-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[13px] font-semibold text-ink">Physical memory</h2>
            <span className="text-[11px] text-faint">Current usage</span>
          </div>
          <MemoryGauge memory={memory} />
        </section>

        <div className="col-span-12 grid grid-cols-2 content-start gap-3 lg:col-span-7">
          <StatCard
            label="Available"
            value={formatBytes(memory?.available)}
            hint={`${formatPercent(headroom)} headroom`}
            icon={HardDrive}
            tone="cyan"
          />
          <StatCard
            label="Cached"
            value={formatBytes(memory?.cache)}
            hint="System file cache"
            icon={Database}
            tone="violet"
          />
          <StatCard
            label="Standby"
            value={formatBytes(memory?.standby)}
            hint="Reclaimable pages"
            icon={Layers3}
            tone="amber"
          />
          <StatCard
            label="Commit"
            value={formatPercent(memory?.commitPercent)}
            hint={`${formatBytes(memory?.committed)} / ${formatBytes(memory?.commitLimit)}`}
            icon={Activity}
            tone="emerald"
            progress={memory?.commitPercent ?? 0}
          />
          <section className="panel col-span-2 rounded-[8px] p-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink">Quick actions</h2>
              <button
                type="button"
                onClick={() => onNavigate('actions')}
                className="flex items-center gap-0.5 text-[11px] font-medium text-muted transition-colors hover:text-ink"
              >
                RAMMap tools
                <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>
            {status?.valid ? (
              <div className="mt-3 grid grid-cols-1 gap-[6px] sm:grid-cols-2">
                {RAM_ACTIONS.map((action) => {
                  const accent = ACCENT[action.accent]
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => onAction(action)}
                      className="group flex items-center gap-2.5 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-2.5 py-2 text-left transition-colors hover:border-[var(--line-7)] hover:bg-[var(--overlay-3)]"
                    >
                      <span
                        className={cn(
                          'grid h-7 w-7 shrink-0 place-items-center rounded-md border',
                          accent.bg,
                          accent.border,
                          accent.text
                        )}
                      >
                        <ActionIcon name={action.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium text-ink">
                          {action.title}
                        </span>
                        <span className="tabular block truncate font-mono text-[10px] text-faint">
                          {action.switch}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="mt-3 flex w-full items-start gap-2.5 rounded-md border border-amber/25 bg-amber/[0.06] px-3 py-2.5 text-left transition-colors hover:border-amber/40"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" strokeWidth={1.75} />
                <span>
                  <span className="block text-[12px] font-medium text-ink">
                    Verify RAMMap to enable actions
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted">
                    Locate the Microsoft-signed executable in Settings.
                  </span>
                </span>
              </button>
            )}
          </section>
        </div>

        <div className="col-span-12 lg:col-span-8">
          <UsageChart series={series} theme={settings?.theme ?? 'standard'} />
        </div>

        <section className="panel col-span-12 rounded-[8px] p-4 lg:col-span-4">
          <h2 className="text-[13px] font-semibold text-ink">Environment</h2>
          <div className="mt-2">
            <InfoRow
              icon={MonitorCog}
              label="OS"
              value={memory?.osCaption || 'Windows'}
              detail={memory ? `Build ${memory.osBuild}` : 'Waiting for telemetry'}
            />
            <InfoRow icon={Server} label="Host" value={memory?.hostname || '—'} detail="Local machine" />
            <InfoRow
              icon={ShieldCheck}
              label="RAMMap"
              value={status?.valid ? `v${status.version || '—'}` : 'Not verified'}
              detail={status?.valid ? 'Microsoft signature valid' : 'Verify in Settings'}
              tone={status?.valid ? 'text-signal' : 'text-amber'}
            />
            <InfoRow
              icon={Timer}
              label="Interval"
              value={settings ? `${(settings.refreshMs / 1000).toFixed(0)}s` : '2s'}
              detail={settings?.dryRun ? 'Dry run enabled' : 'Live monitoring'}
              last
            />
          </div>
        </section>
      </div>
    </div>
  )
}

function InfoRow({
  icon: Icon,
  label,
  value,
  detail,
  tone = 'text-muted',
  last = false
}: {
  icon: typeof MonitorCog
  label: string
  value: string
  detail: string
  tone?: string
  last?: boolean
}): JSX.Element {
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 py-2.5',
        !last && 'border-b border-[var(--line-1)]'
      )}
    >
      <Icon className={cn('h-3.5 w-3.5 shrink-0 text-faint', tone)} strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] font-medium text-ink">{value}</p>
        <p className="text-[10.5px] text-faint">
          {label} · {detail}
        </p>
      </div>
    </div>
  )
}
