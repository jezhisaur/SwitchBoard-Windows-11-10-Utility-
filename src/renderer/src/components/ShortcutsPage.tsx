import { memo, useMemo, useState } from 'react'
import {
  AppWindow,
  FolderOpen,
  MonitorCog,
  Network,
  Search,
  Shield,
  SlidersHorizontal,
  Star,
  Wrench
} from 'lucide-react'
import type { Settings } from '../../../shared/types'
import { WINDOWS_SHORTCUTS, type WindowsShortcut } from '../../../shared/shortcuts'
import { useProgress } from '../lib/progress'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { ToolEmpty, ToolSection } from './tools/ToolUi'

const shortcutsById = new Map(WINDOWS_SHORTCUTS.map(item => [item.id, item]))
const searchText = WINDOWS_SHORTCUTS.map(item =>
  [item.label, item.description, item.category, ...item.keywords].join(' ').toLowerCase()
)
const CATEGORIES = [
  'All',
  'Favourites',
  'Settings',
  'System tools',
  'Network',
  'Troubleshooting',
  'Storage',
  'Security',
  'Folders'
] as const

const SHORTCUT_CATEGORIES: WindowsShortcut['category'][] = [
  'Settings',
  'System tools',
  'Network',
  'Troubleshooting',
  'Storage',
  'Security',
  'Folders'
]

const CATEGORY_ICONS: Record<WindowsShortcut['category'], typeof AppWindow> = {
  Settings: SlidersHorizontal,
  'System tools': Wrench,
  Network,
  Troubleshooting: MonitorCog,
  Storage: FolderOpen,
  Security: Shield,
  Folders: FolderOpen
}

