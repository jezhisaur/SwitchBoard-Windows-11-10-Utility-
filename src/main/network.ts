import { windowsQuery } from './windowsHelper'
import { app, dialog } from 'electron'
import { promises as fs } from 'fs'
import { isIP } from 'net'
import { hostname } from 'os'
import { Resolver } from 'dns/promises'
import type {
  NetworkCheck,
  NetworkDiagnostics,
  NetworkDnsRecord,
  NetworkPingSample,
  NetworkReportResult,
  TraceHop
} from '../shared/types'
import { execFileAsync, runPowerShellJson, SYSTEM32 } from './shell'

const IPV4_PATTERN =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/
const NUMERIC_IPV4_PATTERN = /^\d+(?:\.\d+){3}$/
const HOSTNAME_PATTERN =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/

function isValidHost(value: string): boolean {
  const host = value.trim()
  if (!host || host.length > 253) return false
  const normalized = host.endsWith('.') ? host.slice(0, -1) : host
  if (!normalized) return false
  if (isIP(host) === 6) return true
  if (NUMERIC_IPV4_PATTERN.test(normalized)) return IPV4_PATTERN.test(normalized)
  return IPV4_PATTERN.test(normalized) || HOSTNAME_PATTERN.test(normalized)
}

function assertHost(value: string): string {
  const host = value.trim()
  if (!isValidHost(host)) throw new Error('Enter a valid hostname or IP address.')
  return host
}

interface PingRaw {
  ms?: number | null
  status?: number
}

async function pingSamples(target: string, count: number): Promise<PingRaw[]> {
  if (count === 8) {
    try {
      const samples = await windowsQuery(['ping', target], 30000)
      if (samples.length === count) return samples.map(ms => ({ ms: Number(ms), status: 0 }))
    } catch {
      // Use the original Windows PowerShell route if the helper cannot run.
    }
  }
  const payload = Buffer.from(JSON.stringify({ target, count }), 'utf8').toString('base64')
  const script = `
$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')) | ConvertFrom-Json
try {
  $results = @(Test-Connection -ComputerName $p.target -Count ([int]$p.count) -ErrorAction SilentlyContinue)
  if ($results.Count -eq 0) {
    '[]'
  } else {
    $results | ForEach-Object {
      [pscustomobject]@{ ms = $_.ResponseTime; status = $_.StatusCode }
    } | ConvertTo-Json -Compress -Depth 4
  }
} catch { '[]' }
`
  const raw = await runPowerShellJson<PingRaw[] | PingRaw>(script, 30000)
  return Array.isArray(raw) ? raw : [raw]
}

async function pingTarget(target: string, count = 8): Promise<NetworkCheck> {
  const rows = await pingSamples(target, count)
  const samples: NetworkPingSample[] = []
  for (let index = 0; index < count; index += 1) {
    const row = rows[index]
    const ms = row && row.status === 0 && typeof row.ms === 'number' && row.ms >= 0 ? row.ms : null
    samples.push({ seq: index + 1, ms })
  }
  const received = samples.filter((sample) => sample.ms !== null)
  const values = received.map((sample) => sample.ms as number)
  const avg = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
  return {
    id: 'gateway',
    label: target,
    target,
    samples,
    sent: count,
    received: received.length,
    lossPercent: Math.round(((count - received.length) / count) * 100),
    minMs: values.length ? Math.min(...values) : null,
    avgMs: avg === null ? null : Math.round(avg * 10) / 10,
    maxMs: values.length ? Math.max(...values) : null,
    ok: received.length > 0
  }
}

async function dnsCheck(server: string | null): Promise<NetworkCheck> {
  const resolver = new Resolver({ timeout: 2500, tries: 2 })
  if (server) {
    try {
      resolver.setServers([server])
    } catch {
      // Fall back to the system resolvers.
    }
  }
  const samples: NetworkPingSample[] = []
  for (let index = 0; index < 3; index += 1) {
    const started = Date.now()
    try {
      await resolver.resolve4('www.microsoft.com')
      samples.push({ seq: index + 1, ms: Date.now() - started })
    } catch {
      samples.push({ seq: index + 1, ms: null })
    }
  }
  const received = samples.filter((sample) => sample.ms !== null)
  const values = received.map((sample) => sample.ms as number)
  return {
    id: 'dns',
    label: 'DNS resolution',
    target: 'www.microsoft.com',
    samples,
    sent: samples.length,
    received: received.length,
    lossPercent: Math.round(((samples.length - received.length) / samples.length) * 100),
    minMs: values.length ? Math.min(...values) : null,
    avgMs: values.length
      ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10
      : null,
    maxMs: values.length ? Math.max(...values) : null,
    ok: received.length > 0,
    message: server ? `Using DNS server ${server}` : 'Using system DNS servers'
  }
}

