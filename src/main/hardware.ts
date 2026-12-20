import { getAdapters, vendorOf, type Adapter } from './adapters'
import { app, BrowserWindow } from 'electron'
import { existsSync } from 'fs'
import { spawn } from 'child_process'
import type { ChildProcess } from 'child_process'
import { join } from 'path'
import type { GpuTelemetry, HardwareTelemetry } from '../shared/types'
import { execFileAsync, runPowerShellJson, SYSTEM32 } from './shell'

interface CpuRaw {
  cpuName: string
  cpuTempC: number | null
  cpuClockMhz: number | null
  cpuClockEstimated?: boolean
  cpuMaxMhz: number | null
  cpuLoad: number | null
}

interface SensorPayload {
  cpuName: string
  cpuTempC: number | null
  cpuClockMhz: number | null
  cpuLoad: number | null
  cpuClockSource?: 'sensor' | 'performance' | 'effective' | 'reported' | 'warming'
  nativeNvidia?: boolean
  gpus: GpuTelemetry[]
}

const NVIDIA_SMI = join(SYSTEM32, 'nvidia-smi.exe')
const SENSOR_HELPER = app.isPackaged
  ? join(process.resourcesPath, 'sensors', 'sensors.exe')
  : join(__dirname, '../../resources/sensors/sensors.exe')
const NVIDIA_CACHE_MS = 5000
const MAX_SENSOR_BUFFER = 256 * 1024
const SENSOR_IDLE_MS = 10000

let sensorProcess: ChildProcess | null = null
let sensorBuffer = ''
let sensorBufferTruncated = false
let sensorStartedAt = 0
let sensorBackoffUntil = 0
let latestSample: { at: number; payload: SensorPayload } | null = null
let nvidiaCache: { at: number; value: GpuTelemetry[] } | null = null
let fallbackCache: { at: number; value: HardwareTelemetry } | null = null
let lastTelemetry: HardwareTelemetry | null = null
let lastRequestAt = 0
let idleWatchdog: ReturnType<typeof setInterval> | null = null
let signalSample: (() => void) | undefined
let activeQuery: AbortController | null = null
let telemetryInFlight: Promise<HardwareTelemetry> | null = null

let cpuCache: { at: number; raw: CpuRaw | null } | null = null
let cpuProbe: AbortController | null = null

const CPU_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$perf = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation |
  Where-Object { $_.Name -eq '_Total' } | Select-Object -First 1
$performance = if ($perf) { [double]$perf.PercentProcessorPerformance } else { 0 }
$estimated = $cpu.MaxClockSpeed -gt 0 -and $performance -gt 0 -and $performance -ne 100 -and ($cpu.MaxClockSpeed * $performance -le 1200000)
$current = if ($estimated) {
  [math]::Round([double]$cpu.MaxClockSpeed * $performance / 100)
} elseif ($perf.ProcessorFrequency -gt 0) {
  [int]$perf.ProcessorFrequency
} else {
  [int]$cpu.CurrentClockSpeed
}
$temperature = $null
$lenovo = Get-CimInstance -Namespace root\wmi -ClassName LENOVO_GAMEZONE_DATA | Select-Object -First 1
if ($lenovo) {
  $cpuTemp = (Invoke-CimMethod -InputObject $lenovo -MethodName GetCPUTemp).Data
  if ($cpuTemp -gt 0 -and $cpuTemp -le 125) { $temperature = [double]$cpuTemp }
}
# Only trust readings identified as processor sensors. Generic ACPI zones can be chassis temperatures.
$zone = Get-CimInstance -Namespace root\wmi -ClassName MSAcpi_ThermalZoneTemperature |
  Where-Object { $_.InstanceName -match '(?i)(^|[^a-z])(?:CPU|PROC)[0-9_]*(?:$|[^a-z])' -and
    $_.CurrentTemperature -gt 2732 -and $_.CurrentTemperature -le 3981 } | Select-Object -First 1
