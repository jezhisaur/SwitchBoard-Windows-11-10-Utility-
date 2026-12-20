import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  FolderOpen,
  Layers,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sun,
  Timer,
  Info
} from 'lucide-react'
import type { AppInfo, RamMapStatus, Settings, Theme } from '../../../shared/types'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'

function SettingsCard({
  icon: Icon,
  title,
  description,
  children
}: {
  icon: typeof ShieldCheck
  title: string
  description: string
  children: ReactNode
}): JSX.Element {
  return (
    <section className="panel rounded-[8px] p-4">
      <div className="flex items-start gap-2.5">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)]">
          <Icon className="h-3.5 w-3.5 text-muted" strokeWidth={1.75} />
        </span>
        <div>
          <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
        </div>
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  )
}

function StatusBadge({ status }: { status: RamMapStatus | null }): JSX.Element {
  if (status?.valid) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-signal/25 bg-signal/[0.08] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--signal-bright)]">
        <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
        Verified
      </span>
    )
  }
  if (status?.exists) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-amber/25 bg-amber/[0.08] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-amber">
        <AlertTriangle className="h-3 w-3" strokeWidth={1.75} />
        Invalid
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-rose/30 bg-rose/[0.08] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-rose">
      Missing
    </span>
  )
}

function InfoRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[var(--line-1)] py-2 last:border-0">
      <span className="text-[11px] text-faint">{label}</span>
      <span className={cn('truncate text-[11px] font-medium text-ink', mono && 'tabular font-mono')} title={value}>
        {value}
      </span>
    </div>
  )
}

const THEME_OPTIONS: Array<{
  id: Theme
  label: string
  description: string
  icon: typeof Palette
}> = [
  { id: 'standard', label: 'Standard', description: 'Current charcoal and green design.', icon: Palette },
  { id: 'light', label: 'Light', description: 'Bright surfaces with dark text.', icon: Sun },
  { id: 'dark', label: 'Dark', description: 'Deep black surfaces and green accents.', icon: Moon },
  { id: 'acrylic', label: 'Acrylic', description: 'Windows 11 native blurred backdrop.', icon: Layers }
]

