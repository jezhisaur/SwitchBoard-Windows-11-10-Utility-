import { useEffect, useState } from 'react'
import {
  Eraser,
  ExternalLink,
  Power,
  Sparkles,
  Terminal,
  Wrench
} from 'lucide-react'
import type { UutActionResult, UutStatus, UutToolId } from '../../../shared/types'
import { useProgress } from '../lib/progress'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { InlineNotice, ToolSection } from './tools/ToolUi'

const LAUNCHERS: Array<{
  id: UutToolId
  title: string
  detail: string
  source: string
  icon: typeof Power
}> = [
  {
    id: 'massgrave',
    title: 'Windows Activation',
    detail: 'Massgrave activation utility. Opens its script in a new terminal.',
    source: 'massgrave.dev',
    icon: Power
  },
  {
    id: 'winutil',
    title: 'WinUtil',
    detail: 'Chris Titus WinUtil system optimisation and setup toolbox.',
    source: 'Chris Titus Tech',
    icon: Wrench
  },
  {
    id: 'debloat11',
    title: 'Win11Debloat',
    detail: 'Raphire’s Windows 11 debloat and privacy cleanup script.',
    source: 'Raphire',
    icon: Eraser
  },
  {
    id: 'debloat10',
    title: 'Win10Debloat',
    detail: 'Sycnex’s Windows 10 debloat and privacy cleanup script.',
    source: 'Sycnex',
    icon: Sparkles
  }
]

export function ActivationPage(): JSX.Element {
  const progress = useProgress()
  const [status, setStatus] = useState<UutStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [busy, setBusy] = useState<UutToolId | null>(null)
  const [result, setResult] = useState<UutActionResult | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        setStatus(await window.api.getUutStatus())
      } catch (error) {
        setStatusError(error instanceof Error ? error.message : 'Could not check UUT status.')
      }
    })()
  }, [])

  const launch = async (tool: UutToolId, title: string): Promise<void> => {
    const taskId = progress.start(`Launching ${title}…`)
    setBusy(tool)
    setResult(null)
    try {
      setResult(await window.api.runUutTool(tool))
    } catch (error) {
      setResult({
        ok: false,
        message: error instanceof Error ? error.message : 'Could not launch the tool.'
      })
    } finally {
      setBusy(null)
      progress.finish(taskId)
    }
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="System · Activation"
        title="Windows activation"
        subtitle="The original UUT launchers, each opening in a new terminal window."
      >
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.06em]',
            status?.online
              ? 'border-signal/25 bg-signal/[0.06] text-signal'
              : 'border-amber/25 bg-amber/[0.06] text-amber'
          )}
        >
          <span className={cn('h-[6px] w-[6px] rounded-full', status?.online ? 'bg-signal' : 'bg-amber')} />
          {status?.online ? 'Online' : 'Offline'}
        </span>
        <span className="rounded border border-[var(--line-3)] bg-[var(--overlay-2)] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.06em] text-faint">
          UUT {status?.version ?? '5.5.9'}
        </span>
      </PageHeader>

      {statusError ? (
        <div className="mb-3 rounded-md border border-amber/30 bg-amber/[0.05] px-3.5 py-2.5 text-[11px] text-amber">
          {statusError}
        </div>
      ) : null}

      <ToolSection
        title="Activation and setup launchers"
        description="Each launcher opens a visible terminal. Review the publisher’s script before running it."
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {LAUNCHERS.map(({ id, title, detail, source, icon: Icon }) => (
            <div
              key={id}
              className="rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] p-3.5"
            >
              <div className="flex items-start gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)]">
                  <Icon className="h-4 w-4 text-faint" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-ink">{title}</p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">{detail}</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-[9.5px] text-faint">
                    <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.75} />
                    {source}
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3 w-full"
                loading={busy === id}
                onClick={() => void launch(id, title)}
              >
                <Terminal className="h-3.5 w-3.5" strokeWidth={1.75} />
                Launch in terminal
              </Button>
            </div>
          ))}
        </div>
        {result ? (
          <p className={cn('mt-3 text-[11px]', result.ok ? 'text-signal' : 'text-rose')}>
            {result.message}
          </p>
        ) : null}
      </ToolSection>

      <div className="mt-3">
        <InlineNotice tone="warning">
          These launchers download and run scripts from third-party publishers. Switchboard does not
          modify the scripts. Use them at your own risk and review the source before continuing.
        </InlineNotice>
      </div>
    </div>
  )
}
