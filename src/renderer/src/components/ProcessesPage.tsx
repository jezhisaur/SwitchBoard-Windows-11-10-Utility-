import { watchVisibility } from '../lib/windowVisibility'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Cpu, ListOrdered, RefreshCw } from 'lucide-react'
import type { ProcessInfo } from '../../../shared/types'
import { formatBytes, formatClock } from '../lib/format'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'

function formatCpu(cpu?: number | null): string {
  if (cpu == null || !Number.isFinite(cpu)) return '—'
  if (cpu < 60) return `${cpu.toFixed(1)}s`
  return `${Math.floor(cpu / 60)}m ${Math.round(cpu % 60)}s`
}

export const ProcessesPage = memo(function ProcessesPage(): JSX.Element {
  const [processes, setProcesses] = useState<ProcessInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const refresh = useRef<() => void>(() => {})
  const onRefresh = (): void => refresh.current()

  useEffect(() => {
    let active = false
    let generation = 0
    let timer: number | undefined
    let busy = false

    const load = async (manual = false): Promise<void> => {
      if (!active || busy) return
      const token = generation
      busy = true
      if (manual) setLoading(true)
      window.clearTimeout(timer)
      const start = performance.now()
      let retry = false
      try {
        const rows = await window.api.getProcesses()
        if (token !== generation) return
        if (!rows.length) throw Error('No process data')
        setProcesses(rows)
        setUpdatedAt(Date.now())
        setFailed(false)
      } catch {
        if (token === generation) {
          retry = true
          setFailed(true)
        }
      } finally {
        if (token === generation) {
          busy = false
          setLoading(false)
          const delay = retry ? 10000 : Math.max(500, 2000 - (performance.now() - start))
          timer = window.setTimeout(() => void load(), delay)
        }
      }
    }
    const pause = (): void => {
      if (!active) return
      active = false
      generation++
      busy = false
      window.clearTimeout(timer)
      void window.api.stopProcesses()
    }
    const off = watchVisibility(visible => {
      if (!visible) return pause()
      if (active) return
      active = true
      void load()
    })
    refresh.current = () => void load(true)
    return () => {
      off()
      pause()
    }
  }, [])

  const maxMemory = useMemo(
    () => Math.max(1, ...processes.map((process) => process.memory)),
    [processes]
  )
  const total = useMemo(
    () => processes.reduce((sum, process) => sum + process.memory, 0),
    [processes]
  )

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Telemetry"
        title="Top processes"
        subtitle="Largest working sets. Refreshes every 2 seconds while visible. Right-click a process for actions."
      >
        <span className="tabular font-mono text-[11px] text-faint">
          {failed ? 'Retrying…' : updatedAt ? formatClock(updatedAt) : 'Not loaded'}
        </span>
        <Button variant="secondary" size="sm" onClick={onRefresh} loading={loading}>
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </Button>
      </PageHeader>

      <div className="panel overflow-hidden rounded-[8px]">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--line-2)] bg-[var(--overlay-1)] text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">
              <th className="w-10 px-3 py-2.5 font-medium">#</th>
              <th className="px-2 py-2.5 font-medium">Process</th>
              <th className="w-20 px-2 py-2.5 font-medium">PID</th>
              <th className="w-28 px-2 py-2.5 text-right font-medium">Memory</th>
              <th className="w-[24%] px-3 py-2.5 font-medium">Share</th>
              <th className="w-16 px-3 py-2.5 text-right font-medium" title="Total CPU time since the process started">CPU</th>
            </tr>
          </thead>
          <tbody>
            {loading && processes.length === 0
              ? Array.from({ length: 8 }).map((_, index) => (
                  <tr key={index} className="border-b border-[var(--line-0)] last:border-0">
                    <td className="px-3 py-2.5">
                      <div className="skeleton h-3 w-4 rounded" />
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="skeleton h-6 w-6 rounded" />
                        <div className="skeleton h-3 w-28 rounded" />
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="skeleton h-3 w-10 rounded" />
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="skeleton ml-auto h-3 w-14 rounded" />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="skeleton h-[3px] w-full rounded" />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="skeleton ml-auto h-3 w-8 rounded" />
                    </td>
                  </tr>
                ))
              : processes.map((process, index) => (
                  <tr
                    key={`${process.pid}-${process.identity}`}
                    onContextMenu={event => {
                      event.preventDefault()
                      void window.api.processMenu(process.pid, process.identity)
                    }}
                    className="border-b border-[var(--line-0)] transition-colors last:border-0 hover:bg-[var(--overlay-2)]"
                  >
                    <td className="tabular px-3 py-2 font-mono text-[11px] text-faint">
                      {String(index + 1).padStart(2, '0')}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded border border-[var(--line-3)] bg-[var(--overlay-2)] text-[10px] font-semibold uppercase text-muted">
                          {process.name.slice(0, 1)}
                        </span>
                        <span className="truncate text-[12px] font-medium text-ink">
                          {process.name}
                        </span>
                      </div>
                    </td>
                    <td className="tabular px-2 py-2 font-mono text-[11px] text-faint">{process.pid}</td>
                    <td className="tabular px-2 py-2 text-right font-mono text-[12px] font-medium text-ink">
                      {formatBytes(process.memory)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="h-[3px] overflow-hidden rounded-full bg-[var(--overlay-6)]">
                        <div
                          className="h-full rounded-full bg-[var(--bar)]"
                          style={{ width: `${Math.max(3, (process.memory / maxMemory) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="tabular px-3 py-2 text-right font-mono text-[11px] text-faint">
                      {formatCpu(process.cpu)}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>

        {!loading && processes.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <ListOrdered className="h-5 w-5 text-faint" strokeWidth={1.5} />
            <p className="text-[13px] font-medium text-ink">No process data</p>
            <p className="text-[11px] text-faint">Try refreshing, or check that the process helper is available.</p>
            <Button variant="secondary" size="sm" onClick={onRefresh} className="mt-2">
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Try again
            </Button>
          </div>
        ) : null}

        <div className="tabular flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5 font-mono text-[10.5px] text-faint">
          <span className="flex items-center gap-1.5">
            <Cpu className="h-3 w-3" strokeWidth={1.75} />
            Top {processes.length || 25} by working set
          </span>
          <span>
            {processes.length > 0 ? `${formatBytes(total)} resident` : 'Awaiting data'}
          </span>
        </div>
      </div>
    </div>
  )
})
