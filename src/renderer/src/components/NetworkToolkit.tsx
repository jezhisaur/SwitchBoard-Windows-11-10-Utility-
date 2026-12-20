import { useState } from 'react'
import {
  Activity,
  Eye,
  EyeOff,
  Globe2,
  RefreshCw,
  Search,
  Wifi
} from 'lucide-react'
import type { UutIpInfo, UutPingResult, UutWifiNetwork } from '../../../shared/types'
import { useProgress } from '../lib/progress'
import { cn } from '../lib/cn'
import { Button } from './ui/Button'
import { ToolSection } from './tools/ToolUi'

const INPUT =
  'h-8 min-w-0 rounded-md border border-[var(--line-3)] bg-[var(--inset-1)] px-2.5 text-[12px] text-ink placeholder:text-faint focus:border-[var(--line-6)] focus:outline-none'

export function NetworkToolkit(): JSX.Element {
  const progress = useProgress()
  const [ipInput, setIpInput] = useState('')
  const [ipBusy, setIpBusy] = useState(false)
  const [ipInfo, setIpInfo] = useState<UutIpInfo | null>(null)
  const [ipError, setIpError] = useState('')
  const [cacheMessage, setCacheMessage] = useState('')

  const [host, setHost] = useState('8.8.8.8')
  const [count, setCount] = useState(4)
  const [pingBusy, setPingBusy] = useState(false)
  const [pingResult, setPingResult] = useState<UutPingResult | null>(null)
  const [pingError, setPingError] = useState('')

  const [wifiBusy, setWifiBusy] = useState(false)
  const [wifi, setWifi] = useState<UutWifiNetwork[] | null>(null)
  const [wifiError, setWifiError] = useState('')
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})

  const lookupIp = async (): Promise<void> => {
    const taskId = progress.start('Looking up IP address…')
    setIpBusy(true)
    setIpError('')
    setCacheMessage('')
    try {
      setIpInfo(await window.api.lookupUutIp(ipInput.trim()))
    } catch (error) {
      setIpInfo(null)
      setIpError(error instanceof Error ? error.message : 'IP lookup failed.')
    } finally {
      setIpBusy(false)
      progress.finish(taskId)
    }
  }

  const clearCache = async (): Promise<void> => {
    const taskId = progress.start('Clearing UUT lookup cache…')
    try {
      await window.api.clearUutCache()
      setCacheMessage('Lookup cache cleared.')
    } finally {
      progress.finish(taskId)
    }
  }

  const runPing = async (): Promise<void> => {
    const taskId = progress.start(`Pinging ${host || 'host'}…`)
    setPingBusy(true)
    setPingError('')
    setPingResult(null)
    try {
      setPingResult(await window.api.pingUutHost(host, count))
    } catch (error) {
      setPingError(error instanceof Error ? error.message : 'Ping failed.')
    } finally {
      setPingBusy(false)
      progress.finish(taskId)
    }
  }

  const scanWifi = async (): Promise<void> => {
    const taskId = progress.start('Reading saved Wi-Fi profiles…')
    setWifiBusy(true)
    setWifiError('')
    try {
      setWifi(await window.api.getUutWifi())
      setRevealed({})
    } catch (error) {
      setWifiError(error instanceof Error ? error.message : 'Could not read Wi-Fi profiles.')
    } finally {
      setWifiBusy(false)
      progress.finish(taskId)
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <ToolSection title="IP lookup" description="Look up an address, or leave it blank to inspect your own connection.">
          <div className="flex gap-2">
            <input
              value={ipInput}
              onChange={(event) => setIpInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void lookupIp()
              }}
              placeholder="IP or hostname"
              className={cn(INPUT, 'flex-1')}
            />
            <Button variant="secondary" size="sm" loading={ipBusy} onClick={() => void lookupIp()}>
              <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
              Lookup
            </Button>
          </div>
          {ipError ? <p className="mt-2 text-[11px] text-rose">{ipError}</p> : null}
          {ipInfo ? (
            <div className="mt-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-ink">Results</p>
                {ipInfo.cached ? (
                  <span className="rounded border border-[var(--line-3)] px-1.5 py-0.5 text-[9px] uppercase tracking-[0.06em] text-faint">
                    Cached
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                <InfoLine label="IP" value={ipInfo.ip} mono />
                <InfoLine label="ISP" value={ipInfo.isp || '—'} />
                <InfoLine label="City" value={ipInfo.city || '—'} />
                <InfoLine label="Region" value={ipInfo.region || '—'} />
                <InfoLine label="Country" value={ipInfo.country || '—'} />
                <InfoLine label="Postal" value={ipInfo.postal || '—'} mono />
                <InfoLine
                  label="Coordinates"
                  value={
                    ipInfo.latitude != null && ipInfo.longitude != null
                      ? `${ipInfo.latitude}, ${ipInfo.longitude}`
                      : '—'
                  }
                  mono
                />
                <InfoLine label="Timezone" value={ipInfo.timezone || '—'} mono />
                <InfoLine label="Local time" value={ipInfo.currentTime || '—'} />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[11px] leading-relaxed text-faint">
              <Globe2 className="mr-1 inline h-3 w-3 text-faint" />
              Public address, ISP and approximate location.
            </p>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void clearCache()}
              className="inline-flex items-center gap-1 text-[10px] text-faint transition-colors hover:text-muted"
            >
              <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
              Clear lookup cache
            </button>
            {cacheMessage ? <span className="text-[10px] text-signal">{cacheMessage}</span> : null}
          </div>
        </ToolSection>

        <ToolSection title="Ping" description="Ping a host or address and inspect replies, loss and response times.">
          <div className="flex flex-wrap gap-2">
            <input
              value={host}
              onChange={(event) => setHost(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void runPing()
              }}
              placeholder="8.8.8.8"
              className={cn(INPUT, 'min-w-[150px] flex-1 font-mono')}
            />
            <div className="flex overflow-hidden rounded-md border border-[var(--line-3)]">
              {[4, 8, 16].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setCount(value)}
                  className={cn(
                    'h-8 w-8 text-[11px] transition-colors',
                    count === value
                      ? 'bg-[var(--overlay-6)] text-ink'
                      : 'text-faint hover:text-muted'
                  )}
                >
                  {value}
                </button>
              ))}
            </div>
            <Button variant="secondary" size="sm" loading={pingBusy} onClick={() => void runPing()}>
              <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
              Run ping
            </Button>
          </div>
          {pingError ? <p className="mt-2 text-[11px] text-rose">{pingError}</p> : null}
          {pingResult ? (
            <div className="mt-2.5">
              <div className="grid grid-cols-4 gap-1.5">
                <MiniStat label="Sent" value={String(pingResult.sent)} />
                <MiniStat label="Received" value={String(pingResult.received)} />
                <MiniStat label="Lost" value={String(pingResult.lost)} />
                <MiniStat
                  label="Average"
                  value={pingResult.avgMs === null ? '—' : `${pingResult.avgMs} ms`}
                />
              </div>
              <pre className="mt-2 max-h-40 overflow-auto rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] p-2 font-mono text-[10px] leading-relaxed text-muted">
                {pingResult.output}
              </pre>
            </div>
          ) : null}
        </ToolSection>
      </div>

      <ToolSection
        title="Wi-Fi password recovery"
        description="Shows saved profiles and their stored keys."
        action={
          <Button variant="secondary" size="sm" loading={wifiBusy} onClick={() => void scanWifi()}>
            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
            Show saved networks
          </Button>
        }
      >
        {wifiError ? <p className="text-[11px] text-rose">{wifiError}</p> : null}
        {wifi ? (
          wifi.length > 0 ? (
            <div className="space-y-[2px]">
              {wifi.map((network) => (
                <div
                  key={network.name}
                  className="flex items-center gap-2 rounded border border-[var(--line-1)] bg-[var(--overlay-1)] px-2.5 py-1.5"
                >
                  <Wifi className="h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-ink" title={network.name}>
                    {network.name}
                  </span>
                  <span className="tabular max-w-[45%] truncate font-mono text-[10.5px] text-muted">
                    {network.error
                      ? 'unavailable'
                      : network.password
                        ? revealed[network.name]
                          ? network.password
                          : '•'.repeat(Math.min(12, network.password.length))
                        : 'open network'}
                  </span>
                  {network.password ? (
                    <button
                      type="button"
                      onClick={() =>
                        setRevealed((current) => ({
                          ...current,
                          [network.name]: !current[network.name]
                        }))
                      }
                      className="grid h-6 w-6 place-items-center rounded text-faint hover:bg-[var(--overlay-4)] hover:text-ink"
                      title={revealed[network.name] ? 'Hide password' : 'Show password'}
                    >
                      {revealed[network.name] ? (
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-faint">No saved Wi-Fi profiles found.</p>
          )
        ) : (
          <p className="text-[11px] leading-relaxed text-faint">
            Reveals passwords stored by Windows for networks this PC has joined.
          </p>
        )}
      </ToolSection>
    </div>
  )
}

function InfoLine({ label, value, mono = false }: { label: string; value: string; mono?: boolean }): JSX.Element {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 border-b border-[var(--line-1)] py-1 last:border-0">
      <span className="text-[10px] text-faint">{label}</span>
      <span className={cn('truncate text-[10.5px] text-muted', mono && 'font-mono')} title={value}>
        {value}
      </span>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded border border-[var(--line-2)] bg-[var(--overlay-1)] px-2 py-1.5">
      <p className="text-[9px] uppercase tracking-[0.06em] text-faint">{label}</p>
      <p className="tabular mt-0.5 font-mono text-[11px] text-ink">{value}</p>
    </div>
  )
}
