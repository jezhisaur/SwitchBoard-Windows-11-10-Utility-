import { memo, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Power,
  RefreshCw,
  Rocket,
  Search,
  ShieldCheck,
  ShieldX
} from 'lucide-react'
import type { StartupEntry } from '../../../shared/types'
import { useProgress } from '../lib/progress'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { MetricTile, ToolEmpty, ToolSection } from './tools/ToolUi'

const SIGNATURE = {
  valid: { label: 'Signed', icon: ShieldCheck, className: 'border-signal/25 bg-signal/[0.06] text-signal' },
  invalid: { label: 'Invalid', icon: ShieldX, className: 'border-rose/30 bg-rose/[0.06] text-rose' },
  unsigned: { label: 'Unsigned', icon: FileWarning, className: 'border-amber/25 bg-amber/[0.06] text-amber' },
  unknown: { label: 'Unknown', icon: AlertTriangle, className: 'border-[var(--line-4)] bg-[var(--overlay-2)] text-faint' }
}

function StartupPageImpl(): JSX.Element {
  const progress = useProgress()
  const [entries, setEntries] = useState<StartupEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [armedId, setArmedId] = useState('')

  const load = async (force = false): Promise<void> => {
    const taskId = progress.start('Reading startup entries…')
    setLoading(true)
    setError('')
    try {
      const result = await window.api.listStartup(force)
      setEntries(result.entries)
      if (result.error) setError(result.error)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read startup entries.')
    } finally {
      setLoading(false)
      progress.finish(taskId)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = async (entry: StartupEntry): Promise<void> => {
    if (!entry.enabled && armedId !== entry.id) {
      setArmedId(entry.id)
      return
    }
    setArmedId('')
    const taskId = progress.start(entry.enabled ? `Disabling ${entry.name}…` : `Restoring ${entry.name}…`)
    setBusyId(entry.id)
    setError('')
    try {
      const result = await window.api.setStartupEnabled(entry.id, !entry.enabled)
      setEntries(result.entries)
      if (!result.ok) setError(result.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not change the startup entry.')
    } finally {
      setBusyId('')
      progress.finish(taskId)
    }
  }

  const { search, enabled, unsigned } = useMemo(() => ({
    search: entries.map(entry => [entry.name, entry.publisher, entry.command, entry.location, entry.source, entry.scope]
      .join(' ').toLowerCase()),
    enabled: entries.filter(entry => entry.enabled).length,
    unsigned: entries.filter(entry => entry.signature !== 'valid').length
  }), [entries])
  const needle = query.trim().toLowerCase()
  const visible = needle ? entries.filter((_, i) => search[i].includes(needle)) : entries
  const disabled = entries.length - enabled

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · System"
        title="Startup manager"
        subtitle="Audit every startup entry, see who published it, and disable entries without losing the original state."
      >
        <Button variant="secondary" size="sm" loading={loading} onClick={() => void load(true)}>
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </Button>
      </PageHeader>

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MetricTile label="Entries" value={String(entries.length)} detail="Run keys, folders and tasks" icon={Rocket} />
        <MetricTile label="Enabled" value={String(enabled)} detail="Will run at sign-in" icon={Power} />
        <MetricTile label="Disabled" value={String(disabled)} detail="Saved and reversible" icon={CheckCircle2} />
        <MetricTile label="Unsigned" value={String(unsigned)} detail="Signature not valid" icon={ShieldX} />
      </div>

      <ToolSection
        title="Startup entries"
        description="Disabling a registry value or shortcut moves it into Switchboard’s backup. Restoring puts it back exactly where it was."
        action={
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" strokeWidth={1.75} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search startup entries…"
              className="h-8 w-[230px] rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] pl-8 pr-2.5 text-[11.5px] text-ink outline-none placeholder:text-faint focus:border-[var(--line-8)]"
            />
          </label>
        }
      >
        {error ? (
          <div className="mb-3 rounded-md border border-rose/30 bg-rose/[0.05] px-3 py-2 text-[11px] text-rose">
            {error}
          </div>
        ) : null}

        {loading && entries.length === 0 ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="skeleton h-16 rounded-md" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <ToolEmpty
            icon={Rocket}
            title="No startup entries found"
            detail="No matching Run keys, startup-folder shortcuts or logon tasks were found."
          />
        ) : (
          <div className="large-list space-y-[6px]">
            {visible.map((entry) => (
              <StartupRow
                key={entry.id}
                entry={entry}
                busy={busyId === entry.id}
                armed={armedId === entry.id}
                onToggle={() => void toggle(entry)}
              />
            ))}
          </div>
        )}
      </ToolSection>

      <div className="mt-3 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
        Scheduled tasks are disabled with Windows’ native task state. Registry values and startup
        shortcuts are saved in <span className="font-mono text-[10.5px]">%APPDATA%\Switchboard</span> so
        they can be restored even after a restart.
      </div>
    </div>
  )
}

function StartupRow({
  entry,
  busy,
  armed,
  onToggle
}: {
  entry: StartupEntry
  busy: boolean
  armed: boolean
  onToggle: () => void
}): JSX.Element {
  const sig = SIGNATURE[entry.signature]
  const SigIcon = sig.icon
  return (
    <div className="rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[12.5px] font-medium text-ink">{entry.name}</p>
            <span className="rounded border border-[var(--line-4)] bg-[var(--overlay-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-faint">
              {entry.scope}
            </span>
            <span className="rounded border border-[var(--line-4)] bg-[var(--overlay-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-faint">
              {entry.source.replace('-', ' ')}
            </span>
            <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] ${sig.className}`}>
              <SigIcon className="h-2.5 w-2.5" strokeWidth={2} />
              {sig.label}
            </span>
          </div>
          <p className="mt-1 truncate text-[10.5px] text-faint" title={entry.command}>
            {entry.publisher || 'Unknown publisher'} · {entry.command}
          </p>
          <p className="mt-0.5 truncate font-mono text-[10px] text-faint" title={entry.location}>
            {entry.location}
          </p>
        </div>
        <Button
          variant={entry.enabled ? 'subtle' : armed ? 'danger' : 'secondary'}
          size="sm"
          loading={busy}
          onClick={onToggle}
        >
          {entry.enabled ? (
            <>
              <Power className="h-3.5 w-3.5" strokeWidth={1.75} />
              Disable
            </>
          ) : armed ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
              Confirm restore
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Restore
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

export const StartupPage = memo(StartupPageImpl)
