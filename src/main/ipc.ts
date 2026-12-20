import { checkAppUpdate, cancelAppUpdate } from './appUpdates'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { IpcMainInvokeEvent, OpenDialogOptions } from 'electron'
import { getLastSnapshot, restartMemoryMonitor, updateRefreshInterval } from './memory'
import { clearHistory, getHistory, getSettings, saveSettings } from './store'
import { getRamMapStatus, runAction } from './rammap'
import {
  checkRamMapUpdate,
  installRamMapUpdate,
  provisionManagedRamMap,
  skipRamMapUpdate
} from './rammap-updates'
import { listProcesses, processMenu, stopProcesses } from './processes'
import { clearShaderCache, getShaderCacheInfo } from './shadercache'
import {
  clearUutCache,
  getUutStatus,
  getUutSystemInfo,
  getUutWifi,
  lookupUutIp,
  pingUutHost,
  runUutTool
} from './uut'
import { isTrustedSenderUrl, openExternalSafe } from './security'
import { applyWindowTheme } from './theme'
import { listStartup, setStartupEnabled } from './startup'
import { exportNetworkReport, lookupDns, runNetworkDiagnostics } from './network'
import {
  deleteStorageCandidates,
  getStorageCandidateFiles,
  scanStorage,
  scanStorageFolders
} from './storage'
import {
  applyRename,
  compareFolders,
  findDuplicates,
  hashFiles,
  pickFiles,
  previewRename,
  undoRename
} from './filetools'
import { listApps, openAppFolder, uninstallApp } from './apps'
import {
  deleteWorkspace,
  launchWorkspace,
  listWorkspaces,
  pickWorkspaceItem,
  saveWorkspace
} from './workspaces'
import { openShortcut } from './shortcuts'
import { logDir, logError } from './logger'
import { getHardwareTelemetry, stopHardwareMonitor } from './hardware'
import { WINDOWS_SHORTCUTS } from '../shared/shortcuts'
import type {
  NetworkDiagnostics,
  RenameOptions,
  RenamePreviewItem,
  Settings,
  UutToolId,
  WorkspaceItemType,
  WorkspacePreset
} from '../shared/types'

const TOOL_PAGE_IDS = new Set([
  'dashboard',
  'actions',
  'processes',
  'shaders',
  'startup',
  'network',
  'storage',
  'shortcuts',
  'files',
  'apps',
  'workspaces',
  'activation',
  'system',
  'toolbox',
  'history',
  'settings'
])

const SETTINGS_PATCH_KEYS = new Set([
  'rammapPath',
  'refreshMs',
  'scanBudgetMs',
  'dryRun',
  'autoCheckUpdates',
  'hardwareAcceleration',
  'eulaAccepted',
  'rammapSkippedVersion',
  'theme',
  'favourites',
  'shortcutFavourites'
])

type Handler = (event: IpcMainInvokeEvent, ...args: any[]) => unknown


function settingsPatch(value: unknown): Partial<Settings> {
  if (!value || typeof value !== 'object') return {}

  const input = value as Record<string, unknown>
  const patch: Partial<Settings> = {}
  if (typeof input.rammapPath === 'string') patch.rammapPath = input.rammapPath
  if (typeof input.refreshMs === 'number') patch.refreshMs = input.refreshMs
  if (typeof input.scanBudgetMs === 'number') patch.scanBudgetMs = input.scanBudgetMs
  if (typeof input.autoCheckUpdates === 'boolean') patch.autoCheckUpdates = input.autoCheckUpdates
  if (typeof input.hardwareAcceleration === 'boolean') patch.hardwareAcceleration = input.hardwareAcceleration
  if (typeof input.dryRun === 'boolean') patch.dryRun = input.dryRun
  if (typeof input.eulaAccepted === 'boolean') patch.eulaAccepted = input.eulaAccepted
  if (typeof input.rammapSkippedVersion === 'string') {
    patch.rammapSkippedVersion = input.rammapSkippedVersion
  }
  if (
    input.theme === 'standard' ||
    input.theme === 'light' ||
    input.theme === 'dark' ||
    input.theme === 'acrylic'
  ) {
    patch.theme = input.theme
  }
  if (Array.isArray(input.favourites)) {
    patch.favourites = [
      ...new Set(
        input.favourites.filter(
          (item): item is string => typeof item === 'string' && TOOL_PAGE_IDS.has(item)
        )
      )
    ].slice(0, 16)
  }
  if (Array.isArray(input.shortcutFavourites)) {
    const shortcutIds = new Set(WINDOWS_SHORTCUTS.map((shortcut) => shortcut.id))
    patch.shortcutFavourites = [
      ...new Set(
        input.shortcutFavourites.filter(
          (item): item is string => typeof item === 'string' && shortcutIds.has(item)
        )
      )
    ].slice(0, 32)
  }
  for (const key of Object.keys(input)) {
    if (!SETTINGS_PATCH_KEYS.has(key)) {
      console.warn(`[settingsPatch] unknown key: ${key}`)
    }
  }
  return patch
}

