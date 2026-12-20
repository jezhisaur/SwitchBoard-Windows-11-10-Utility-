import { memo } from 'react'
import {
  AlertTriangle,
  AppWindow,
  ExternalLink,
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
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
  Zap
} from 'lucide-react'
import type { RamMapStatus } from '../../../shared/types'
import type { Page } from '../lib/navigation'
import { findTool } from '../lib/toolCatalog'
import { cn } from '../lib/cn'

interface NavItemConfig {
  id: Page
  label: string
  icon: typeof LayoutDashboard
}

const MONITOR: NavItemConfig[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'processes', label: 'Processes', icon: ListOrdered }
]

const TOOLBOX: NavItemConfig[] = [
  { id: 'toolbox', label: 'Toolbox', icon: Search },
  { id: 'startup', label: 'Startup', icon: Rocket },
  { id: 'network', label: 'Network', icon: Network },
  { id: 'storage', label: 'Storage', icon: HardDrive }
]

const UTILITIES: NavItemConfig[] = [
  { id: 'shortcuts', label: 'Shortcuts', icon: AppWindow },
  { id: 'files', label: 'File toolkit', icon: Files },
  { id: 'apps', label: 'Apps', icon: Package },
  { id: 'workspaces', label: 'Workspaces', icon: LayoutGrid }
]

const RAM: NavItemConfig[] = [
  { id: 'actions', label: 'RAMMap', icon: Wrench },
  { id: 'shaders', label: 'Shader cache', icon: Sparkles }
]

const SYSTEM: NavItemConfig[] = [
  { id: 'activation', label: 'Activation', icon: Zap },
  { id: 'system', label: 'System information', icon: MonitorCog },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings }
]

function SidebarImpl({
  page,
  onNavigate,
  status,
  favourites
}: {
  page: Page
  onNavigate: (page: Page) => void
  status: RamMapStatus | null
  favourites: string[]
}): JSX.Element {
  const pinned = favourites
    .map((id) => findTool(id as Page))
    .filter((tool): tool is NonNullable<typeof tool> => Boolean(tool))
    .slice(0, 4)

  return (
    <aside className="relative z-20 flex w-[208px] shrink-0 flex-col border-r border-[var(--line-2)] bg-[var(--chrome)]">
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-3 scroll-thin" aria-label="Main navigation">
        <SectionLabel first>Monitor</SectionLabel>
        <NavGroup items={MONITOR} page={page} onNavigate={onNavigate} />

        {pinned.length > 0 ? (
          <>
            <SectionLabel>Pinned</SectionLabel>
            <div className="space-y-[2px]">
              {pinned.map((tool) => (
                <NavItem
                  key={`pin-${tool.page}`}
                  item={{ id: tool.page, label: tool.label, icon: tool.icon }}
                  active={page === tool.page}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </>
        ) : null}

        <SectionLabel>Toolbox</SectionLabel>
        <NavGroup items={TOOLBOX} page={page} onNavigate={onNavigate} />

        <SectionLabel>Utilities</SectionLabel>
        <NavGroup items={UTILITIES} page={page} onNavigate={onNavigate} />

        <SectionLabel>RAM</SectionLabel>
        <NavGroup items={RAM} page={page} onNavigate={onNavigate} />

        <SectionLabel>System</SectionLabel>
        <NavGroup items={SYSTEM} page={page} onNavigate={onNavigate} />
      </nav>

      <div className="border-t border-[var(--line-2)] p-3">
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className={cn(
            'w-full rounded-md border px-3 py-2.5 text-left transition-colors',
            status?.valid
              ? 'border-[var(--line-3)] bg-[var(--overlay-2)] hover:border-[var(--line-7)]'
              : 'border-amber/25 bg-amber/[0.06] hover:border-amber/40'
          )}
        >
          <div className="flex items-center gap-2">
            {status?.valid ? (
              <ShieldCheck className="h-3.5 w-3.5 text-signal" strokeWidth={1.75} />
            ) : status?.exists ? (
              <AlertTriangle className="h-3.5 w-3.5 text-amber" strokeWidth={1.75} />
            ) : (
              <XCircle className="h-3.5 w-3.5 text-rose" strokeWidth={1.75} />
            )}
            <span className="text-[11px] font-semibold text-ink">
              {status?.valid ? 'RAMMap verified' : 'RAMMap setup required'}
            </span>
          </div>
          <p className="tabular mt-1 truncate font-mono text-[10px] text-faint">
            {status?.valid
              ? `v${status.version || '—'} · Microsoft signed`
              : 'Select executable in Settings'}
          </p>
        </button>

        <div className="mt-3 flex items-center justify-between px-1">
          <span className="tabular font-mono text-[10px] text-faint">Stable Release</span>
          <button
            type="button"
            onClick={() =>
              void window.api.openExternal(
                'https://learn.microsoft.com/sysinternals/downloads/rammap'
              )
            }
            className="flex items-center gap-1 text-[10px] font-medium text-faint transition-colors hover:text-muted"
          >
            Sysinternals
            <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  )
}

function SectionLabel({ children, first = false }: { children: string; first?: boolean }): JSX.Element {
  return (
    <p
      className={cn(
        'px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-faint',
        first ? 'pt-2' : 'pt-4'
      )}
    >
      {children}
    </p>
  )
}

function NavGroup({
  items,
  page,
  onNavigate
}: {
  items: NavItemConfig[]
  page: Page
  onNavigate: (page: Page) => void
}): JSX.Element {
  return (
    <div className="space-y-[2px]">
      {items.map((item) => (
        <NavItem key={item.id} item={item} active={page === item.id} onNavigate={onNavigate} />
      ))}
    </div>
  )
}

function NavItem({
  item,
  active,
  onNavigate
}: {
  item: NavItemConfig
  active: boolean
  onNavigate: (page: Page) => void
}): JSX.Element {
  const Icon = item.icon
  return (
    <button
      key={item.id}
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={() => onNavigate(item.id)}
      className={cn(
        'relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-left text-[12.5px] font-medium transition-colors',
        active ? 'bg-[var(--overlay-6)] text-ink' : 'text-muted hover:bg-[var(--overlay-4)] hover:text-ink'
      )}
    >
      {active ? (
        <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-ink" aria-hidden="true" />
      ) : null}
      <Icon
        className={cn('h-4 w-4', active ? 'text-ink' : 'text-faint')}
        strokeWidth={1.75}
      />
      {item.label}
    </button>
  )
}

export const Sidebar = memo(SidebarImpl)
