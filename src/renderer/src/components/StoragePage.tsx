import { memo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FileSearch,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2
} from 'lucide-react'
import type { StorageCandidate, StorageCandidatePreview, StorageScan } from '../../../shared/types'
import { formatBytes } from '../lib/format'
import { useProgress } from '../lib/progress'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { InlineNotice, MetricTile, ToolEmpty, ToolSection } from './tools/ToolUi'

function StoragePageImpl(): JSX.Element {
  const progress = useProgress()
  const [scan, setScan] = useState<StorageScan | null>(null)
  const [loading, setLoading] = useState(false)
  const [foldersLoading, setFoldersLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [previews, setPreviews] = useState<Record<string, StorageCandidatePreview | 'loading'>>({})
  const [armed, setArmed] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const foldersTask = useRef(false)

  const measureFolders = async (): Promise<void> => {
    if (foldersTask.current) return
    foldersTask.current = true
    const taskId = progress.start('Measuring large folders…')
    setFoldersLoading(true)
    try {
      const result = await window.api.scanStorageFolders()
      setScan((current) =>
        current
          ? {
              ...current,
              folders: result.folders,
              errors: [
                ...current.errors.filter((entry) => !entry.includes('large-folder')),
                ...result.errors
              ]
            }
          : current
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not measure large folders.')
    } finally {
      foldersTask.current = false
      setFoldersLoading(false)
      progress.finish(taskId)
    }
  }

  const runScan = async (): Promise<void> => {
    const taskId = progress.start('Scanning cleanup candidates…')
    setLoading(true)
    setError('')
    setNotice('')
    setArmed(false)
    setSelected({})
    setPreviews({})
    try {
      const result = await window.api.scanStorage()
      setScan(result)
      void measureFolders()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Storage scan failed.')
    } finally {
      setLoading(false)
      progress.finish(taskId)
    }
  }

  const toggleSelected = (id: string): void => {
    setSelected((current) => ({ ...current, [id]: !current[id] }))
    setArmed(false)
  }

  const preview = async (candidate: StorageCandidate): Promise<void> => {
    if (previews[candidate.id]) return
    setPreviews((current) => ({ ...current, [candidate.id]: 'loading' }))
    try {
      const result = await window.api.getStorageCandidateFiles(candidate.id)
      setPreviews((current) => ({ ...current, [candidate.id]: result }))
    } catch {
      setPreviews((current) => ({
        ...current,
        [candidate.id]: { id: candidate.id, files: [], truncated: false }
      }))
    }
  }

  const selectedIds = Object.entries(selected)
    .filter(([, value]) => value)
    .map(([id]) => id)
  const selectedCandidates = scan?.candidates.filter((candidate) => selected[candidate.id]) ?? []
  const selectedBytes = selectedCandidates.reduce((sum, candidate) => sum + candidate.bytes, 0)

  const remove = async (): Promise<void> => {
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    const taskId = progress.start('Cleaning selected storage…')
    setDeleting(true)
    setError('')
    setNotice('')
    try {
      const result = await window.api.deleteStorageCandidates(selectedIds)
      await runScan()
      if (result.ok) setNotice(result.message)
      else setError(result.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Cleanup failed.')
    } finally {
      setDeleting(false)
      progress.finish(taskId)
    }
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · Files"
        title="Storage explorer"
        subtitle="Find large folders, inspect cleanup candidates and see exactly what will be deleted before anything is removed."
      >
        <Button variant="secondary" size="sm" loading={loading} disabled={deleting} onClick={() => void runScan()}>
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          {scan ? 'Rescan' : 'Scan storage'}
        </Button>
        <Button
          variant={armed ? 'danger' : 'primary'}
          size="sm"
          loading={deleting}
          disabled={!scan || selectedIds.length === 0 || loading}
          onClick={() => void remove()}
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          {armed ? 'Confirm delete' : 'Delete selected'}
        </Button>
      </PageHeader>

      {notice ? (
        <div className="mb-3 rounded-md border border-signal/30 bg-signal/[0.05] px-3.5 py-2.5 text-[11px] text-signal">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div className="mb-3 rounded-md border border-rose/30 bg-rose/[0.05] px-3.5 py-2.5 text-[11px] text-rose">
          {error}
        </div>
      ) : null}

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MetricTile
          label="Cleanup total"
          value={scan ? formatBytes(scan.totalCandidateBytes) : '—'}
          detail={scan ? `${scan.totalCandidateFiles} files` : 'Scan to inspect'}
          icon={HardDrive}
        />
        <MetricTile
          label="Large folders"
          value={foldersLoading && (!scan || scan.folders.length === 0) ? '…' : scan ? String(scan.folders.length) : '—'}
          detail={foldersLoading ? 'Measuring in background' : 'Top folders by size'}
          icon={FolderOpen}
        />
        <MetricTile
          label="Selected"
          value={formatBytes(selectedBytes)}
          detail={`${selectedIds.length} candidates`}
          icon={FileSearch}
        />
        <MetricTile
          label="Last scan"
          value={scan ? new Date(scan.scannedAt).toLocaleTimeString() : '—'}
          detail="Separate from deletion"
          icon={ShieldCheck}
        />
      </div>

      {!scan && !loading ? (
        <ToolSection title="Cleanup preview" description="Scanning only reads file sizes; nothing is deleted until you confirm.">
          <ToolEmpty
            icon={HardDrive}
            title="No storage scan yet"
            detail="Scan user temp, Windows temp, error reports, crash dumps and Explorer caches. Large folders are measured separately."
          />
        </ToolSection>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-24 rounded-[8px]" />
          <div className="skeleton h-40 rounded-[8px]" />
        </div>
      ) : null}

      {scan && !loading ? (
        <div className="space-y-3">
          <ToolSection
            title="Cleanup candidates"
            description="Check a candidate to include it. Expand it to inspect the files and sizes first."
          >
            <div className="space-y-[6px]">
              {scan.candidates.length === 0 ? (
                <ToolEmpty icon={ShieldCheck} title="Nothing to clean" detail="No known cleanup locations were found." />
              ) : (
                scan.candidates.map((candidate) => (
                  <CandidateRow
                    key={candidate.id}
                    candidate={candidate}
                    checked={Boolean(selected[candidate.id])}
                    preview={previews[candidate.id]}
                    onCheck={() => toggleSelected(candidate.id)}
                    onPreview={() => void preview(candidate)}
                  />
                ))
              )}
            </div>
            {scan.errors.length > 0 ? (
              <div className="mt-3">
                <InlineNotice tone="warning">
                  {scan.errors.map((entry) => (
                    <p key={entry}>{entry}</p>
                  ))}
                </InlineNotice>
              </div>
            ) : null}
          </ToolSection>

          <ToolSection
            title="Largest folders"
            description="Measured across your profile, AppData, ProgramData and Program Files."
          >
            {foldersLoading && scan.folders.length === 0 ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="skeleton h-8 rounded-md" />
                ))}
              </div>
            ) : scan.folders.length === 0 ? (
              <ToolEmpty icon={FolderOpen} title="No large folders measured" detail="Run the scan again or check access permissions." />
            ) : (
              <div className="overflow-hidden rounded-md border border-[var(--line-2)]">
                <div className="grid grid-cols-[1fr_90px_70px] bg-[var(--overlay-2)] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] text-faint">
                  <span>Folder</span>
                  <span className="text-right">Size</span>
                  <span className="text-right">Files</span>
                </div>
                {scan.folders.map((folder) => (
                  <div
                    key={folder.path}
                    className="grid grid-cols-[1fr_90px_70px] items-center border-t border-[var(--line-1)] px-3 py-1.5"
                  >
                    <span className="truncate font-mono text-[10.5px] text-muted" title={folder.path}>
                      {folder.path}
                    </span>
                    <span className="tabular text-right font-mono text-[10.5px] text-ink">
                      {formatBytes(folder.bytes)}
                    </span>
                    <span className="tabular text-right font-mono text-[10px] text-faint">
                      {folder.files}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </ToolSection>

          <InlineNotice tone="warning">
            <span className="inline-flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" strokeWidth={1.75} />
              Cleanup permanently removes the selected files. Files that are open or in use are skipped
              and reported after the run.
            </span>
          </InlineNotice>
        </div>
      ) : null}
    </div>
  )
}

function CandidateRow({
  candidate,
  checked,
  preview,
  onCheck,
  onPreview
}: {
  candidate: StorageCandidate
  checked: boolean
  preview?: StorageCandidatePreview | 'loading'
  onCheck: () => void
  onPreview: () => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const expanded = open && preview !== 'loading'
  return (
    <div className={`rounded-md border bg-[var(--overlay-1)] ${checked ? 'border-signal/35' : 'border-[var(--line-2)]'}`}>
      <div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5">
        <input
          type="checkbox"
          checked={checked}
          onChange={onCheck}
          className="h-3.5 w-3.5 accent-[var(--accent)]"
          aria-label={`Include ${candidate.label}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[12px] font-medium text-ink">{candidate.label}</p>
            <span className="rounded border border-[var(--line-4)] bg-[var(--overlay-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-faint">
              {candidate.kind}
            </span>
          </div>
          <p className="mt-0.5 text-[10.5px] text-faint">{candidate.description}</p>
          <p className="mt-0.5 truncate font-mono text-[10px] text-faint" title={candidate.path}>
            {candidate.path}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="tabular font-mono text-[12px] text-ink">{formatBytes(candidate.bytes)}</p>
          <p className="tabular font-mono text-[10px] text-faint">{candidate.files} files</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((value) => !value)
            if (!preview) onPreview()
          }}
          className="grid h-7 w-7 place-items-center rounded-md border border-[var(--line-3)] text-faint hover:text-ink"
          title="Preview files"
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
      </div>
      {open ? (
        <div className="border-t border-[var(--line-1)] px-3 py-2">
          {preview === 'loading' || !preview ? (
            <div className="skeleton h-20 rounded-md" />
          ) : preview.files.length === 0 ? (
            <p className="text-[10.5px] text-faint">No files were found in this candidate.</p>
          ) : (
            <div className="max-h-48 overflow-auto scroll-thin">
              {preview.files.map((file) => (
                <div key={file.path} className="flex items-center gap-2 py-[3px]">
                  <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted" title={file.path}>
                    {file.path}
                  </span>
                  <span className="tabular shrink-0 font-mono text-[10px] text-faint">
                    {formatBytes(file.bytes)}
                  </span>
                </div>
              ))}
              {preview.truncated ? (
                <p className="mt-1 text-[10px] text-faint">
                  Showing the first 500 files. Cleanup only removes files captured by this scan;
                  anything created afterwards is left untouched.
                </p>
              ) : (
                <p className="mt-1 text-[10px] text-faint">
                  Cleanup only removes the files captured by this scan. Anything created
                  afterwards is left untouched.
                </p>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}

export const StoragePage = memo(StoragePageImpl)