function stringArray(value: unknown, maxItems: number, maxLength = 4096): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.length <= maxLength)
    .slice(0, maxItems)
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  function handle(channel: string, listener: Handler): void {
    ipcMain.handle(channel, (event, ...args) => {
      const frame = event.senderFrame
      if (!frame || event.sender !== getWindow()?.webContents ||
          frame !== event.sender.mainFrame || !isTrustedSenderUrl(frame.url)) {
        throw new Error('Blocked IPC request from an untrusted frame.')
      }
      return listener(event, ...args)
    })
  }

  handle('memory:getLast', () => getLastSnapshot())
  handle('hardware:get', () => getHardwareTelemetry())

  handle('monitor:restart', () => {
    restartMemoryMonitor()
  })

  handle('hardware:stop', () => stopHardwareMonitor())
  handle('processes:list', () => {
    const win = getWindow()
    return win?.isVisible() && !win.isMinimized() ? listProcesses() : []
  })
  handle('processes:stop', () => stopProcesses())
  handle('processes:menu', (_event, pid: number, identity: string) => {
    const win = getWindow()
    if (win) processMenu(win, pid, identity)
  })

  handle('app:check-update', () => checkAppUpdate(getWindow()))
  handle('app:cancel-update', () => cancelAppUpdate())
  handle('rammap:status', () => getRamMapStatus())

  handle('rammap:provision', () => provisionManagedRamMap())
  handle('rammap:check-update', (_event, force?: boolean) => checkRamMapUpdate(force === true))
  handle('rammap:install-update', (_event, version: string) => {
    if (typeof version !== 'string' || !version || version.length > 32) throw new Error('Invalid RAMMap version.')
    return installRamMapUpdate(version)
  })
  handle('rammap:skip-update', (_event, version: string) => {
    if (typeof version !== 'string' || version.length > 32) {
      throw new Error('Invalid RAMMap version.')
    }
    return skipRamMapUpdate(version)
  })

  handle('shadercache:info', (_event, force?: boolean) => getShaderCacheInfo(force === true))
  handle('shadercache:clear', () => clearShaderCache())

  handle('uut:status', () => getUutStatus())
  handle('uut:ip', (_event, ip?: string) => {
    if (ip !== undefined && (typeof ip !== 'string' || ip.length > 253)) {
      throw new Error('Invalid IP lookup value.')
    }
    return lookupUutIp(ip ?? '')
  })
  handle('uut:ping', (_event, host: string, count: number) => {
    if (typeof host !== 'string' || host.length > 253) {
      throw new Error('Invalid ping host.')
    }
    if (typeof count !== 'number' || !Number.isFinite(count)) {
      throw new Error('Invalid ping count.')
    }
    return pingUutHost(host, count)
  })
  handle('uut:system', () => getUutSystemInfo())
  handle('uut:wifi', () => getUutWifi())
  handle('uut:tool', (_event, tool: UutToolId) => {
    if (!['massgrave', 'winutil', 'debloat11', 'debloat10'].includes(tool)) {
      throw new Error('Invalid UUT tool.')
    }
    return runUutTool(tool)
  })
  handle('uut:clear-cache', () => {
    clearUutCache()
  })

  handle('startup:list', (_event, force?: boolean) => listStartup(force === true))
  handle('startup:set-enabled', (_event, id: string, enabled: boolean) => {
    if (typeof id !== 'string' || id.length > 500 || typeof enabled !== 'boolean') {
      throw new Error('Invalid startup entry.')
    }
    return setStartupEnabled(id, enabled)
  })

  handle('network:diagnose', (_event, target?: string) => {
    if (target !== undefined && (typeof target !== 'string' || target.length > 253)) {
      throw new Error('Invalid network target.')
    }
    return runNetworkDiagnostics(target ?? '')
  })
  handle('network:dns', (_event, name: string, type?: string) => {
    if (typeof name !== 'string' || name.length > 253) throw new Error('Invalid DNS name.')
    if (type !== undefined && (typeof type !== 'string' || type.length > 8)) {
      throw new Error('Invalid DNS type.')
    }
    return lookupDns(name, type ?? 'A')
  })
  handle('network:export', (_event, report: NetworkDiagnostics) => {
    if (!report || typeof report !== 'object') throw new Error('Invalid network report.')
    return exportNetworkReport(report)
  })

  handle('storage:scan', () => scanStorage())
  handle('storage:scan-folders', () => scanStorageFolders())
  handle('storage:candidate-files', (_event, id: string) => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid cleanup candidate.')
    return getStorageCandidateFiles(id)
  })
  handle('storage:delete', (_event, ids: unknown) => {
    const clean = stringArray(ids, 32, 80)
    return deleteStorageCandidates(clean)
  })

  handle('filetools:pick', (_event, mode?: 'files' | 'folder') => {
    if (mode !== undefined && mode !== 'files' && mode !== 'folder') {
      throw new Error('Invalid picker mode.')
    }
    return pickFiles(mode ?? 'files')
  })
  handle('filetools:preview-rename', (_event, paths: unknown, options: RenameOptions) => {
    return previewRename(stringArray(paths, 500), options)
  })
  handle('filetools:apply-rename', (_event, items: RenamePreviewItem[]) => {
    if (!Array.isArray(items)) throw new Error('Invalid rename selection.')
    return applyRename(items)
  })
  handle('filetools:undo-rename', () => undoRename())
  handle('filetools:hash', (_event, paths: unknown) => {
    return hashFiles(stringArray(paths, 100))
  })
  handle('filetools:compare', (_event, left: string, right: string) => {
    if (typeof left !== 'string' || typeof right !== 'string') throw new Error('Invalid folder paths.')
    return compareFolders(left, right)
  })
  handle('filetools:duplicates', (_event, root: string) => {
    if (typeof root !== 'string') throw new Error('Invalid folder path.')
    return findDuplicates(root)
  })

  handle('apps:list', (_event, checkUpdates?: boolean, force?: boolean) => {
    return listApps(Boolean(checkUpdates), Boolean(force))
  })
  handle('apps:open-folder', (_event, id: string) => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid app id.')
    return openAppFolder(id)
  })
  handle('apps:uninstall', (_event, id: string) => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid app id.')
    return uninstallApp(id)
  })

  handle('workspaces:list', () => listWorkspaces())
  handle('workspaces:save', (_event, preset: WorkspacePreset) => {
    if (!preset || typeof preset !== 'object') throw new Error('Invalid workspace.')
    return saveWorkspace(preset)
  })
  handle('workspaces:delete', (_event, id: string) => {
    if (typeof id !== 'string' || id.length > 120) throw new Error('Invalid workspace id.')
    return deleteWorkspace(id)
  })
  handle('workspaces:launch', (_event, id: string) => {
    if (typeof id !== 'string' || id.length > 120) throw new Error('Invalid workspace id.')
    return launchWorkspace(id)
  })
  handle('workspaces:pick', (_event, type: WorkspaceItemType) => {
    if (type !== 'app' && type !== 'folder' && type !== 'url') {
      throw new Error('Invalid workspace item type.')
    }
    return pickWorkspaceItem(type)
  })

  handle('shortcuts:open', (_event, id: string) => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid shortcut id.')
    return openShortcut(id)
  })

  handle('action:run', (_event, id: string, options: { dryRun: boolean; acceptEula?: boolean }) => {
    if (typeof id !== 'string' || id.length > 64) {
      throw new Error('Invalid action id.')
    }
    return runAction(id, options)
  })

  handle('settings:get', () => getSettings())

  handle('settings:save', (_event, patch: unknown) => {
    const clean = settingsPatch(patch)
    const next = saveSettings(clean)
    if (typeof clean.refreshMs === 'number') {
      updateRefreshInterval(next.refreshMs)
    }
    if (clean.theme) {
      applyWindowTheme(getWindow(), next.theme)
    }
    return next
  })

  handle('dialog:rammap', async () => {
    const window = getWindow()
    const options: OpenDialogOptions = {
      title: 'Choose RAMMap executable',
      properties: ['openFile'],
      filters: [{ name: 'RAMMap executable', extensions: ['exe'] }]
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  handle('history:get', () => getHistory())
  handle('history:clear', () => {
    clearHistory()
  })

  handle('shell:openExternal', async (_event, url: string) => {
    await openExternalSafe(url)
  })

  handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch
  }))

  handle('app:logs', async () => {
    await shell.openPath(logDir())
  })

  handle('app:renderer-error', (_event, message: unknown) => {
    if (typeof message !== 'string') return
    logError('renderer-ui', message.slice(0, 8000))
  })

  handle('window:minimize', () => {
    getWindow()?.minimize()
  })

  handle('window:toggleMaximize', () => {
    const window = getWindow()
    if (!window) return false
    if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
    return window.isMaximized()
  })

  handle('window:close', () => {
    getWindow()?.close()
  })

  handle('window:isVisible', () => {
    const win = getWindow()
    return !!win?.isVisible() && !win.isMinimized()
  })
  handle('window:isMaximized', () => getWindow()?.isMaximized() ?? false)
}
