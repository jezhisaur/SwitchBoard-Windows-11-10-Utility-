import { mapLimited } from './bounded'
import { getAdapters, type Vendor } from './adapters'
import { SYSTEM_MODULES } from './shell'
import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import { dirname, isAbsolute, join, relative } from 'path'
import { promisify } from 'util'
import type {
  ShaderCacheInfo,
  ShaderCachePath,
  ShaderCacheResult,
  ShaderCacheSource
} from '../shared/types'

const PS = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
const execFileAsync = promisify(execFile)
const GAME_PROCESSES = ['cod', 'cod25', 'cod22', 'ModernWarfare', 'ModernWarfare2']
const INFO_CACHE_MS = 15000
let infoCache: { at: number; value: ShaderCacheInfo } | null = null

const NVIDIA_CACHE_NAMES = [
  'dxcache',
  'glcache',
  'perdriverversion',
  'optixcache',
  'computecache'
]
const STORE_CACHE_NAMES = ['nv_cache', ...NVIDIA_CACHE_NAMES]

interface CacheTarget {
  path: string
  label: string
  source: ShaderCacheSource
  /** When set, only matching child directories are treated as cache content. */
  includeChildren?: string[]
}

function nvidiaCacheTargets(
  map: Map<string, CacheTarget>,
  root: string,
  suffix: string
): void {
  const entries: Array<[string, string]> = [
    ['DXCache', 'DXCache'],
    ['GLCache', 'GLCache'],
    ['PerDriverVersion', 'per-driver caches'],
    ['OptixCache', 'OptiX cache'],
    ['ComputeCache', 'compute cache']
  ]

  for (const [folder, label] of entries) {
    addTarget(map, {
      path: join(root, folder),
      label: `NVIDIA ${label}${suffix}`,
      source: 'nvidia'
    })
  }
}

function addTarget(map: Map<string, CacheTarget>, target: CacheTarget): void {
  const key = target.path.toLowerCase()
  if (!map.has(key)) map.set(key, target)
}

function addFilteredTarget(
  map: Map<string, CacheTarget>,
  path: string,
  label: string,
  source: ShaderCacheSource,
  includeChildren: string[]
): void {
  addTarget(map, { path, label, source, includeChildren })
}

async function readDir(path: string): Promise<import('fs').Dirent[]> {
  try {
    return await fs.readdir(path, { withFileTypes: true })
  } catch {
    return []
  }
}

export async function cacheTargets(vendors: ReadonlySet<Vendor>): Promise<CacheTarget[]> {
  const map = new Map<string, CacheTarget>()
  const local = process.env.LOCALAPPDATA
  const roaming = process.env.APPDATA
  const localLow = local ? join(dirname(local), 'LocalLow') : undefined

  if (local) {
    if (vendors.has('amd')) {
      for (const folder of ['DxCache', 'DxcCache', 'GLCache', 'VkCache']) {
        addTarget(map, { path: join(local, 'AMD', folder), label: 'AMD ' + folder, source: 'amd' })
      }
    }
    if (vendors.has('intel')) {
      for (const root of [local, localLow]) {
        if (root) addTarget(map, {
          path: join(root, 'Intel', 'ShaderCache'),
          label: 'Intel shader cache' + (root === localLow ? ' (LocalLow)' : ''),
          source: 'intel'
        })
      }
    }
    addTarget(map, {
      path: join(local, 'D3DSCache'),
      label: 'DirectX D3D shader cache',
      source: 'directx'
    })
  }

  const systemProfile = join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'config',
    'systemprofile',
    'AppData'
  )
  addTarget(map, {
    path: join(systemProfile, 'Local', 'D3DSCache'),
    label: 'System profile DirectX cache',
    source: 'system'
  })

  if (!vendors.has('nvidia')) return [...map.values()]
  if (local) {
    nvidiaCacheTargets(map, join(local, 'NVIDIA'), '')
    const packagesRoot = join(local, 'Packages')
    const packages = await readDir(packagesRoot)
    const directories = packages.filter((entry) => entry.isDirectory())
    for (let i = 0; i < directories.length; i += 8) {
      await Promise.all(directories.slice(i, i + 8).map(async (entry) => {
        const base = join(packagesRoot, entry.name)
        const appName = entry.name.replace(/^Microsoft\./, '').replace(/_.*$/, '')
        const containers: Array<[string, string]> = [
          [join(base, 'AC', 'Temp', 'NVIDIA Corporation'), `${appName} (AC temp)`],
          [join(base, 'AC', 'NVIDIA'), `${appName} (AC)`],
          [join(base, 'LocalCache', 'Local', 'NVIDIA'), `${appName} (local)`]
        ]
        for (const [path, label] of containers) {
          if (await pathExists(path)) {
            addFilteredTarget(map, path, `Store app · ${label}`, 'store', STORE_CACHE_NAMES)
          }
        }
      }))
    }
  }

  if (localLow) nvidiaCacheTargets(map, join(localLow, 'NVIDIA'), ' (LocalLow)')
  if (roaming) nvidiaCacheTargets(map, join(roaming, 'NVIDIA'), ' (Roaming)')

  // These match DDU's system-profile sweep. They only clean when Windows grants access.
  addFilteredTarget(
    map,
    join(systemProfile, 'Local', 'NVIDIA'),
    'System profile NVIDIA cache',
    'system',
    NVIDIA_CACHE_NAMES
  )
  addFilteredTarget(
    map,
    join(systemProfile, 'LocalLow', 'NVIDIA'),
    'System profile NVIDIA cache (LocalLow)',
    'system',
    NVIDIA_CACHE_NAMES
  )
  addFilteredTarget(
    map,
    join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'ServiceProfiles',
      'LocalService',
      'AppData',
      'Local',
      'NVIDIA'
    ),
    'LocalService NVIDIA cache',
    'system',
    NVIDIA_CACHE_NAMES
  )

  return [...map.values()]
}

