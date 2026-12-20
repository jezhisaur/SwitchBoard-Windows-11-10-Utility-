import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type {
  ActionRecord,
  ActionResult,
  AppInfo,
  AppManagerData,
  AppActionResult,
  DuplicateScanResult,
  FileHashResult,
  FolderCompareResult,
  HardwareTelemetry,
  MemorySnapshot,
  NetworkDiagnostics,
  NetworkDnsRecord,
  NetworkReportResult,
  PickedPaths,
  ProcessInfo,
  RamMapStatus,
  RamMapUpdateInfo,
  RamMapProvisionResult,
  SwitchboardApi,
  RenameOptions,
  RenamePreview,
  RenamePreviewItem,
  RenameResult,
  Settings,
  ShaderCacheInfo,
  ShaderCacheResult,
  StartupList,
  StartupToggleResult,
  StorageCandidatePreview,
  StorageDeleteResult,
  StorageFolderScan,
  StorageScan,
  UutActionResult,
  UutIpInfo,
  UutPingResult,
  UutStatus,
  UutSystemInfo,
  UutToolId,
  UutWifiNetwork,
  WorkspaceItem,
  WorkspaceItemType,
  WorkspaceLaunchResult,
  WorkspacePreset
} from '../shared/types'

const api = {
  getLastMemory: (): Promise<MemorySnapshot | null> => ipcRenderer.invoke('memory:getLast'),

  getHardwareTelemetry: (): Promise<HardwareTelemetry> =>
    ipcRenderer.invoke('hardware:get'),

  restartMonitor: (): Promise<void> => ipcRenderer.invoke('monitor:restart'),

  onMemory: (callback: (snapshot: MemorySnapshot) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, snapshot: MemorySnapshot): void => callback(snapshot)
    ipcRenderer.on('memory:update', listener)
    return () => ipcRenderer.removeListener('memory:update', listener)
  },

  getProcesses: (): Promise<ProcessInfo[]> => ipcRenderer.invoke('processes:list'),
  stopProcesses: (): Promise<void> => ipcRenderer.invoke('processes:stop'),
  processMenu: (pid: number, identity: string): Promise<void> =>
    ipcRenderer.invoke('processes:menu', pid, identity),
  stopHardware: (): Promise<void> => ipcRenderer.invoke('hardware:stop'),

  getRamMapStatus: (): Promise<RamMapStatus> => ipcRenderer.invoke('rammap:status'),

  provisionManagedRamMap: (): Promise<RamMapProvisionResult> =>
    ipcRenderer.invoke('rammap:provision'),

  checkAppUpdate: (): Promise<string> => ipcRenderer.invoke('app:check-update'),
  cancelAppUpdate: (): Promise<void> => ipcRenderer.invoke('app:cancel-update'),
  onUpdateProgress: (callback: (percent: number) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, percent: number): void => callback(percent)
    ipcRenderer.on('app:update-progress', listener)
    return () => ipcRenderer.removeListener('app:update-progress', listener)
  },
  checkRamMapUpdate: (force?: boolean): Promise<RamMapUpdateInfo> =>
    ipcRenderer.invoke('rammap:check-update', force),

  installRamMapUpdate: (version: string): Promise<RamMapProvisionResult> =>
    ipcRenderer.invoke('rammap:install-update', version),

  skipRamMapUpdate: (version: string): Promise<Settings> =>
    ipcRenderer.invoke('rammap:skip-update', version),

  getShaderCacheInfo: (force?: boolean): Promise<ShaderCacheInfo> =>
    ipcRenderer.invoke('shadercache:info', force),

  clearShaderCache: (): Promise<ShaderCacheResult> => ipcRenderer.invoke('shadercache:clear'),

  getUutStatus: (): Promise<UutStatus> => ipcRenderer.invoke('uut:status'),

  lookupUutIp: (ip?: string): Promise<UutIpInfo> => ipcRenderer.invoke('uut:ip', ip),

  pingUutHost: (host: string, count: number): Promise<UutPingResult> =>
    ipcRenderer.invoke('uut:ping', host, count),

  getUutSystemInfo: (): Promise<UutSystemInfo> => ipcRenderer.invoke('uut:system'),

  getUutWifi: (): Promise<UutWifiNetwork[]> => ipcRenderer.invoke('uut:wifi'),

  runUutTool: (tool: UutToolId): Promise<UutActionResult> =>
    ipcRenderer.invoke('uut:tool', tool),

  clearUutCache: (): Promise<void> => ipcRenderer.invoke('uut:clear-cache'),

  runAction: (id: string, options: { dryRun: boolean; acceptEula?: boolean }): Promise<ActionResult> =>
    ipcRenderer.invoke('action:run', id, options),

  getSettings: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),

  saveSettings: (patch: Partial<Settings>): Promise<Settings> =>
    ipcRenderer.invoke('settings:save', patch),

  chooseRamMap: (): Promise<string | null> => ipcRenderer.invoke('dialog:rammap'),

  getHistory: (): Promise<ActionRecord[]> => ipcRenderer.invoke('history:get'),

  clearHistory: (): Promise<void> => ipcRenderer.invoke('history:clear'),

  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:openExternal', url),

  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:info'),

  openLogs: (): Promise<void> => ipcRenderer.invoke('app:logs'),

  reportRendererError: (message: string): Promise<void> =>
    ipcRenderer.invoke('app:renderer-error', message),

  listStartup: (force?: boolean): Promise<StartupList> =>
    ipcRenderer.invoke('startup:list', force),

  setStartupEnabled: (id: string, enabled: boolean): Promise<StartupToggleResult> =>
    ipcRenderer.invoke('startup:set-enabled', id, enabled),

  runNetworkDiagnostics: (target?: string): Promise<NetworkDiagnostics> =>
    ipcRenderer.invoke('network:diagnose', target),

  lookupDns: (name: string, type?: string): Promise<NetworkDnsRecord> =>
    ipcRenderer.invoke('network:dns', name, type),

  exportNetworkReport: (report: NetworkDiagnostics): Promise<NetworkReportResult> =>
    ipcRenderer.invoke('network:export', report),

  scanStorage: (): Promise<StorageScan> => ipcRenderer.invoke('storage:scan'),

  scanStorageFolders: (): Promise<StorageFolderScan> =>
    ipcRenderer.invoke('storage:scan-folders'),

  getStorageCandidateFiles: (id: string): Promise<StorageCandidatePreview> =>
    ipcRenderer.invoke('storage:candidate-files', id),

  deleteStorageCandidates: (ids: string[]): Promise<StorageDeleteResult> =>
    ipcRenderer.invoke('storage:delete', ids),

  pickFiles: (mode?: 'files' | 'folder'): Promise<PickedPaths> =>
    ipcRenderer.invoke('filetools:pick', mode),

  previewRename: (paths: string[], options: RenameOptions): Promise<RenamePreview> =>
    ipcRenderer.invoke('filetools:preview-rename', paths, options),

  applyRename: (items: RenamePreviewItem[]): Promise<RenameResult> =>
    ipcRenderer.invoke('filetools:apply-rename', items),

  undoRename: (): Promise<RenameResult> => ipcRenderer.invoke('filetools:undo-rename'),

  hashFiles: (paths: string[]): Promise<FileHashResult[]> =>
    ipcRenderer.invoke('filetools:hash', paths),

  compareFolders: (left: string, right: string): Promise<FolderCompareResult> =>
    ipcRenderer.invoke('filetools:compare', left, right),

  findDuplicates: (root: string): Promise<DuplicateScanResult> =>
    ipcRenderer.invoke('filetools:duplicates', root),

  listApps: (checkUpdates?: boolean, force?: boolean): Promise<AppManagerData> =>
    ipcRenderer.invoke('apps:list', checkUpdates, force),

  openAppFolder: (id: string): Promise<AppActionResult> =>
    ipcRenderer.invoke('apps:open-folder', id),

  uninstallApp: (id: string): Promise<AppActionResult> => ipcRenderer.invoke('apps:uninstall', id),

  listWorkspaces: (): Promise<WorkspacePreset[]> => ipcRenderer.invoke('workspaces:list'),

  saveWorkspace: (preset: WorkspacePreset): Promise<WorkspacePreset[]> =>
    ipcRenderer.invoke('workspaces:save', preset),

  deleteWorkspace: (id: string): Promise<WorkspacePreset[]> =>
    ipcRenderer.invoke('workspaces:delete', id),

  launchWorkspace: (id: string): Promise<WorkspaceLaunchResult> =>
    ipcRenderer.invoke('workspaces:launch', id),

  pickWorkspaceItem: (type: WorkspaceItemType): Promise<WorkspaceItem | null> =>
    ipcRenderer.invoke('workspaces:pick', type),

  openShortcut: (id: string): Promise<AppActionResult> =>
    ipcRenderer.invoke('shortcuts:open', id),

  window: {
    minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:toggleMaximize'),
    close: (): Promise<void> => ipcRenderer.invoke('window:close'),
    isVisible: (): Promise<boolean> => ipcRenderer.invoke('window:isVisible'),
    isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
    onMaximized: (callback: (maximized: boolean) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, maximized: boolean): void => callback(maximized)
      ipcRenderer.on('window:maximized', listener)
      return () => ipcRenderer.removeListener('window:maximized', listener)
    },
    onMinimized: (callback: (minimized: boolean) => void): (() => void) => {
      const listener = (_event: IpcRendererEvent, minimized: boolean): void => callback(minimized)
      ipcRenderer.on('window:minimized', listener)
      return () => ipcRenderer.removeListener('window:minimized', listener)
    }
  }
} satisfies SwitchboardApi

contextBridge.exposeInMainWorld('api', api)
