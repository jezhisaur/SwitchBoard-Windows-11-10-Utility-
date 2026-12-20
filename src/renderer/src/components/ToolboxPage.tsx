import { useMemo, useState } from 'react'
import { ArrowUpRight, Search, Star, StarOff, Wrench } from 'lucide-react'
import type { Page } from '../lib/navigation'
import type { Settings } from '../../../shared/types'
import { TOOL_CATALOG, findTool, searchTools, type ToolDefinition } from '../lib/toolCatalog'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { ToolEmpty, ToolSection } from './tools/ToolUi'

const TASK_CHIPS = [
  { label: 'Internet broken', query: 'internet broken' },
  { label: 'Startup', query: 'startup' },
  { label: 'Disk space', query: 'disk space' },
  { label: 'Uninstall an app', query: 'uninstall' },
  { label: 'Rename files', query: 'rename' },
  { label: 'Open Settings', query: 'settings' }
]

const GROUPS: Array<ToolDefinition['group'] | 'All'> = [
  'All',
  'Monitor',
  'RAM',
  'Diagnose',
  'Files',
  'System'
]

export function ToolboxPage({
  settings,
  onSave,
  onNavigate
}: {
  settings: Settings
  onSave: (patch: Partial<Settings>) => Promise<void>
  onNavigate: (page: Page) => void
}): JSX.Element {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('All')
  const [busy, setBusy] = useState(false)

  const results = useMemo(() => {
    const matches = searchTools(query)
    return group === 'All' ? matches : matches.filter((tool) => tool.group === group)
  }, [group, query])

  const favourites = settings.favourites
    .map((page) => findTool(page as Page))
    .filter((tool): tool is ToolDefinition => Boolean(tool))

  const toggleFavourite = async (tool: ToolDefinition): Promise<void> => {
    const exists = settings.favourites.includes(tool.page)
    const next = exists
      ? settings.favourites.filter((page) => page !== tool.page)
      : [...settings.favourites, tool.page].slice(-12)
    setBusy(true)
    try {
      await onSave({ favourites: next })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox"
        title="Everything in one place"
        subtitle="Search by the job you are trying to do, pin the tools you use most, and jump straight in."
      />

      <div className="panel rounded-[8px] p-3.5">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" strokeWidth={1.75} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try “internet broken”, “disk space”, “startup”, “rename”…"
            className="h-10 w-full rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] pl-10 pr-3 text-[12.5px] text-ink outline-none placeholder:text-faint focus:border-[var(--line-8)]"
            autoFocus
          />
        </label>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {TASK_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => setQuery(chip.query)}
              className="rounded-full border border-[var(--line-3)] bg-[var(--overlay-1)] px-2.5 py-1 text-[10px] font-medium text-muted transition-colors hover:border-[var(--line-6)] hover:text-ink"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {favourites.length > 0 ? (
        <div className="mt-3">
          <ToolSection title="Pinned" description="Your most-used tools, also available at the top of the sidebar.">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {favourites.map((tool) => (
                <ToolCard
                  key={`pin-${tool.page}`}
                  tool={tool}
                  pinned
                  busy={busy}
                  onOpen={() => onNavigate(tool.page)}
                  onPin={() => void toggleFavourite(tool)}
                />
              ))}
            </div>
          </ToolSection>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {GROUPS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setGroup(item)}
            className={cn(
              'h-7 rounded-md border px-2.5 text-[10.5px] font-medium transition-colors',
              group === item
                ? 'border-[var(--line-8)] bg-[var(--overlay-5)] text-ink'
                : 'border-[var(--line-3)] text-muted hover:border-[var(--line-6)] hover:text-ink'
            )}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {results.length === 0 ? (
          <ToolEmpty
            icon={Wrench}
            title="No tool matches that task"
            detail="Try a broader phrase like network, storage, startup, files or settings."
          />
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {results.map((tool) => (
              <ToolCard
                key={tool.page}
                tool={tool}
                pinned={settings.favourites.includes(tool.page)}
                busy={busy}
                onOpen={() => onNavigate(tool.page)}
                onPin={() => void toggleFavourite(tool)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 text-[10.5px] leading-relaxed text-faint">
        {TOOL_CATALOG.length} tools indexed. Pin up to 12 favourites; the first four appear in the sidebar.
      </div>
    </div>
  )
}

function ToolCard({
  tool,
  pinned,
  busy,
  onOpen,
  onPin
}: {
  tool: ToolDefinition
  pinned: boolean
  busy: boolean
  onOpen: () => void
  onPin: () => void
}): JSX.Element {
  const Icon = tool.icon
  return (
    <div className="group flex items-start gap-2.5 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] p-3 transition-colors hover:border-[var(--line-6)] hover:bg-[var(--overlay-3)]">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
      >
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)]">
          <Icon className="h-4 w-4 text-faint" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-ink">{tool.label}</span>
            <span className="rounded border border-[var(--line-3)] px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-[0.05em] text-faint">
              {tool.group}
            </span>
          </span>
          <span className="mt-0.5 block text-[10.5px] leading-relaxed text-muted">{tool.description}</span>
        </span>
        <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100" />
      </button>
      <Button
        variant="ghost"
        size="sm"
        loading={busy}
        onClick={onPin}
        className={cn('shrink-0 px-1.5', pinned ? 'text-signal' : 'text-faint')}
        title={pinned ? 'Unpin tool' : 'Pin tool'}
      >
        {pinned ? <Star className="h-3.5 w-3.5 fill-current" /> : <StarOff className="h-3.5 w-3.5" />}
      </Button>
    </div>
  )
}
