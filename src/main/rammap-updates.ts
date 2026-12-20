import { SYSTEM_MODULES } from './shell'
import { createQueue } from './serialize'
import { app } from 'electron'
import { execFile } from 'child_process'
import { randomUUID } from 'crypto'
import { constants, promises as fs } from 'fs'
import { dirname, join } from 'path'
import { promisify } from 'util'
import type {
  RamMapProvisionResult,
  RamMapUpdateInfo,
  Settings
} from '../shared/types'
import { getRamMapStatus, managedRamMapPath, verifyRamMap } from './rammap'
import { getSettings, saveSettings } from './store'

const PS = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
const execFileAsync = promisify(execFile)
const DOWNLOAD_URL = 'https://download.sysinternals.com/files/RAMMap.zip'
const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024
const DOWNLOAD_TIMEOUT_MS = 30000
const UPDATE_DIR_NAME = 'rammap-updates'
const CHECK_CACHE_MS = 24 * 60 * 60 * 1000

interface StagedUpdate {
  version: string
  exePath: string
}

interface UpdateCheckCache {
  checkedAt: number
  key: string
  info: RamMapUpdateInfo
}

const updateQueue = createQueue()
let pending: StagedUpdate | null = null

function updateDir(): string {
  return join(app.getPath('userData'), UPDATE_DIR_NAME)
}

function checkCachePath(): string {
  return join(app.getPath('userData'), 'rammap-update-check.json')
}

async function readCheckCache(): Promise<UpdateCheckCache | null> {
  try {
    const raw = JSON.parse(await fs.readFile(checkCachePath(), 'utf8')) as Partial<UpdateCheckCache>
    if (
      typeof raw.checkedAt !== 'number' ||
      typeof raw.key !== 'string' ||
      !raw.info ||
      typeof raw.info.available !== 'boolean'
    ) {
      return null
    }
    return { checkedAt: raw.checkedAt, key: raw.key, info: raw.info }
  } catch {
    return null
  }
}

async function writeCheckCache(key: string, info: RamMapUpdateInfo): Promise<void> {
  try {
    await fs.writeFile(
      checkCachePath(),
      JSON.stringify({ checkedAt: Date.now(), key, info } satisfies UpdateCheckCache),
      'utf8'
    )
  } catch {
    // The cache is an optimization; the next check can run without it.
  }
}

function updateZipPath(): string {
  return join(updateDir(), 'RAMMap.zip')
}

function extractDir(): string {
  return join(updateDir(), 'extract')
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch {
    return false
  }
}

async function removePath(path: string): Promise<void> {
  try {
    await fs.rm(path, { recursive: true, force: true })
  } catch {
    // Temporary files can be locked briefly; the next launch cleans them.
  }
}

export function cleanupRamMapUpdateTemp(): Promise<void> {
  return updateQueue(() => cleanupRamMapUpdateTempUnlocked())
}

async function cleanupRamMapUpdateTempUnlocked(): Promise<void> {
  pending = null
  await removePath(updateDir())
}

async function downloadZip(): Promise<void> {
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.mkdir(updateDir())
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS)

  try {
    const response = await fetch(DOWNLOAD_URL, {
      signal: controller.signal,
      redirect: 'error'
    })
    if (!response.ok) {
      throw new Error(`Microsoft returned HTTP ${response.status}.`)
    }

    if (!response.body || Number(response.headers.get('content-length')) > MAX_ARCHIVE_BYTES) {
      controller.abort()
      throw new Error('Invalid RAMMap download size.')
    }
    const output = await fs.open(updateZipPath(), 'wx')
    try {
      let bytes = 0
      const reader = response.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > MAX_ARCHIVE_BYTES) {
          controller.abort()
          throw new Error('The RAMMap download is too large.')
        }
        await output.writeFile(value)
      }
      if (bytes < 100_000) throw new Error('The downloaded RAMMap archive is unexpectedly small.')
    } finally {
      await output.close()
    }
  } finally {
    clearTimeout(timer)
  }
}

