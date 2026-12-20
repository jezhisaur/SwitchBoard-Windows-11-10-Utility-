import { draggableDialog } from '../lib/draggableDialog'
import * as Dialog from '@radix-ui/react-dialog'
import { Download, Loader2, ShieldCheck } from 'lucide-react'
import type { RamMapUpdateInfo } from '../../../shared/types'
import { Button } from './ui/Button'

export function RamMapUpdateDialog({
  info,
  busy,
  onUpdate,
  onSkip
}: {
  info: RamMapUpdateInfo | null
  busy: boolean
  onUpdate: () => void
  onSkip: () => void
}): JSX.Element | null {
  if (!info) return null

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onSkip() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[2px] animate-fade-in" />
        <Dialog.Content ref={draggableDialog} className="message-panel dialog-content panel-elevated fixed left-1/2 top-1/2 z-50 w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-[10px] p-5 focus:outline-none animate-fade-in">
            <div className="dialog-handle flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[var(--line-4)] bg-[var(--overlay-3)]">
                <Download className="h-4 w-4 text-signal" strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-[14px] font-semibold tracking-tight text-ink">
                  RAMMap update available
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-[11px] leading-relaxed text-muted">
                  A newer Microsoft-signed RAMMap is available. Switchboard can update its managed copy
                  now. Declining leaves the current version in place and the app keeps working.
                </Dialog.Description>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-md border border-[var(--line-3)] bg-[var(--inset-2)] px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-faint">
                  Current
                </p>
                <p className="tabular mt-0.5 font-mono text-[12px] text-muted">
                  RAMMap {info.currentVersion || '—'}
                </p>
              </div>
              <span className="text-faint">→</span>
              <div className="min-w-0 flex-1 text-right">
                <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-faint">
                  Latest
                </p>
                <p className="tabular mt-0.5 font-mono text-[12px] font-medium text-[var(--signal-bright)]">
                  RAMMap {info.latestVersion || '—'}
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-md border border-[var(--line-2)] bg-[var(--overlay-2)] px-3 py-2.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" strokeWidth={1.75} />
              <p className="text-[11px] leading-relaxed text-faint">
                Downloaded from Microsoft Sysinternals over HTTPS and verified with an Authenticode
                signature before installation.
              </p>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[10px] text-faint">
                Checked at launch · non-blocking
              </p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" disabled={busy} onClick={onSkip}>
                  Not now
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  onClick={onUpdate}
                >
                  {busy ? (
                    'Updating…'
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Update now
                    </>
                  )}
                </Button>
              </div>
            </div>

            {busy ? (
              <div className="mt-3 flex items-center gap-2 rounded-md border border-signal/20 bg-signal/[0.05] px-3 py-2">
                <Loader2 className="h-3.5 w-3.5 text-signal spin" />
                <p className="text-[11px] text-muted">
                  Replacing the managed RAMMap copy and verifying the new signature…
                </p>
              </div>
            ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
