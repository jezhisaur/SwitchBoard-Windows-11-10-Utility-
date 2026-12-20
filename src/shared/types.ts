export interface MemorySnapshot {
  total: number
  available: number
  used: number
  usedPercent: number
  cache: number
  standby: number
  standbyNormal: number
  standbyReserve: number
  standbyCore: number
  committed: number
  commitLimit: number
  commitPercent: number
  modified: number
  freeZero: number
  osCaption: string
  osVersion: string
  osBuild: string
  hostname: string
  timestamp: number
  error?: string
}

export interface ProcessInfo {
  identity: string
  name: string
  pid: number
  memory: number
  cpu?: number | null
}

export type Risk = 'safe' | 'advanced' | 'disruptive'

export interface RamAction {
  id: string
  title: string
  short: string
  description: string
  warning: string
  switch: string
  risk: Risk
  icon: string
  accent: 'emerald' | 'cyan' | 'amber' | 'rose'
}

export type ActionStatus = 'success' | 'error' | 'cancelled' | 'dry-run'

export interface ActionRecord {
  id: string
  actionId: string
  actionTitle: string
  timestamp: number
  status: ActionStatus
  exitCode?: number | null
  durationMs: number
  beforeUsed?: number
  afterUsed?: number
  freed?: number
  message?: string
  dryRun?: boolean
}

export type Theme = 'standard' | 'light' | 'dark' | 'acrylic'

export interface Settings {
  rammapPath: string
  refreshMs: number
  scanBudgetMs?: number
  dryRun: boolean
  autoCheckUpdates: boolean
  hardwareAcceleration: boolean
  eulaAccepted: boolean
  rammapSkippedVersion: string
  theme: Theme
  favourites: string[]
  shortcutFavourites: string[]
}

export type RamMapSource = 'custom' | 'managed' | 'path' | 'none'

export interface RamMapStatus {
  path: string
  exists: boolean
  valid: boolean
  version?: string
  subject?: string
  eulaAccepted: boolean
  source: RamMapSource
  error?: string
}

export interface RamMapUpdateInfo {
  available: boolean
  currentVersion?: string
  latestVersion?: string
  currentSource?: RamMapSource
  error?: string
}

export interface RamMapProvisionResult {
  ok: boolean
  status?: RamMapStatus
  message: string
}

export type ShaderCacheSource = 'amd' | 'intel' | 'nvidia' | 'directx' | 'store' | 'system'

export interface ShaderCachePath {
  path: string
  label: string
  source: ShaderCacheSource
  exists: boolean
  bytes: number
  files: number
}

export interface ShaderCacheInfo {
  paths: ShaderCachePath[]
  totalBytes: number
  totalFiles: number
  gameProcess: string | null
  error?: string
}

export interface ShaderCacheResult {
  ok: boolean
  freedBytes: number
  removed: number
  skipped: number
  message: string
}

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
}

export type UutToolId = 'massgrave' | 'winutil' | 'debloat11' | 'debloat10'

export interface UutStatus {
  online: boolean
  version: string
  message?: string
}

export interface UutIpInfo {
  ip: string
  city: string
  region: string
  country: string
  isp: string
  postal: string
  latitude: number | null
  longitude: number | null
  timezone: string
  currentTime: string
  cached: boolean
}

export interface UutPingResult {
  host: string
  sent: number
  received: number
  lost: number
  avgMs: number | null
  minMs: number | null
  maxMs: number | null
  lastMs: number | null
  output: string
}

export interface UutSystemInfo {
  osName: string
  osVersion: string
  build: string
  systemType: string
  cpu: string
  gpus: string[]
  disks: Array<{ model: string; size: number }>
  totalMemory: number
  ipv4: string[]
  ipv6: string[]
}

export interface UutWifiNetwork {
  name: string
  password: string | null
  error?: string
}

export interface UutActionResult {
  ok: boolean
  message: string
}

export interface ActionResult {
  ok: boolean
  status: ActionStatus
  exitCode?: number | null
  durationMs: number
  before?: MemorySnapshot
  after?: MemorySnapshot
  message?: string
  dryRun?: boolean
}

export interface CpuTelemetry {
  name: string
  temperatureC: number | null
  clockSource?: string
  currentClockMhz: number | null
  maxClockMhz: number | null
  loadPercent: number | null
}

export interface GpuTelemetry {
  name: string
  temperatureC: number | null
  coreClockMhz: number | null
  memoryClockMhz: number | null
  utilizationPercent: number | null
  memoryUsedMb: number | null
  memoryTotalMb: number | null
  sharedMemoryUsedMb?: number | null
  sharedMemoryLimitMb?: number | null
}

