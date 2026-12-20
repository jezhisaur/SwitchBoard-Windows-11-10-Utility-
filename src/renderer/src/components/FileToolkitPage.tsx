import { memo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Check,
  Copy,
  FileArchive,
  Files,
  FolderGit2,
  FolderOpen,
  Hash,
  RefreshCw,
  Search,
  Undo2
} from 'lucide-react'
import type {
  DuplicateScanResult,
  FileHashResult,
  FolderCompareResult,
  RenameOptions,
  RenamePreview,
  RenameResult
} from '../../../shared/types'
import { formatBytes } from '../lib/format'
import { useProgress } from '../lib/progress'
import { cn } from '../lib/cn'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { InlineNotice, ToolEmpty, ToolSection } from './tools/ToolUi'

type Tab = 'rename' | 'hash' | 'compare' | 'duplicates'

const TABS: Array<{ id: Tab; label: string; icon: typeof Files }> = [
  { id: 'rename', label: 'Bulk rename', icon: FileArchive },
  { id: 'hash', label: 'Hashes', icon: Hash },
  { id: 'compare', label: 'Compare folders', icon: FolderGit2 },
  { id: 'duplicates', label: 'Duplicates', icon: Copy }
]

function FileToolkitPageImpl(): JSX.Element {
  const [tab, setTab] = useState<Tab>('rename')

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · Files"
        title="File toolkit"
        subtitle="Rename in bulk with a preview and undo, hash files, compare folders and find duplicates by content."
      />
      <div className="mb-3 flex flex-wrap gap-2">
        {TABS.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[11.5px] font-medium transition-colors',
                tab === item.id
                  ? 'border-[var(--line-8)] bg-[var(--overlay-5)] text-ink'
                  : 'border-[var(--line-3)] text-muted hover:border-[var(--line-6)] hover:text-ink'
              )}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {item.label}
            </button>
          )
        })}
      </div>
      {tab === 'rename' ? <RenameTab /> : null}
      {tab === 'hash' ? <HashTab /> : null}
      {tab === 'compare' ? <CompareTab /> : null}
      {tab === 'duplicates' ? <DuplicatesTab /> : null}
    </div>
  )
}

const DEFAULT_OPTIONS: RenameOptions = {
  prefix: '',
  suffix: '',
  find: '',
  replace: '',
  numbering: false,
  startAt: 1,
  digits: 2
}

const inputClass =
  'h-8 w-full rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] px-2.5 text-[11.5px] text-ink outline-none placeholder:text-faint focus:border-[var(--line-8)]'