export function SettingsPage({
  settings,
  status,
  appInfo,
  onSave,
  onChooseRamMap,
  onVerify,
  onCheckUpdate
}: {
  settings: Settings
  status: RamMapStatus | null
  appInfo: AppInfo | null
  onSave: (patch: Partial<Settings>) => Promise<void>
  onChooseRamMap: () => Promise<void>
  onVerify: () => Promise<void>
  onCheckUpdate: () => Promise<void>
}): JSX.Element {
  const [percent, setPercent] = useState(-1)
  useEffect(() => window.api.onUpdateProgress(setPercent), [])
  const [checkingApp, setCheckingApp] = useState(false)
  const [updateStatus, setUpdateStatus] = useState('')
  const checkApp = async (): Promise<void> => {
    setCheckingApp(true)
    setUpdateStatus('Checking GitHub for a new release…')
    try {
      setUpdateStatus(await window.api.checkAppUpdate())
    } catch {
      setUpdateStatus('Unable to check for updates. Please try again.')
    } finally {
      setCheckingApp(false)
    }
  }

  const [browsing, setBrowsing] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [checkingUpdates, setCheckingUpdates] = useState(false)

  const browse = async (): Promise<void> => {
    setBrowsing(true)
    try {
      await onChooseRamMap()
    } finally {
      setBrowsing(false)
    }
  }

  const verify = async (): Promise<void> => {
    setVerifying(true)
    try {
      await onVerify()
    } finally {
      setVerifying(false)
    }
  }

  const checkUpdates = async (): Promise<void> => {
    setCheckingUpdates(true)
    try {
      await onCheckUpdate()
    } finally {
      setCheckingUpdates(false)
    }
  }

  const sourceLabel =
    status?.source === 'managed'
      ? 'Managed by Switchboard · auto-update'
      : status?.source === 'custom'
        ? 'Custom path · auto-update paused'
        : status?.source === 'path'
          ? 'External path'
          : 'Not configured'

  const openExternal = (url: string): void => {
    void window.api.openExternal(url)
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        subtitle="Verify the RAMMap engine, tune telemetry and control action behaviour."
      />

      <div className="space-y-3">
        <SettingsCard
          icon={Palette}
          title="Appearance"
          description="Choose the surface style. Acrylic uses the native Windows 11 backdrop."
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {THEME_OPTIONS.map(({ id, label, description, icon: Icon }) => {
              const active = settings.theme === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void onSave({ theme: id })}
                  className={cn(
                    'flex items-center gap-3 rounded-md border px-3 py-2.5 text-left transition-colors',
                    active
                      ? 'border-signal/35 bg-signal/[0.06]'
                      : 'border-[var(--line-3)] bg-[var(--overlay-2)] hover:border-[var(--line-5)] hover:bg-[var(--overlay-4)]'
                  )}
                >
                  <span
                    className={cn(
                      'grid h-8 w-8 shrink-0 place-items-center rounded-md border',
                      active
                        ? 'border-signal/25 bg-signal/[0.08] text-[var(--signal-bright)]'
                        : 'border-[var(--line-3)] bg-[var(--overlay-3)] text-muted'
                    )}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                      {label}
                      {active ? (
                        <CheckCircle2
                          className="h-3 w-3 text-[var(--signal-bright)]"
                          strokeWidth={2}
                        />
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[10.5px] leading-relaxed text-faint">
                      {description}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-[10.5px] text-faint">
            Native blur requires Windows 11 22H2 or later with transparency enabled. Older versions use a solid backdrop.
          </p>
        </SettingsCard>

        <SettingsCard
          icon={ShieldCheck}
          title="RAMMap engine"
          description="Switchboard wraps the Microsoft Sysinternals RAMMap binary. It is signature-checked before every live run."
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <StatusBadge status={status} />
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void browse()} loading={browsing}>
                <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                Browse
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void verify()} loading={verifying}>
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Verify
              </Button>
            </div>
          </div>

          <div className="tabular mt-2.5 rounded border border-[var(--line-2)] bg-[var(--inset-3)] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-muted">
            {status?.path || settings.rammapPath || 'No RAMMap path configured'}
          </div>

          <div className="mt-1 grid grid-cols-1 gap-x-6 sm:grid-cols-3">
            <InfoRow label="Version" value={status?.version || '—'} mono />
            <InfoRow label="Signature" value={status?.valid ? 'Microsoft' : status?.exists ? 'Invalid' : '—'} />
            <InfoRow label="EULA" value={status?.eulaAccepted ? 'Accepted' : 'Not accepted'} />
          </div>

          <div className="mt-1 flex items-center justify-between gap-3 border-t border-[var(--line-1)] pt-2">
            <span className="text-[11px] text-faint">Update source</span>
            <span className="truncate text-[11px] text-muted" title={sourceLabel}>
              {sourceLabel}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--line-2)] bg-[var(--overlay-2)] px-2.5 py-2">
            <div className="flex items-start gap-2">
              <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.75} />
              <div>
                <p className="text-[11px] font-medium text-ink">RAMMap updates</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-faint">
                  {status?.valid || settings.rammapPath
                    ? 'Checked at every launch. Declining keeps the current signed version.'
                    : 'Download RAMMap directly from Microsoft. An internet connection is required.'}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={checkingUpdates}
              onClick={() => void checkUpdates()}
            >
              {status?.valid || settings.rammapPath ? 'Check now' : 'Get RAMMap'}
            </Button>
          </div>

          {status?.error ? (
            <div className="mt-2.5 flex items-start gap-2 rounded-md border border-amber/25 bg-amber/[0.06] px-2.5 py-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" strokeWidth={1.75} />
              <p className="text-[11px] leading-relaxed text-muted">{status.error}</p>
            </div>
          ) : null}

          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px]">
            <button
              type="button"
              onClick={() => openExternal('https://learn.microsoft.com/sysinternals/downloads/rammap')}
              className="inline-flex items-center gap-1.5 font-medium text-muted transition-colors hover:text-ink"
            >
              <Download className="h-3 w-3" strokeWidth={1.75} />
              Download RAMMap
            </button>
            <button
              type="button"
              onClick={() => openExternal('https://learn.microsoft.com/sysinternals/license-terms')}
              className="inline-flex items-center gap-1.5 text-faint transition-colors hover:text-muted"
            >
              <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
              Sysinternals license
            </button>
          </div>
        </SettingsCard>

        <SettingsCard
          icon={Timer}
          title="Monitoring"
          description="Sample rate for live telemetry, storage scan budget, plus a simulation mode for safe testing."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium text-ink">Sample interval</p>
              <p className="mt-0.5 text-[11px] text-faint">How often the dashboard refreshes.</p>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-[var(--line-3)] bg-[var(--inset-1)] p-1">
              {[1000, 2000, 3000, 5000].map((ms) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => void onSave({ refreshMs: ms })}
                  className={cn(
                    'tabular rounded px-2.5 py-1 font-mono text-[11px] transition-colors',
                    settings.refreshMs === ms
                      ? 'bg-[var(--overlay-7)] font-medium text-ink'
                      : 'text-faint hover:text-ink'
                  )}
                >
                  {ms / 1000}s
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium text-ink">Storage scan budget</p>
              <p className="mt-0.5 text-[11px] text-faint">
                Maximum time for temp, log and cache scans.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-[var(--line-3)] bg-[var(--inset-1)] p-1">
              {[15000, 25000, 60000, 120000].map((ms) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => void onSave({ scanBudgetMs: ms })}
                  className={cn(
                    'tabular rounded px-2.5 py-1 font-mono text-[11px] transition-colors',
                    (settings.scanBudgetMs ?? 25000) === ms
                      ? 'bg-[var(--overlay-7)] font-medium text-ink'
                      : 'text-faint hover:text-ink'
                  )}
                >
                  {ms / 1000}s
                </button>
              ))}
            </div>
          </div>

          <div className="my-3.5 h-px bg-[var(--overlay-5)]" />

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div>
                <p className="text-[12px] font-medium text-ink">Hardware acceleration</p>
                <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-faint">
                  Use the GPU for rendering. Leave off to reduce memory use. Restart Switchboard to apply.
                </p>
              </div>
            </div>
            <SwitchPrimitive.Root
              checked={settings.hardwareAcceleration}
              onCheckedChange={(checked) => void onSave({ hardwareAcceleration: checked })}
              className="switch-root"
              aria-label="Hardware acceleration"
            >
              <SwitchPrimitive.Thumb className="switch-thumb" />
            </SwitchPrimitive.Root>
          </div>

          <div className="my-3.5 h-px bg-[var(--overlay-5)]" />

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <FlaskConical className="h-4 w-4 text-muted" strokeWidth={1.75} />
              <div>
                <p className="text-[12px] font-medium text-ink">Dry run</p>
                <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-faint">
                  Simulate actions without running RAMMap or changing memory. History records a simulated run.
                </p>
              </div>
            </div>
            <SwitchPrimitive.Root
              checked={settings.dryRun}
              onCheckedChange={(checked) => void onSave({ dryRun: checked })}
              className="switch-root"
              aria-label="Dry run mode"
            >
              <SwitchPrimitive.Thumb className="switch-thumb" />
            </SwitchPrimitive.Root>
          </div>
        </SettingsCard>

        <SettingsCard
          icon={Download}
          title="Switchboard updates"
          description="Check GitHub Releases for a newer version of Switchboard."
        >
          <div className="flex items-center justify-between gap-4">
            <p className="text-[12px] font-medium text-ink">Check automatically at startup</p>
            <SwitchPrimitive.Root
              checked={settings.autoCheckUpdates}
              onCheckedChange={(checked) => void onSave({ autoCheckUpdates: checked })}
              className="switch-root"
              aria-label="Check automatically at startup"
            >
              <SwitchPrimitive.Thumb className="switch-thumb" />
            </SwitchPrimitive.Root>
          </div>
          <div className="mt-3 flex items-center gap-3">
            {percent >= 0 ? (
              <Button variant="secondary" size="sm" onClick={() => void window.api.cancelAppUpdate()}>
                Cancel download
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => void checkApp()} loading={checkingApp}>
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Check for updates
              </Button>
            )}
            <span role="status" className="text-[11px] text-muted">
              {percent >= 0 ? (percent === 99 ? 'Verifying download…' : 'Downloading… ' + percent + '%') : updateStatus || 'Switchboard asks before downloading an update.'}
            </span>
          </div>
        </SettingsCard>

        <SettingsCard
          icon={Info}
          title="About"
          description="Build information and licensing notes."
        >
          <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
            <div>
              <InfoRow label="App version" value={appInfo?.version ?? '1.0.0'} mono />
              <InfoRow label="Electron" value={appInfo?.electron ?? '—'} mono />
              <InfoRow label="Chromium" value={appInfo?.chrome ?? '—'} mono />
            </div>
            <div>
              <InfoRow label="Node" value={appInfo?.node ?? '—'} mono />
              <InfoRow
                label="Platform"
                value={appInfo ? `${appInfo.platform} · ${appInfo.arch}` : '—'}
              />
              <InfoRow label="Engine" value={status?.version ? `RAMMap ${status.version}` : 'RAMMap'} mono />
            </div>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-faint">
            Switchboard is an independent utility and is not affiliated with Microsoft. RAMMap remains
            subject to its own license. Lower used-RAM is not a performance guarantee.
          </p>
          <Button variant="subtle" size="sm" className="mt-3" onClick={() => void window.api.openLogs()}>
            <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            Open logs
          </Button>
        </SettingsCard>
      </div>

      <p className="mt-4 text-center text-[10px] text-faint">
        Settings save automatically. No restart required.
      </p>
    </div>
  )
}
