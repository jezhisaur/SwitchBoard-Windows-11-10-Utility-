import { SYSTEM_MODULES } from './shell'
import { app } from 'electron'
import { execFile, spawn } from 'child_process'
import { promisify } from 'util'
import { randomUUID } from 'crypto'
import { existsSync, statSync } from 'fs'
import { dirname, join } from 'path'
import { getAction } from '../shared/actions'
import type {
  ActionRecord,
  ActionResult,
  MemorySnapshot,
  RamMapSource,
  RamMapStatus
} from '../shared/types'
import { getLastSnapshot, getMemorySnapshotNow } from './memory'
import { appendHistory, getSettings, saveSettings } from './store'

const PS = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
const REG = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\reg.exe`
const execFileAsync = promisify(execFile)
const encode = (script: string): string => Buffer.from(script, 'utf16le').toString('base64')
const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const STATUS_CACHE_MS = 60_000
let statusCache: { key: string; at: number; value: RamMapStatus } | null = null

function statusCacheKey(path: string, eulaAccepted: boolean): string {
  try {
    const stat = statSync(path, { bigint: true })
    return [path, stat.dev, stat.ino, stat.mtimeNs, stat.ctimeNs, stat.size, eulaAccepted].join('|')
  } catch {
    return `${path}|missing|${eulaAccepted}`
  }
}

function runDirect(path: string, args: string[], timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    let settled = false
    const child = spawn(path, args, { windowsHide: true, stdio: 'ignore' })
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill()
      } catch {
        // Ignore.
      }
      reject(Object.assign(new Error('RAMMap timed out.'), { code: 124 }))
    }, timeoutMs)
    timer.unref()

    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    child.on('exit', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (code === null) reject(new Error('RAMMap was interrupted.'))
      else resolve(code)
    })
  })
}

export function managedRamMapPath(): string {
  return join(app.getPath('userData'), 'rammap', 'RAMMap64.exe')
}

export interface RamMapResolution {
  path: string
  source: RamMapSource
}

export function resolveRamMap(settingsPath = ''): RamMapResolution | null {
  const candidates: RamMapResolution[] = []

  if (settingsPath.trim()) {
    return { path: settingsPath, source: 'custom' }
  }

  candidates.push({ path: managedRamMapPath(), source: 'managed' })

  candidates.push({
    path: join(dirname(app.getPath('exe')), 'RAMMap64.exe'),
    source: 'path'
  })

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate.path)) return candidate
    } catch {
      // Keep looking.
    }
  }
  return null
}

async function isEulaAccepted(): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      REG,
      ['query', 'HKCU\\Software\\Sysinternals\\RAMMap', '/v', 'EulaAccepted'],
      { windowsHide: true, timeout: 5000 }
    )
    return /\b0x0*1\b/i.test(stdout)
  } catch {
    return false
  }
}

export async function verifyRamMap(path: string, knownEula?: boolean): Promise<RamMapStatus> {
  const eulaAccepted = knownEula ?? (await isEulaAccepted())
  const base: RamMapStatus = {
    path,
    exists: false,
    valid: false,
    eulaAccepted,
    source: 'none'
  }

  if (!/\.exe$/i.test(path) || !existsSync(path)) {
    return { ...base, error: 'RAMMap executable not found.' }
  }

  const original = statusCacheKey(path, eulaAccepted)
  try {
    const script = `