function RenameTab(): JSX.Element {
  const progress = useProgress()
  const [paths, setPaths] = useState<string[]>([])
  const [options, updateOptions] = useState<RenameOptions>(DEFAULT_OPTIONS)
  const [preview, setPreview] = useState<RenamePreview | null>(null)
  const [result, setResult] = useState<RenameResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const setOptions = (next: RenameOptions): void => {
    updateOptions(next)
    setPreview(null)
  }

  const choose = async (): Promise<void> => {
    const picked = await window.api.pickFiles('files')
    if (!picked.paths.length) return
    setPaths(picked.paths)
    setPreview(null)
    setResult(null)
    setError('')
  }

  const runPreview = async (): Promise<void> => {
    const taskId = progress.start('Building rename preview…')
    setBusy(true)
    setError('')
    setResult(null)
    setPreview(null)
    try {
      setPreview(await window.api.previewRename(paths, options))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not build the preview.')
    } finally {
      setBusy(false)
      progress.finish(taskId)
    }
  }

  const apply = async (): Promise<void> => {
    if (!preview) return
    const taskId = progress.start('Renaming files…')
    setBusy(true)
    setError('')
    try {
      const outcome = await window.api.applyRename(preview.items)
      setResult(outcome)
      setPreview(null)
      setPaths([])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Rename failed.')
    } finally {
      setBusy(false)
      progress.finish(taskId)
    }
  }

  const undo = async (): Promise<void> => {
    const taskId = progress.start('Undoing rename…')
    setBusy(true)
    setError('')
    try {
      setPreview(null)
      setResult(await window.api.undoRename())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Undo failed.')
    } finally {
      setBusy(false)
      progress.finish(taskId)
    }
  }

  return (
    <div className="space-y-3">
      <ToolSection
        title="Source files"
        description="Choose files, tune the pattern and preview every change before applying it."
        action={
          <>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void choose()}>
              <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
              Choose files
            </Button>
            <Button variant="ghost" size="sm" loading={busy} onClick={() => void undo()}>
              <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              Undo last
            </Button>
          </>
        }
      >
        <div className="rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5 text-[11px] text-muted">
          {paths.length ? (
            <div className="space-y-1">
              {paths.slice(0, 8).map((path) => (
                <p key={path} className="truncate font-mono text-[10.5px]">
                  {path}
                </p>
              ))}
              {paths.length > 8 ? <p className="text-faint">+{paths.length - 8} more files</p> : null}
            </div>
          ) : (
            <p className="text-faint">No files selected.</p>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Field label="Prefix">
            <input
              value={options.prefix}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, prefix: event.target.value })}
              className={inputClass}
              placeholder="e.g. trip-"
            />
          </Field>
          <Field label="Suffix">
            <input
              value={options.suffix}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, suffix: event.target.value })}
              className={inputClass}
              placeholder="e.g. -final"
            />
          </Field>
          <Field label="Find">
            <input
              value={options.find}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, find: event.target.value })}
              className={inputClass}
              placeholder="old text"
            />
          </Field>
          <Field label="Replace">
            <input
              value={options.replace}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, replace: event.target.value })}
              className={inputClass}
              placeholder="new text"
            />
          </Field>
        </div>

        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 text-[11px] text-muted">
            <input
              type="checkbox"
              checked={options.numbering}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, numbering: event.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            Add sequence number
          </label>
          <Field label="Start at">
            <input
              type="number"
              min={0}
              max={999999}
              value={options.startAt}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, startAt: Number(event.target.value) })}
              className={cn(inputClass, 'w-[90px]')}
            />
          </Field>
          <Field label="Digits">
            <input
              type="number"
              min={1}
              max={6}
              value={options.digits}
              disabled={busy}
              onChange={(event) => setOptions({ ...options, digits: Number(event.target.value) })}
              className={cn(inputClass, 'w-[70px]')}
            />
          </Field>
          <Button variant="primary" size="sm" loading={busy} disabled={paths.length === 0} onClick={() => void runPreview()}>
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Preview
          </Button>
          <Button variant="secondary" size="sm" disabled={!preview?.canApply || busy} onClick={() => void apply()}>
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
            Apply rename
          </Button>
        </div>
        {error ? <p className="mt-2 text-[11px] text-rose">{error}</p> : null}
        {result ? (
          <p className={cn('mt-2 text-[11px]', result.ok ? 'text-signal' : 'text-amber')}>{result.message}</p>
        ) : null}
      </ToolSection>

      {preview ? (
        <ToolSection title="Preview" description={preview.summary}>
          <div className="max-h-[420px] overflow-auto scroll-thin rounded-md border border-[var(--line-2)]">
            <div className="grid grid-cols-[1fr_28px_1fr_90px] bg-[var(--overlay-2)] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] text-faint">
              <span>Current name</span>
              <span />
              <span>New name</span>
              <span className="text-right">Status</span>
            </div>
            {preview.items.map((item) => (
              <div
                key={item.oldPath}
                className="file-list-row grid grid-cols-[1fr_28px_1fr_90px] items-center gap-1 border-t border-[var(--line-1)] px-3 py-1.5"
              >
                <span className="truncate font-mono text-[10.5px] text-muted" title={item.oldPath}>
                  {item.oldPath.split(/[\\/]/).pop()}
                </span>
                <span className="text-center text-faint">→</span>
                <span className="truncate font-mono text-[10.5px] text-ink" title={item.newPath}>
                  {item.newPath.split(/[\\/]/).pop()}
                </span>
                <span className={cn('text-right text-[10px]', item.error || item.conflict ? 'text-rose' : 'text-signal')}>
                  {item.error ? 'Error' : item.conflict ? 'Conflict' : item.oldPath === item.newPath ? 'Unchanged' : 'Ready'}
                </span>
              </div>
            ))}
          </div>
        </ToolSection>
      ) : null}
    </div>
  )
}