async function networkConfig(): Promise<{ gateway: string | null; dnsServers: string[]; adapter: string }> {
  const script = `
$config = Get-NetIPConfiguration | Where-Object {
  $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up'
} | Select-Object -First 1
$dns = @(Get-DnsClientServerAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.ServerAddresses.Count -gt 0 -and (!$config -or $_.InterfaceIndex -eq $config.InterfaceIndex) } |
  ForEach-Object { $_.ServerAddresses }) | Select-Object -Unique
[pscustomobject]@{
  gateway = if ($config) { [string]$config.IPv4DefaultGateway.NextHop } else { $null }
  dnsServers = @($dns)
  adapter = if ($config) { [string]$config.InterfaceAlias } else { '' }
} | ConvertTo-Json -Compress -Depth 4
`
  try {
    return await runPowerShellJson<{ gateway: string | null; dnsServers: string[]; adapter: string }>(
      script,
      20000
    )
  } catch {
    return { gateway: null, dnsServers: [], adapter: '' }
  }
}

function parseTrace(output: string): TraceHop[] {
  const hops: TraceHop[] = []
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line)
    if (!match) continue
    const hop = Number(match[1])
    const rest = match[2]
    const last = rest.trim().split(/\s+/).pop() ?? ''
    const host = isIP(last) ? last : '*'
    const rtts = [...rest.matchAll(/(\d+)\s*ms/gi)].map((entry) => Number(entry[1]))
    hops.push({ hop, host, rttMs: rtts })
  }
  return hops
}

export async function traceRoute(targetInput: string): Promise<{ hops: TraceHop[]; output: string }> {
  const target = assertHost(targetInput)
  try {
    const { stdout, stderr } = await execFileAsync(
      `${SYSTEM32}\\tracert.exe`,
      ['-d', '-h', '20', '-w', '800', target],
      { windowsHide: true, timeout: 60000, maxBuffer: 4 * 1024 * 1024 }
    )
    const output = stdout || stderr
    return { hops: parseTrace(output), output }
  } catch (error) {
    const candidate = error as { stdout?: string; stderr?: string }
    const output = String(candidate.stdout || candidate.stderr || '')
    return { hops: parseTrace(output), output }
  }
}

export async function runNetworkDiagnostics(targetInput = ''): Promise<NetworkDiagnostics> {
  const target = targetInput.trim() ? assertHost(targetInput) : ''
  const internet = pingTarget('1.1.1.1').then(result => ({ ...result, id: 'internet' as const, label: 'Internet' })).catch(() => null)
  const trace = target ? traceRoute(target) : null
  const config = await networkConfig()
  const checks: NetworkCheck[] = []

  const server = config.dnsServers[0]
  const [gatewayCheck, internetCheck, dnsResult, targetCheck, traced, dnsRecord] = await Promise.all([
    config.gateway ? pingTarget(config.gateway, 8).catch(() => null) : null,
    internet,
    dnsCheck(server ?? null),
    target ? (target === '1.1.1.1' ? internet.then(row => row && { ...row }) : pingTarget(target, 8).catch(() => null)) : null,
    trace,
    lookupDns('www.microsoft.com', 'A', server).catch(() => null)
  ])
  if (gatewayCheck) {
    gatewayCheck.id = 'gateway'
    gatewayCheck.label = 'Gateway'
    checks.push(gatewayCheck)
  } else {
    checks.push({
      id: 'gateway',
      label: 'Gateway',
      target: config.gateway ?? 'Not detected',
      samples: [],
      sent: 0,
      received: 0,
      lossPercent: 100,
      minMs: null,
      avgMs: null,
      maxMs: null,
      ok: false,
      message: 'No default gateway was detected.'
    })
  }

  checks.push(
    internetCheck ?? {
      id: 'internet',
      label: 'Internet',
      target: '1.1.1.1',
      samples: [],
      sent: 0,
      received: 0,
      lossPercent: 100,
      minMs: null,
      avgMs: null,
      maxMs: null,
      ok: false,
      message: 'Internet ping failed.'
    }
  )
  checks.push(dnsResult)

  if (targetCheck) checks.push({ ...targetCheck, id: 'target', label: 'Target' })

  return {
    generatedAt: Date.now(),
    hostname: hostname(),
    gateway: config.gateway,
    dnsServers: config.dnsServers,
    checks,
    trace: traced?.hops ?? [],
    traceOutput: traced?.output ?? '',
    target,
    dns: dnsRecord ? [dnsRecord] : []
  }
}

