import { useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import type { MemorySnapshot, Theme } from '../../../shared/types'
import { formatClock, gb } from '../lib/format'

const CHART_COLORS: Record<
  Theme,
  { tick: string; grid: string; used: string; standby: string; cursor: string }
> = {
  standard: {
    tick: '#5C686F',
    grid: 'rgba(232,237,239,0.07)',
    used: '#E8EDEF',
    standby: '#5C686F',
    cursor: 'rgba(232,237,239,0.18)'
  },
  light: {
    tick: '#7A8791',
    grid: 'rgba(21,32,38,0.10)',
    used: '#1F8A5B',
    standby: '#64748B',
    cursor: 'rgba(21,32,38,0.20)'
  },
  dark: {
    tick: '#65727A',
    grid: 'rgba(232,237,239,0.07)',
    used: '#F2F5F6',
    standby: '#65727A',
    cursor: 'rgba(232,237,239,0.18)'
  },
  acrylic: {
    tick: '#819098',
    grid: 'rgba(255,255,255,0.10)',
    used: '#F2F6F7',
    standby: '#8FA0A8',
    cursor: 'rgba(255,255,255,0.22)'
  }
}

const WIDTH = 800
const HEIGHT = 208
const PAD = { left: 42, right: 8, top: 8, bottom: 24 }
const PLOT_WIDTH = WIDTH - PAD.left - PAD.right
const PLOT_HEIGHT = HEIGHT - PAD.top - PAD.bottom

interface Point {
  x: number
  used: number
  standby: number
  time: number
}

export function UsageChart({ series, theme }: { series: MemorySnapshot[]; theme: Theme }): JSX.Element {
  const colors = CHART_COLORS[theme]
  const containerRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState<number | null>(null)

  const { data, usedPath, standbyPath, areaPath, xTicks, yTicks } = useMemo(() => {
    const max = Math.max(1, ...series.map((snapshot) => Math.max(gb(snapshot.used), gb(snapshot.standby))))
    const ceiling = Math.max(4, Math.ceil(max / 4) * 4)
    const data: Point[] = series.map((snapshot, index) => ({
      x: PAD.left + (index / Math.max(1, series.length - 1)) * PLOT_WIDTH,
      used: PAD.top + PLOT_HEIGHT - (gb(snapshot.used) / ceiling) * PLOT_HEIGHT,
      standby: PAD.top + PLOT_HEIGHT - (gb(snapshot.standby) / ceiling) * PLOT_HEIGHT,
      time: snapshot.timestamp
    }))

    const usedPath = data.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.used.toFixed(2)}`).join(' ')
    const standbyPath = data.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.standby.toFixed(2)}`).join(' ')
    const areaPath = data.length
      ? `${usedPath} L${data[data.length - 1].x.toFixed(2)},${(PAD.top + PLOT_HEIGHT).toFixed(2)} L${data[0].x.toFixed(2)},${(PAD.top + PLOT_HEIGHT).toFixed(2)} Z`
      : ''
    const maxValue = ceiling
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => ({
      y: PAD.top + PLOT_HEIGHT - fraction * PLOT_HEIGHT,
      value: maxValue * fraction
    }))
    const xTicks = [0, 1, 2, 3].map((index) => {
      const position = Math.round(((data.length - 1) * index) / 3)
      return data[position]
    })
    return { data, usedPath, standbyPath, areaPath, xTicks, yTicks }
  }, [series])
  const active = hovered !== null ? data[hovered] : null
  const activeSnapshot = hovered !== null ? series[hovered] : null

  const onMove = (event: MouseEvent<HTMLDivElement>): void => {
    if (!containerRef.current || data.length === 0) return
    const bounds = containerRef.current.getBoundingClientRect()
    const x = ((event.clientX - bounds.left) / bounds.width) * WIDTH
    const index = Math.round(((x - PAD.left) / PLOT_WIDTH) * (data.length - 1))
    setHovered(Math.max(0, Math.min(data.length - 1, index)))
  }

  return (
    <div className="panel flex h-full flex-col rounded-[8px] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-semibold text-ink">Memory pressure</h2>
          <p className="mt-0.5 text-[11px] text-faint">Used vs standby · last 3 min</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-[6px] w-[6px] rounded-full bg-ink" />
            Used
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-[6px] w-[6px] rounded-full bg-faint" />
            Standby
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative mt-3 min-h-0 flex-1"
        style={{ height: 208 }}
        onMouseMove={onMove}
        onMouseLeave={() => setHovered(null)}
      >
        {data.length < 2 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-[var(--line-4)] bg-[var(--overlay-1)]">
            <p className="text-[11px] text-faint">Collecting samples…</p>
          </div>
        ) : (
          <>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-full w-full" role="img" aria-label="Memory pressure chart">
              <defs>
                <linearGradient id="used-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colors.used} stopOpacity={0.14} />
                  <stop offset="100%" stopColor={colors.used} stopOpacity={0} />
                </linearGradient>
              </defs>

              {yTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={PAD.left}
                    y1={tick.y}
                    x2={WIDTH - PAD.right}
                    y2={tick.y}
                    stroke={colors.grid}
                    strokeDasharray="2 4"
                  />
                  <text
                    x={PAD.left - 8}
                    y={tick.y + 3.5}
                    textAnchor="end"
                    fill={colors.tick}
                    fontSize="10"
                    fontFamily="JetBrains Mono Variable, monospace"
                  >
                    {tick.value.toFixed(0)}G
                  </text>
                </g>
              ))}

              <path d={areaPath} fill="url(#used-area)" />
              <path
                d={standbyPath}
                fill="none"
                stroke={colors.standby}
                strokeWidth="1"
                strokeDasharray="3 3"
                strokeLinejoin="round"
              />
              <path
                d={usedPath}
                fill="none"
                stroke={colors.used}
                strokeWidth="1.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {xTicks.map((tick, index) =>
                tick ? (
                  <text
                    key={`${tick.time}-${index}`}
                    x={tick.x}
                    y={HEIGHT - 5}
                    textAnchor={index === 0 ? 'start' : index === 3 ? 'end' : 'middle'}
                    fill={colors.tick}
                    fontSize="10"
                    fontFamily="JetBrains Mono Variable, monospace"
                  >
                    {new Date(tick.time).toLocaleTimeString(undefined, {
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </text>
                ) : null
              )}

              {active ? (
                <>
                  <line
                    x1={active.x}
                    y1={PAD.top}
                    x2={active.x}
                    y2={PAD.top + PLOT_HEIGHT}
                    stroke={colors.cursor}
                    strokeWidth="1"
                  />
                  <circle cx={active.x} cy={active.used} r="3.5" fill={colors.used} />
                  <circle cx={active.x} cy={active.standby} r="2.5" fill={colors.standby} />
                </>
              ) : null}
            </svg>

            {active && activeSnapshot ? (
              <div
                className="pointer-events-none absolute z-10 min-w-[150px] rounded-md border border-[var(--line-5)] bg-[var(--surface)] px-3 py-2 shadow-pop"
                style={{
                  left: `${(active.x / WIDTH) * 100}%`,
                  top: `${(active.used / HEIGHT) * 100}%`,
                  transform: 'translate(-50%, -110%)'
                }}
              >
                <p className="tabular font-mono text-[10px] text-faint">{formatClock(activeSnapshot.timestamp)}</p>
                <div className="mt-1 flex items-center gap-2 text-[11px]">
                  <span className="h-[6px] w-[6px] rounded-full" style={{ backgroundColor: colors.used }} />
                  <span className="text-muted">used</span>
                  <span className="tabular ml-auto font-mono font-medium text-ink">
                    {gb(activeSnapshot.used).toFixed(2)} GB
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                  <span className="h-[6px] w-[6px] rounded-full" style={{ backgroundColor: colors.standby }} />
                  <span className="text-muted">standby</span>
                  <span className="tabular ml-auto font-mono font-medium text-ink">
                    {gb(activeSnapshot.standby).toFixed(2)} GB
                  </span>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