function HashTab(): JSX.Element {
  const progress = useProgress()
  const [results, setResults] = useState<FileHashResult[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const choose = async (): Promise<void> => {
    const picked = await window.api.pickFiles('files')
    if (picked.paths.length === 0) return
    const taskId = progress.start('Hashing files…')
    setBusy(true)
    setError('')
    try {
      setResults(await window.api.hashFiles(picked.paths))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not hash the selected files.')
    } finally {
      setBusy(false)
      progress.finish(taskId)
    }
  }

  return (
    <ToolSection
      title="SHA-256 hashes"
      description="Select one or more files. Hashing is read-only and streams the file contents."
      action={
        <Button variant="secondary" size="sm" loading={busy} onClick={() => void choose()}>
          <Hash className="h-3.5 w-3.5" strokeWidth={1.75} />
          Choose files
        </Button>
      }
    >
      {error ? <p className="mb-2 text-[11px] text-rose">{error}</p> : null}
      {results.length === 0 ? (
        <ToolEmpty icon={Hash} title="No hashes yet" detail="Choose files to calculate their SHA-256 checksums." />
      ) : (
        <div className="overflow-hidden rounded-md border border-[var(--line-2)]">
          {results.map((result) => (
            <div key={result.path} className="border-t border-[var(--line-1)] px-3 py-2 first:border-t-0">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-muted" title={result.path}>
                  {result.path}
                </span>
                <span className="tabular shrink-0 font-mono text-[10px] text-faint">
                  {formatBytes(result.bytes)}
                </span>
              </div>
              <p className={cn('mt-0.5 break-all font-mono text-[10px]', result.error ? 'text-rose' : 'text-faint')}>
                {result.error ?? result.sha256}
              </p>
            </div>
          ))}
        </div>
      )}
    </ToolSection>
  )
}

function CompareTab(): JSX.Element {
  const progress = useProgress()
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [result, setResult] = useState<FolderCompareResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const pick = async (side: 'left' | 'right'): Promise<void> => {
    const picked = await window.api.pickFiles('folder')
    if (!picked.paths[0]) return
    if (side === 'left') setLeft(picked.paths[0])
    else setRight(picked.paths[0])
    setResult(null)
  }

  const compare = async (): Promise<void> => {
    const taskId = progress.start('Comparing folders…')
    setBusy(true)
    setError('')
    try {
      setResult(await window.api.compareFolders(left, right))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not compare those folders.')
    } finally {
      setBusy(false)
      progress.finish(taskId)
    }
  }

  return (
    <div className="space-y-3">
      <ToolSection
        title="Folder comparison"
        description="Compares relative paths, sizes and SHA-256 content. Select two folders."
        action={
          <Button variant="secondary" size="sm" loading={busy} disabled={!left || !right} onClick={() => void compare()}>
            <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
            Compare
          </Button>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          <PathPicker label="Left folder" value={left} onPick={() => void pick('left')} />
          <PathPicker label="Right folder" value={right} onPick={() => void pick('right')} />
        </div>
        {error ? <p className="mt-2 text-[11px] text-rose">{error}</p> : null}
      </ToolSection>

      {result ? (
        <ToolSection
          title="Differences"
          description={`${result.added} added · ${result.removed} removed · ${result.changed} changed · ${result.same} same${result.unknown > 0 ? ` · ${result.unknown} unknown` : ''}${result.truncated ? ' · results incomplete' : ''}`}
        >
          {result.truncated ? (
            <div className="mb-2">
              <InlineNotice tone="warning">
                Access, scan or display limits prevented a complete list of comparisons.
              </InlineNotice>
            </div>
          ) : null}
          <div className="max-h-[420px] overflow-auto scroll-thin rounded-md border border-[var(--line-2)]">
            {result.entries.map((entry) => (
              <div
                key={entry.relativePath}
                className="file-list-row flex items-center gap-2 border-t border-[var(--line-1)] px-3 py-1.5 first:border-t-0"
              >
                <span
                  className={cn(
                    'w-16 shrink-0 text-[9px] font-semibold uppercase tracking-[0.05em]',
                    entry.kind === 'added'
                      ? 'text-signal'
                      : entry.kind === 'removed'
                        ? 'text-rose'
                        : entry.kind === 'changed'
                          ? 'text-amber'
                          : entry.kind === 'unknown'
                            ? 'text-muted'
                            : 'text-faint'
                  )}
                >
                  {entry.kind}
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-muted" title={entry.relativePath}>
                  {entry.relativePath}
                </span>
                <span className="tabular shrink-0 text-right font-mono text-[10px] text-faint">
                  {entry.leftBytes !== undefined ? formatBytes(entry.leftBytes) : '—'}
                  {entry.rightBytes !== undefined && entry.kind !== 'same'
                    ? ` → ${formatBytes(entry.rightBytes)}`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        </ToolSection>
      ) : null}
    </div>
  )
}

function DuplicatesTab(): JSX.Element {
  const progress = useProgress()
  const [root, setRoot] = useState('')
  const [result, setResult] = useState<DuplicateScanResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const pick = async (): Promise<void> => {
    const picked = await window.api.pickFiles('folder')
    if (!picked.paths[0]) return
    setRoot(picked.paths[0])
    setResult(null)
  }

  const scan = async (): Promise<void> => {
    const taskId = progress.start('Finding duplicate files…')
    setBusy(true)
    setError('')
    try {
      setResult(await window.api.findDuplicates(root))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Duplicate scan failed.')
    } finally {
      setBusy(false)
      progress.finish(taskId)
    }
  }

  return (
    <div className="space-y-3">
      <ToolSection
        title="Duplicate finder"
        description="Groups files by size first, then confirms duplicates with SHA-256. Read-only."
        action={
          <Button variant="secondary" size="sm" loading={busy} disabled={!root} onClick={() => void scan()}>
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            Scan for duplicates
          </Button>
        }
      >
        <PathPicker label="Folder to scan" value={root} onPick={() => void pick()} />
        {error ? <p className="mt-2 text-[11px] text-rose">{error}</p> : null}
      </ToolSection>

      {result ? (
        <ToolSection
          title="Duplicate groups"
          description={`${result.groups.length} groups · ${formatBytes(result.wastedBytes)} reclaimable · ${result.scanned} files scanned${result.truncated ? ' · results incomplete' : ''}`}
        >
          {result.truncated ? (
            <div className="mb-2">
              <InlineNotice tone="warning">
                Access, scan or display limits prevented a complete list of duplicates.
              </InlineNotice>
            </div>
          ) : null}
          {result.groups.length === 0 ? (
            <ToolEmpty icon={Check} title="No duplicates found" detail="No files with identical content were found in that folder." />
          ) : (
            <div className="space-y-2">
              {result.groups.map((group) => (
                <div key={group.hash} className="large-list-row rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-faint">{group.hash.slice(0, 16)}…</span>
                    <span className="tabular font-mono text-[10px] text-muted">
                      {group.files.length} copies · {formatBytes(group.bytes)} each
                    </span>
                  </div>
                  <div className="mt-1 space-y-[2px]">
                    {group.files.map((file) => (
                      <p key={file} className="truncate font-mono text-[10px] text-muted" title={file}>
                        {file}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ToolSection>
      ) : null}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <label className="block">
      <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.06em] text-faint">{label}</span>
      {children}
    </label>
  )
}

function PathPicker({ label, value, onPick }: { label: string; value: string; onPick: () => void }): JSX.Element {
  return (
    <div>
      <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-faint">{label}</p>
      <div className="flex gap-2">
        <input
          readOnly
          value={value}
          placeholder="No folder selected"
          className={cn(inputClass, 'min-w-0 flex-1 font-mono text-[10.5px]')}
        />
        <Button variant="secondary" size="sm" onClick={onPick}>
          <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
          Browse
        </Button>
      </div>
    </div>
  )
}

export const FileToolkitPage = memo(FileToolkitPageImpl)