export interface HardwareTelemetry {
  cpu: CpuTelemetry
  gpus: GpuTelemetry[]
  capturedAt: number
  sources: string[]
  error?: string
}

export type StartupScope = 'user' | 'system'
export type StartupSource = 'registry' | 'startup-folder' | 'scheduled-task'
export type SignatureStatus = 'valid' | 'invalid' | 'unsigned' | 'unknown'

export interface StartupEntry {
  id: string
  name: string
  command: string
  executable: string | null
  fileName?: string
  publisher: string
  scope: StartupScope
  source: StartupSource
  location: string
  enabled: boolean
  signature: SignatureStatus
  signatureSubject: string
}

export interface StartupList {
  entries: StartupEntry[]
  error?: string
}

export interface StartupToggleResult {
  ok: boolean
  message: string
  entries: StartupEntry[]
}

export interface NetworkPingSample {
  seq: number
  ms: number | null
}

export interface NetworkCheck {
  id: 'gateway' | 'internet' | 'dns' | 'target'
  label: string
  target: string
  samples: NetworkPingSample[]
  sent: number
  received: number
  lossPercent: number
  minMs: number | null
  avgMs: number | null
  maxMs: number | null
  ok: boolean
  message?: string
}

export interface TraceHop {
  hop: number
  host: string
  rttMs: number[]
}

export interface NetworkDnsRecord {
  name: string
  type: string
  records: string[]
  durationMs: number
  server: string
}

export interface NetworkDiagnostics {
  generatedAt: number
  hostname: string
  gateway: string | null
  dnsServers: string[]
  checks: NetworkCheck[]
  trace: TraceHop[]
  traceOutput: string
  target: string
  dns: NetworkDnsRecord[]
  error?: string
}

export interface NetworkReportResult {
  ok: boolean
  message: string
  path?: string
}

export interface StorageFolder {
  path: string
  bytes: number
  files: number
}

export interface StorageCandidate {
  id: string
  label: string
  path: string
  kind: 'temp' | 'cache' | 'logs' | 'recycle'
  description: string
  bytes: number
  files: number
}

export interface StorageScan {
  scannedAt: number
  roots: string[]
  folders: StorageFolder[]
  candidates: StorageCandidate[]
  totalCandidateBytes: number
  totalCandidateFiles: number
  errors: string[]
}

export interface StorageFolderScan {
  folders: StorageFolder[]
  errors: string[]
}

export interface StorageCandidateFile {
  path: string
  bytes: number
  mtimeMs: number
}

export interface StorageCandidatePreview {
  id: string
  files: StorageCandidateFile[]
  truncated: boolean
}

export interface StorageDeleteResult {
  ok: boolean
  removedBytes: number
  removedFiles: number
  skipped: number
  message: string
}

export interface RenameOptions {
  prefix: string
  suffix: string
  find: string
  replace: string
  numbering: boolean
  startAt: number
  digits: number
}

export interface RenamePreviewItem {
  oldPath: string
  newPath: string
  conflict: boolean
  error?: string
}

export interface RenamePreview {
  items: RenamePreviewItem[]
  canApply: boolean
  summary: string
}

export interface RenameResult {
  ok: boolean
  renamed: number
  message: string
  undoAvailable: boolean
}

export interface FileHashResult {
  path: string
  bytes: number
  sha256: string
  error?: string
}

export interface FolderCompareEntry {
  relativePath: string
  kind: 'added' | 'removed' | 'changed' | 'same' | 'unknown'
  leftBytes?: number
  rightBytes?: number
}

export interface FolderCompareResult {
  left: string
  right: string
  added: number
  removed: number
  changed: number
  same: number
  unknown: number
  truncated: boolean
  entries: FolderCompareEntry[]
}

export interface DuplicateGroup {
  hash: string
  bytes: number
  files: string[]
}

export interface DuplicateScanResult {
  root: string
  scanned: number
  groups: DuplicateGroup[]
  wastedBytes: number
  truncated: boolean
}

export interface PickedPaths {
  paths: string[]
}

export interface InstalledApp {
  id: string
  name: string
  version: string
  publisher: string
  installLocation: string
  uninstallString: string
  quietUninstallString: string
  scope: 'user' | 'system'
  update?: string
}

export interface WingetUpdate {
  name: string
  id: string
  currentVersion: string
  availableVersion: string
  source: string
}

export interface AppManagerData {
  apps: InstalledApp[]
  updates: WingetUpdate[]
  wingetAvailable: boolean
  errors: string[]
}

export interface AppActionResult {
  ok: boolean
  message: string
}

export type WorkspaceItemType = 'app' | 'folder' | 'url'

export interface WorkspaceItem {
  id: string
  type: WorkspaceItemType
  label: string
  target: string
  args: string
}