async function detectedTargets(force: boolean): Promise<CacheTarget[]> {
  const vendors = new Set<Vendor>()
  for (const adapter of await getAdapters(force)) {
    if (adapter.vendor) vendors.add(adapter.vendor)
  }
  return cacheTargets(vendors)
}

async function pathExists(path: string): Promise<boolean> {
  try {
    if (!isAbsolute(path)) return false
    const stat = await fs.lstat(path)
    return stat.isDirectory() && relative(path, await fs.realpath(path)) === ''
  } catch {
    return false
  }
}

async function scanDirectory(path: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0
  let files = 0
  let entries

  try {
    entries = await fs.readdir(path, { withFileTypes: true })
  } catch {
    return { bytes, files }
  }

  const paths: string[] = []
  for (const entry of entries) {
    const full = join(path, entry.name)
    if (entry.isDirectory() && await pathExists(full)) {
      const sub = await scanDirectory(full)
      bytes += sub.bytes
      files += sub.files
    } else if (entry.isFile()) paths.push(full)
  }
  await mapLimited(paths, 4, async file => {
    const stat = await fs.lstat(file).catch(() => null)
    if (stat?.isFile()) {
      bytes += stat.size
      files++
    }
  })
  return { bytes, files }
}

async function matchingChildren(target: CacheTarget): Promise<string[]> {
  if (!target.includeChildren || !await pathExists(target.path)) return []

  const allowed = new Set(target.includeChildren)
  const entries = await readDir(target.path)
  return entries
    .filter((entry) => entry.isDirectory() && allowed.has(entry.name.toLowerCase()))
    .map((entry) => join(target.path, entry.name))
}

async function scanTarget(
  target: CacheTarget
): Promise<{ exists: boolean; bytes: number; files: number }> {
  if (target.includeChildren) {
    const children = await matchingChildren(target)
    let bytes = 0
    let files = 0
    for (const child of children) {
      const scan = await scanDirectory(child)
      bytes += scan.bytes
      files += scan.files
    }
    return { exists: children.length > 0, bytes, files }
  }

  const exists = await pathExists(target.path)
  const scan = exists ? await scanDirectory(target.path) : { bytes: 0, files: 0 }
  return { exists, ...scan }
}

