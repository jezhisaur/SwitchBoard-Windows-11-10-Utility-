import { watchVisibility } from '../lib/windowVisibility'
import { memo, useEffect, useState } from 'react'
import { Activity, Cpu, Gauge } from 'lucide-react'
import type { HardwareTelemetry, MemorySnapshot } from '../../../shared/types'
import { clamp, formatBytes } from '../lib/format'
import { cn } from '../lib/cn'

export function MemoryGauge({ memory }: { memory: MemorySnapshot | null }): JSX.Element {
  const percent = clamp(memory?.usedPercent ?? 0, 0, 100)
  const radius = 78
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - percent / 100)
  const hot = percent >= 85
  const warm = percent >= 65
  const color = hot ? '#E5534B' : warm ? '#D9A441' : '#3FB97F'
  const track = 'rgba(100,116,139,0.28)'

  const label = hot ? 'High pressure' : warm ? 'Moderate pressure' : 'Healthy'

  return (
    <div>
      <div className="flex items-center gap-5">
        <div className="relative grid h-[168px] w-[168px] shrink-0 place-items-center">
          <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={track}
              strokeWidth="10"
            />
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth="10"
              strokeLinecap="butt"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className="transition-[stroke-dashoffset] duration-700 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="tabular font-mono text-[32px] font-semibold leading-none tracking-tight text-ink">
              {memory ? Math.round(percent) : '—'}
              <span className="ml-0.5 text-[15px] font-normal text-faint">%</span>
            </span>
            <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">
              Used
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-0">
          <GaugeRow label="Used" value={formatBytes(memory?.used)} strong />
          <GaugeRow label="Total" value={formatBytes(memory?.total)} />
          <GaugeRow label="Available" value={formatBytes(memory?.available)} />
          <GaugeRow label="Standby" value={formatBytes(memory?.standby)} />
          <GaugeRow label="Modified" value={formatBytes(memory?.modified)} last />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-[var(--line-2)] pt-3">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
          <span className="h-[6px] w-[6px] rounded-full" style={{ backgroundColor: color }} />
          {label}
        </span>
        <span className="tabular font-mono text-[11px] text-faint">
          {formatBytes(memory?.cache)} cache
        </span>
      </div>

      <HardwareTiles />
    </div>
  )
}

const HardwareTiles = memo(function HardwareTiles(): JSX.Element {
  const [hardware, setHardware] = useState<HardwareTelemetry | null>(null)

  useEffect(() => {
    let disposed = false
    let inFlight = false
    let paused = false
    const load = async (): Promise<void> => {
      if (disposed || paused || inFlight) return
      inFlight = true
      try {
        const next = await window.api.getHardwareTelemetry()
        if (!disposed && !paused) setHardware(next)
      } catch {
        // Sensor support varies by motherboard and GPU vendor.
      } finally {
        inFlight = false
      }
    }

    let timer: number | undefined
    const offMinimized = watchVisibility(visible => {
      paused = !visible
      if (paused) {
        window.clearInterval(timer)
        timer = undefined
      } else if (timer === undefined) {
        void load()
        timer = window.setInterval(() => void load(), 1000)
      }
    })

    return () => {
      disposed = true
      window.clearInterval(timer)
      offMinimized()
      void window.api.stopHardware()
    }
  }, [])

  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <HardwareTile
          icon={Cpu}
          label="CPU temp"
          value={formatTemperature(hardware?.cpu.temperatureC)}
          detail={
            hardware?.cpu.temperatureC === null || hardware?.cpu.temperatureC === undefined
              ? 'CPU sensor unavailable'
              : [
                  hardware.sources.includes('CPU temperature via WMI') ? 'Windows sensor' :
                    hardware.sources.includes('Switchboard sensors') ? 'Native sensor' : null,
                  hardware.cpu.currentClockMhz ? formatClockSpeed(hardware.cpu.currentClockMhz) : null,
                  hardware.cpu.loadPercent === null ? null : `${hardware.cpu.loadPercent}% load`
                ].filter(Boolean).join(' \u00b7 ')
          }
        />
        <HardwareTile
          icon={Activity}
          label="CPU clock"
          hint={hardware?.cpu.clockSource}
          value={
            hardware?.cpu.currentClockMhz
              ? formatClockSpeed(hardware.cpu.currentClockMhz)
              : '—'
          }
          detail={
            hardware?.cpu.loadPercent !== null && hardware?.cpu.loadPercent !== undefined
              ? `${hardware.cpu.loadPercent}% utilisation`
              : 'Waiting for telemetry'
          }
        />
      </div>

      <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {(hardware?.gpus.length ?? 0) > 0 ? (
          hardware?.gpus.map((gpu, index) => (
            <GpuTile key={`${gpu.name}-${index}`} gpu={gpu} index={index} />
          ))
        ) : (
          <HardwareTile
            icon={Gauge}
            label="GPU"
            value="—"
            detail="GPU sensor unavailable"
          />
        )}
      </div>
    </>
  )
})

