import {
  AppWindow,
  Files,
  HardDrive,
  History,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  Network,
  Package,
  Rocket,
  Search,
  Settings,
  MonitorCog,
  Sparkles,
  Wrench,
  Zap
} from 'lucide-react'
import type { Page } from './navigation'

export interface ToolDefinition {
  page: Page
  label: string
  description: string
  keywords: string[]
  group: 'Monitor' | 'RAM' | 'Diagnose' | 'Files' | 'System'
  icon: typeof LayoutDashboard
}

export const TOOL_CATALOG: ToolDefinition[] = [
  {
    page: 'dashboard',
    label: 'Overview',
    description: 'Live memory telemetry, pressure and quick actions.',
    keywords: ['memory', 'ram', 'usage', 'dashboard', 'performance'],
    group: 'Monitor',
    icon: LayoutDashboard
  },
  {
    page: 'actions',
    label: 'RAMMap',
    description: 'Empty standby lists, trim working sets and reclaim RAM.',
    keywords: ['free memory', 'ram', 'standby', 'working set', 'optimize', 'rammap'],
    group: 'RAM',
    icon: Wrench
  },
  {
    page: 'processes',
    label: 'Processes',
    description: 'Find the largest working sets and memory-heavy apps.',
    keywords: ['process', 'memory', 'task', 'app', 'working set'],
    group: 'Monitor',
    icon: ListOrdered
  },
  {
    page: 'shaders',
    label: 'Shader cache',
    description: 'Preview and deep-clean detected GPU and DirectX shader caches.',
    keywords: ['gpu', 'shader', 'amd', 'intel', 'nvidia', 'directx', 'cache', 'cleanup'],
    group: 'RAM',
    icon: Sparkles
  },
  {
    page: 'startup',
    label: 'Startup manager',
    description: 'Audit startup entries, signatures and disable or restore them.',
    keywords: ['startup', 'boot', 'login', 'autorun', 'signature', 'disable'],
    group: 'System',
    icon: Rocket
  },
  {
    page: 'network',
    label: 'Network diagnostics',
    description: 'Gateway, internet and DNS checks, packet loss, traceroute and reports.',
    keywords: ['internet broken', 'network', 'ping', 'dns', 'gateway', 'packet loss', 'traceroute', 'wifi'],
    group: 'Diagnose',
    icon: Network
  },
  {
    page: 'storage',
    label: 'Storage explorer',
    description: 'Find large folders and preview exactly what cleanup will delete.',
    keywords: ['disk space', 'storage', 'cleanup', 'temp', 'large folders', 'space'],
    group: 'Files',
    icon: HardDrive
  },
  {
    page: 'shortcuts',
    label: 'Windows shortcuts',
    description: 'Search and open Settings pages, admin tools and troubleshooters.',
    keywords: ['settings', 'control panel', 'admin', 'troubleshoot', 'device manager', 'services', 'remote desktop', 'rdp'],
    group: 'System',
    icon: AppWindow
  },
  {
    page: 'files',
    label: 'File toolkit',
    description: 'Bulk rename with undo, hashes, folder comparison and duplicate finding.',
    keywords: ['rename', 'hash', 'sha256', 'compare', 'duplicate', 'files'],
    group: 'Files',
    icon: Files
  },
  {
    page: 'apps',
    label: 'App manager',
    description: 'Search installed apps, open folders, uninstall and check winget updates.',
    keywords: ['apps', 'programs', 'uninstall', 'installed', 'updates', 'winget'],
    group: 'System',
    icon: Package
  },
  {
    page: 'workspaces',
    label: 'Workspace presets',
    description: 'Open a chosen set of apps, folders and websites for a task.',
    keywords: ['workspace', 'gaming', 'coding', 'work', 'launch', 'preset'],
    group: 'System',
    icon: LayoutGrid
  },
  {
    page: 'history',
    label: 'History',
    description: 'Review previous RAMMap actions and results.',
    keywords: ['history', 'log', 'actions', 'audit'],
    group: 'System',
    icon: History
  },
  {
    page: 'settings',
    label: 'Settings',
    description: 'RAMMap engine, monitoring, appearance and about.',
    keywords: ['settings', 'theme', 'appearance', 'rammap', 'interval'],
    group: 'System',
    icon: Settings
  },
  {
    page: 'activation',
    label: 'Windows activation',
    description: 'Massgrave activation, WinUtil, Win11Debloat and Win10Debloat launchers.',
    keywords: ['activation', 'massgrave', 'winutil', 'debloat', 'windows', 'launcher'],
    group: 'System',
    icon: Zap
  },
  {
    page: 'system',
    label: 'System information',
    description: 'View Windows, CPU, memory, graphics, disks and IP addresses.',
    keywords: ['hardware', 'specs', 'cpu', 'gpu', 'ram', 'storage', 'windows', 'network'],
    group: 'System',
    icon: MonitorCog
  }
]

export const TOOLBOX_ICON = Search

const byPage = new Map(TOOL_CATALOG.map(tool => [tool.page, tool]))
const searchText = TOOL_CATALOG.map(tool =>
  [tool.label, tool.description, tool.group, ...tool.keywords].join(' ').toLowerCase()
)

export function findTool(page: Page): ToolDefinition | undefined {
  return byPage.get(page)
}

export function searchTools(query: string): ToolDefinition[] {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
  if (tokens.length === 0) return TOOL_CATALOG
  return TOOL_CATALOG.filter((_, index) => tokens.every(token => searchText[index].includes(token)))
}
