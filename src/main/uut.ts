import { execFile } from 'child_process'
import { promisify } from 'util'
import type {
  UutActionResult,
  UutIpInfo,
  UutPingResult,
  UutStatus,
  UutSystemInfo,
  UutToolId,
  UutWifiNetwork
} from '../shared/types'

const SYSTEM32 = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32`
const PS = `${SYSTEM32}\\WindowsPowerShell\\v1.0\\powershell.exe`
const PING = `${SYSTEM32}\\ping.exe`
const NETSH = `${SYSTEM32}\\netsh.exe`
const execFileAsync = promisify(execFile)
const UUT_VERSION = '5.5.9'
const CACHE_TTL_MS = 5 * 60 * 1000

const ipCache = new Map<string, { at: number; info: UutIpInfo }>()

const TOOL_COMMANDS: Record<UutToolId, { label: string; command: string }> = {
  massgrave: {
    label: 'Windows Activation',
    command: 'irm https://get.activated.win | iex'
  },
  winutil: {
    label: 'WinUtil',
    command: 'irm https://christitus.com/win | iex'
  },
  debloat11: {
    label: 'Win11Debloat',
    command: "& ([scriptblock]::Create((irm 'https://debloat.raphi.re/')))"
  },
  debloat10: {
    label: 'Win10Debloat',
    command: 'iwr -useb https://git.io/debloat|iex'
  }
}

const encode = (script: string): string => Buffer.from(script, 'utf16le').toString('base64')

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function getUutStatus(): Promise<UutStatus> {
  try {
    const response = await fetchWithTimeout(
      'https://www.gstatic.com/generate_204',
      { cache: 'no-store' },
      3500
    )
    return {
      online: response.ok || response.status === 204,
      version: UUT_VERSION
    }
  } catch {
    return {
      online: false,
      version: UUT_VERSION,
      message: 'No internet connection detected.'
    }
  }
}

export async function lookupUutIp(input = ''): Promise<UutIpInfo> {
  const target = input.trim()
  if (target && !/^[a-zA-Z0-9.:_-]{1,253}$/.test(target)) {
    throw new Error('Enter a valid IP address or hostname.')
  }

  const cacheKey = target || 'self'
  const cached = ipCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ...cached.info, cached: true }
  }

  const url = target ? `https://ipwho.is/${encodeURIComponent(target)}` : 'https://ipwho.is/'
  const response = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Switchboard-UUT' }
  })
  if (!response.ok) {
    throw new Error(`IP lookup failed with HTTP ${response.status}.`)
  }

  const raw = (await response.json()) as Record<string, unknown>
  if (raw.success === false) {
    throw new Error(String(raw.message ?? 'That IP address could not be resolved.'))
  }

  const connection = (raw.connection ?? {}) as Record<string, unknown>
  const timezone = (raw.timezone ?? {}) as Record<string, unknown>
  const timezoneId = String(timezone.id ?? '')
  let currentTime = ''

  if (timezoneId) {
    try {
      currentTime = new Date().toLocaleString('en-GB', {
        timeZone: timezoneId,
        dateStyle: 'medium',
        timeStyle: 'medium'
      })
    } catch {
      // Some tz identifiers may not be available in the local ICU build.
    }
  }

  const info: UutIpInfo = {
    ip: String(raw.ip ?? target),
    city: String(raw.city ?? ''),
    region: String(raw.region ?? ''),
    country: String(raw.country ?? ''),
    isp: String(connection.isp ?? connection.org ?? ''),
    postal: String(raw.postal ?? ''),
    latitude: Number.isFinite(Number(raw.latitude)) ? Number(raw.latitude) : null,
    longitude: Number.isFinite(Number(raw.longitude)) ? Number(raw.longitude) : null,
    timezone: timezoneId,
    currentTime,
    cached: false
  }

  ipCache.set(cacheKey, { at: Date.now(), info })
  return info
}

export async function pingUutHost(host: string, count: number): Promise<UutPingResult> {
  const target = host.trim()
  if (!/^[a-zA-Z0-9.:_-]{1,253}$/.test(target)) {
    throw new Error('Enter a valid hostname or IP address.')
  }

  const sent = Math.max(1, Math.min(20, Math.round(Number(count) || 4)))
  const args = ['-n', String(sent)]
  if (target.includes(':')) args.push('-6')
  args.push(target)

  let output = ''
  try {
    const result = await execFileAsync(PING, args, {
      timeout: 30000,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    })
    output = result.stdout
  } catch (error) {
    const candidate = error as { stdout?: string; stderr?: string }
    output = String(candidate.stdout ?? candidate.stderr ?? '')
    if (!output.trim()) {
      throw new Error('Ping failed. Check the hostname and your connection.')
    }
  }

  const times = [...output.matchAll(/time[=<]\s*(\d+)ms/gi)].map((match) => Number(match[1]))
  const received = times.length
  const lost = Math.max(0, sent - received)
  const minMs = received ? Math.min(...times) : null
  const maxMs = received ? Math.max(...times) : null
  const avgMs = received
    ? Math.round(times.reduce((sum, value) => sum + value, 0) / received)
    : null
  const lastMs = received ? times[times.length - 1] : null

  return {
    host: target,
    sent,
    received,
    lost,
    avgMs,
    minMs,
    maxMs,
    lastMs,
    output: output.trim().slice(0, 12000)
  }
}

