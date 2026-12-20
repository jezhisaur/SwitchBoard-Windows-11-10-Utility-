import { AlertTriangle, FlaskConical, Info, ShieldCheck } from 'lucide-react'
import { RAM_ACTIONS } from '../../../shared/actions'
import type { RamAction, RamMapStatus, Settings } from '../../../shared/types'
import type { Page } from '../lib/navigation'
import { ActionCard } from './ActionCard'
import { PageHeader } from './PageHeader'

export function ActionsPage({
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
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="RAM"
        title="RAMMap"
        subtitle="Curated RAMMap operations. Switchboard runs with administrator rights."
      >
        {settings?.dryRun ? (
          <span className="inline-flex items-center gap-1.5 rounded border border-[var(--line-6)] bg-[var(--overlay-3)] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
            <FlaskConical className="h-3 w-3" strokeWidth={1.75} />
            Dry run
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 rounded border border-[var(--line-3)] bg-[var(--overlay-2)] px-2 py-1 text-[11px] text-muted">
          <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
          {status ? (status.valid ? 'RAMMap verified' : 'RAMMap unverified') : 'Checking RAMMap…'}
        </span>
      </PageHeader>

      {status && !status.valid ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[8px] border border-amber/25 bg-amber/[0.06] px-3.5 py-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber" strokeWidth={1.75} />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-ink">RAMMap needs attention</p>
            <p className="mt-0.5 text-[11px] text-muted">
              {status?.error || 'Locate the Microsoft-signed RAMMap executable before running actions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="rounded-md border border-[var(--line-6)] bg-[var(--overlay-4)] px-2.5 py-1.5 text-[12px] font-medium text-ink transition-colors hover:bg-[var(--overlay-6)]"
          >
            Open settings
          </button>
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-4 border-b border-[var(--line-2)] pb-3 text-[11px] text-faint">
        <span className="flex items-center gap-1.5">
          <span className="h-[6px] w-[6px] rounded-full bg-signal" />
          Safe
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[6px] w-[6px] rounded-full bg-amber" />
          Advanced
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[6px] w-[6px] rounded-full bg-rose" />
          Disruptive
        </span>
        <span className="ml-auto hidden sm:block">Runs as administrator</span>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {RAM_ACTIONS.map((action) => (
          <ActionCard
            key={action.id}
            action={action}
            disabled={!status?.valid}
            onRun={() => onAction(action)}
          />
        ))}
      </div>

      <div className="mt-3 flex items-start gap-2.5 rounded-[8px] border border-[var(--line-2)] bg-[var(--overlay-1)] px-3.5 py-3">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.75} />
        <p className="text-[11px] leading-relaxed text-muted">
          RAMMap is a Microsoft Sysinternals tool. Switchboard verifies its Authenticode signature
          before every run. Lower used-RAM is not a performance guarantee — Windows already
          manages these lists automatically. Use dry-run mode in Settings to inspect the flow.
        </p>
      </div>
    </div>
  )
}