function ShortcutsPageImpl({
  settings,
  onSave
}: {
  settings: Settings
  onSave: (patch: Partial<Settings>) => Promise<void>
}): JSX.Element {
  const progress = useProgress()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All')
  const [busyId, setBusyId] = useState('')
  const [message, setMessage] = useState('')
  const [savingFavourite, setSavingFavourite] = useState('')

  const favourites = settings.shortcutFavourites
  const favouriteSet = useMemo(() => new Set(favourites), [favourites])

  const visible = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
    return WINDOWS_SHORTCUTS.filter((shortcut, index) => {
      if (category === 'Favourites') {
        if (!favouriteSet.has(shortcut.id)) return false
      } else if (category !== 'All' && shortcut.category !== category) {
        return false
      }
      if (tokens.length === 0) return true
      const haystack = searchText[index]
      return tokens.every((token) => haystack.includes(token))
    })
  }, [category, favouriteSet, query])

  const favouriteShortcuts = useMemo(
    () =>
      favourites
        .map((id) => shortcutsById.get(id))
        .filter((shortcut): shortcut is WindowsShortcut => Boolean(shortcut)),
    [favourites]
  )

  const open = async (shortcut: WindowsShortcut): Promise<void> => {
    const taskId = progress.start(`Opening ${shortcut.label}…`)
    setBusyId(shortcut.id)
    setMessage('')
    try {
      const result = await window.api.openShortcut(shortcut.id)
      if (!result.ok) setMessage(result.message)
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not open that tool.')
    } finally {
      setBusyId('')
      progress.finish(taskId)
    }
  }

  const toggleFavourite = async (shortcut: WindowsShortcut): Promise<void> => {
    setSavingFavourite(shortcut.id)
    setMessage('')
    const next = favouriteSet.has(shortcut.id)
      ? favourites.filter((id) => id !== shortcut.id)
      : [...favourites, shortcut.id].slice(-32)
    try {
      await onSave({ shortcutFavourites: next })
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not save favourites.')
    } finally {
      setSavingFavourite('')
    }
  }

  const groups = useMemo(() => {
    const buckets = new Map(SHORTCUT_CATEGORIES.map(category => [category, [] as WindowsShortcut[]]))
    for (const shortcut of visible) buckets.get(shortcut.category)?.push(shortcut)
    return [...buckets].filter(([, items]) => items.length > 0)
  }, [visible])

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · System"
        title="Windows shortcuts"
        subtitle="Search Settings pages, administrative consoles and troubleshooters by what you are trying to fix. Star the ones you use most."
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" strokeWidth={1.75} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try “internet broken”, “remote desktop”, “disk space”…"
            className="h-9 w-full rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] pl-9 pr-3 text-[12px] text-ink outline-none placeholder:text-faint focus:border-[var(--line-8)]"
          />
        </label>
        {CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setCategory(item)}
            className={cn(
              'h-8 rounded-md border px-2.5 text-[10.5px] font-medium transition-colors',
              category === item
                ? 'border-[var(--line-8)] bg-[var(--overlay-5)] text-ink'
                : 'border-[var(--line-3)] text-muted hover:border-[var(--line-6)] hover:text-ink'
            )}
          >
            {item}
          </button>
        ))}
      </div>

      {message ? (
        <div className="mb-3 rounded-md border border-rose/30 bg-rose/[0.05] px-3.5 py-2.5 text-[11px] text-rose">
          {message}
        </div>
      ) : null}

      {category === 'All' && favouriteShortcuts.length > 0 ? (
        <div className="mb-3">
          <ToolSection title="Favourite shortcuts" description="Pinned for quick access.">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {favouriteShortcuts.map((shortcut) => (
                <ShortcutCard
                  key={`fav-${shortcut.id}`}
                  shortcut={shortcut}
                  favourite
                  busy={busyId === shortcut.id}
                  saving={savingFavourite === shortcut.id}
                  onOpen={() => void open(shortcut)}
                  onFavourite={() => void toggleFavourite(shortcut)}
                />
              ))}
            </div>
          </ToolSection>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <ToolEmpty
          icon={Search}
          title={category === 'Favourites' ? 'No favourite shortcuts yet' : 'No matching shortcuts'}
          detail={
            category === 'Favourites'
              ? 'Star shortcuts in the list to pin them here.'
              : 'Try a broader term such as network, disk, device, services or update.'
          }
        />
      ) : (
        <div className="space-y-3">
          {groups.map(([group, items]) => {
            return (
              <ToolSection key={group} title={group} description={`${items.length} shortcut${items.length === 1 ? '' : 's'}`}>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {items.map((shortcut) => (
                    <ShortcutCard
                      key={shortcut.id}
                      shortcut={shortcut}
                      favourite={favouriteSet.has(shortcut.id)}
                      busy={busyId === shortcut.id}
                      saving={savingFavourite === shortcut.id}
                      onOpen={() => void open(shortcut)}
                      onFavourite={() => void toggleFavourite(shortcut)}
                    />
                  ))}
                </div>
              </ToolSection>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ShortcutCard({
  shortcut,
  favourite,
  busy,
  saving,
  onOpen,
  onFavourite
}: {
  shortcut: WindowsShortcut
  favourite: boolean
  busy: boolean
  saving: boolean
  onOpen: () => void
  onFavourite: () => void
}): JSX.Element {
  const Icon = CATEGORY_ICONS[shortcut.category]
  return (
    <div className="group flex items-start gap-2 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5 transition-colors hover:border-[var(--line-6)] hover:bg-[var(--overlay-3)]">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
      >
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)]">
          <Icon className="h-3.5 w-3.5 text-faint" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-medium text-ink">{shortcut.label}</span>
          <span className="mt-0.5 block text-[10.5px] leading-relaxed text-muted">
            {shortcut.description}
          </span>
        </span>
        <span className="shrink-0 rounded-md px-2 py-1 text-[10.5px] font-medium text-faint opacity-0 transition-opacity group-hover:opacity-100">
          {busy ? 'Opening…' : 'Open'}
        </span>
      </button>
      <button
        type="button"
        onClick={onFavourite}
        disabled={saving}
        className={cn(
          'grid h-7 w-7 shrink-0 place-items-center rounded-md border transition-colors',
          favourite
            ? 'border-signal/25 bg-signal/[0.06] text-signal'
            : 'border-transparent text-faint hover:border-[var(--line-4)] hover:text-ink'
        )}
        title={favourite ? 'Remove from favourites' : 'Add to favourites'}
      >
        <Star className={cn('h-3.5 w-3.5', favourite && 'fill-current')} strokeWidth={1.75} />
      </button>
    </div>
  )
}

export const ShortcutsPage = memo(ShortcutsPageImpl)
