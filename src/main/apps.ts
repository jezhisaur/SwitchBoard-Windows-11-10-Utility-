import { launchUnelevated } from './workspaces'
import { createQueue } from './serialize'
import { shell } from 'electron'
import { createHash } from 'crypto'
import { existsSync, promises as fs } from 'fs'
import { basename, join } from 'path'
import type {
  AppActionResult,
  AppManagerData,
  InstalledApp,
  WingetUpdate
} from '../shared/types'
import { SYSTEM32, launchDetached, execFileAsync, runPowerShellJson } from './shell'

interface RawApp {
  key: string
  name: string
  version: string
  publisher: string
  installLocation: string
  uninstallString: string
  quietUninstallString: string
  scope: 'user' | 'system'
}

const appCache = new Map<string, InstalledApp>()

const APP_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$paths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$apps = New-Object System.Collections.Generic.List[object]
foreach ($path in $paths) {
  $scope = if ($path -like 'HKCU*') { 'user' } else { 'system' }
  Get-ItemProperty -Path $path | Where-Object {
    $_.DisplayName -and -not $_.SystemComponent -and $_.ReleaseType -ne 'Update' -and $_.ParentKeyName -eq $null
  } | ForEach-Object {
    $apps.Add([pscustomobject]@{
      key = [string]$_.PSPath
      name = [string]$_.DisplayName
      version = [string]$_.DisplayVersion
      publisher = [string]$_.Publisher
      installLocation = [string]$_.InstallLocation
      uninstallString = [string]$_.UninstallString
      quietUninstallString = [string]$_.QuietUninstallString
      scope = $scope
    })
  }
}
if ($apps.Count -eq 0) { '[]' } else { $apps | ConvertTo-Json -Compress -Depth 4 }
`

function appId(app: RawApp): string {
  // A refresh must not redirect an already confirmed action to a changed command.
  return createHash('sha256').update(JSON.stringify([
    app.key, app.name, app.installLocation, app.uninstallString, app.quietUninstallString
  ])).digest('hex').slice(0, 16)
}

async function wingetExecutable(): Promise<string | null> {
  const candidate = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'winget.exe')
  return existsSync(candidate) ? candidate : null
}

async function checkWingetUpdates(winget: string): Promise<WingetUpdate[]> {
  try {
    const { stdout } = await execFileAsync(
      winget,
      ['upgrade', '--include-unknown', '--accept-source-agreements', '--disable-interactivity'],
      { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 }
    )
    const updates: WingetUpdate[] = []
    let inTable = false
    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trimEnd()
      if (/^-{5,}/.test(line.trim())) {
        inTable = true
        continue
      }
      if (!inTable || !line.trim()) continue
      const fields = line.split(/\s{2,}/).map((field) => field.trim()).filter(Boolean)
      if (fields.length < 4) continue
      updates.push({
        name: fields[0],
        id: fields[1],
        currentVersion: fields[2],
        availableVersion: fields[3],
        source: fields[4] ?? ''
      })
    }
    return updates
  } catch {
    return []
  }
}

function matchUpdate(app: InstalledApp, updates: WingetUpdate[], names: string[]): string | undefined {
  const name = app.name.toLowerCase().trim()
  if (!name) return undefined
  const match = updates.find((_, index) => {
    const updateName = names[index]
    return updateName === name || updateName.startsWith(name) || name.startsWith(updateName)
  })
  return match?.availableVersion
}

let cachedApps: { at: number; data: AppManagerData } | null = null

const appQueue = createQueue()

export function listApps(checkUpdates = false, force = false): Promise<AppManagerData> {
  return appQueue(() => readApps(checkUpdates, force))
}

async function readApps(checkUpdates: boolean, force: boolean): Promise<AppManagerData> {
  if (!checkUpdates && !force && cachedApps && Date.now() - cachedApps.at < 20000) {
    return cachedApps.data
  }
  const errors: string[] = []
  let raw: RawApp[] = []
  try {
    const result = await runPowerShellJson<RawApp[] | RawApp>(APP_SCRIPT, 90000)
    raw = Array.isArray(result) ? result : [result]
  } catch (error) {
    errors.push(error instanceof Error ? error.message : 'Could not read installed applications.')
  }

  const apps = raw
    .filter((app) => app.name)
    .map<InstalledApp>((app) => ({
      id: appId(app),
      name: app.name,
      version: app.version,
      publisher: app.publisher,
      installLocation: app.installLocation,
      uninstallString: app.uninstallString,
      quietUninstallString: app.quietUninstallString,
      scope: app.scope
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  let updates: WingetUpdate[] = checkUpdates ? [] : (cachedApps?.data.updates ?? [])
  let wingetAvailable = checkUpdates ? false : (cachedApps?.data.wingetAvailable ?? false)
  if (checkUpdates) {
    const winget = await wingetExecutable()
    wingetAvailable = Boolean(winget)
    if (winget) {
      updates = await checkWingetUpdates(winget)
      if (updates.length === 0) errors.push('Winget is available; no updates were reported.')
    } else {
      errors.push('Winget is not installed. Update checking is optional.')
    }
  }

  if (updates.length) {
    const names = updates.map(update => update.name.toLowerCase().trim())
    for (const app of apps) app.update = matchUpdate(app, updates, names)
  }

  const data: AppManagerData = { apps, updates, wingetAvailable, errors }
  appCache.clear()
  for (const app of apps) appCache.set(app.id, app)
  cachedApps = { at: Date.now(), data }
  return data
}

export async function openAppFolder(id: string): Promise<AppActionResult> {
  const app = appCache.get(id)
  if (!app) return { ok: false, message: 'Application not found. Refresh the list.' }
  if (!/^[a-z]:[\\/]/i.test(app.installLocation) ||
      !(await fs.stat(app.installLocation).catch(() => null))?.isDirectory()) {
    return { ok: false, message: 'This application did not provide a valid install folder.' }
  }
  const error = await shell.openPath(app.installLocation)
  return error ? { ok: false, message: error } : { ok: true, message: 'Opened the install folder.' }
}

export function uninstallCommand(app: InstalledApp): string {
  return app.uninstallString.trim() || app.quietUninstallString.trim()
}

export async function uninstallApp(id: string): Promise<AppActionResult> {
  const app = appCache.get(id)
  if (!app) return { ok: false, message: 'Application not found. Refresh the list.' }
  const command = uninstallCommand(app)
  if (!command.trim()) return { ok: false, message: 'This application has no uninstall command.' }
  try {
    // Keep the registered argument string intact without passing it through cmd.exe.
    const match = /^(?:"([^"]+\.exe)"|([^"]+?\.exe)|msiexec)(?:\s+([\s\S]*))?$/i.exec(command.trim())
    let file = match?.[1] ?? match?.[2] ?? 'msiexec.exe'
    if (/^msiexec\.exe$/i.test(file)) file = join(SYSTEM32, 'msiexec.exe')
    if (!match || !/^[a-z]:[\\/]/i.test(file) || /[\r\n\0]/.test(command) ||
        /^(cmd|powershell|pwsh|mshta|wscript|cscript)\.exe$/i.test(basename(file))) {
      await shell.openExternal('ms-settings:appsfeatures')
      return { ok: true, message: 'Use Windows Installed apps to run this uninstaller.' }
    }
    if (/^msiexec\.exe$/i.test(basename(file)) && match[3]) {
      match[3] = match[3].replace(/^\/i(?=\s|\{)/i, '/x')
    }
    if (app.scope === 'user') {
      // Per-user registry entries must not inherit Switchboard's elevated token.
      await launchUnelevated({ id, type: 'app', label: app.name, target: file, args: match[3] ?? '' })
    } else {
      await launchDetached(file, match[3] ? [match[3]] : [], true)
    }
    return { ok: true, message: `Launching the uninstaller for ${app.name}.` }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not launch the uninstaller.'
    }
  }
}
