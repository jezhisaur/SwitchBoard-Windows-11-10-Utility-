import { windowsQuery } from './windowsHelper'
import { SYSTEM_MODULES } from './shell'
import { BrowserWindow } from 'electron'
import { execFile, spawn } from 'child_process'
import { createInterface } from 'readline'
import { promisify } from 'util'
import os from 'os'
import type { MemorySnapshot } from '../shared/types'
import { logError } from './logger'

const PS = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
const TYPEPERF = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\typeperf.exe`
const execFileAsync = promisify(execFile)

const COUNTERS = [
  '\\Memory\\Available Bytes',
  '\\Memory\\Cache Bytes',
  '\\Memory\\Standby Cache Normal Priority Bytes',
  '\\Memory\\Standby Cache Reserve Bytes',
  '\\Memory\\Standby Cache Core Bytes',
  '\\Memory\\Committed Bytes',
  '\\Memory\\Commit Limit',
  '\\Memory\\Modified Page List Bytes',
  '\\Memory\\Free & Zero Page List Bytes'
] as const

const OS_CAPTION = os.version()
const OS_VERSION = os.release()
const OS_BUILD = OS_VERSION.split('.').pop() ?? ''
const HOSTNAME = os.hostname()

let child: ReturnType<typeof spawn> | null = null
let restartTimer: NodeJS.Timeout | null = null
let watchdogTimer: NodeJS.Timeout | null = null
let lastUpdateAt = 0
let lastSnapshot: MemorySnapshot | null = null
let stopping = false
let refreshMs = 2000
let getWindow: (() => BrowserWindow | null) | null = null
let monitorMode: 'typeperf' | 'powershell' | 'native' = 'typeperf'
let generation = 0
let initialRead: AbortController | undefined

async function readCounters(signal?: AbortSignal): Promise<MemorySnapshot | null> {
  try {
    const values = (await windowsQuery(['memory', ...COUNTERS], 3000, signal)).map(Number)
    return values.length === COUNTERS.length && values.every(n => Number.isSafeInteger(n) && n >= 0)
      ? fromCounters(values) : null
  } catch { return null }
}

const clampRefresh = (ms: number): number => {
  const value = Number(ms)
  return Number.isFinite(value) ? Math.min(5000, Math.max(1000, Math.round(value))) : 2000
}

const encode = (script: string): string => Buffer.from(script, 'utf16le').toString('base64')

function buildFallbackScript(loop: boolean): string {
  const open = loop ? 'while ($true) {' : ''
  const close = loop ? `Start-Sleep -Milliseconds ${refreshMs}\n}` : ''

  return `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$os = Get-CimInstance Win32_OperatingSystem