function GpuTile({ gpu, index }: { gpu: HardwareTelemetry['gpus'][number]; index: number }): JSX.Element {
  const shared = gpu.sharedMemoryUsedMb == null ? '' : `${formatMemory(gpu.sharedMemoryUsedMb)} shared`
  const dedicated = gpu.memoryUsedMb === null ? '' : gpu.memoryTotalMb !== null
    ? `${formatMemory(gpu.memoryUsedMb)} / ${formatMemory(gpu.memoryTotalMb)} VRAM`
    : `${formatMemory(gpu.memoryUsedMb)} VRAM`
  const memory = (gpu.memoryTotalMb ? dedicated : shared) || dedicated || shared || 'VRAM unavailable'
  const memoryDetails = [
    dedicated, shared,
    gpu.sharedMemoryLimitMb ? `${formatMemory(gpu.sharedMemoryLimitMb)} shared limit` : ''
  ].filter(Boolean).join(' · ')
  const clocks = [
    gpu.coreClockMhz ? `${formatClockSpeed(gpu.coreClockMhz)} core` : null,
    gpu.memoryClockMhz ? `${formatClockSpeed(gpu.memoryClockMhz)} memory` : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="min-w-0 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <Gauge className="h-3 w-3 shrink-0 text-faint" strokeWidth={1.75} />
        <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-faint">
          GPU {index + 1}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-[9px] text-faint" title={gpu.name}>
          {gpu.name}
        </span>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <p className="tabular font-mono text-[15px] font-semibold leading-none text-ink">
          {formatTemperature(gpu.temperatureC)}
        </p>
        <p className="tabular font-mono text-[10px] text-faint">
          {gpu.utilizationPercent === null ? '—' : `${gpu.utilizationPercent}%`} load
        </p>
      </div>
      <p className="mt-1 truncate text-[9.5px] text-faint" title={clocks}>
        {clocks || 'Clock unavailable'}
      </p>
      <p className="mt-0.5 truncate text-[9.5px] text-faint" title={memoryDetails || memory}>
        {memory}
      </p>
    </div>
  )
}

function HardwareTile({
  icon: Icon,
  hint,
  label,
  value,
  detail
}: {
  icon: typeof Cpu
  hint?: string
  label: string
  value: string
  detail: string
}): JSX.Element {
  return (
    <div className="rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <Icon className="h-3 w-3 text-faint" strokeWidth={1.75} />
        <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-faint">{label}</span>
      </div>
      <p title={hint} className="tabular mt-1 font-mono text-[13px] font-semibold leading-none text-ink">{value}</p>
      <p className="mt-1 truncate text-[9.5px] text-faint" title={detail}>
        {detail}
      </p>
    </div>
  )
}

function formatTemperature(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)}°C`
}

function formatClockSpeed(mhz: number): string {
  return mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`
}

function formatMemory(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
}

function GaugeRow({
  label,
  value,
  strong = false,
  last = false
}: {
  label: string
  value: string
  strong?: boolean
  last?: boolean
}): JSX.Element {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-3 py-[5px]',
        !last && 'border-b border-[var(--line-1)]'
      )}
    >
      <span className="text-[11px] text-faint">{label}</span>
      <span
        className={cn(
          'tabular font-mono text-[12px]',
          strong ? 'font-semibold text-ink' : 'text-muted'
        )}
      >
        {value}
      </span>
    </div>
  )
}