if (!$temperature -and $zone) { $temperature = [math]::Round($zone.CurrentTemperature / 10.0 - 273.15, 1) }
if (!$temperature) {
  foreach ($provider in 'root\LibreHardwareMonitor','root\OpenHardwareMonitor') {
    $sensor = Get-CimInstance -Namespace $provider -ClassName Sensor -Filter "SensorType='Temperature'" |
      Where-Object { $_.Parent -match '/(?:intelcpu|amdcpu|cpu)/' -and $_.Name -match 'Package|Tctl|Tdie|Core #' -and
        $_.Name -notmatch 'Distance|Limit|Offset' -and $_.Value -gt 0 -and $_.Value -le 125 } |
      Sort-Object Value -Descending | Select-Object -First 1
    if ($sensor) { $temperature = [double]$sensor.Value; break }
  }
}
[pscustomobject]@{
  cpuName = ([string]$cpu.Name).Trim()
  cpuTempC = $temperature
  cpuClockMhz = $current
  cpuClockEstimated = $estimated
  cpuMaxMhz = [int]$cpu.MaxClockSpeed
  cpuLoad = if ($null -ne $cpu.LoadPercentage) { [int]$cpu.LoadPercentage } else { $null }
} | ConvertTo-Json -Compress
`

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function nonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function normalizeGpu(value: Partial<GpuTelemetry>): GpuTelemetry {
  return {
    name: String(value.name ?? 'Graphics adapter'),
    temperatureC: positive(value.temperatureC),
    coreClockMhz: positive(value.coreClockMhz),
    memoryClockMhz: positive(value.memoryClockMhz),
    utilizationPercent: nonNegative(value.utilizationPercent),
    memoryUsedMb: nonNegative(value.memoryUsedMb),
    memoryTotalMb: positive(value.memoryTotalMb),
    sharedMemoryUsedMb: nonNegative(value.sharedMemoryUsedMb),
    sharedMemoryLimitMb: positive(value.sharedMemoryLimitMb)
  }
}

function startSensorStream(): void {
  if (sensorProcess || Date.now() < sensorBackoffUntil || !existsSync(SENSOR_HELPER)) return
  try {
    const child = spawn(
      SENSOR_HELPER,
      ['--watch', `--parent=${process.pid}`],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    sensorProcess = child
    sensorStartedAt = Date.now()
    sensorBuffer = ''
    sensorBufferTruncated = false
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      if (sensorProcess !== child) return
      sensorBuffer += chunk
      if (sensorBuffer.length >= MAX_SENSOR_BUFFER) {
        sensorBuffer = sensorBuffer.slice(-MAX_SENSOR_BUFFER)
        if (!sensorBufferTruncated) {
          sensorBufferTruncated = true
          console.warn('Hardware telemetry output may be truncated (buffer full).')
        }
      }
      const lines = sensorBuffer.split(/\r?\n/)
      sensorBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const raw = JSON.parse(line) as Partial<SensorPayload> & { error?: string }
          if (raw.error) continue
          latestSample = {
            at: Date.now(),
            payload: {
              cpuName: String(raw.cpuName ?? 'Processor'),
              cpuTempC: positive(raw.cpuTempC),
              cpuClockMhz: positive(raw.cpuClockMhz),
              cpuClockSource: raw.cpuClockSource,
              cpuLoad: nonNegative(raw.cpuLoad),
              nativeNvidia: raw.nativeNvidia === true,
              gpus: Array.isArray(raw.gpus)
                ? raw.gpus.map((gpu) => normalizeGpu(gpu)).filter((gpu) => gpu.name)
                : []
            }
          }
          signalSample?.()
        } catch {
          // Ignore a partial or malformed sample.
        }
      }
    })
    child.once('error', () => {
      if (sensorProcess === child) signalSample?.()
      if (sensorProcess !== child) return
      sensorProcess = null
      sensorBackoffUntil = Date.now() + 30000
    })
    child.once('exit', () => {
      const wasCurrent = sensorProcess === child
      if (wasCurrent) {
        signalSample?.()
        sensorProcess = null
      }
      if (wasCurrent && Date.now() - sensorStartedAt < 3000) {
        sensorBackoffUntil = Date.now() + 30000
      }
    })
  } catch {
    sensorProcess = null
    sensorBackoffUntil = Date.now() + 30000
  }
}

function startIdleWatchdog(): void {
  if (idleWatchdog) return
  idleWatchdog = setInterval(() => {
    if (sensorProcess && Date.now() - (latestSample?.at ?? sensorStartedAt) > 20000) {
      sensorBackoffUntil = Date.now() + 30000
      stopHardwareMonitor()
      return
    }
    if (Date.now() - lastRequestAt > SENSOR_IDLE_MS) {
      stopHardwareMonitor()
    }
  }, 5000)
  idleWatchdog.unref?.()
}

export function stopHardwareMonitor(): void {
  signalSample?.()
  activeQuery?.abort()
  activeQuery = null
  telemetryInFlight = null
  fallbackCache = null
  cpuProbe?.abort()
  cpuProbe = null
  cpuCache = null
  nvidiaCache = null
  if (idleWatchdog) {
    clearInterval(idleWatchdog)
    idleWatchdog = null
  }
  latestSample = null
  if (!sensorProcess) return
  const child = sensorProcess
  sensorProcess = null
  try {
    child.kill()
  } catch {
    // The helper may already have exited with the parent.
  }
}

async function nvidiaTelemetry(signal: AbortSignal): Promise<GpuTelemetry[]> {
  if (nvidiaCache && Date.now() - nvidiaCache.at < NVIDIA_CACHE_MS) {
    return nvidiaCache.value
  }
  if (!existsSync(NVIDIA_SMI)) return []
  try {
    const { stdout } = await execFileAsync(
      NVIDIA_SMI,
      [
        '--query-gpu=name,temperature.gpu,clocks.current.graphics,clocks.current.memory,utilization.gpu,memory.used,memory.total',
        '--format=csv,noheader,nounits'
      ],
      { windowsHide: true, signal, timeout: 6000, maxBuffer: 1024 * 1024 }
    )
    const value = stdout
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => {
        const fields = line.split(',').map((field) => field.trim())
        return normalizeGpu({
          name: fields[0],
          temperatureC: Number(fields[1] || NaN),
          coreClockMhz: Number(fields[2] || NaN),
          memoryClockMhz: Number(fields[3] || NaN),
          utilizationPercent: Number(fields[4] || NaN),
          memoryUsedMb: Number(fields[5] || NaN),
          memoryTotalMb: Number(fields[6] || NaN)
        })
      })
    if (signal.aborted) return []
    nvidiaCache = { at: Date.now(), value }
    return value
  } catch {
    return []
  }
}

function model(name: string): string {
  return name.toLowerCase().replace(/\((?:r|tm)\)/g, '').replace(/^nvidia\s+/, '').replace(/[^a-z0-9]/g, '')
}

export function mergeGpus(primary: GpuTelemetry[], nvidia: GpuTelemetry[]): GpuTelemetry[] {
  if (primary.length === 0) return nvidia
  if (nvidia.length === 0) return primary
  const used = new Set<number>()
  const merged = primary.map((gpu) => {
    const resolvedIndex = nvidia.findIndex(
      (candidate, i) => !used.has(i) && model(candidate.name) === model(gpu.name)
    )
    if (resolvedIndex < 0) return gpu
    used.add(resolvedIndex)
    const match = nvidia[resolvedIndex]
    return {
      ...gpu,
      name: gpu.name || match.name,
      temperatureC: gpu.temperatureC ?? match.temperatureC,
      coreClockMhz: gpu.coreClockMhz ?? match.coreClockMhz,
      memoryClockMhz: gpu.memoryClockMhz ?? match.memoryClockMhz,
      utilizationPercent: gpu.utilizationPercent ?? match.utilizationPercent,
      memoryUsedMb: match.memoryUsedMb ?? gpu.memoryUsedMb,
      memoryTotalMb: match.memoryTotalMb ?? gpu.memoryTotalMb
    }
  })
  for (let index = 0; index < nvidia.length; index += 1) {
    if (!used.has(index)) merged.push(nvidia[index])
  }
  return merged
}

// Keep Windows-only adapters visible when the sensor driver cannot read them.
export function withAdapters(readings: GpuTelemetry[], adapters: Adapter[]): GpuTelemetry[] {
  const remaining = [...adapters]
  const unmatched = readings.filter(gpu => {
    const exact = remaining.findIndex(card => model(card.name) === model(gpu.name))
    if (exact < 0) return true
    remaining.splice(exact, 1)
    return false
  })
  for (const gpu of unmatched) {
    const vendor = vendorOf(gpu.name)
    if (!vendor) continue
    const index = remaining.findIndex(card => card.vendor === vendor)
    if (index >= 0) remaining.splice(index, 1)
  }
  return [...readings, ...remaining.map(card => normalizeGpu({ name: card.name }))]
}

async function supplementalNvidia(adapters: Adapter[], signal: AbortSignal): Promise<GpuTelemetry[]> {
  return adapters.some(card => card.vendor === 'nvidia') ? nvidiaTelemetry(signal) : []
}

function hasActiveWindow(): boolean {
  return BrowserWindow.getAllWindows().some(
    (window) => !window.isDestroyed() && window.isVisible() && !window.isMinimized()
  )
}

function pausedTelemetry(): HardwareTelemetry {
  return (
    lastTelemetry ?? {
      cpu: {
        name: 'Processor',
        temperatureC: null,
        currentClockMhz: null,
        maxClockMhz: null,
        loadPercent: null
      },
      gpus: [],
      capturedAt: Date.now(),
      sources: [],
      error: 'Hardware monitoring is paused while the window is minimised.'
    }
  )
}

export function combineCpu(sample: Pick<SensorPayload, 'cpuName' | 'cpuTempC' | 'cpuClockMhz' | 'cpuClockSource' | 'cpuLoad'> | null, raw: CpuRaw | null) {
  const valid = (v: number | null | undefined, limit: number) =>
    typeof v === 'number' && v > 0 && v <= limit ? v : null
  const native = valid(sample?.cpuClockMhz, 12000)
  const windows = valid(raw?.cpuClockMhz, 12000)
  const useWindows = windows !== null && (native === null || (sample?.cpuClockSource === 'reported' && raw?.cpuClockEstimated))
  const source = useWindows ? (raw?.cpuClockEstimated ? 'performance' : 'reported') : sample?.cpuClockSource
  const currentClockMhz = useWindows ? windows : native
  return {
    name: sample?.cpuName && sample.cpuName !== 'Processor' ? sample.cpuName : raw?.cpuName || 'Processor',
    temperatureC: valid(sample?.cpuTempC, 125) ?? valid(raw?.cpuTempC, 125),
    currentClockMhz,
    clockSource: currentClockMhz === null ? undefined : source === 'performance'
      ? 'Windows estimate from processor performance and nominal frequency. Individual cores can differ.'
      : source === 'effective' ? 'Effective CPU clock from hardware sensors.'
      : source === 'reported' || source === 'warming' ? 'Windows reported frequency. This can be a fixed nominal speed.'
      : 'CPU core clock from hardware sensors.',
    maxClockMhz: valid(raw?.cpuMaxMhz, 12000),
    loadPercent: sample?.cpuLoad ?? raw?.cpuLoad ?? null
  }
}

// Keep the live GPU and CPU stream responsive during a slower fallback query.
function supplementCpu(sample: SensorPayload): CpuRaw | null {
  const cpu = combineCpu(sample, null)
  const checkClock = sample.cpuClockSource === 'reported'
  if (!checkClock && cpu.temperatureC && cpu.currentClockMhz && cpu.name !== 'Processor' && cpu.loadPercent !== null) return null
  const age = cpuCache ? Date.now() - cpuCache.at : Infinity
  const raw = cpuCache?.raw
  const hasReading = raw && ((!cpu.temperatureC && raw.cpuTempC) || ((!cpu.currentClockMhz || (checkClock && raw.cpuClockEstimated)) && raw.cpuClockMhz) ||
    (cpu.loadPercent === null && raw.cpuLoad !== null))
  if (!cpuProbe && age >= (hasReading ? 5000 : 60000)) {
    const probe = new AbortController()
    cpuProbe = probe
    void runPowerShellJson<CpuRaw>(CPU_SCRIPT, 10000, probe.signal).catch(() => null).then(result => {
      if (cpuProbe !== probe) return
      cpuCache = { at: Date.now(), raw: result }
      cpuProbe = null
    })
  }
  if (age < 10000) return raw ?? null
  return raw?.cpuName ? { ...raw, cpuClockMhz: null, cpuTempC: null, cpuLoad: null } : null
}

async function fallbackTelemetry(signal: AbortSignal): Promise<HardwareTelemetry> {
  if (fallbackCache && Date.now() - fallbackCache.at < 5000) {
    lastTelemetry = fallbackCache.value
    return fallbackCache.value
  }
  const adapters = await getAdapters()
  if (signal.aborted) return pausedTelemetry()
  const [raw, nvidia] = await Promise.all([
    runPowerShellJson<CpuRaw>(CPU_SCRIPT, 20000, signal).catch(() => null),
    supplementalNvidia(adapters, signal)
  ])
  const value: HardwareTelemetry = {
    cpu: combineCpu(null, raw),
    gpus: withAdapters(nvidia, adapters),
    capturedAt: Date.now(),
    sources: [...(raw ? ['Windows CIM'] : []), ...(nvidia.length ? ['nvidia-smi'] : [])],
    error: raw ? undefined : 'Could not read processor telemetry.'
  }
  if (signal.aborted) return pausedTelemetry()
  fallbackCache = { at: Date.now(), value }
  lastTelemetry = value
  return value
}

async function waitForSensorSample(timeoutMs: number): Promise<void> {
  if (!sensorProcess) return
  await new Promise<void>(resolve => {
    const done = (): void => {
      clearTimeout(timer)
      signalSample = undefined
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    signalSample = done
  })
}

async function collectTelemetry(signal: AbortSignal): Promise<HardwareTelemetry> {
  lastRequestAt = Date.now()
  startSensorStream()
  startIdleWatchdog()
  const devices = getAdapters()
  if (!latestSample || Date.now() - latestSample.at > 5000) {
    await waitForSensorSample(1500)
    if (signal.aborted) return pausedTelemetry()
  }
  if (latestSample && Date.now() - latestSample.at < 5000) {
    const { payload: sample, at } = latestSample
    const adapters = await devices
    if (signal.aborted) return pausedTelemetry()
    const nvidia =
      sample.nativeNvidia && sample.gpus.length > 0 ? [] : await supplementalNvidia(adapters, signal)
    if (signal.aborted) return pausedTelemetry()
    const sources = ['Switchboard sensors']
    if (sample.nativeNvidia && sample.gpus.length > 0) sources.push('NVML')
    if (nvidia.length) sources.push('nvidia-smi')
    const extra = supplementCpu(sample)
    if (extra) sources.push('Windows CIM')
    if (!sample.cpuTempC && extra?.cpuTempC) sources.push('CPU temperature via WMI')
    const value: HardwareTelemetry = {
      cpu: combineCpu(sample, extra),
      gpus: withAdapters(mergeGpus(sample.gpus, nvidia), adapters),
      capturedAt: at,
      sources
    }
    lastTelemetry = value
    return value
  }
  return fallbackTelemetry(signal)
}

export function getHardwareTelemetry(): Promise<HardwareTelemetry> {
  if (!hasActiveWindow()) {
    stopHardwareMonitor()
    return Promise.resolve(pausedTelemetry())
  }
  if (!telemetryInFlight) {
    const controller = new AbortController()
    activeQuery = controller
    telemetryInFlight = collectTelemetry(controller.signal).finally(() => {
      if (activeQuery !== controller) return
      activeQuery = null
      telemetryInFlight = null
    })
  }
  return telemetryInFlight
}
