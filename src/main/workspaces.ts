import { SYSTEM_MODULES } from './shell'
import { createQueue } from './serialize'
import { app, dialog } from 'electron'
import { existsSync, promises as fs } from 'fs'
import { basename, dirname, extname, isAbsolute, join } from 'path'
import { spawn } from 'child_process'
import { randomUUID } from 'crypto'
import { tmpdir } from 'os'
import type {
  WorkspaceItem,
  WorkspaceItemType,
  WorkspaceLaunchResult,
  WorkspacePreset
} from '../shared/types'

const workspaceQueue = createQueue()
const workspacesFile = (): string => join(app.getPath('userData'), 'workspaces.json')
const urlMigrationFile = (): string =>
  join(app.getPath('userData'), 'workspaces-url-migration-v1')
const EXPLORER = join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe')
const POWERSHELL = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe'
)
const SHORTCUT_DIR = join(tmpdir(), 'Switchboard', 'launch')
const SHORTCUT_TIMEOUT_MS = 10000

const SHORTCUT_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($env:SWITCHBOARD_SHORTCUT)
  $shortcut.TargetPath = $env:SWITCHBOARD_TARGET
  if ($env:SWITCHBOARD_ARGS) { $shortcut.Arguments = $env:SWITCHBOARD_ARGS }
  if ($env:SWITCHBOARD_WORKDIR) { $shortcut.WorkingDirectory = $env:SWITCHBOARD_WORKDIR }
  $shortcut.Save()
} catch {
  Write-Error $_
  exit 1
}
`
const SHORTCUT_COMMAND = Buffer.from(SHORTCUT_SCRIPT, 'utf16le').toString('base64')

async function commonItem(
  type: WorkspaceItemType,
  target: string,
  label?: string,
  args = ''
): Promise<WorkspaceItem | null> {
  if (type === 'url') {
    try {
      const url = new URL(target)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
      return {
        id: randomUUID(),
        type,
        label: label ?? url.hostname,
        target,
        args
      }
    } catch {
      return null
    }
  }
  if (!await fs.access(target).then(() => true, () => false)) return null
  return {
    id: randomUUID(),
    type,
    label: label ?? basename(target, extname(target)),
    target,
    args
  }
}

async function builtInPresets(): Promise<WorkspacePreset[]> {
  const home = app.getPath('home')
  const local = process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local')
  const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files'
  const programFiles86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'

  const codingItems = [
    commonItem('app', join(local, 'Programs', 'Microsoft VS Code', 'Code.exe'), 'VS Code'),
    commonItem('app', join(local, 'Microsoft', 'WindowsApps', 'wt.exe'), 'Windows Terminal'),
    commonItem('folder', join(app.getPath('desktop'), 'Projects'), 'Projects folder'),
    commonItem('url', 'https://github.com', 'GitHub')
  ]

  const workItems = [
    commonItem('app', join(programFiles, 'Microsoft Office', 'root', 'Office16', 'OUTLOOK.EXE'), 'Outlook'),
    commonItem('app', join(programFiles86, 'Microsoft Edge', 'Application', 'msedge.exe'), 'Microsoft Edge'),
    commonItem('app', join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'Google Chrome'),
    commonItem('url', 'https://outlook.office.com', 'Outlook on the web')
  ]

  const gamingItems = [
    commonItem('app', join(programFiles86, 'Steam', 'steam.exe'), 'Steam'),
    commonItem('app', join(local, 'Discord', 'Update.exe'), 'Discord', '--processStart Discord.exe'),
    commonItem('url', 'https://store.steampowered.com', 'Steam store')
  ]

  const [coding, work, gaming] = await Promise.all([codingItems, workItems, gamingItems].map(async group =>
    (await Promise.all(group)).filter((item): item is WorkspaceItem => item !== null)
  ))

  return [
    {
      id: 'builtin-coding',
      name: 'Coding',
      description: 'Editor, terminal, project folder and references.',
      accent: 'cyan',
      items: coding,
      builtIn: true
    },
    {
      id: 'builtin-work',
      name: 'Work',
      description: 'Mail, browser and the Microsoft 365 workspace.',
      accent: 'emerald',
      items: work,
      builtIn: true
    },
    {
      id: 'builtin-gaming',
      name: 'Gaming',
      description: 'Launchers, chat and the store front page.',
      accent: 'amber',
      items: gaming,
      builtIn: true
    }
  ]
}

async function readWorkspaces(): Promise<WorkspacePreset[]> {
  try {
    const raw = JSON.parse(await fs.readFile(workspacesFile(), 'utf8')) as WorkspacePreset[]
    if (!Array.isArray(raw) || !raw.every(isWorkspace)) throw new Error('Invalid workspace file.')
    const presets = raw
    if (existsSync(urlMigrationFile())) return presets

    // One-time repair for the old URL validation bug. After this migration
    // runs, a URL the user intentionally removes stays removed.
    const builtIns = await builtInPresets()
    let changed = false
    const migrated = presets.map((preset) => {
      if (!preset.builtIn && !preset.id.startsWith('builtin-')) return preset
      const base = builtIns.find((item) => item.id === preset.id)
      if (!base) return preset
      const existingUrls = new Set(
        preset.items.filter((item) => item.type === 'url').map((item) => item.target)
      )
      const missingUrls = base.items.filter(
        (item) => item.type === 'url' && !existingUrls.has(item.target)
      )
      if (missingUrls.length === 0) return preset
      changed = true
      return { ...preset, items: [...preset.items, ...missingUrls] }
    })

    let persisted = true
    if (changed) {
      try {
        await writeWorkspaces(migrated)
      } catch {
        persisted = false
      }
    }
    if (persisted) {
      try {
        await fs.writeFile(urlMigrationFile(), new Date().toISOString(), 'utf8')
      } catch {
        // Retry the one-time migration on the next read.
      }
    }
    return migrated
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return builtInPresets()
  }
}

async function writeWorkspaces(presets: WorkspacePreset[]): Promise<void> {
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  const file = workspacesFile()
  const temp = file + '.' + randomUUID()
  try {
    await fs.writeFile(temp, JSON.stringify(presets, null, 2), { flag: 'wx' })
    await fs.rename(temp, file)
  } catch (error) {
    await fs.unlink(temp).catch(() => undefined)
    throw error
  }
}

function isWorkspace(value: unknown): value is WorkspacePreset {
  if (!value || typeof value !== 'object') return false
  const preset = value as WorkspacePreset
  return (
    typeof preset.id === 'string' &&
    typeof preset.name === 'string' &&
    Array.isArray(preset.items) && preset.items.every((item) => item &&
      ['app', 'folder', 'url'].includes(item.type) && typeof item.target === 'string')
  )
}

function sanitizeItem(item: WorkspaceItem): WorkspaceItem | null {
  if (!item || typeof item !== 'object') return null
  if (item.type !== 'app' && item.type !== 'folder' && item.type !== 'url') return null
  const target = String(item.target ?? '').trim()
  if (!target) return null
  if (item.type === 'url') {
    try {
      const url = new URL(target)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    } catch {
      return null
    }
  } else {
    // A removable drive or network share may be offline while editing a preset.
    if (!isAbsolute(target) || target.includes('\0')) return null
  }
  return {
    id: String(item.id || randomUUID()),
    type: item.type,
    label: String(item.label || basename(target) || target).slice(0, 120),
    target,
    args: String(item.args ?? '').slice(0, 500)
  }
}

export function listWorkspaces(): Promise<WorkspacePreset[]> {
  return workspaceQueue(() => listWorkspacesUnlocked())
}

async function listWorkspacesUnlocked(): Promise<WorkspacePreset[]> {
  const presets = await readWorkspaces()
  if (!existsSync(workspacesFile())) await writeWorkspaces(presets)
  return presets.sort((a, b) => a.name.localeCompare(b.name))
}

export function saveWorkspace(preset: WorkspacePreset): Promise<WorkspacePreset[]> {
  return workspaceQueue(() => saveWorkspaceUnlocked(preset))
}

async function saveWorkspaceUnlocked(preset: WorkspacePreset): Promise<WorkspacePreset[]> {
  const presets = await readWorkspaces()
  if (preset.id != null && (typeof preset.id !== 'string' || preset.id.length > 120)) {
    throw new Error('Invalid workspace id.')
  }
  if (!Array.isArray(preset.items) || !preset.items.length) throw new Error('Add at least one valid app, folder or website.')
  if (preset.items.length > 30) throw new Error('A workspace can contain up to 30 items.')
  const items = preset.items.map((item) => {
    const validated = sanitizeItem(item)
    if (!validated) throw new Error('An app, folder or website is invalid. Check your workspace items.')
    return validated
  })
  const next: WorkspacePreset = {
    id: preset.id || randomUUID(),
    name: String(preset.name || 'Workspace').trim().slice(0, 80),
    description: String(preset.description ?? '').trim().slice(0, 240),
    accent: ['emerald', 'cyan', 'amber', 'rose'].includes(preset.accent) ? preset.accent : 'emerald',
    items,
    builtIn: Boolean(preset.builtIn)
  }
  if (!next.name) throw new Error('Give the workspace a name.')
  const index = presets.findIndex((item) => item.id === next.id)
  if (index >= 0) presets[index] = next
  else presets.push(next)
  await writeWorkspaces(presets)
  return presets.sort((a, b) => a.name.localeCompare(b.name))
}

export function deleteWorkspace(id: string): Promise<WorkspacePreset[]> {
  return workspaceQueue(() => deleteWorkspaceUnlocked(id))
}

async function deleteWorkspaceUnlocked(id: string): Promise<WorkspacePreset[]> {
  const presets = (await readWorkspaces()).filter((preset) => preset.id !== id)
  await writeWorkspaces(presets)
  return presets.sort((a, b) => a.name.localeCompare(b.name))
}

function launchExplorer(target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(EXPLORER, [target], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

function scheduleShortcutCleanup(path: string): void {
  const timer = setTimeout(() => {
    void fs.rm(path, { force: true }).catch(() => undefined)
  }, 5000)
  timer.unref?.()
}

async function createShortcut(item: WorkspaceItem): Promise<string> {
  await fs.mkdir(SHORTCUT_DIR, { recursive: true })
  const shortcut = join(SHORTCUT_DIR, `${randomUUID()}.lnk`)
  const workingDirectory =
    item.type === 'app' && extname(item.target).toLowerCase() !== '.lnk'
      ? dirname(item.target)
      : ''

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const child = spawn(
        POWERSHELL,
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-EncodedCommand',
          SHORTCUT_COMMAND
        ],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            ...process.env,
            PSModulePath: SYSTEM_MODULES,
            SWITCHBOARD_SHORTCUT: shortcut,
            SWITCHBOARD_TARGET: item.target,
            SWITCHBOARD_ARGS: item.args ?? '',
            SWITCHBOARD_WORKDIR: workingDirectory
          }
        }
      )

      let stderr = ''
      child.stderr?.setEncoding('utf8')
      child.stderr?.on('data', (chunk: string) => {
        stderr += chunk
      })

      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        try {
          child.kill()
        } catch {
          // The shortcut helper may already have exited.
        }
        reject(new Error('Creating the standard-user shortcut timed out.'))
      }, SHORTCUT_TIMEOUT_MS)
      timer.unref?.()

      child.once('error', (error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(error)
      })

      child.once('exit', (code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (code === 0 && existsSync(shortcut)) resolve()
        else reject(new Error(stderr.trim() || 'Could not create the standard-user shortcut.'))
      })
    })
    return shortcut
  } catch (error) {
    await fs.rm(shortcut, { force: true }).catch(() => undefined)
    throw error
  }
}

async function createUrlShortcut(url: string): Promise<string> {
  await fs.mkdir(SHORTCUT_DIR, { recursive: true })
  const shortcut = join(SHORTCUT_DIR, `${randomUUID()}.url`)
  const safeUrl = url.replace(/[\r\n]/g, '')
  await fs.writeFile(shortcut, `[InternetShortcut]\r\nURL=${safeUrl}\r\n`, 'utf8')
  return shortcut
}

export async function launchUnelevated(item: WorkspaceItem): Promise<void> {
  if (item.type === 'url') {
    const shortcut = await createUrlShortcut(item.target)
    try {
      await launchExplorer(shortcut)
    } finally {
      scheduleShortcutCleanup(shortcut)
    }
    return
  }

  if (item.type === 'folder' || extname(item.target).toLowerCase() === '.lnk') {
    await launchExplorer(item.target)
    return
  }

  const shortcut = await createShortcut(item)
  try {
    await launchExplorer(shortcut)
  } finally {
    scheduleShortcutCleanup(shortcut)
  }
}

export async function launchWorkspace(id: string): Promise<WorkspaceLaunchResult> {
  const preset = (await workspaceQueue(readWorkspaces)).find((item) => item.id === id)
  if (!preset) return { ok: false, opened: 0, failed: ['Workspace not found'] }

  let opened = 0
  const failed: string[] = []
  for (const item of preset.items) {
    try {
      if (item.type === 'url') {
        const url = new URL(item.target)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Blocked URL')
      } else {
        if (!isAbsolute(item.target)) throw new Error('Invalid path')
        const stat = await fs.stat(item.target)
        if (item.type === 'folder' ? !stat.isDirectory() : !stat.isFile()) throw new Error('Invalid item type')
      }

      await launchUnelevated(item.type === 'url' ? { ...item, target: new URL(item.target).href } : item)
      opened += 1
    } catch {
      failed.push(item.label)
    }
  }

  return { ok: failed.length === 0, opened, failed }
}

export async function pickWorkspaceItem(type: WorkspaceItemType): Promise<WorkspaceItem | null> {
  if (type === 'url') return null
  if (type === 'folder') {
    const result = await dialog.showOpenDialog({
      title: 'Select a workspace folder',
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    const target = result.filePaths[0]
    return { id: randomUUID(), type: 'folder', label: basename(target), target, args: '' }
  }
  const result = await dialog.showOpenDialog({
    title: 'Select an application',
    properties: ['openFile'],
    filters: [
      { name: 'Applications', extensions: ['exe', 'com', 'bat', 'cmd', 'lnk'] },
      { name: 'All files', extensions: ['*'] }
    ]
  })
  if (result.canceled || !result.filePaths[0]) return null
  const target = result.filePaths[0]
  return {
    id: randomUUID(),
    type: 'app',
    label: basename(target, extname(target)),
    target,
    args: ''
  }
}