const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'PTR', 'SRV'] as const
type DnsType = (typeof DNS_TYPES)[number]

function formatDnsRecord(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, entry]) => `${key}=${String(entry)}`)
      .join(', ')
  }
  return String(value)
}

export async function lookupDns(
  nameInput: string,
  typeInput = 'A',
  server?: string
): Promise<NetworkDnsRecord> {
  const name = nameInput.trim()
  const type = (DNS_TYPES.includes(typeInput.toUpperCase() as DnsType)
    ? typeInput.toUpperCase()
    : 'A') as DnsType
  const resolver = new Resolver({ timeout: 2500, tries: 2 })
  const service = type === 'SRV' && name.length <= 253 &&
    /^_[a-z\d-]{1,62}\._[a-z\d-]{1,62}\./i.test(name) &&
    isValidHost(name.split('.').slice(2).join('.'))
  if (!service && !isValidHost(name)) throw new Error('Enter a valid hostname.')
  if (server && isIP(server)) resolver.setServers([server])
  const started = Date.now()
  const raw = type === 'PTR' && isIP(name) ? await resolver.reverse(name) : await resolver.resolve(name, type)
  const records = (Array.isArray(raw) ? raw : [raw]).map(formatDnsRecord)
  return {
    name,
    type,
    records,
    durationMs: Date.now() - started,
    server: server || 'system'
  }
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function exportNetworkReport(report: NetworkDiagnostics): Promise<NetworkReportResult> {
  const stamp = new Date(report.generatedAt).toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const result = await dialog.showSaveDialog({
    title: 'Export network report',
    defaultPath: `${app.getPath('documents')}\\Switchboard-network-${stamp}.html`,
    filters: [{ name: 'HTML report', extensions: ['html'] }]
  })
  if (result.canceled || !result.filePath) {
    return { ok: false, message: 'Export cancelled.' }
  }

  const checkRows = report.checks
    .map(
      (check) => `<tr>
        <td>${escapeHtml(check.label)}</td>
        <td>${escapeHtml(check.target)}</td>
        <td>${escapeHtml(check.received)}/${escapeHtml(check.sent)}</td>
        <td>${escapeHtml(check.lossPercent)}%</td>
        <td>${escapeHtml(check.avgMs ?? '—')} ms</td>
        <td>${check.ok ? 'OK' : 'FAILED'}</td>
      </tr>`
    )
    .join('')
  const traceRows = report.trace
    .map(
      (hop) => `<tr><td>${escapeHtml(hop.hop)}</td><td>${escapeHtml(hop.host)}</td><td>${escapeHtml(hop.rttMs.join(' / ') || '—')} ms</td></tr>`
    )
    .join('')
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Switchboard network report</title>
<style>
body{font:14px/1.5 Segoe UI,sans-serif;background:#0a0c0e;color:#e8edef;margin:0;padding:32px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 10px;color:#6ee7b7}
p{color:#9ca8ae}table{border-collapse:collapse;width:100%;margin-top:8px}
th,td{text-align:left;border-bottom:1px solid #263036;padding:8px}th{color:#9ca8ae;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
pre{background:#11161a;border:1px solid #263036;border-radius:8px;padding:14px;overflow:auto;font:12px/1.5 Consolas,monospace}
</style></head><body>
<h1>Switchboard network report</h1>
<p>${escapeHtml(report.hostname)} · ${new Date(report.generatedAt).toLocaleString()}</p>
<p>Gateway: ${escapeHtml(report.gateway ?? 'not detected')} · DNS: ${escapeHtml(report.dnsServers.join(', ') || 'system')}</p>
<h2>Connectivity checks</h2>
<table><thead><tr><th>Check</th><th>Target</th><th>Received</th><th>Loss</th><th>Average</th><th>Status</th></tr></thead><tbody>${checkRows}</tbody></table>
<h2>Traceroute${report.target ? ` · ${escapeHtml(report.target)}` : ''}</h2>
<table><thead><tr><th>Hop</th><th>Host</th><th>RTT</th></tr></thead><tbody>${traceRows || '<tr><td colspan="3">No trace data.</td></tr>'}</tbody></table>
<h2>Raw trace</h2><pre>${escapeHtml(report.traceOutput || 'No trace data.')}</pre>
</body></html>`
  try {
    await fs.writeFile(result.filePath, html, 'utf8')
    return { ok: true, message: 'Network report exported.', path: result.filePath }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not write the report.'
    }
  }
}
