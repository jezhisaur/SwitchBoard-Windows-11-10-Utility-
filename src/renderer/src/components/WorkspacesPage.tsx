import { draggableDialog } from '../lib/draggableDialog'
import { memo, useEffect, useState } from 'react'
import {
  AppWindow,
  FolderOpen,
  Globe2,
  LayoutGrid,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  X
} from 'lucide-react'
import type { WorkspaceItem, WorkspaceItemType, WorkspacePreset } from '../../../shared/types'
import { useProgress } from '../lib/progress'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { ToolEmpty, ToolSection } from './tools/ToolUi'

const ACCENT: Record<WorkspacePreset['accent'], string> = {
  emerald: 'border-signal/30 bg-signal/[0.05]',
  cyan: 'border-cyan/30 bg-cyan/[0.05]',
  amber: 'border-amber/30 bg-amber/[0.05]',
  rose: 'border-rose/30 bg-rose/[0.05]'
}

const EMPTY: WorkspacePreset = {
  id: '',
  name: '',
  description: '',
  accent: 'emerald',
  items: []
}

function WorkspacesPageImpl(): JSX.Element {
  const progress = useProgress()
  const [presets, setPresets] = useState<WorkspacePreset[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [message, setMessage] = useState('')
  const [editing, setEditing] = useState<WorkspacePreset | null>(null)
  const [urlInput, setUrlInput] = useState('')

  const load = async (): Promise<void> => {
    const taskId = progress.start('Loading workspace presets…')
    setLoading(true)
    try {
      setPresets(await window.api.listWorkspaces())
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not load workspaces.')
    } finally {
      setLoading(false)
      progress.finish(taskId)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const launch = async (preset: WorkspacePreset): Promise<void> => {
    const taskId = progress.start(`Opening ${preset.name} workspace…`)
    setBusyId(preset.id)
    setMessage('')
    try {
      const result = await window.api.launchWorkspace(preset.id)
      if (!result.ok) {
        setMessage(`${result.opened} opened. Could not open: ${result.failed.join(', ')}`)
      } else {
        setMessage(`${preset.name}: opened ${result.opened} item${result.opened === 1 ? '' : 's'}.`)
      }
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not open the workspace.')
    } finally {
      setBusyId('')
      progress.finish(taskId)
    }
  }

  const remove = async (preset: WorkspacePreset): Promise<void> => {
    if (busyId !== `delete:${preset.id}`) {
      setBusyId(`delete:${preset.id}`)
      return
    }
    setBusyId('')
    const taskId = progress.start(`Deleting ${preset.name}…`)
    try {
      setPresets(await window.api.deleteWorkspace(preset.id))
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not delete the workspace.')
    } finally {
      progress.finish(taskId)
    }
  }

  const addItem = async (type: WorkspaceItemType): Promise<void> => {
    if (!editing) return
    if (type === 'url') {
      const target = urlInput.trim()
      if (!target) return
      let url: URL
      try {
        url = new URL(target)
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error()
      } catch {
        setMessage('Enter a valid http or https website.')
        return
      }
      setEditing({
        ...editing,
        items: [
          ...editing.items,
          { id: crypto.randomUUID(), type: 'url', label: url.hostname, target, args: '' }
        ]
      })
      setUrlInput('')
      return
    }
    const taskId = progress.start(type === 'app' ? 'Choosing an application…' : 'Choosing a folder…')
    try {
      const item = await window.api.pickWorkspaceItem(type)
      if (item) setEditing({ ...editing, items: [...editing.items, item] })
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not add that item.')
    } finally {
      progress.finish(taskId)
    }
  }

  const save = async (): Promise<void> => {
    if (!editing) return
    const taskId = progress.start('Saving workspace…')
    try {
      const next = await window.api.saveWorkspace(editing)
      setPresets(next)
      setEditing(null)
      setMessage('Workspace saved.')
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not save the workspace.')
    } finally {
      progress.finish(taskId)
    }
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · System"
        title="Workspace presets"
        subtitle="Open a chosen set of apps, folders and websites. Launches run as your standard user, not with Switchboard’s administrator rights."
      >
        <Button variant="secondary" size="sm" loading={loading} onClick={() => void load()}>
          <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </Button>
        <Button variant="primary" size="sm" onClick={() => setEditing({ ...EMPTY })}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          New workspace
        </Button>
      </PageHeader>

      {message ? (
        <div className="mb-3 rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)] px-3.5 py-2.5 text-[11px] text-muted">
          {message}
        </div>
      ) : null}

      {loading && presets.length === 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="skeleton h-40 rounded-[8px]" />
          <div className="skeleton h-40 rounded-[8px]" />
        </div>
      ) : presets.length === 0 ? (
        <ToolEmpty
          icon={LayoutGrid}
          title="No workspaces yet"
          detail="Create a preset with apps, folders and websites, then open everything with one click."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {presets.map((preset) => (
            <div key={preset.id} className={`rounded-[8px] border p-3.5 ${ACCENT[preset.accent]}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[13px] font-semibold text-ink">{preset.name}</h2>
                    {preset.builtIn ? (
                      <span className="rounded border border-[var(--line-4)] bg-[var(--overlay-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-faint">
                        preset
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">{preset.description || 'No description.'}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing({ ...preset, items: [...preset.items] })}
                    className="grid h-7 w-7 place-items-center rounded-md border border-[var(--line-3)] text-faint hover:text-ink"
                    title="Edit workspace"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(preset)}
                    className={cn(
                      'grid h-7 w-7 place-items-center rounded-md border text-faint',
                      busyId === `delete:${preset.id}`
                        ? 'border-rose/40 bg-rose/[0.08] text-rose'
                        : 'border-[var(--line-3)] hover:text-ink'
                    )}
                    title={busyId === `delete:${preset.id}` ? 'Click again to delete' : 'Delete workspace'}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              <div className="mt-2.5 space-y-1">
                {preset.items.length === 0 ? (
                  <p className="text-[10.5px] text-faint">No items yet. Edit this preset to add some.</p>
                ) : (
                  preset.items.map((item) => <ItemRow key={item.id} item={item} />)
                )}
              </div>

              <Button
                variant="secondary"
                size="sm"
                className="mt-3 w-full"
                loading={busyId === preset.id}
                disabled={preset.items.length === 0}
                onClick={() => void launch(preset)}
              >
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                Open workspace
              </Button>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/55 p-6">
          <div ref={draggableDialog} className="message-panel panel-elevated max-h-[88vh] w-full max-w-2xl overflow-y-auto scroll-thin rounded-[10px] p-5 shadow-pop">
            <div className="dialog-handle flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-ink">
                  {editing.id ? 'Edit workspace' : 'New workspace'}
                </h2>
                <p className="mt-0.5 text-[11px] text-muted">Add apps, folders and websites, then save the preset.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-[var(--overlay-4)] hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.06em] text-faint">Name</span>
                <input
                  value={editing.name}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                  className="h-8 w-full rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2.5 text-[11.5px] text-ink outline-none focus:border-[var(--line-8)]"
                  placeholder="Gaming night"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.06em] text-faint">Accent</span>
                <select
                  value={editing.accent}
                  onChange={(event) =>
                    setEditing({ ...editing, accent: event.target.value as WorkspacePreset['accent'] })
                  }
                  className="h-8 w-full rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2 text-[11.5px] text-muted outline-none"
                >
                  <option value="emerald">Emerald</option>
                  <option value="cyan">Cyan</option>
                  <option value="amber">Amber</option>
                  <option value="rose">Rose</option>
                </select>
              </label>
            </div>
            <label className="mt-3 block">
              <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.06em] text-faint">Description</span>
              <input
                value={editing.description}
                onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                className="h-8 w-full rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2.5 text-[11.5px] text-ink outline-none focus:border-[var(--line-8)]"
                placeholder="What this workspace opens"
              />
            </label>

            <div className="mt-4 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-ink">Items</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="subtle" size="sm" onClick={() => void addItem('app')}>
                    <AppWindow className="h-3.5 w-3.5" strokeWidth={1.75} />
                    App
                  </Button>
                  <Button variant="subtle" size="sm" onClick={() => void addItem('folder')}>
                    <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Folder
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  placeholder="https://example.com"
                  className="h-8 min-w-0 flex-1 rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2.5 font-mono text-[10.5px] text-ink outline-none focus:border-[var(--line-8)]"
                />
                <Button variant="subtle" size="sm" onClick={() => void addItem('url')}>
                  <Globe2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Website
                </Button>
              </div>
              <div className="mt-2 space-y-1">
                {editing.items.length === 0 ? (
                  <p className="py-3 text-center text-[10.5px] text-faint">No items added yet.</p>
                ) : (
                  editing.items.map((item) => (
                    <div key={item.id} className="flex items-center gap-2 rounded border border-[var(--line-2)] px-2 py-1.5">
                      {item.type === 'app' ? (
                        <AppWindow className="h-3.5 w-3.5 shrink-0 text-faint" />
                      ) : item.type === 'folder' ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-faint" />
                      ) : (
                        <Globe2 className="h-3.5 w-3.5 shrink-0 text-faint" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] text-ink">{item.label}</p>
                        <p className="truncate font-mono text-[9.5px] text-faint" title={item.target}>
                          {item.target}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({ ...editing, items: editing.items.filter((entry) => entry.id !== item.id) })
                        }
                        className="text-faint hover:text-rose"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={() => void save()}>
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                Save workspace
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ItemRow({ item }: { item: WorkspaceItem }): JSX.Element {
  return (
    <div className="flex items-center gap-2 rounded border border-[var(--line-1)] bg-[var(--overlay-1)] px-2 py-1">
      {item.type === 'app' ? (
        <AppWindow className="h-3 w-3 shrink-0 text-faint" />
      ) : item.type === 'folder' ? (
        <FolderOpen className="h-3 w-3 shrink-0 text-faint" />
      ) : (
        <Globe2 className="h-3 w-3 shrink-0 text-faint" />
      )}
      <span className="min-w-0 flex-1 truncate text-[10.5px] text-muted">{item.label}</span>
      <span className="rounded border border-[var(--line-3)] px-1 py-0.5 text-[8.5px] uppercase tracking-[0.05em] text-faint">
        {item.type}
      </span>
    </div>
  )
}

export const WorkspacesPage = memo(WorkspacesPageImpl)