async function extractZip(): Promise<void> {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($env:SWITCHBOARD_ZIP)
try {
  $files = @($zip.Entries | Where-Object { $_.Name -eq 'RAMMap64.exe' })
  if ($files.Count -ne 1 -or $files[0].Length -gt 32MB) { throw 'Unexpected RAMMap archive contents.' }
  $target = [IO.Path]::Combine($env:SWITCHBOARD_EXTRACT, 'RAMMap64.exe')
  [IO.Compression.ZipFileExtensions]::ExtractToFile($files[0], $target, $false)
} finally {
  $zip.Dispose()
}
`

  await execFileAsync(
    PS,
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    {
      env: {
        ...process.env,
        PSModulePath: SYSTEM_MODULES,
        SWITCHBOARD_ZIP: updateZipPath(),
        SWITCHBOARD_EXTRACT: extractDir()
      },
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 1024 * 1024
    }
  )
}

async function stageLatest(): Promise<StagedUpdate> {
  await cleanupRamMapUpdateTempUnlocked()
  await downloadZip()
  await fs.mkdir(extractDir())
  await extractZip()

  const exePath = join(extractDir(), 'RAMMap64.exe')
  const status = await verifyRamMap(exePath)
  if (!status.valid) {
    throw new Error(status.error || 'The downloaded RAMMap failed Microsoft signature verification.')
  }

  return {
    version: status.version || '0',
    exePath
  }
}

async function installStaged(staged: StagedUpdate): Promise<void> {
  const target = managedRamMapPath()
  await fs.mkdir(dirname(target), { recursive: true })

  const temporary = `${target}.${randomUUID()}.exe`
  await fs.copyFile(staged.exePath, temporary, constants.COPYFILE_EXCL)
  try {
    const verified = await verifyRamMap(temporary)
    if (!verified.valid || (verified.version || '0') !== staged.version) {
      throw new Error('The staged RAMMap failed signature or version verification.')
    }
    if (getSettings().rammapPath.trim()) throw new Error('A custom RAMMap path is selected.')
    await fs.rename(temporary, target)
  } finally {
    await removePath(temporary)
  }
}

function versionParts(value: string): number[] {
  return value
    .split(/[^\d]+/)
    .filter(Boolean)
    .map((part) => Number(part) || 0)
}

function isNewerVersion(latest: string, current: string): boolean {
  if (!current.trim()) return true
  const next = versionParts(latest)
  const existing = versionParts(current)
  const length = Math.max(next.length, existing.length)

  for (let index = 0; index < length; index += 1) {
    const left = next[index] ?? 0
    const right = existing[index] ?? 0
    if (left > right) return true
    if (left < right) return false
  }
  return false
}

export function provisionManagedRamMap(): Promise<RamMapProvisionResult> {
  return updateQueue(() => provisionManagedRamMapUnlocked())
}

async function provisionManagedRamMapUnlocked(): Promise<RamMapProvisionResult> {
  try {
    if (getSettings().rammapPath.trim()) return { ok: false, message: 'A custom RAMMap path is selected.' }
    if (await pathExists(managedRamMapPath())) {
      const managed = await verifyRamMap(managedRamMapPath())
      if (managed.valid) {
        const status = await getRamMapStatus()
        return {
          ok: true,
          status,
          message: `Microsoft-signed RAMMap v${managed.version || '—'} is already installed.`
        }
      }
    }

    const staged = await stageLatest()
    await installStaged(staged)
    await cleanupRamMapUpdateTempUnlocked()
    const status = await getRamMapStatus(true)
    if (!status.valid || status.source !== 'managed') throw new Error('Could not verify the installed RAMMap copy.')
    saveSettings({ rammapSkippedVersion: '' })
    await writeCheckCache(`${status.path}|${status.version ?? ''}|${status.source}`, {
      available: false,
      currentVersion: status.version,
      latestVersion: staged.version,
      currentSource: status.source
    })

    return {
      ok: true,
      status,
      message: `Downloaded Microsoft-signed RAMMap v${staged.version}.`
    }
  } catch (error) {
    await cleanupRamMapUpdateTempUnlocked()
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not download RAMMap.'
    }
  }
}

export function checkRamMapUpdate(force = false): Promise<RamMapUpdateInfo> {
  return updateQueue(() => checkRamMapUpdateUnlocked(force))
}

async function checkRamMapUpdateUnlocked(force = false): Promise<RamMapUpdateInfo> {
  const current = await getRamMapStatus()
  const key = `${current.path}|${current.version ?? ''}|${current.source}`

  if (getSettings().rammapPath.trim()) {
    await cleanupRamMapUpdateTempUnlocked()
    return {
      available: false,
      currentVersion: current.version,
      currentSource: current.source,
      error: 'Using a custom RAMMap path. Automatic updates are skipped.'
    }
  }

  if (!force && current.valid) {
    const cached = await readCheckCache()
    if (cached && cached.key === key && cached.checkedAt <= Date.now() &&
        (!cached.info.available || (pending && cached.info.latestVersion === pending.version)) &&
        Date.now() - cached.checkedAt < CHECK_CACHE_MS) {
      return cached.info
    }
  }

  try {
    const staged = await stageLatest()
    const currentVersion = current.version || ''
    const available = !current.valid || isNewerVersion(staged.version, currentVersion)
    const info: RamMapUpdateInfo = {
      available,
      currentVersion,
      latestVersion: staged.version,
      currentSource: current.source
    }

    if (!available) {
      await cleanupRamMapUpdateTempUnlocked()
    } else {
      pending = staged
    }

    await writeCheckCache(key, info)
    return info
  } catch (error) {
    await cleanupRamMapUpdateTempUnlocked()
    return {
      available: false,
      currentVersion: current.version,
      currentSource: current.source,
      error: error instanceof Error ? error.message : 'Could not check for a RAMMap update.'
    }
  }
}

export function installRamMapUpdate(expectedVersion: string): Promise<RamMapProvisionResult> {
  return updateQueue(() => installRamMapUpdateUnlocked(expectedVersion))
}

async function installRamMapUpdateUnlocked(expectedVersion: string): Promise<RamMapProvisionResult> {
  if (getSettings().rammapPath.trim()) {
    await cleanupRamMapUpdateTempUnlocked()
    return { ok: false, message: 'Automatic updates are disabled for a custom RAMMap path.' }
  }
  if (!pending || pending.version !== expectedVersion) {
    return { ok: false, message: 'The offered version changed. Check for updates again.' }
  }

  const staged = pending
  try {
    await installStaged(staged)
    await cleanupRamMapUpdateTempUnlocked()
    saveSettings({ rammapSkippedVersion: '' })
    const status = await getRamMapStatus()
    await writeCheckCache(`${status.path}|${status.version ?? ''}|${status.source}`, {
      available: false,
      currentVersion: status.version,
      latestVersion: staged.version,
      currentSource: status.source
    })
    return {
      ok: true,
      status,
      message: `RAMMap updated to v${staged.version}.`
    }
  } catch (error) {
    return {
      ok: false,
      status: await getRamMapStatus(),
      message: error instanceof Error ? error.message : 'Could not install the RAMMap update.'
    }
  }
}

export function skipRamMapUpdate(version: string): Promise<Settings> {
  return updateQueue(() => skipRamMapUpdateUnlocked(version))
}

async function skipRamMapUpdateUnlocked(version: string): Promise<Settings> {
  const next = saveSettings({ rammapSkippedVersion: version })
  await cleanupRamMapUpdateTempUnlocked()
  return next
}