export interface WorkspacePreset {
  id: string
  name: string
  description: string
  accent: 'emerald' | 'cyan' | 'amber' | 'rose'
  items: WorkspaceItem[]
  builtIn?: boolean
}

export interface WorkspaceLaunchResult {
  ok: boolean
  opened: number
  failed: string[]
}

export interface SwitchboardApi {
  getLastMemory(): Promise<MemorySnapshot | null>
  onMemory(cb: (snapshot: MemorySnapshot) => void): () => void
  restartMonitor(): Promise<void>
  stopHardware(): Promise<void>
  stopProcesses(): Promise<void>
  processMenu(pid: number, identity: string): Promise<void>
  getProcesses(): Promise<ProcessInfo[]>
  getRamMapStatus(): Promise<RamMapStatus>
  provisionManagedRamMap(): Promise<RamMapProvisionResult>
  checkAppUpdate(): Promise<string>
  cancelAppUpdate(): Promise<void>
  onUpdateProgress(callback: (percent: number) => void): () => void
  checkRamMapUpdate(force?: boolean): Promise<RamMapUpdateInfo>
  installRamMapUpdate(version: string): Promise<RamMapProvisionResult>
  skipRamMapUpdate(version: string): Promise<Settings>
  getShaderCacheInfo(force?: boolean): Promise<ShaderCacheInfo>
  clearShaderCache(): Promise<ShaderCacheResult>
  getUutStatus(): Promise<UutStatus>
  lookupUutIp(ip?: string): Promise<UutIpInfo>
  pingUutHost(host: string, count: number): Promise<UutPingResult>
  getUutSystemInfo(): Promise<UutSystemInfo>
  getUutWifi(): Promise<UutWifiNetwork[]>
  runUutTool(tool: UutToolId): Promise<UutActionResult>
  clearUutCache(): Promise<void>
  runAction(id: string, options: { dryRun: boolean; acceptEula?: boolean }): Promise<ActionResult>
  getSettings(): Promise<Settings>
  saveSettings(patch: Partial<Settings>): Promise<Settings>
  chooseRamMap(): Promise<string | null>
  getHistory(): Promise<ActionRecord[]>
  clearHistory(): Promise<void>
  openExternal(url: string): Promise<void>
  getAppInfo(): Promise<AppInfo>
  openLogs(): Promise<void>
  reportRendererError(message: string): Promise<void>
  getHardwareTelemetry(): Promise<HardwareTelemetry>
  listStartup(force?: boolean): Promise<StartupList>
  setStartupEnabled(id: string, enabled: boolean): Promise<StartupToggleResult>
  runNetworkDiagnostics(target?: string): Promise<NetworkDiagnostics>
  lookupDns(name: string, type?: string): Promise<NetworkDnsRecord>
  exportNetworkReport(report: NetworkDiagnostics): Promise<NetworkReportResult>
  scanStorage(): Promise<StorageScan>
  scanStorageFolders(): Promise<StorageFolderScan>
  getStorageCandidateFiles(id: string): Promise<StorageCandidatePreview>
  deleteStorageCandidates(ids: string[]): Promise<StorageDeleteResult>
  pickFiles(mode?: 'files' | 'folder'): Promise<PickedPaths>
  previewRename(paths: string[], options: RenameOptions): Promise<RenamePreview>
  applyRename(items: RenamePreviewItem[]): Promise<RenameResult>
  undoRename(): Promise<RenameResult>
  hashFiles(paths: string[]): Promise<FileHashResult[]>
  compareFolders(left: string, right: string): Promise<FolderCompareResult>
  findDuplicates(root: string): Promise<DuplicateScanResult>
  listApps(checkUpdates?: boolean, force?: boolean): Promise<AppManagerData>
  openAppFolder(id: string): Promise<AppActionResult>
  uninstallApp(id: string): Promise<AppActionResult>
  listWorkspaces(): Promise<WorkspacePreset[]>
  saveWorkspace(preset: WorkspacePreset): Promise<WorkspacePreset[]>
  deleteWorkspace(id: string): Promise<WorkspacePreset[]>
  launchWorkspace(id: string): Promise<WorkspaceLaunchResult>
  pickWorkspaceItem(type: WorkspaceItemType): Promise<WorkspaceItem | null>
  openShortcut(id: string): Promise<AppActionResult>
  window: {
    minimize(): Promise<void>
    toggleMaximize(): Promise<boolean>
    close(): Promise<void>
    isVisible(): Promise<boolean>
    isMaximized(): Promise<boolean>
    onMaximized(cb: (maximized: boolean) => void): () => void
    onMinimized(cb: (minimized: boolean) => void): () => void
  }
}