$ErrorActionPreference = 'Stop'
$p = $env:SWITCHBOARD_PATH
$f = Get-Item -LiteralPath $p
$s = Get-AuthenticodeSignature -LiteralPath $p
$subject = ''
if ($s.SignerCertificate) { $subject = $s.SignerCertificate.Subject }
[pscustomobject]@{
  version = $f.VersionInfo.FileVersion
  product = $f.VersionInfo.ProductName
  status = $s.Status.ToString()
  subject = $subject
} | ConvertTo-Json -Compress
`
    const { stdout } = await execFileAsync(
      PS,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encode(script)],
      {
        env: { ...process.env, PSModulePath: SYSTEM_MODULES, SWITCHBOARD_PATH: path },
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 1024 * 1024
      }
    )
    const line = stdout.split(/\r?\n/).find((entry) => entry.trim().startsWith('{'))
    const parsed = line ? JSON.parse(line) : {}
    const subject = String(parsed.subject ?? '')
    const status = String(parsed.status ?? '')
    const valid = original === statusCacheKey(path, eulaAccepted) && status === 'Valid' && /(?:^|,\s*)O=Microsoft Corporation(?:,|$)/i.test(subject) &&
      /^RAMMap$/i.test(String(parsed.product ?? ''))

    return {
      path,
      exists: true,
      valid,
      version: String(parsed.version ?? ''),
      subject,
      eulaAccepted,
      source: 'none',
      error: valid ? undefined : 'Select a Microsoft-signed RAMMap executable.'
    }
  } catch (error) {
    return {
      ...base,
      exists: true,
      error: error instanceof Error ? error.message : 'Could not verify RAMMap.'
    }
  }
}

export async function getRamMapStatus(force = false): Promise<RamMapStatus> {
  const settings = getSettings()
  const resolved = resolveRamMap(settings.rammapPath)
  const eulaAccepted = await isEulaAccepted()

  if (!resolved) {
    return {
      path: '',
      exists: false,
      valid: false,
      eulaAccepted,
      source: 'none',
      error: 'RAMMap was not found. Download it from Microsoft Sysinternals or choose its path in Settings.'
    }
  }

  const key = resolved.source + '|' + statusCacheKey(resolved.path, eulaAccepted)
  if (!force && statusCache && statusCache.key === key && Date.now() - statusCache.at < STATUS_CACHE_MS) {
    return statusCache.value
  }

  const status = await verifyRamMap(resolved.path, eulaAccepted)
  const value = { ...status, source: resolved.source }
  statusCache = { key, at: Date.now(), value }
  return value
}

function makeRecord(
  actionId: string,
  actionTitle: string,
  status: ActionRecord['status'],
  exitCode: number | null,
  dryRun: boolean,
  before: MemorySnapshot | null,
  after: MemorySnapshot | null,
  durationMs: number,
  message?: string
): ActionRecord {
  const beforeUsed = before?.used
  const afterUsed = after?.used
  return {
    id: randomUUID(),
    actionId,
    actionTitle,
    timestamp: Date.now(),
    status,
    exitCode,
    durationMs,
    beforeUsed,
    afterUsed,
    freed:
      beforeUsed != null && afterUsed != null ? beforeUsed - afterUsed : undefined,
    message,
    dryRun
  }
}

let runningAction = false

function recordOutcome(record: ActionRecord): void {
  try {
    appendHistory(record)
  } catch (error) {
    // A history write error cannot change whether Windows ran the action.
    console.warn('Could not save RAMMap history.', error)
  }
}

export async function runAction(
  actionId: string,
  options: { dryRun: boolean; acceptEula?: boolean }
): Promise<ActionResult> {
  if (runningAction) return { ok: false, status: 'error', durationMs: 0, message: 'Another RAMMap action is running.' }
  runningAction = true
  try {
    return await performAction(actionId, options)
  } finally {
    runningAction = false
  }
}

async function performAction(
  actionId: string,
  options: { dryRun: boolean; acceptEula?: boolean }
): Promise<ActionResult> {
  const action = getAction(actionId)
  if (!action) {
    return { ok: false, status: 'error', durationMs: 0, message: 'Unknown action.' }
  }

  const settings = getSettings()
  if (options?.dryRun !== settings.dryRun) {
    return { ok: false, status: 'error', durationMs: 0, message: 'Dry-run mode changed. Check Settings and confirm again.' }
  }
  // Recheck the executable for each action.
  const status = await getRamMapStatus(true)
  const path = status.path
  if (!status.valid) {
    return {
      ok: false,
      status: 'error',
      durationMs: 0,
      message: status.error ?? 'RAMMap failed signature verification.'
    }
  }

  const verifiedFile = statusCacheKey(path, status.eulaAccepted)
  let eulaAccepted = status.eulaAccepted || settings.eulaAccepted
  if (!eulaAccepted && options?.acceptEula === true) {
    saveSettings({ eulaAccepted: true })
    eulaAccepted = true
  }
  if (!eulaAccepted) {
    return {
      ok: false,
      status: 'error',
      durationMs: 0,
      message:
        'The RAMMap EULA has not been accepted. Review and accept the Sysinternals license in the confirmation dialog.'
    }
  }

  const before = getLastSnapshot() ?? (await getMemorySnapshotNow())
  const started = Date.now()

  if (settings.dryRun) {
    await delay(900)
    const after = await getMemorySnapshotNow()
    const durationMs = Date.now() - started
    const message = 'Dry run completed. RAMMap was not started and no memory was changed.'
    recordOutcome(
      makeRecord(action.id, action.title, 'dry-run', 0, true, before, after, durationMs, message)
    )
    return { ok: true, status: 'dry-run', exitCode: 0, durationMs, before, after, message, dryRun: true }
  }

  const current = getSettings()
  if (current.dryRun || current.rammapPath !== settings.rammapPath ||
      statusCacheKey(path, status.eulaAccepted) !== verifiedFile) {
    return { ok: false, status: 'error', durationMs: 0, message: 'RAMMap or its settings changed. Verify and confirm again.' }
  }

  const nativeArgs = `${action.switch}${eulaAccepted ? ' /accepteula' : ''}`

  try {
    if (app.isPackaged) {
      // The packaged app runs elevated, so RAMMap can be started directly.
      const code = await runDirect(
        path,
        eulaAccepted ? [action.switch, '/accepteula'] : [action.switch],
        180000
      )
      if (code !== 0) {
        throw Object.assign(new Error(`RAMMap exited with code ${code}.`), { code })
      }
    } else {
      const script = `
