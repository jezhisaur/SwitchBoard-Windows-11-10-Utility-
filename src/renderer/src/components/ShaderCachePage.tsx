import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Files,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2
} from 'lucide-react'
import type {
  ShaderCacheInfo,
  ShaderCachePath,
  ShaderCacheSource
} from '../../../shared/types'
import { formatBytes } from '../lib/format'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'

const SOURCE_LABEL: Record<ShaderCacheSource, string> = {
  amd: 'AMD',
  intel: 'Intel',
  nvidia: 'NVIDIA',
  directx: 'DirectX',
  store: 'Store',
  system: 'System'
}

const SOURCE_STYLE: Record<ShaderCacheSource, string> = {
  amd: 'border-signal/25 bg-signal/[0.07] text-signal',
  intel: 'border-signal/25 bg-signal/[0.07] text-signal',
  nvidia: 'border-signal/25 bg-signal/[0.07] text-signal',
  directx: 'border-[var(--line-5)] bg-[var(--overlay-3)] text-muted',
  store: 'border-[var(--line-5)] bg-[var(--overlay-3)] text-muted',
  system: 'border-amber/25 bg-amber/[0.07] text-amber'
}

export function ShaderCachePage({
  info,
  loading,
  clearing,
  onRefresh,
  onClear
}: {
  info: ShaderCacheInfo | null
  loading: boolean
  clearing: boolean
  onRefresh: () => Promise<void>
  onClear: () => Promise<void>
}): JSX.Element {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 4000)
    return () => window.clearTimeout(timer)
  }, [armed])

  const gameRunning = Boolean(info?.gameProcess)
  const empty = (info?.totalFiles ?? 0) === 0
  const clearDisabled = loading || clearing || gameRunning || empty
  const visiblePaths = info?.paths.filter((path) => path.exists) ?? []
  const vendors = (['nvidia', 'amd', 'intel'] as const)
    .filter(source => info?.paths.some(path => path.source === source))
    .map(source => SOURCE_LABEL[source])
  const locationCount = visiblePaths.length
  const totalLocations = info?.paths.length ?? 0

  const clear = async (): Promise<void> => {
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    await onClear()
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="RAM"
        title="Shader cache"
        subtitle={`Deep clean ${[...vendors, "DirectX"].join(", ")} shader caches.`}
      >
        <Button variant="secondary" size="sm" loading={loading} onClick={() => void onRefresh()}>
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </Button>
        <Button
          variant={armed ? 'danger' : 'primary'}
          size="sm"
          loading={clearing}
          disabled={clearDisabled}
          onClick={() => void clear()}
          title={gameRunning ? 'Close the running game first' : 'DDU-style deep clean'}
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          {armed ? 'Confirm clean' : 'Deep clean'}
        </Button>
      </PageHeader>

      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryTile
          icon={HardDrive}
          label="Cache size"
          value={info ? formatBytes(info.totalBytes) : '—'}
          detail="All detected shader caches"
        />
        <SummaryTile
          icon={Files}
          label="Files"
          value={info ? String(info.totalFiles) : '—'}
          detail="Compiled shader files"
        />
        <SummaryTile
          icon={FolderOpen}
          label="Locations"
          value={info ? String(locationCount) : '—'}
          detail={info ? `${totalLocations} known locations scanned` : 'Scanning known paths'}
        />
      </div>

      {gameRunning && info?.gameProcess ? (
        <div className="mb-3 flex items-start gap-2.5 rounded-[8px] border border-rose/30 bg-rose/[0.06] px-3.5 py-2.5">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose" strokeWidth={1.75} />
          <div>
            <p className="text-[12px] font-medium text-ink">Close {info.gameProcess} first</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              The cache is in use while a game is running. Cleaning now can cause stutter.
            </p>
          </div>
        </div>
      ) : null}

      <div className="mb-3 flex items-start gap-2.5 rounded-[8px] border border-signal/20 bg-signal/[0.04] px-3.5 py-2.5">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" strokeWidth={1.75} />
        <div>
          <p className="text-[12px] font-medium text-ink">DDU-style deep clean</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            Matches Display Driver Uninstaller&apos;s shader sweep: DX/GL, per-driver, OptiX,
            compute, DirectX D3DSCache, LocalLow/Roaming and Store-app caches. System-profile
            caches are included when Windows grants access.
          </p>
        </div>
      </div>

      <div className="panel rounded-[8px] p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-ink">Cache locations</h2>
          <span className="tabular font-mono text-[11px] text-faint">
            {info
              ? `${locationCount} of ${totalLocations} locations · ${formatBytes(info.totalBytes)}`
              : 'Scanning…'}
          </span>
        </div>

        <div className="mt-3 space-y-[6px]">
          {loading && !info
            ? Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skeleton h-11 rounded-md" />
              ))
            : visiblePaths.map((path) => (
                <CacheRow key={path.path} path={path} />
              ))}
        </div>

        {!loading && empty ? (
          <div className="mt-3 flex flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-[var(--line-4)] bg-[var(--overlay-1)] px-6 py-9 text-center">
            <Sparkles className="h-4 w-4 text-faint" strokeWidth={1.5} />
            <p className="text-[12px] font-medium text-ink">Shader caches are empty</p>
            <p className="text-[11px] text-faint">
              Launch a game or GPU app to let your graphics driver and Windows build caches.
            </p>
          </div>
        ) : null}

        <div className="mt-3 flex items-start gap-2.5 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.75} />
          <p className="text-[11px] leading-relaxed text-muted">
            Only shader caches are touched — game saves, profiles and settings are left alone.
            Close games and GPU-heavy apps first. Some in-use files may be skipped, and system
            profile caches are included when Windows permits access.
          </p>
        </div>
      </div>
    </div>
  )
}

function CacheRow({ path }: { path: ShaderCachePath }): JSX.Element {
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-[var(--line-1)] bg-[var(--overlay-1)] px-3 py-2">
      <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-signal" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em]',
              SOURCE_STYLE[path.source]
            )}
          >
            {SOURCE_LABEL[path.source]}
          </span>
          <code
            className="tabular min-w-0 truncate font-mono text-[11px] text-muted"
            title={path.path}
          >
            {path.path}
          </code>
        </div>
        <p className="mt-0.5 truncate text-[10px] text-faint">{path.label}</p>
      </div>
      <span className="tabular w-20 shrink-0 text-right font-mono text-[11px] text-ink">
        {formatBytes(path.bytes)}
      </span>
      <span className="tabular w-20 shrink-0 text-right font-mono text-[10.5px] text-faint">
        {path.files} files
      </span>
    </div>
  )
}

type SummaryTileProps = {
  icon: typeof HardDrive
  label: string
  value: string
  detail: string
}

function SummaryTile({ icon: Icon, label, value, detail }: SummaryTileProps): JSX.Element {
  return (
    <div className="panel rounded-[8px] px-3.5 py-3">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">{label}</p>
        <Icon className="h-3.5 w-3.5 text-faint" strokeWidth={1.75} />
      </div>
      <p className="tabular mt-1.5 truncate font-mono text-[19px] font-semibold tracking-tight text-ink">
        {value}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-faint">{detail}</p>
    </div>
  )
}