async function runningGame(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(
      PS,
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$ErrorActionPreference = 'Stop'
         $games = @('${GAME_PROCESSES.join("','")}')
         Get-Process | Where-Object { $games -contains $_.ProcessName } |
           Select-Object -First 1 -ExpandProperty ProcessName`
      ],
      { env: { ...process.env, PSModulePath: SYSTEM_MODULES }, windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024 }
    )
    return stdout.trim() || null
  } catch {
    throw new Error('Could not verify whether a game is running.')
  }
}

async function clearDirectory(
  path: string
): Promise<{ bytes: number; removed: number; skipped: number }> {
  let bytes = 0
  let removed = 0
  let skipped = 0
  let entries

  try {
    entries = await fs.readdir(path, { withFileTypes: true })
  } catch {
    return { bytes, removed, skipped }
  }

  for (const entry of entries) {
    const full = join(path, entry.name)
    if (entry.isDirectory()) {
      if (!await pathExists(full)) {
        skipped += 1
        continue
      }
      const sub = await clearDirectory(full)
      bytes += sub.bytes
      removed += sub.removed
      skipped += sub.skipped
      try {
        await fs.rmdir(full)
      } catch {
        // Keep non-empty or locked directories.
      }
    } else if (entry.isFile()) {
      try {
        const stat = await fs.lstat(full)
        if (!stat.isFile() || relative(full, await fs.realpath(full)) !== '') {
          skipped += 1
          continue
        }
        await fs.unlink(full)
        bytes += stat.size
        removed += 1
      } catch {
        skipped += 1
      }
    }
  }

  return { bytes, removed, skipped }
}

async function clearTarget(
  target: CacheTarget
): Promise<{ bytes: number; removed: number; skipped: number; locations: number }> {
  const paths = target.includeChildren
    ? await matchingChildren(target)
    : (await pathExists(target.path))
      ? [target.path]
      : []

  let bytes = 0
  let removed = 0
  let skipped = 0
  let locations = 0

  for (const path of paths) {
    if (!await pathExists(path)) {
      skipped += 1
      continue
    }
    const result = await clearDirectory(path)
    bytes += result.bytes
    removed += result.removed
    skipped += result.skipped
    if (result.bytes > 0 || result.removed > 0 || result.skipped > 0) locations += 1
    try {
      await fs.rmdir(path)
    } catch {
      // Leave the cache folder when it is non-empty or locked.
    }
  }

  return { bytes, removed, skipped, locations }
}

let scan: Promise<ShaderCacheInfo> | undefined
let scanVersion = 0

export function getShaderCacheInfo(force = false): Promise<ShaderCacheInfo> {
  if (scan && !force) return scan
  const task = scanCaches(force, ++scanVersion).finally(() => {
    if (scan === task) scan = undefined
  })
  scan = task
  return task
}

async function scanCaches(force: boolean, version: number): Promise<ShaderCacheInfo> {
  if (!force && infoCache && Date.now() - infoCache.at < INFO_CACHE_MS) {
    return infoCache.value
  }
  const game = runningGame().catch(() => null)
  const paths: ShaderCachePath[] = []

  for (const target of await detectedTargets(force)) {
    const scan = await scanTarget(target)
    paths.push({
      path: target.path,
      label: target.label,
      source: target.source,
      ...scan
    })
  }

  paths.sort((a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path))

  const value: ShaderCacheInfo = {
    paths,
    totalBytes: paths.reduce((sum, item) => sum + item.bytes, 0),
    totalFiles: paths.reduce((sum, item) => sum + item.files, 0),
    gameProcess: await game
  }
  if (version === scanVersion) infoCache = { at: Date.now(), value }
  return value
}

export async function clearShaderCache(): Promise<ShaderCacheResult> {
  scanVersion++
  scan = undefined
  infoCache = null
  const game = await runningGame().catch(() => undefined)
  if (game === undefined) {
    return { ok: false, freedBytes: 0, removed: 0, skipped: 0,
      message: 'Could not verify whether a game is running. Shader caches were left unchanged.' }
  }
  if (game) {
    return {
      ok: false,
      freedBytes: 0,
      removed: 0,
      skipped: 0,
      message: `${game} is running. Close it before cleaning shader caches.`
    }
  }

  let freedBytes = 0
  let removed = 0
  let skipped = 0
  let locations = 0

  for (const target of await detectedTargets(true)) {
    const result = await clearTarget(target)
    freedBytes += result.bytes
    removed += result.removed
    skipped += result.skipped
    locations += result.locations
  }

  if (removed === 0 && skipped === 0) {
    return {
      ok: true,
      freedBytes: 0,
      removed: 0,
      skipped: 0,
      message: 'No accessible shader cache files were found.'
    }
  }

  const size =
    freedBytes >= 1024 ** 3
      ? `${(freedBytes / 1024 ** 3).toFixed(2)} GB`
      : `${(freedBytes / 1024 ** 2).toFixed(1)} MB`

  return {
    ok: true,
    freedBytes,
    removed,
    skipped,
    message: `Removed ${removed} files (${size}) across ${locations} cache locations.${
      skipped > 0 ? ` ${skipped} files were in use and were skipped.` : ''
    } Shaders will recompile on the next launch.`
  }
}