${open}
try {
  $m = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction Stop
  if ($null -eq $m.AvailableBytes) { throw 'No counters' }
  $o = [pscustomobject]@{
    available = [double]$m.AvailableBytes
    cache = [double]$m.CacheBytes
    standbyNormal = [double]$m.StandbyCacheNormalPriorityBytes
    standbyReserve = [double]$m.StandbyCacheReserveBytes
    standbyCore = [double]$m.StandbyCacheCoreBytes
    committed = [double]$m.CommittedBytes
    commitLimit = [double]$m.CommitLimit
    modified = [double]$m.ModifiedPageListBytes
    freeZero = [double]$m.FreeAndZeroPageListBytes
    osCaption = $os.Caption
    osVersion = $os.Version
    osBuild = $os.BuildNumber
    hostname = $env:COMPUTERNAME
  }
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
} catch {
  [Console]::Out.WriteLine('{"error":"memory query failed"}')
  [Console]::Out.Flush()
}
${close}
`
}

const num = (value: unknown, fallback = 0): number => {
  if (value == null) return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalize(raw: Record<string, unknown>): MemorySnapshot {
  const total = num(raw.total) || os.totalmem()
  const available = raw.available == null ? os.freemem() : num(raw.available)
  const used = Math.max(0, total - available)
  const standbyNormal = num(raw.standbyNormal)
  const standbyReserve = num(raw.standbyReserve)
  const standbyCore = num(raw.standbyCore)

  return {
    total,
    available,
    used,
    usedPercent: total > 0 ? (used / total) * 100 : 0,
    cache: num(raw.cache),
    standby: standbyNormal + standbyReserve + standbyCore,
    standbyNormal,
    standbyReserve,
    standbyCore,
    committed: num(raw.committed),
    commitLimit: num(raw.commitLimit),
    commitPercent: num(raw.commitLimit) > 0 ? (num(raw.committed) / num(raw.commitLimit)) * 100 : 0,
    modified: num(raw.modified),
    freeZero: num(raw.freeZero),
    osCaption: String(raw.osCaption ?? OS_CAPTION),
    osVersion: String(raw.osVersion ?? OS_VERSION),
    osBuild: String(raw.osBuild ?? OS_BUILD),
    hostname: String(raw.hostname ?? HOSTNAME),
    timestamp: Date.now(),
    error: typeof raw.error === 'string' ? raw.error : undefined
  }
}

function fromCounters(values: number[]): MemorySnapshot {
  const [
    available,
    cache,
    standbyNormal,
    standbyReserve,
    standbyCore,
    committed,
    commitLimit,
    modified,
    freeZero
  ] = values

  return normalize({
    total: os.totalmem(),
    available,
    cache,
    standbyNormal,
    standbyReserve,
    standbyCore,
    committed,
    commitLimit,
    modified,
    freeZero,
    osCaption: OS_CAPTION,
    osVersion: OS_VERSION,
    osBuild: OS_BUILD,
    hostname: HOSTNAME
  })
}

export function parseTypeperfLine(line: string): number[] | null {
  if (!line.startsWith('"') || line.includes('(PDH-CSV')) return null

  const body = line.endsWith('"') ? line.slice(1, -1) : line.slice(1)
  const fields = body.split(/"[,;]"/)
  if (fields.length !== COUNTERS.length + 1) return null

  const values = fields.slice(1).map((value) => Number(value.trim().replace(',', '.') || NaN))
  return values.every((value) => Number.isFinite(value)) ? values : null
}

function publish(snapshot: MemorySnapshot): void {
  lastSnapshot = snapshot
  lastUpdateAt = Date.now()
  const window = getWindow?.()
  if (window && !window.isDestroyed()) {
    window.webContents.send('memory:update', snapshot)
  }
}

function scheduleRestart(): void {
  if (stopping || restartTimer) return
  restartTimer = setTimeout(() => {
    restartTimer = null
    spawnMonitor()
  }, monitorMode === 'native' ? refreshMs : 1500)
  restartTimer.unref()
}

function spawnTypeperfMonitor(): void {
  if (stopping || child) return

  const currentGeneration = ++generation
  const interval = Math.max(1, Math.round(refreshMs / 1000))

  try {
    const proc = spawn(
      TYPEPERF,
      [...COUNTERS, '-si', String(interval), '-sc', '1000000'],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    child = proc
    lastUpdateAt = Date.now()
    let gotSample = false

    if (proc.stdout) {
      const lineReader = createInterface({ input: proc.stdout })
      lineReader.on('line', (line) => {
        if (generation !== currentGeneration) return
        const values = parseTypeperfLine(line.trim())
        if (!values) return
        gotSample = true
        publish(fromCounters(values))
      })

      const cleanup = (): void => {
        if (generation !== currentGeneration) return
        try {
          lineReader.close()
        } catch {
          // The reader may already be closed.
        }
        if (child === proc) {
          child = null
          if (!stopping) {
            if (!gotSample) monitorMode = 'powershell'
            scheduleRestart()
          }
        }
      }

      proc.on('error', cleanup)
      proc.on('exit', cleanup)
    } else {
      const cleanup = (): void => {
        if (generation !== currentGeneration) return
        if (child === proc) {
          child = null
          if (!stopping) {
            monitorMode = 'powershell'
            scheduleRestart()
          }
        }
      }
      proc.on('error', cleanup)
      proc.on('exit', cleanup)
    }

    proc.stderr?.on('data', () => {})
  } catch (error) {
    generation += 1
    const failed = child
    child = null
    try {
      failed?.kill()
    } catch {
      // The failed process may already be gone.
    }
    logError('memory-monitor', error)
    monitorMode = 'powershell'
    scheduleRestart()
  }
}

function useNativeMemory(): void {
  if (stopping) return
  monitorMode = 'native'
  publish(normalize({}))
  scheduleRestart()
}

function spawnPowerShellMonitor(): void {
  if (stopping || child) return

  const currentGeneration = ++generation

  try {
    const proc = spawn(
      PS,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encode(buildFallbackScript(true))],
      { env: { ...process.env, PSModulePath: SYSTEM_MODULES }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    child = proc
    lastUpdateAt = Date.now()

    if (proc.stdout) {
      const lineReader = createInterface({ input: proc.stdout })
      lineReader.on('line', (line) => {
        if (generation !== currentGeneration) return
        const value = line.trim()
        if (!value.startsWith('{')) return
        try {
          publish(normalize(JSON.parse(value)))
        } catch {
          // Ignore a malformed tick; the next one will arrive shortly.
        }
      })

      const cleanup = (): void => {
        if (generation !== currentGeneration) return
        try {
          lineReader.close()
        } catch {
          // The reader may already be closed.
        }
        if (child === proc) {
          child = null
          useNativeMemory()
        }
      }

      proc.on('error', cleanup)
      proc.on('exit', cleanup)
    } else {
      const cleanup = (): void => {
        if (generation !== currentGeneration) return
        if (child === proc) {
          child = null
          useNativeMemory()
        }
      }
      proc.on('error', cleanup)
      proc.on('exit', cleanup)
    }

    proc.stderr?.on('data', () => {})
  } catch (error) {
    generation += 1
    const failed = child
    child = null
    try {
      failed?.kill()
    } catch {
      // The failed process may already be gone.
    }
    logError('memory-monitor', error)
    useNativeMemory()
  }
}

function spawnMonitor(): void {
  if (stopping || child) return
  if (monitorMode === 'native') return useNativeMemory()
  if (monitorMode === 'powershell') {
    spawnPowerShellMonitor()
  } else {
    spawnTypeperfMonitor()
  }
}

function restartMonitor(): void {
  if (stopping || !getWindow) return
  generation += 1
  const previous = child
  child = null
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  try {
    previous?.kill()
  } catch {
    // The process may already be gone.
  }
  lastUpdateAt = Date.now()
  spawnMonitor()
}

function checkHealth(): void {
  if (stopping || !getWindow) return
  if (!child) {
    if (!restartTimer) spawnMonitor()
    return
  }
  if (Date.now() - lastUpdateAt > 12000) {
    monitorMode = monitorMode === 'typeperf' ? 'powershell' : 'native'
    restartMonitor()
  }
}

export function startMemoryMonitor(windowGetter: () => BrowserWindow | null, ms = 2000): void {
  monitorMode = 'typeperf'
  getWindow = windowGetter
  refreshMs = clampRefresh(ms)
  stopping = false
  lastUpdateAt = Date.now()

  if (watchdogTimer) clearInterval(watchdogTimer)
  watchdogTimer = setInterval(checkHealth, 5000)
  watchdogTimer.unref()

  restartMonitor()
  // Typeperf needs two sampling intervals to produce its first line.
  const current = generation
  const previous = lastSnapshot
  initialRead?.abort()
  initialRead = new AbortController()
  void readCounters(initialRead.signal).then(snapshot => {
    if (snapshot && !stopping && generation === current && lastSnapshot === previous) publish(snapshot)
  })
}

export function stopMemoryMonitor(): void {
  stopping = true
  initialRead?.abort()
  initialRead = undefined
  getWindow = null
  generation += 1
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  if (watchdogTimer) {
    clearInterval(watchdogTimer)
    watchdogTimer = null
  }
  const previous = child
  child = null
  try {
    previous?.kill()
  } catch {
    // Ignore.
  }
  lastUpdateAt = 0
}

export function restartMemoryMonitor(): void {
  if (!getWindow) return
  stopping = false
  monitorMode = 'typeperf'
  restartMonitor()
}

export function updateRefreshInterval(ms: number): void {
  const next = clampRefresh(ms)
  if (next === refreshMs) return
  refreshMs = next
  if (!getWindow) return

  stopping = false
  restartMonitor()
}

export function getLastSnapshot(): MemorySnapshot | null {
  return lastSnapshot
}

async function readTypeperfOnce(): Promise<MemorySnapshot | null> {
  try {
    const { stdout } = await execFileAsync(
      TYPEPERF,
      [...COUNTERS, '-sc', '1'],
      { windowsHide: true, timeout: 6000, maxBuffer: 1024 * 1024 }
    )
    for (const line of stdout.split(/\r?\n/)) {
      const values = parseTypeperfLine(line.trim())
      if (values) return fromCounters(values)
    }
  } catch {
    // Fall through to the CIM query.
  }
  return null
}

async function readCimOnce(): Promise<MemorySnapshot | null> {
  try {
    const { stdout } = await execFileAsync(
      PS,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encode(buildFallbackScript(false))],
      { env: { ...process.env, PSModulePath: SYSTEM_MODULES }, windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 }
    )
    const line = stdout.split(/\r?\n/).find((entry) => entry.trim().startsWith('{'))
    return normalize(line ? JSON.parse(line) : {})
  } catch {
    return null
  }
}

export async function getMemorySnapshotNow(): Promise<MemorySnapshot> {
  const quick = await readCounters()
  if (quick) return quick
  if (monitorMode === 'native') return normalize({})
  return (monitorMode === 'typeperf' ? await readTypeperfOnce() : null) ?? (await readCimOnce()) ?? normalize({})
}