$ErrorActionPreference = 'Stop'
try {
  $p = Start-Process -FilePath $env:SWITCHBOARD_EXE -ArgumentList $env:SWITCHBOARD_ARGS -Verb RunAs -Wait -PassThru
  exit $p.ExitCode
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
`
      await execFileAsync(
        PS,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encode(script)],
        {
          env: { ...process.env, PSModulePath: SYSTEM_MODULES, SWITCHBOARD_EXE: path, SWITCHBOARD_ARGS: nativeArgs },
          windowsHide: true,
          timeout: 180000,
          maxBuffer: 4 * 1024 * 1024
        }
      )
    }

    await delay(650)
    const after = await getMemorySnapshotNow()
    const durationMs = Date.now() - started
    const message = `${action.title} completed.`
    recordOutcome(
      makeRecord(action.id, action.title, 'success', 0, false, before, after, durationMs, message)
    )
    return { ok: true, status: 'success', exitCode: 0, durationMs, before, after, message }
  } catch (error) {
    const err = error as { code?: number | string; stderr?: string; message?: string }
    const exitCode = typeof err.code === 'number' ? err.code : null
    const stderr = String(err.stderr ?? '').trim()
    const cancelled = /cancel/i.test(stderr) || /cancel/i.test(String(err.message ?? ''))
    const resultStatus = cancelled ? 'cancelled' : 'error'
    const mapped =
      exitCode === 5
        ? 'RAMMap was denied administrator access. Restart Switchboard as administrator.'
        : exitCode === 124
          ? 'RAMMap timed out.'
          : null
    const message = cancelled
      ? 'Elevation was cancelled. No action was run.'
      : mapped ?? (stderr || (exitCode != null ? `RAMMap exited with code ${exitCode}.` : 'RAMMap could not be started.'))

    await delay(450)
    const after = await getMemorySnapshotNow()
    const durationMs = Date.now() - started
    recordOutcome(
      makeRecord(action.id, action.title, resultStatus, exitCode, false, before, after, durationMs, message)
    )
    return {
      ok: false,
      status: resultStatus,
      exitCode,
      durationMs,
      before,
      after,
      message
    }
  }
}
