import { useMemoryFeed } from '../lib/memoryFeed'
import { draggableDialog } from '../lib/draggableDialog'
import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { AlertTriangle, FlaskConical, Loader2, ShieldAlert, X } from 'lucide-react'
import type {
  RamAction,
  RamMapStatus,
  Settings
} from '../../../shared/types'
import { formatBytes, formatPercent } from '../lib/format'
import { cn } from '../lib/cn'
import { ACCENT, ActionIcon } from './ActionIcon'
import { Button } from './ui/Button'
import { RiskBadge } from './ui/RiskBadge'

export function ConfirmDialog({
  action,
  running,
  status,
  settings,
  onClose,
  onConfirm
}: {
  action: RamAction | null
  running: boolean
  status: RamMapStatus | null
  settings: Settings | null
  onClose: () => void
  onConfirm: (acceptEula: boolean) => void
}): JSX.Element | null {
  const memory = useMemoryFeed().at(-1)
  const [acceptEula, setAcceptEula] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)

  useEffect(() => {
    setAcceptEula(false)
    setAcknowledged(false)
  }, [action?.id])

  if (!action) return null

  const accent = ACCENT[action.accent]
  const needsEula = !(status?.eulaAccepted || settings?.eulaAccepted)
  const needsAck = action.risk === 'disruptive'
  const dryRun = Boolean(settings?.dryRun)
  const canRun = !running && (!needsEula || acceptEula) && (!needsAck || acknowledged)
  const destructive = action.risk === 'disruptive'

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !running) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] animate-fade-in" />
        <Dialog.Content ref={draggableDialog} className="message-panel dialog-content fixed left-1/2 top-1/2 z-50 w-[min(520px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-[10px] border border-[var(--line-5)] bg-[var(--elevated)] p-5 shadow-pop focus:outline-none animate-fade-in">
            <div className="dialog-handle flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    'grid h-9 w-9 place-items-center rounded-md border',
                    accent.bg,
                    accent.border,
                    accent.text
                  )}
                >
                  <ActionIcon name={action.icon} className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <Dialog.Title className="text-[14px] font-semibold tracking-tight text-ink">
                      {dryRun ? 'Simulate' : 'Run'} {action.title}?
                    </Dialog.Title>
                    <RiskBadge risk={action.risk} />
                  </div>
                  <Dialog.Description className="tabular mt-0.5 font-mono text-[10.5px] text-faint">
                    RAMMap {action.switch} · Admin approval for live runs
                  </Dialog.Description>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                disabled={running}
                className="rounded p-1 text-faint transition-colors hover:bg-[var(--overlay-5)] hover:text-ink disabled:opacity-40"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <p className="mt-3.5 text-[12px] leading-relaxed text-muted">{action.description}</p>

            <div
              className={cn(
                'mt-3 flex items-start gap-2 rounded-md border px-3 py-2.5',
                destructive
                  ? 'border-rose/25 bg-rose/[0.06]'
                  : action.risk === 'advanced'
                    ? 'border-amber/25 bg-amber/[0.06]'
                    : 'border-[var(--line-3)] bg-[var(--overlay-2)]'
              )}
            >
              <ShieldAlert
                className={cn(
                  'mt-0.5 h-3.5 w-3.5 shrink-0',
                  destructive ? 'text-rose' : action.risk === 'advanced' ? 'text-amber' : 'text-muted'
                )}
                strokeWidth={1.75}
              />
              <p className="text-[11px] leading-relaxed text-muted">{action.warning}</p>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-md border border-[var(--line-2)] bg-[var(--inset-2)] px-2.5 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">
                  Current used
                </p>
                <p className="tabular mt-1 font-mono text-[12px] font-medium text-ink">
                  {formatBytes(memory?.used)}
                </p>
              </div>
              <div className="rounded-md border border-[var(--line-2)] bg-[var(--inset-2)] px-2.5 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">
                  Headroom
                </p>
                <p className="tabular mt-1 font-mono text-[12px] font-medium text-ink">
                  {formatPercent(memory ? 100 - memory.usedPercent : null)}
                </p>
              </div>
            </div>

            {dryRun ? (
              <div className="mt-3 flex items-center gap-2 rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)] px-2.5 py-2">
                <FlaskConical className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
                <p className="text-[11px] text-muted">
                  Dry run is enabled. RAMMap will not run and no memory will change.
                </p>
              </div>
            ) : null}

            {needsEula ? (
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-md border border-[var(--line-3)] bg-[var(--overlay-1)] px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={acceptEula}
                  onChange={(event) => setAcceptEula(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span className="text-[11px] leading-relaxed text-muted">
                  I accept the{' '}
                  <button
                    type="button"
                    onClick={() =>
                      void window.api.openExternal('https://learn.microsoft.com/sysinternals/license-terms')
                    }
                    className="text-ink underline decoration-white/25 underline-offset-2 hover:decoration-white/50"
                  >
                    Sysinternals RAMMap license
                  </button>
                  . Switchboard records this choice for future actions.
                </span>
              </label>
            ) : null}

            {needsAck ? (
              <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 rounded-md border border-rose/25 bg-rose/[0.05] px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-[#E5534B]"
                />
                <span className="text-[11px] leading-relaxed text-muted">
                  I understand this action can cause applications to stutter while working sets
                  are reloaded.
                </span>
              </label>
            ) : null}

            {!needsEula && !needsAck && !dryRun ? (
              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-faint">
                <AlertTriangle className="h-3 w-3" strokeWidth={1.75} />
                RAMMap will run with Switchboard’s administrator rights.
              </p>
            ) : null}

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--line-2)] pt-3.5">
              {running ? (
                <span className="tabular mr-auto flex items-center gap-2 font-mono text-[11px] text-muted">
                  <Loader2 className="h-3.5 w-3.5 spin" />
                  Running action…
                </span>
              ) : null}
              <Button variant="secondary" size="md" onClick={onClose} disabled={running}>
                Cancel
              </Button>
              <Button
                variant={destructive && !dryRun ? 'danger' : 'primary'}
                size="md"
                disabled={!canRun}
                loading={running}
                onClick={() => onConfirm(acceptEula)}
              >
                {dryRun ? 'Simulate' : 'Run action'}
              </Button>
            </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
