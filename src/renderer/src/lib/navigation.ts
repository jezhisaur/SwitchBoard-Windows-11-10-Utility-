export type Page =
  | 'dashboard'
  | 'actions'
  | 'processes'
  | 'shaders'
  | 'toolbox'
  | 'startup'
  | 'network'
  | 'storage'
  | 'shortcuts'
  | 'files'
  | 'apps'
  | 'workspaces'
  | 'activation'
  | 'system'
  | 'history'
  | 'settings'

export const PAGE_TITLES: Record<Page, string> = {
  dashboard: 'Dashboard',
  actions: 'RAMMap',
  processes: 'Processes',
  shaders: 'Shader cache',
  toolbox: 'Toolbox',
  startup: 'Startup manager',
  network: 'Network diagnostics',
  storage: 'Storage explorer',
  shortcuts: 'Windows shortcuts',
  files: 'File toolkit',
  apps: 'App manager',
  workspaces: 'Workspace presets',
  activation: 'Windows activation',
  system: 'System information',
  history: 'History',
  settings: 'Settings'
}