export async function getUutSystemInfo(): Promise<UutSystemInfo> {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$cs = Get-CimInstance Win32_ComputerSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name
$gpus = @(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name)
$disks = @(Get-CimInstance Win32_DiskDrive | ForEach-Object {
  [pscustomobject]@{ model = [string]$_.Model; size = [double]$_.Size }
})
$ips = @(Get-NetIPAddress -ErrorAction SilentlyContinue | Where-Object {
  $_.IPAddress -ne '127.0.0.1' -and $_.IPAddress -ne '::1'
})
[pscustomobject]@{
  osName = [string]$os.Caption
  osVersion = [string]$os.Version
  build = [string]$os.BuildNumber
  systemType = [string]$cs.SystemType
  cpu = [string]$cpu
  gpus = $gpus
  disks = $disks
  totalMemory = [double]$cs.TotalPhysicalMemory
  ipv4 = @($ips | Where-Object { $_.AddressFamily -eq 'IPv4' } | Select-Object -ExpandProperty IPAddress)
  ipv6 = @($ips | Where-Object { $_.AddressFamily -eq 'IPv6' } | Select-Object -ExpandProperty IPAddress)
} | ConvertTo-Json -Depth 5 -Compress
`

  const { stdout } = await execFileAsync(
    PS,
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encode(script)],
    { windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024 }
  )
  const line = stdout.split(/\r?\n/).find((entry) => entry.trim().startsWith('{'))
  if (!line) throw new Error('System information could not be read.')

  const raw = JSON.parse(line) as Record<string, unknown>
  const stringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((entry) => String(entry)).filter(Boolean) : []

  const disks = Array.isArray(raw.disks)
    ? (raw.disks as Array<Record<string, unknown>>).map((disk) => ({
        model: String(disk.model ?? 'Disk'),
        size: Number(disk.size) || 0
      }))
    : []

  return {
    osName: String(raw.osName ?? 'Windows'),
    osVersion: String(raw.osVersion ?? ''),
    build: String(raw.build ?? ''),
    systemType: String(raw.systemType ?? ''),
    cpu: String(raw.cpu ?? 'Unknown CPU'),
    gpus: stringArray(raw.gpus),
    disks,
    totalMemory: Number(raw.totalMemory) || 0,
    ipv4: stringArray(raw.ipv4),
    ipv6: stringArray(raw.ipv6)
  }
}

export async function getUutWifi(): Promise<UutWifiNetwork[]> {
  let profilesOutput = ''
  try {
    const result = await execFileAsync(NETSH, ['wlan', 'show', 'profiles'], {
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 1024 * 1024
    })
    profilesOutput = result.stdout
  } catch (error) {
    const candidate = error as { stdout?: string }
    profilesOutput = String(candidate.stdout ?? '')
    if (!profilesOutput.trim()) {
      throw new Error('No Wi-Fi profiles could be read on this device.')
    }
  }

  const names = [
    ...profilesOutput.matchAll(/All User Profile\s*:\s*(.+)$/gim)
  ]
    .map((match) => match[1].trim())
    .filter(Boolean)
    .slice(0, 60)

  const networks: UutWifiNetwork[] = []
  for (const name of names) {
    try {
      const result = await execFileAsync(
        NETSH,
        ['wlan', 'show', 'profile', `name=${name}`, 'key=clear'],
        { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 }
      )
      const key = /Key Content\s*:\s*(.+)$/im.exec(result.stdout)?.[1]?.trim() ?? null
      networks.push({ name, password: key })
    } catch (error) {
      const candidate = error as { stdout?: string }
      const key = /Key Content\s*:\s*(.+)$/im.exec(String(candidate.stdout ?? ''))?.[1]?.trim()
      networks.push({
        name,
        password: key ?? null,
        error: key ? undefined : 'Could not read this profile.'
      })
    }
  }

  return networks
}

export async function runUutTool(tool: UutToolId): Promise<UutActionResult> {
  const selected = TOOL_COMMANDS[tool]
  if (!selected) {
    return { ok: false, message: 'Unknown UUT tool.' }
  }

  try {
    const innerScript = `$Host.UI.RawUI.WindowTitle = 'UUT - ${selected.label}'\n${selected.command}`
    const inner = Buffer.from(innerScript, 'utf16le').toString('base64')
    const outer = `Start-Process -FilePath '${PS}' -ArgumentList '-NoLogo -NoProfile -NoExit -ExecutionPolicy Bypass -EncodedCommand ${inner}' -WindowStyle Normal`
    const outerEncoded = Buffer.from(outer, 'utf16le').toString('base64')

    await execFileAsync(
      PS,
      ['-NoLogo', '-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', outerEncoded],
      { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 }
    )

    return {
      ok: true,
      message: `${selected.label} is opening in a new terminal window.`
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not open the tool.'
    }
  }
}

export function clearUutCache(): void {
  ipCache.clear()
}
