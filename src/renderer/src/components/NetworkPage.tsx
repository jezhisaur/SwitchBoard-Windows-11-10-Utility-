import { memo, useState } from 'react'
import {
  Activity,
  Download,
  Globe2,
  Network,
  Play,
  Search,
  Server,
  Waypoints
} from 'lucide-react'
import type { NetworkCheck, NetworkDiagnostics, NetworkDnsRecord, NetworkPingSample } from '../../../shared/types'
import { useProgress } from '../lib/progress'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { InlineNotice, MetricTile, ToolEmpty, ToolSection } from './tools/ToolUi'
import { NetworkToolkit } from './NetworkToolkit'

const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'PTR', 'SRV']

function NetworkPageImpl(): JSX.Element {
  const progress = useProgress()
  const [report, setReport] = useState<NetworkDiagnostics | null>(null)
  const [target, setTarget] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [dnsName, setDnsName] = useState('www.microsoft.com')
  const [dnsType, setDnsType] = useState('A')
  const [dnsBusy, setDnsBusy] = useState(false)
  const [dnsResult, setDnsResult] = useState<NetworkDnsRecord | null>(null)
  const [dnsError, setDnsError] = useState('')

  const run = async (): Promise<void> => {
    const taskId = progress.start(target.trim() ? `Diagnosing ${target.trim()}…` : 'Running network diagnostics…')
    setRunning(true)
    setError('')
    try {
      setReport(await window.api.runNetworkDiagnostics(target.trim()))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Network diagnostics failed.')
    } finally {
      setRunning(false)
      progress.finish(taskId)
    }
  }

  const lookup = async (): Promise<void> => {
    const taskId = progress.start(`Looking up ${dnsName.trim() || 'name'}…`)
    setDnsBusy(true)
    setDnsError('')
    setDnsResult(null)
    try {
      setDnsResult(await window.api.lookupDns(dnsName.trim(), dnsType))
    } catch (caught) {
      setDnsError(caught instanceof Error ? caught.message : 'DNS lookup failed.')
    } finally {
      setDnsBusy(false)
      progress.finish(taskId)
    }
  }

  const exportReport = async (): Promise<void> => {
    if (!report) return
    const taskId = progress.start('Exporting network report…')
    try {
      const result = await window.api.exportNetworkReport(report)
      if (!result.ok) setError(result.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not export the report.')
    } finally {
      progress.finish(taskId)
    }
  }

  const gateway = report?.checks.find((check) => check.id === 'gateway')
  const internet = report?.checks.find((check) => check.id === 'internet')
  const dns = report?.checks.find((check) => check.id === 'dns')
  const targetCheck = report?.checks.find((check) => check.id === 'target')

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · Diagnose"
        title="Network diagnostics"
        subtitle="Trace the path from your gateway to the internet and DNS, then export a report you can share."
      >
        <Button variant="secondary" size="sm" loading={running} onClick={() => void run()}>
          <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
          Run checks
        </Button>
        <Button variant="secondary" size="sm" disabled={!report} onClick={() => void exportReport()}>
          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          Export report
        </Button>
      </PageHeader>

      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <input
          value={target}
          onChange={(event) => setTarget(event.target.value)}
          placeholder="Optional target for ping and traceroute, e.g. github.com"
          className="h-9 rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-3 text-[12px] text-ink outline-none placeholder:text-faint focus:border-[var(--line-8)]"
        />
        <Button variant="primary" size="md" loading={running} onClick={() => void run()}>
          <Activity className="h-3.5 w-3.5" strokeWidth={1.75} />
          Diagnose
        </Button>
      </div>

      {error ? (
        <div className="mb-3 rounded-md border border-rose/30 bg-rose/[0.05] px-3.5 py-2.5 text-[11px] text-rose">
          {error}
        </div>
      ) : null}

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MetricTile
          label="Gateway"
          value={gateway ? (gateway.ok ? `${gateway.avgMs ?? '—'} ms` : 'No reply') : '—'}
          detail={report?.gateway ?? 'Run a check to detect'}
          icon={Network}
        />
        <MetricTile
          label="Internet"
          value={internet ? `${internet.lossPercent}% loss` : '—'}
          detail={internet ? `${internet.avgMs ?? '—'} ms average` : '1.1.1.1'}
          icon={Globe2}
        />
        <MetricTile
          label="DNS"
          value={dns ? `${dns.avgMs ?? '—'} ms` : '—'}
          detail={report?.dnsServers[0] ?? 'System resolver'}
          icon={Server}
        />
        <MetricTile
          label="Target"
          value={targetCheck ? `${targetCheck.avgMs ?? '—'} ms` : report?.target || '—'}
          detail={targetCheck ? `${targetCheck.lossPercent}% loss` : 'Optional'}
          icon={Waypoints}
        />
      </div>

      {!report && !running ? (
        <ToolSection title="Connectivity path" description="Run the checks to measure gateway, internet and DNS health.">
          <ToolEmpty
            icon={Network}
            title="No diagnostics yet"
            detail="The check pings your gateway, tests internet reachability, measures DNS resolution and optionally traces a target."
          />
        </ToolSection>
      ) : (
        <div className="space-y-3">
          {running && !report ? (
            <div className="skeleton h-48 rounded-[8px]" />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {[gateway, internet, dns].filter(Boolean).map((check) => (
                  <CheckCard key={check!.id} check={check!} />
                ))}
              </div>

              {targetCheck ? (
                <ToolSection
                  title={`Target · ${report?.target}`}
                  description="Latency samples and packet loss for the host you entered."
                >
                  <LatencyGraph samples={targetCheck.samples} />
                </ToolSection>
              ) : null}

              <ToolSection
                title={`Traceroute${report?.target ? ` · ${report.target}` : ''}`}
                description="Up to 20 hops, resolved by address only."
              >
                {report?.trace.length ? (
                  <div className="overflow-hidden rounded-md border border-[var(--line-2)]">
                    <div className="grid grid-cols-[48px_1fr_120px] bg-[var(--overlay-2)] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] text-faint">
                      <span>Hop</span>
                      <span>Host</span>
                      <span className="text-right">RTT</span>
                    </div>
                    {report.trace.map((hop) => (
                      <div
                        key={`${hop.hop}-${hop.host}`}
                        className="grid grid-cols-[48px_1fr_120px] items-center border-t border-[var(--line-1)] px-3 py-1.5"
                      >
                        <span className="tabular font-mono text-[10.5px] text-faint">{hop.hop}</span>
                        <span className="truncate font-mono text-[10.5px] text-muted">{hop.host}</span>
                        <span className="tabular text-right font-mono text-[10.5px] text-ink">
                          {hop.rttMs.length ? `${hop.rttMs.join(' / ')} ms` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-faint">Run a check with a target to collect hops.</p>
                )}
                {report?.traceOutput ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[10.5px] text-faint hover:text-muted">
                      Show raw traceroute
                    </summary>
                    <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] p-2.5 font-mono text-[10px] leading-relaxed text-muted">
                      {report.traceOutput}
                    </pre>
                  </details>
                ) : null}
              </ToolSection>
            </>
          )}
        </div>
      )}

      <div className="mt-3">
        <ToolSection
          title="DNS lookup"
          description="Query A, AAAA, CNAME, MX, TXT, NS, SOA, PTR or SRV records."
          action={
            <Button variant="secondary" size="sm" loading={dnsBusy} onClick={() => void lookup()}>
              <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
              Lookup
            </Button>
          }
        >
          <div className="flex flex-wrap gap-2">
            <input
              value={dnsName}
              onChange={(event) => setDnsName(event.target.value)}
              className="h-8 min-w-[220px] flex-1 rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2.5 font-mono text-[11px] text-ink outline-none focus:border-[var(--line-8)]"
              placeholder="example.com"
            />
            <select
              value={dnsType}
              onChange={(event) => setDnsType(event.target.value)}
              className="h-8 rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2 text-[11px] text-muted outline-none"
            >
              {DNS_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
          {dnsError ? <p className="mt-2 text-[11px] text-rose">{dnsError}</p> : null}
          {dnsResult ? (
            <div className="mt-2 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] text-ink">
                  {dnsResult.name} · {dnsResult.type}
                </p>
                <span className="tabular font-mono text-[10px] text-faint">
                  {dnsResult.durationMs} ms · {dnsResult.server}
                </span>
              </div>
              <div className="mt-1.5 space-y-1">
                {dnsResult.records.length ? (
                  dnsResult.records.map((record, index) => (
                    <p key={`${record}-${index}`} className="break-all font-mono text-[10.5px] text-muted">
                      {record}
                    </p>
                  ))
                ) : (
                  <p className="text-[11px] text-faint">No records returned.</p>
                )}
              </div>
            </div>
          ) : null}
        </ToolSection>
      </div>

      <div className="mt-3">
        <NetworkToolkit />
      </div>

      {report ? (
        <InlineNotice tone={report.checks.every((check) => check.ok) ? 'success' : 'warning'}>
          Report generated {new Date(report.generatedAt).toLocaleString()} on {report.hostname}. DNS
          servers: {report.dnsServers.join(', ') || 'system'}. Export creates a standalone HTML file.
        </InlineNotice>
      ) : null}
    </div>
  )
}

function CheckCard({ check }: { check: NetworkCheck }): JSX.Element {
  const tone = check.ok ? 'text-signal' : 'text-rose'
  return (
    <div className="panel rounded-[8px] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink">{check.label}</p>
        <span className={`text-[10px] font-semibold ${tone}`}>
          {check.ok ? 'ONLINE' : 'FAILED'}
        </span>
      </div>
      <p className="mt-0.5 truncate font-mono text-[10px] text-faint" title={check.target}>
        {check.target}
      </p>
      <div className="mt-2 flex items-end justify-between">
        <p className="tabular font-mono text-[20px] font-semibold text-ink">
          {check.avgMs ?? '—'}
          <span className="ml-1 text-[10px] font-normal text-faint">ms</span>
        </p>
        <p className="tabular font-mono text-[10px] text-faint">{check.lossPercent}% loss</p>
      </div>
      <LatencyGraph samples={check.samples} compact />
    </div>
  )
}

function LatencyGraph({
  samples,
  compact = false
}: {
  samples: NetworkPingSample[]
  compact?: boolean
}): JSX.Element {
  const width = 320
  const height = compact ? 48 : 96
  const values = samples.map((sample) => sample.ms).filter((value): value is number => value !== null)
  const max = Math.max(1, ...values)
  const gap = samples.length > 1 ? 3 : 0
  const barWidth = (width - gap * (samples.length - 1)) / Math.max(1, samples.length)
  return (
    <div className={compact ? 'mt-2' : ''}>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Latency samples">
        <line x1="0" y1={height - 1} x2={width} y2={height - 1} stroke="var(--line-4)" strokeWidth="1" />
        {samples.map((sample, index) => {
          const x = index * (barWidth + gap)
          if (sample.ms === null) {
            return (
              <rect
                key={sample.seq}
                x={x}
                y={height - 5}
                width={Math.max(2, barWidth)}
                height={4}
                rx="1"
                fill="currentColor"
                className="text-rose"
                opacity="0.8"
              />
            )
          }
          const barHeight = Math.max(4, (sample.ms / max) * (height - 10))
          return (
            <rect
              key={sample.seq}
              x={x}
              y={height - barHeight}
              width={Math.max(2, barWidth)}
              height={barHeight}
              rx="1"
              fill="currentColor"
              className="text-signal"
              opacity={0.55 + (index / Math.max(1, samples.length - 1)) * 0.4}
            />
          )
        })}
      </svg>
    </div>
  )
}

export const NetworkPage = memo(NetworkPageImpl)
